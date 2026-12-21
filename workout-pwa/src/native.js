// The iPhone app's half that the page can call (ios/App/Bridge.swift). In a
// browser or the home-screen web app there's no such thing and `native` is null.
const port = typeof window !== "undefined" && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ppl;
const call = (type, data = {}) => port.postMessage({ type, ...data }); // resolves to the answer
const quiet = (p) => p.catch(() => null);

let awake = 0;

export const native = port ? {
  // Rests running now: [{ id, label, start, until }]. Replaces the whole list.
  timers: (timers) => quiet(call("timers", { timers })),
  theme: (dark) => quiet(call("theme", { on: dark })),
  // Keeps the screen on until the returned function is called.
  keepAwake() {
    awake += 1;
    quiet(call("awake", { on: true }));
    return () => { awake -= 1; if (!awake) quiet(call("awake", { on: false })); };
  },
  alertsBlocked: async () => !!((await quiet(call("info"))) || {}).alertsBlocked,
  // Both reject with a message worth showing.
  healthSave: (lifts) => call("healthSave", { lifts }), // -> ids now in Health
  healthFind: (lifts) => call("healthFind", { lifts }), // -> { found: ids, readable }
} : null;
