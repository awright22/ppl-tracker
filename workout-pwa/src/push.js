// Rest-timer alerts on a locked phone: the app's half. The other half is the
// Cloudflare Worker in ../../timer-push, which does the waiting and sending.
// The Worker's address stays on this phone (it isn't a key the sheet syncs).

const KEY = "ppl.push"; // { url, key } once turned on

const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
const changed = () => window.dispatchEvent(new Event("ppl-push"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Safari only offers push inside an app opened from the Home Screen.
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// "unsupported" | "blocked" (by the phone's settings) | "off" | "on"
function state() {
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return saved() && Notification.permission === "granted" ? "on" : "off";
}

// A pasted address, tidied: "x.workers.dev/" -> "https://x.workers.dev". Null if it isn't one.
export function tidyUrl(text) {
  const t = String(text || "").trim();
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`);
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    return (u.protocol === "https:" || local) && (local || u.hostname.includes(".")) ? u.origin : null;
  } catch (e) {
    return null;
  }
}

function keyBytes(key) {
  return Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}

async function subscription({ key }) {
  const { pushManager } = await navigator.serviceWorker.ready;
  return (await pushManager.getSubscription()) || pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
}

async function post(timers) {
  const cfg = saved();
  const sub = await subscription(cfg);
  const now = Date.now();
  const res = await fetch(cfg.url, {
    method: "POST",
    keepalive: true, // finishes even if the phone is locked right after
    headers: { "Content-Type": "text/plain" }, // JSON would cost an extra round trip
    // How long from now, not what time: the phone's clock and Cloudflare's may differ.
    body: JSON.stringify({ sub, timers: timers.filter((t) => t.until > now).map((t) => ({ id: t.id, label: t.label, inMs: t.until - now })) }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// One request at a time, always ending with the newest list. No signal is
// fine: it retries twice, then leaves it to the timer on screen.
let next = null;
let busy = false;
async function sync(timers) {
  if (state() !== "on") return;
  next = timers;
  if (busy) return;
  busy = true;
  let tries = 0;
  while (next) {
    const list = next;
    next = null;
    try {
      await post(list);
      tries = 0;
    } catch (e) {
      tries += 1;
      if (tries < 3) {
        await wait(2000);
        next = next || list;
      }
    }
  }
  busy = false;
}

// Call from a tap: that's the only time iOS will ask for permission.
// Resolves to null, or to what went wrong in words.
async function enable(text) {
  if (!supported()) return "Open PPL from its Home Screen icon first";
  const url = tidyUrl(text);
  if (!url) return "That doesn't look like a web address";
  if ((await Notification.requestPermission()) !== "granted") {
    changed();
    return "Notifications weren't allowed";
  }
  let key;
  try {
    key = (await (await fetch(url, { signal: AbortSignal.timeout(10000) })).json()).key;
  } catch (e) { /* handled below */ }
  if (!key) return "Couldn't reach that address";
  try {
    const { pushManager } = await navigator.serviceWorker.ready;
    const old = await pushManager.getSubscription();
    if (old) await old.unsubscribe(); // may belong to a different Worker
    localStorage.setItem(KEY, JSON.stringify({ url, key }));
    await post([]);
  } catch (e) {
    localStorage.removeItem(KEY);
    return `Couldn't turn alerts on (${(e && e.message) || e})`;
  }
  changed();
  return null;
}

async function disable() {
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch (e) { /* off either way */ }
  localStorage.removeItem(KEY);
  changed();
}

// An alert in 5 seconds, then how it went: null if handed over, or what went wrong.
async function test(running) {
  try {
    const before = (await post([...running, { id: "test", label: "Test alert", until: Date.now() + 5000 }])).last;
    await wait(8000);
    const { last } = await post(running);
    if (!last || (before && before.at === last.at)) return "The alert wasn't sent. Turn alerts off and on, then try again";
    return last.status >= 200 && last.status < 300 ? null : `The alert was refused (${last.status || "no answer"})`;
  } catch (e) {
    return "Couldn't reach Cloudflare";
  }
}

// Clear alerts for rests that are over once you're back in the app.
async function clearShown() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) (await reg.getNotifications()).forEach((n) => n.close());
  } catch (e) { /* not worth mentioning */ }
}

export const push = { state, enable, disable, test, sync, clearShown };
