// Rest-timer alerts for PPL Tracker. A web app is frozen while the phone is
// locked, so it can't ring by itself: it tells this Worker which timers are
// running, and the Worker sends the phone a notification as each one ends.
//
//   GET  /  -> { key }            the public key the phone subscribes with
//   POST /  { sub, timers: [{ id, label, inMs }] }
//           -> { last }           replaces that phone's whole list of timers;
//                                 `last` is how its latest alert went
//
// The app knows this Worker's address; nothing here or in the repo is secret.
import { DurableObject } from "cloudflare:workers";
import { newVapidKeys, sendPush, unb64u } from "./webpush.js";

const SUBJECT = "https://awright22.github.io"; // push services want to know whose app this is
const PUSH_HOSTS = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com)$/;
const MAX_TIMERS = 20;
const MAX_WAIT = 60 * 60 * 1000;
const MAX_PHONES = 50;

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type" };
const reply = (data, status = 200) => Response.json(data, { status, headers: { ...CORS, "Cache-Control": "no-store" } });

// The request body, cleaned up, or null if it isn't one of ours. Only real push
// services are accepted, so this can't be used to send requests elsewhere.
function readRequest(body, env = {}) {
  try {
    const { endpoint, keys } = body.sub;
    const url = new URL(endpoint);
    const real = url.protocol === "https:" && PUSH_HOSTS.test(url.hostname);
    if (!real && !(env.TEST_PUSH_ORIGIN && url.origin === env.TEST_PUSH_ORIGIN)) return null;
    if (endpoint.length > 1000 || unb64u(keys.p256dh).length !== 65 || unb64u(keys.auth).length !== 16) return null;
    const timers = body.timers.slice(0, MAX_TIMERS).map((t) => ({
      id: String(t.id).slice(0, 60),
      label: String(t.label).slice(0, 80),
      inMs: Math.min(MAX_WAIT, Math.max(0, Number(t.inMs) || 0)),
    }));
    return { sub: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } }, timers };
  } catch (e) {
    return null;
  }
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: CORS });
    const timers = env.TIMERS.get(env.TIMERS.idFromName("main"));
    if (request.method === "GET") return reply({ ok: true, key: await timers.publicKey() });
    if (request.method !== "POST") return reply({ ok: false }, 405);
    const text = await request.text();
    let body = null;
    try { body = text.length < 20000 ? JSON.parse(text) : null; } catch (e) { /* not ours */ }
    const req = body && readRequest(body, env);
    if (!req) return reply({ ok: false, error: "bad request" }, 400);
    return reply({ ok: true, last: await timers.replace(req) });
  },
};

// One object holds everything: the key pair, and per phone { sub, timers: [{ id, label, at }], last }.
export class Timers extends DurableObject {
  async keys() {
    return this.ctx.blockConcurrencyWhile(async () => {
      let keys = await this.ctx.storage.get("vapid");
      if (!keys) {
        keys = await newVapidKeys();
        await this.ctx.storage.put("vapid", keys);
      }
      return keys;
    });
  }

  async publicKey() {
    return (await this.keys()).publicKey;
  }

  async replace({ sub, timers }) {
    const key = `phone:${sub.endpoint}`;
    const phones = await this.ctx.storage.list({ prefix: "phone:" });
    const old = phones.get(key);
    if (!old && phones.size >= MAX_PHONES) {
      const idle = [...phones].find(([, p]) => p.timers.length === 0);
      if (!idle) return null;
      await this.ctx.storage.delete(idle[0]);
    }
    const last = old ? old.last : null;
    const now = Date.now();
    await this.ctx.storage.put(key, { sub, last, timers: timers.map(({ id, label, inMs }) => ({ id, label, at: now + inMs })) });
    await this.setNextAlarm();
    return last;
  }

  async setNextAlarm() {
    const phones = await this.ctx.storage.list({ prefix: "phone:" });
    const times = [...phones.values()].flatMap((p) => p.timers.map((t) => t.at));
    if (times.length) await this.ctx.storage.setAlarm(Math.min(...times));
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const now = Date.now();
    const phones = await this.ctx.storage.list({ prefix: "phone:" });
    const vapid = await this.keys();
    for (const [key, phone] of phones) {
      const due = phone.timers.filter((t) => t.at <= now);
      if (!due.length) continue;
      // Off the list before sending: a hiccup may lose an alert but never repeats one.
      await this.ctx.storage.put(key, { ...phone, timers: phone.timers.filter((t) => t.at > now) });
      let last = null;
      for (const t of due) {
        let status = 0;
        try {
          const res = await sendPush(phone.sub, { id: t.id, label: t.label }, vapid, SUBJECT);
          status = res.status;
          if (!res.ok) console.log("push refused", status, await res.text());
        } catch (e) {
          console.log("push failed", String(e));
        }
        last = { status, at: Date.now() };
      }
      // Re-read: the app may have changed its timers while that was sending.
      const fresh = await this.ctx.storage.get(key);
      if (!fresh) continue;
      if (last.status === 404 || last.status === 410) await this.ctx.storage.delete(key); // unsubscribed
      else await this.ctx.storage.put(key, { ...fresh, last });
    }
    await this.setNextAlarm();
  }
}
