// PPL Tracker service worker — app shell cache (build a129f7222b)
const CACHE = "ppl-a129f7222b";
const ASSETS = ["./", "./index.html", "./app-a129f7222b.js", "./tw-a60c785630.js", "./manifest.webmanifest", "./icon-180.png", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // sheet sync passes through
  if (url.pathname.endsWith("/version.json")) return; // update checks must always hit the network
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put("./index.html", copy));
      return res;
    }).catch(() => caches.match("./index.html")));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
// Rest-timer alerts (sent by timer-push/). iOS cancels the subscription of an
// app that gets a push and shows nothing, so this always shows something.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch (err) { /* shown without a name */ }
  e.waitUntil(self.registration.showNotification("Rest done", {
    body: d.label || "", tag: "rest-" + (d.id || ""), renotify: true, icon: "./icon-192.png", data: { id: d.id },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    if (!list.length) return self.clients.openWindow("./");
    list[0].postMessage({ type: "ppl-open-exercise", id: e.notification.data && e.notification.data.id });
    return list[0].focus();
  }));
});
