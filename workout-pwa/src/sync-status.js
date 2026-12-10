/* What the sheet backup has to say for itself. Pure, so the tests can import it.
     text     status line for Settings
     bar      message for the bar at the top of the app, or "" to keep it hidden
     problem  something needs the user: show the bar and the dot on the Settings tab
   A poor connection isn't a problem (changes queue up and go later) until they
   have been waiting a day. The sheet refusing them is a problem right away. */

const DAY = 24 * 3600 * 1000;

// fetch() rejects with a TypeError when there's no connection and an AbortError
// when our own timeout ran out. Anything else came from the sheet's side.
export const isNetworkError = (e) => !!e && (e.name === "TypeError" || e.name === "AbortError");

function when(ts, now) {
  const d = new Date(ts);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === new Date(now).toDateString()) return time;
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

// pendingAt: when each unsent change was made.
export function syncStatus({ configured, pendingAt = [], refused = false, starting = false, syncing = false, online = true, lastSyncAt = 0, now = Date.now() }) {
  const ok = (text) => ({ text, bar: "", problem: false });
  if (!configured) return ok("Not set up");
  if (starting) return ok("Syncing…"); // too early to call anything a problem
  if (refused) return { text: "Sync error", bar: "Sheet sync error — tap for details", problem: true };
  const n = pendingAt.length;
  const waiting = `${n} change${n === 1 ? "" : "s"} waiting`;
  if (n > 0) {
    const since = Math.min(...pendingAt);
    if (now - since > DAY) return { text: `${waiting} since ${when(since, now)}`, bar: "Sheet backup is behind — tap for details", problem: true };
    if (!syncing) return ok(online ? waiting : `${waiting} (offline)`);
  }
  if (syncing) return ok("Syncing…");
  return ok(lastSyncAt ? `Synced ${when(lastSyncAt, now)}` : "Connected");
}
