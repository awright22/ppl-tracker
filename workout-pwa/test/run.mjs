/* Plain-Node test runner for the tracker's pure helpers — no framework.
   The whole app is one .jsx file, so esbuild (already a devDependency)
   bundles it into a scratch ESM file whose exports we import. React,
   recharts and lucide-react are aliased to a Proxy stub: the pure helpers
   never touch them, and module evaluation must not need a DOM.
   Run from workout-pwa/:  npm test  */
import { build } from "esbuild";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { mkdirSync, writeFileSync } from "fs";
import assert from "node:assert/strict";

const here = dirname(fileURLToPath(import.meta.url));
const scratch = join(here, ".scratch");
mkdirSync(scratch, { recursive: true });

const stubPath = join(scratch, "ui-stub.cjs");
writeFileSync(
  stubPath,
  "module.exports = new Proxy({}, { get: (t, p) => (p === \"__esModule\" ? true : function Stub() { return null; }) });\n"
);

const outfile = join(scratch, "tracker.bundle.mjs");
await build({
  entryPoints: [join(here, "..", "..", "ppl-workout-tracker.jsx")],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"test"' },
  alias: {
    react: stubPath,
    "react-dom": stubPath,
    "react/jsx-runtime": stubPath,
    recharts: stubPath,
    "lucide-react": stubPath,
  },
  logLevel: "silent",
});
const T = await import(outfile);

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`  FAIL ${name}`);
    console.error(`       ${(e && e.message) || e}`);
  }
}
function section(name) {
  console.log(`\n${name}`);
}

// Local-time date helpers (the app's week/clock math is local, so tests build
// dates through the Date constructor, never ISO strings with a Z).
const iso = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const lift = (dayType, dateIso, extra = {}) => ({
  id: dateIso + (extra.mode || "gym") + dayType,
  date: dateIso,
  dayType,
  mode: "gym",
  headline: "",
  setCount: 15,
  ...extra,
});
const run = (dateIso, extra = {}) => ({ id: "r" + dateIso, date: dateIso, dayType: "run", mode: "run", headline: "", setCount: 0, ...extra });

/* ================= Task 1: calDaysBetween + pickNextDay ================= */

section("calDaysBetween");
test("calendar-day boundary, not 24h blocks", () => {
  assert.equal(T.calDaysBetween(at(2026, 8, 30, 23, 30).toISOString(), at(2026, 8, 31, 7)), 1);
});
test("same day is 0 regardless of hours", () => {
  assert.equal(T.calDaysBetween(at(2026, 8, 31, 1).toISOString(), at(2026, 8, 31, 23)), 0);
});
test("garbage dates read as Infinity", () => {
  assert.equal(T.calDaysBetween("not-a-date", at(2026, 8, 31)), Infinity);
});

section("pickNextDay");
{
  // The prompt's sanity trace: Push 22 Aug + Run 22 Aug + Pull 25 Aug (+ Legs 20 Aug).
  const base = [
    lift("pull", iso(2026, 8, 25)),
    run(iso(2026, 8, 22, 18)),
    lift("push", iso(2026, 8, 22)),
    lift("legs", iso(2026, 8, 20)),
  ];
  const rules = { staleDays: 8 };

  test("trace 31 Aug: legs, 11d stale (push 9, pull 6)", () => {
    const p = T.pickNextDay(base, at(2026, 8, 31, 9), rules);
    assert.equal(p.day, "legs");
    assert.equal(p.reason, "stale");
    assert.deepEqual(p.age, { push: 9, pull: 6, legs: 11 });
  });
  test("trace day after legs: push (10d, only push stale)", () => {
    const p = T.pickNextDay([lift("legs", iso(2026, 8, 31)), ...base], at(2026, 9, 1, 9), rules);
    assert.equal(p.day, "push");
    assert.equal(p.reason, "stale");
    assert.equal(p.age.push, 10);
  });
  test("trace day after push: pull (8d) — push at 1, so no upper", () => {
    const p = T.pickNextDay(
      [lift("push", iso(2026, 9, 1)), lift("legs", iso(2026, 8, 31)), ...base],
      at(2026, 9, 2, 9),
      rules
    );
    assert.equal(p.day, "pull");
    assert.equal(p.age.pull, 8);
  });
  test("layoff: oldest clock (legs) first", () => {
    const idx = [lift("push", iso(2026, 8, 15)), lift("pull", iso(2026, 8, 13)), lift("legs", iso(2026, 8, 11))];
    const p = T.pickNextDay(idx, at(2026, 8, 29), rules);
    assert.equal(p.day, "legs");
  });
  test("layoff day 2: upper beats the tied stalest single bucket", () => {
    const idx = [lift("legs", iso(2026, 8, 29)), lift("push", iso(2026, 8, 15)), lift("pull", iso(2026, 8, 13))];
    const p = T.pickNextDay(idx, at(2026, 8, 30), rules);
    assert.equal(p.day, "upper"); // push 15, pull 17 both stale; upper clears 17, outranks pull on the tie
    assert.equal(p.reason, "stale");
  });
  test("after upper both clocks reset; plain rotation resumes", () => {
    const idx = [
      lift("upper", iso(2026, 8, 30)),
      lift("legs", iso(2026, 8, 29)),
      lift("push", iso(2026, 8, 15)),
      lift("pull", iso(2026, 8, 13)),
    ];
    const p = T.pickNextDay(idx, at(2026, 8, 31), rules);
    assert.equal(p.day, "legs");
    assert.equal(p.reason, "rotation");
    assert.deepEqual(p.age, { push: 1, pull: 1, legs: 2 });
  });
  test("runs and events never touch the clocks", () => {
    const idx = [
      { id: "e", date: iso(2026, 8, 30), dayType: "event", mode: "event", ql: null },
      run(iso(2026, 8, 30)),
      lift("push", iso(2026, 8, 28)),
      lift("pull", iso(2026, 8, 27)),
      lift("legs", iso(2026, 8, 26)),
    ];
    const p = T.pickNextDay(idx, at(2026, 8, 31), rules);
    assert.equal(p.day, "legs");
    assert.equal(p.age.legs, 5);
  });
  test("calisthenics sessions reset clocks like gym ones", () => {
    const idx = [
      lift("legs", iso(2026, 8, 30), { mode: "calisthenics" }),
      lift("push", iso(2026, 8, 29)),
      lift("pull", iso(2026, 8, 28)),
    ];
    const p = T.pickNextDay(idx, at(2026, 8, 31), rules);
    assert.equal(p.day, "pull"); // pull 3 > push 2 > legs 1
  });
  test("never-trained bucket is infinitely stale and wins", () => {
    const p = T.pickNextDay([lift("push", iso(2026, 8, 30)), lift("pull", iso(2026, 8, 29))], at(2026, 8, 31), rules);
    assert.equal(p.day, "legs");
    assert.equal(p.reason, "stale");
    assert.equal(p.age.legs, Infinity);
  });
  test("two never-trained buckets: legs outranks push on the Infinity tie", () => {
    const p = T.pickNextDay([lift("pull", iso(2026, 8, 30))], at(2026, 8, 31), rules);
    assert.equal(p.day, "legs");
  });
  test("empty history defaults to push", () => {
    const p = T.pickNextDay([], at(2026, 8, 31), rules);
    assert.equal(p.day, "push");
    assert.equal(p.reason, "rotation");
  });
  test("staleDays honors config override", () => {
    const idx = [lift("push", iso(2026, 8, 26)), lift("pull", iso(2026, 8, 27)), lift("legs", iso(2026, 8, 28))];
    // ages: push 5, pull 4, legs 3 — stale at 5, not at 8.
    assert.equal(T.pickNextDay(idx, at(2026, 8, 31), { staleDays: 8 }).reason, "rotation");
    assert.equal(T.pickNextDay(idx, at(2026, 8, 31), { staleDays: 5 }).reason, "stale");
  });
}

section("nextDayReason");
test("stale single bucket names the count", () => {
  assert.equal(T.nextDayReason({ day: "legs", reason: "stale", age: { legs: 11 } }), "Stale — 11 days since legs");
});
test("upper reason names both buckets", () => {
  assert.equal(
    T.nextDayReason({ day: "upper", reason: "stale", age: { push: 9, pull: 10 } }),
    "Push + pull both stale — Upper covers both"
  );
});
test("rotation reason", () => {
  assert.equal(T.nextDayReason({ day: "pull", reason: "rotation", age: {} }), "Next in rotation");
});

/* ================= Task 2: weekStatus ================= */

section("weekStatus");
{
  // Week of Mon 2026-08-31; prior Mondays: Aug 24, Aug 17, Aug 10.
  const idx = [
    lift("push", iso(2026, 8, 31, 8)), // current week (Mon)
    lift("legs", iso(2026, 8, 28)),
    lift("pull", iso(2026, 8, 26)),
    lift("push", iso(2026, 8, 24)), // w-1: 3 lifts
    lift("legs", iso(2026, 8, 20)),
    lift("push", iso(2026, 8, 17)), // w-2: 2 lifts
    lift("pull", iso(2026, 8, 12)),
    lift("push", iso(2026, 8, 11)),
    lift("legs", iso(2026, 8, 10)), // w-3: 3 lifts
    run(iso(2026, 8, 27)),
    { id: "ev", date: iso(2026, 8, 25), dayType: "event", mode: "event", ql: null },
  ];
  test("last4 buckets oldest→current, lifting sessions only", () => {
    const ws = T.weekStatus(idx, at(2026, 8, 31, 20));
    assert.deepEqual(ws.last4, [3, 2, 3, 1]);
    assert.equal(ws.thisWeek, 1);
  });
  test("Sunday belongs to its week, Monday to the next", () => {
    const ws = T.weekStatus([lift("push", at(2026, 8, 30, 23).toISOString())], at(2026, 8, 31, 1));
    assert.deepEqual(ws.last4, [0, 0, 1, 0]);
  });
  test("pace: Monday at 0 lifts is ok, not red", () => {
    assert.equal(T.weekStatus([], at(2026, 8, 31)).state, "ok");
  });
  test("pace: Thursday at 0 is floor", () => {
    assert.equal(T.weekStatus([], at(2026, 9, 3)).state, "floor");
  });
  test("pace: Saturday at 0 is below (3 unreachable)", () => {
    assert.equal(T.weekStatus([], at(2026, 9, 5)).state, "below");
  });
  test("pace: Sunday with 2 is floor (one more today)", () => {
    const two = [lift("push", iso(2026, 8, 31)), lift("pull", iso(2026, 9, 2))];
    assert.equal(T.weekStatus(two, at(2026, 9, 6)).state, "floor");
  });
  test("3 lifts is ok whenever", () => {
    const three = [lift("push", iso(2026, 8, 31)), lift("pull", iso(2026, 9, 1)), lift("legs", iso(2026, 9, 2))];
    assert.equal(T.weekStatus(three, at(2026, 9, 2, 20)).state, "ok");
  });
  test("weeksUnder3: completed weeks count outright; current only when unreachable", () => {
    assert.equal(T.weekStatus(idx, at(2026, 8, 31, 20)).weeksUnder3, 1); // only w-2; Monday can still reach 3
    assert.equal(T.weekStatus(idx, at(2026, 9, 6, 20)).weeksUnder3, 2); // Sunday, 1 lift + 1 day left = unreachable
  });
  test("weekStartOf lands on local Monday midnight", () => {
    const ws = T.weekStartOf(at(2026, 9, 6, 23)); // Sunday
    assert.equal(ws.getDay(), 1);
    assert.equal(ws.getDate(), 31);
    assert.equal(ws.getHours(), 0);
  });
}

/* ================= Task 3: roundToIncrement + break rules ================= */

section("roundToIncrement");
test("nearest multiple of the increment", () => {
  assert.equal(T.roundToIncrement(346.5, 10), 350);
  assert.equal(T.roundToIncrement(63, 5), 65);
  assert.equal(T.roundToIncrement(59.5, 5), 60);
});
test("steps down one increment when it would land on the current weight", () => {
  assert.equal(T.roundToIncrement(48, 5, 50), 45);
  assert.equal(T.roundToIncrement(9, 2.5, 10), 7.5);
});
test("never below one increment", () => {
  assert.equal(T.roundToIncrement(1, 5), 5);
});

section("plateBreakdown");
test("no bar weight: total splits evenly across both sides (machine sleds)", () => {
  assert.equal(T.plateBreakdown(20), "10");
  assert.equal(T.plateBreakdown(385), "4×45 + 10 + 2.5");
});
test("no 35s on hand: a 35lb/side load breaks into 25 + 10, not a single 35", () => {
  assert.equal(T.plateBreakdown(70), "25 + 10");
});
test("bar weight comes off the total before splitting across sides", () => {
  // 65 total on a 45lb barbell = 20lbs of plates = 10/side, one 10 each side.
  assert.equal(T.plateBreakdown(65, 45), "10");
  // 95 total on a 45lb barbell = 50lbs of plates = 25/side.
  assert.equal(T.plateBreakdown(95, 45), "25");
});
test("total at or under the bar's own weight has no plates to add", () => {
  assert.equal(T.plateBreakdown(45, 45), "");
  assert.equal(T.plateBreakdown(20, 45), "");
});
test("zero/negative/missing bar weight falls back to no-bar behavior", () => {
  assert.equal(T.plateBreakdown(65, 0), T.plateBreakdown(65));
  assert.equal(T.plateBreakdown(65, -10), T.plateBreakdown(65));
  assert.equal(T.plateBreakdown(65, undefined), T.plateBreakdown(65));
});

section("computeSuggestion break rules");
{
  const perf = (dateIso, weight, reps) => ({ date: dateIso, sets: reps.map((r) => ({ weight, reps: r })) });
  const now = at(2026, 8, 31);
  const rules = { returnAfterDays: 17, holdAfterDays: 12 };
  const bench = { current: 70, increment: 5, repMin: 8, repMax: 12, warmupRamp: true };
  const stack = { current: 120, increment: 5, repMin: 10, repMax: 12 };

  test("17+ days: return at 85% for the ramped compound", () => {
    const s = T.computeSuggestion(bench, [perf(iso(2026, 8, 11), 70, [12, 12, 12])], { now, rules });
    assert.equal(s.kind, "return");
    assert.equal(s.target, 60); // 70 × 0.85 = 59.5 → 60
    assert.equal(s.label, "Back from break → 60");
  });
  test("17+ days: return at 90% for non-compounds", () => {
    const s = T.computeSuggestion(stack, [perf(iso(2026, 8, 11), 120, [12, 12, 12])], { now, rules });
    assert.equal(s.kind, "return");
    assert.equal(s.target, 110); // 120 × 0.90 = 108 → 110
  });
  test("return outranks a pending deload streak", () => {
    const perfs = [perf(iso(2026, 8, 11), 120, [8, 7, 6]), perf(iso(2026, 8, 8), 120, [8, 7, 7])];
    const s = T.computeSuggestion(stack, perfs, { now, rules });
    assert.equal(s.kind, "return");
  });
  test("12-16 days: earned bump becomes an informational hold", () => {
    const s = T.computeSuggestion(stack, [perf(iso(2026, 8, 18), 120, [12, 12, 12])], { now, rules });
    assert.equal(s.kind, "hold");
    assert.equal(s.stale, true);
    assert.equal(s.label, "Hold — 12+ days");
  });
  test("12-16 days: build and deload pass through untouched", () => {
    const b = T.computeSuggestion(stack, [perf(iso(2026, 8, 18), 120, [12, 9, 8])], { now, rules });
    assert.equal(b.kind, "build");
    const perfs = [perf(iso(2026, 8, 18), 120, [8, 7, 6]), perf(iso(2026, 8, 15), 120, [8, 7, 7])];
    assert.equal(T.computeSuggestion(stack, perfs, { now, rules }).kind, "deload");
  });
  test("under 12 days: bump as normal", () => {
    const s = T.computeSuggestion(stack, [perf(iso(2026, 8, 28), 120, [12, 12, 12])], { now, rules });
    assert.equal(s.kind, "bump");
    assert.equal(s.target, 125);
  });
  test("closed gate blocks a bump but not a build", () => {
    const held = T.computeSuggestion(stack, [perf(iso(2026, 8, 28), 120, [12, 12, 12])], { now, rules, gateOpen: false });
    assert.equal(held.kind, "hold");
    assert.equal(held.label, "Bump held — QL gate");
    const b = T.computeSuggestion(stack, [perf(iso(2026, 8, 28), 120, [12, 9, 8])], { now, rules, gateOpen: false });
    assert.equal(b.kind, "build");
    assert.equal(T.computeSuggestion(stack, [perf(iso(2026, 8, 28), 120, [12, 12, 12])], { now, rules, gateOpen: true }).kind, "bump");
  });
  test("without opts.now the old behavior stands (no break rules)", () => {
    const s = T.computeSuggestion(stack, [perf(iso(2026, 8, 1), 120, [12, 12, 12])]);
    assert.equal(s.kind, "bump");
  });
}

section("hold sessions");
{
  const perf = (dateIso, weight, reps, hold) => ({ date: dateIso, sets: reps.map((r) => ({ weight, reps: r })), hold: !!hold });
  const now = at(2026, 8, 31);
  const rules = { returnAfterDays: 17, holdAfterDays: 12 };
  const bench = { current: 70, increment: 5, repMin: 8, repMax: 12, warmupRamp: true };
  const stack = { current: 120, increment: 5, repMin: 10, repMax: 12 };

  test("findRecentPerfs tags each perf with the session's hold flag", () => {
    const sessions = [
      { id: "s2", date: iso(2026, 8, 28), hold: true, exercises: [{ exerciseId: "bench-db", sets: [{ weight: 60, reps: 10 }] }] },
      { id: "s1", date: iso(2026, 8, 25), exercises: [{ exerciseId: "bench-db", sets: [{ weight: 70, reps: 10 }] }] },
    ];
    const perfs = T.findRecentPerfs(sessions, "bench-db", 4);
    assert.equal(perfs[0].hold, true);
    assert.equal(perfs[1].hold, false);
  });

  test("holdTarget: 85% for ramped compounds, 90% flat, snapped to increment", () => {
    assert.equal(T.holdTarget(bench, {}), 60); // 70 × 0.85 = 59.5 → 60
    assert.equal(T.holdTarget(stack, {}), 110); // 120 × 0.90 = 108 → 110
  });
  test("holdTarget: rules.holdPct overrides the warmupRamp-based default", () => {
    assert.equal(T.holdTarget(bench, { holdPct: 0.8 }), 55); // 70 × 0.8 = 56 → 55
  });
  test("holdTarget: never rounds to a no-op", () => {
    const tiny = { current: 10, increment: 5, warmupRamp: false };
    assert.ok(T.holdTarget(tiny, {}) < 10);
  });

  // A hold day resets the break clock (it's real time under the bar — "days
  // since last exposure" shouldn't treat it as a no-show) but stays invisible
  // to bump/build/deload progression, which reasons only about real perfs.
  // computeSuggestion/coreRungSuggestion/coreRungStreak now take the full,
  // unfiltered perf list and do this split internally.

  test("a hold day today keeps the break clock fresh — no 17+ day return", () => {
    // Last REAL session was 18 days ago (would normally trigger "return"),
    // but a hold day today means the exercise wasn't actually untouched.
    const perfs = [
      perf(iso(2026, 8, 31), 100, [10, 10, 10], true), // hold day: today
      perf(iso(2026, 8, 13), 120, [12, 12, 12]), // real, 18 days ago
    ];
    const s = T.computeSuggestion(stack, perfs, { now, rules });
    assert.notEqual(s.kind, "return");
    assert.equal(s.kind, "bump"); // real perf still reads as an earned bump
    assert.equal(s.target, 125);
  });

  test("a hold day today keeps the clock under the holdAfterDays threshold too", () => {
    // Last real session was 13 days ago — 12-16 day band would normally
    // downgrade an earned bump to a stale "Hold — 12+ days". A hold day
    // today means the clock reads 0, not 13, so the bump stands.
    const perfs = [
      perf(iso(2026, 8, 31), 100, [10, 10, 10], true),
      perf(iso(2026, 8, 18), 120, [12, 12, 12]), // real, 13 days ago
    ];
    const s = T.computeSuggestion(stack, perfs, { now, rules });
    assert.equal(s.kind, "bump");
  });

  test("no hold day: an 18-day-old real perf still returns as before (unchanged)", () => {
    const s = T.computeSuggestion(stack, [perf(iso(2026, 8, 13), 120, [12, 12, 12])], { now, rules });
    assert.equal(s.kind, "return");
  });

  test("a hold day never feeds the deload streak, even as a floor failure at the current weight", () => {
    const holdFail = perf(iso(2026, 8, 30), 120, [8, 7, 6], true); // 2 sets under floor, but it's a hold day
    const realFail = perf(iso(2026, 8, 27), 120, [8, 7, 7]); // 1 real floor failure
    // Hold day present: only 1 real floor failure at this weight -> streak of 1, not deload.
    const withHold = T.computeSuggestion(stack, [holdFail, realFail], { now, rules });
    assert.notEqual(withHold.kind, "deload");
    // Same shape, but the newer failure is real too -> streak of 2 -> deload.
    const bothReal = T.computeSuggestion(stack, [{ ...holdFail, hold: false }, realFail], { now, rules });
    assert.equal(bothReal.kind, "deload");
  });

  test("core-ladder graduation streak also skips hold days — a light hold day can't break it", () => {
    const rung = { current: 5, increment: 5, repMin: 8, repMax: 15, sets: 3, progressesTo: "next-rung" };
    const perfs = [
      perf(iso(2026, 8, 30), 3, [10, 10, 10], true), // hold day, under ceiling — would break the streak if counted
      perf(iso(2026, 8, 27), 5, [15, 15, 15]),
      perf(iso(2026, 8, 24), 5, [15, 15, 15]),
    ];
    // coreRungStreak filters holds internally: the two real clean sessions are
    // adjacent once the hold day is skipped, so the streak is 2, not 0.
    assert.equal(T.coreRungStreak(rung, perfs), 2);
    const s = T.coreRungSuggestion(rung, perfs, { now, rules });
    assert.equal(s.kind, "rung");
  });
}

/* ================= Task 4: QL streak, gates, prompts, slots ================= */

section("qlStreak + gates");
{
  const now = at(2026, 8, 31, 12);
  const qle = (dateIso, ql, extra = {}) => ({ id: "q" + dateIso + (extra.dayType || ""), date: dateIso, dayType: "legs", mode: "gym", ql, ...extra });
  const pass = (y, m, d) => qle(iso(y, m, d), "same-or-better");

  test("streak counts consecutive passes newest-back", () => {
    const idx = [pass(2026, 8, 28), pass(2026, 8, 25), pass(2026, 8, 22), qle(iso(2026, 8, 19), "worse"), pass(2026, 8, 16)];
    assert.equal(T.qlStreak(idx, now), 3);
  });
  test("dismissed and pending (null) break the streak — not a pass", () => {
    assert.equal(T.qlStreak([qle(iso(2026, 8, 28), "dismissed"), pass(2026, 8, 25)], now), 0);
    assert.equal(T.qlStreak([qle(iso(2026, 8, 28), null), pass(2026, 8, 25)], now), 0);
  });
  test("entries under 12h old are invisible to streak and gates", () => {
    const fresh = qle(at(2026, 8, 31, 6).toISOString(), null); // 6h old
    const idx = [fresh, pass(2026, 8, 28), pass(2026, 8, 25)];
    assert.equal(T.qlStreak(idx, now), 2);
    assert.equal(T.gateOpenFor({ gated: true }, idx, now), true);
  });
  test("runs and events carry ql like any other entry", () => {
    const idx = [qle(iso(2026, 8, 29), "same-or-better", { dayType: "run", mode: "run" }), pass(2026, 8, 26)];
    assert.equal(T.qlStreak(idx, now), 2);
  });
  test("lastPass gate: open only on a passing most-recent check", () => {
    const goblet = { gated: true };
    assert.equal(T.gateOpenFor(goblet, [pass(2026, 8, 28)], now), true);
    assert.equal(T.gateOpenFor(goblet, [qle(iso(2026, 8, 28), "worse"), pass(2026, 8, 25)], now), false);
    assert.equal(T.gateOpenFor(goblet, [qle(iso(2026, 8, 28), "dismissed"), pass(2026, 8, 25)], now), false);
    assert.equal(T.gateOpenFor(goblet, [], now), false); // no history = closed
  });
  test("streak gates: bb-row at 3, rdl at 6", () => {
    const three = [pass(2026, 8, 28), pass(2026, 8, 25), pass(2026, 8, 22)];
    assert.equal(T.gateOpenFor({ gated: true, gateStreak: 3 }, three, now), true);
    assert.equal(T.gateOpenFor({ gated: true, gateStreak: 6 }, three, now), false);
  });
  test("non-gated exercises are always open", () => {
    assert.equal(T.gateOpenFor({ id: "bench-db" }, [], now), true);
  });
  test("gateReason strings", () => {
    assert.equal(T.gateReason({ gated: true, gateStreak: 6 }, [pass(2026, 8, 28), pass(2026, 8, 25)], now), "streak 2/6");
    assert.equal(T.gateReason({ gated: true }, [qle(iso(2026, 8, 28), "worse")], now), "last QL check worse");
    assert.equal(T.gateReason({ gated: true }, [qle(iso(2026, 8, 28), "dismissed")], now), "last QL check skipped");
    assert.equal(T.gateReason({ gated: true }, [], now), "no QL check yet");
  });
}

section("qlPromptPick + qlPromptText");
{
  const now = at(2026, 8, 31, 12);
  const entry = (dateIso, ql, extra = {}) => ({ id: "p" + dateIso + (extra.dayType || ""), date: dateIso, dayType: "legs", mode: "gym", ql, ...extra });

  test("newest pending in 12-120h prompts; older pendings dismissed", () => {
    const idx = [entry(iso(2026, 8, 30), null), entry(iso(2026, 8, 27), null), entry(iso(2026, 8, 25), null)];
    const p = T.qlPromptPick(idx, now);
    assert.equal(p.prompt.id, idx[0].id);
    assert.deepEqual(p.dismissIds, [idx[1].id, idx[2].id]);
  });
  test("too fresh (<12h): no prompt yet, but older pendings still dismissed", () => {
    const idx = [entry(at(2026, 8, 31, 6).toISOString(), null), entry(iso(2026, 8, 27), null)];
    const p = T.qlPromptPick(idx, now);
    assert.equal(p.prompt, null);
    assert.deepEqual(p.dismissIds, [idx[1].id]);
  });
  test("expired (>120h): no prompt", () => {
    const p = T.qlPromptPick([entry(iso(2026, 8, 20), null)], now);
    assert.equal(p.prompt, null);
    assert.deepEqual(p.dismissIds, []);
  });
  test("nothing pending: nothing to do", () => {
    const p = T.qlPromptPick([entry(iso(2026, 8, 30), "same-or-better")], now);
    assert.equal(p.prompt, null);
  });
  test("prompt copy names the session type", () => {
    assert.match(T.qlPromptText({ dayType: "run", date: iso(2026, 8, 29) }), /^After your run .*how's the right QL today\?$/);
    assert.match(T.qlPromptText({ dayType: "event", headline: "Golf", date: iso(2026, 8, 29) }), /^After golf .*QL today\?$/);
    assert.match(T.qlPromptText({ dayType: "legs", date: iso(2026, 8, 29) }), /^Legs day .*QL today\?$/);
    assert.match(T.qlPromptText({ dayType: "pull", date: iso(2026, 8, 29) }), /^Pull day /);
  });
}

section("applyGateSlots");
{
  const now = at(2026, 8, 31, 12);
  const pass = (y, m, d) => ({ id: "s" + d, date: iso(y, m, d), dayType: "legs", mode: "gym", ql: "same-or-better" });
  const failIdx = [{ id: "w", date: iso(2026, 8, 28), dayType: "legs", mode: "gym", ql: "worse" }];
  const draftRow = (id, extra = {}) => ({ exerciseId: id, name: id, sets: [], skipped: false, gateHeld: false, ...extra });
  const goblet = (extra = {}) => draftRow("goblet", { gated: true, replaces: "legpress", gateAccepted: true, ...extra });

  test("open + accepted: proper lift active, fallback swapped out", () => {
    const exs = T.applyGateSlots([goblet(), draftRow("legpress")], [pass(2026, 8, 28)], now);
    assert.equal(exs[0].skipped, false);
    assert.equal(exs[1].skipped, true);
    assert.equal(exs[1].gateHeld, true);
    assert.match(exs[1].gateReason, /swapped out for goblet/);
  });
  test("closed gate: proper lift held with reason, fallback active", () => {
    const exs = T.applyGateSlots([goblet(), draftRow("legpress")], failIdx, now);
    assert.equal(exs[0].skipped, true);
    assert.equal(exs[0].gateHeld, true);
    assert.equal(exs[0].gateReason, "last QL check worse");
    assert.equal(exs[1].skipped, false);
  });
  test("open + not yet accepted: offer state, fallback stays active", () => {
    const exs = T.applyGateSlots([goblet({ gateAccepted: false }), draftRow("legpress")], [pass(2026, 8, 28)], now);
    assert.equal(exs[0].skipped, true);
    assert.equal(exs[0].gateOpen, true);
    assert.equal(exs[1].skipped, false);
  });
  test("rows with logged sets are never touched (reopen)", () => {
    const exs = T.applyGateSlots(
      [goblet({ sets: [{ weight: 50, reps: 10 }] }), draftRow("legpress", { sets: [{ weight: 385, reps: 10 }] })],
      failIdx,
      now
    );
    assert.equal(exs[0].skipped, false);
    assert.equal(exs[1].skipped, false);
  });
  test("streak-gated slot: rdl held at 2/6 while goblet-style gate would pass", () => {
    const idx = [pass(2026, 8, 28), pass(2026, 8, 25)];
    const rows = [
      draftRow("rdl", { gated: true, gateStreak: 6, replaces: "backext-45", gateAccepted: true }),
      draftRow("backext-45"),
    ];
    const exs = T.applyGateSlots(rows, idx, now);
    assert.equal(exs[0].skipped, true);
    assert.equal(exs[0].gateReason, "streak 2/6");
    assert.equal(exs[1].skipped, false);
  });
}

section("SEED_CONFIG gated slots");
test("rdl and goblet sit ahead of their fallbacks in legs", () => {
  const ids = T.SEED_CONFIG.days.legs.map((e) => e.id);
  assert.ok(ids.indexOf("rdl") >= 0 && ids.indexOf("rdl") < ids.indexOf("backext-45"));
  assert.ok(ids.indexOf("goblet") >= 0 && ids.indexOf("goblet") < ids.indexOf("legpress"));
});
test("pull slot swapped: bb-row + bilateral row in, single-arm row out", () => {
  const ids = T.SEED_CONFIG.days.pull.map((e) => e.id);
  assert.equal(ids[0], "bb-row");
  assert.equal(ids[1], "row-cs-bilat");
  assert.ok(!ids.includes("row-csdb"));
});
test("gate fields: goblet lastPass, bb-row streak 3, rdl streak 6", () => {
  const byId = (id) => T.SEED_CONFIG.days.legs.concat(T.SEED_CONFIG.days.pull).find((e) => e.id === id);
  assert.equal(byId("goblet").gated, true);
  assert.equal(byId("goblet").gateStreak, undefined);
  assert.equal(byId("goblet").replaces, "legpress");
  assert.equal(byId("bb-row").gateStreak, 3);
  assert.equal(byId("bb-row").replaces, "row-cs-bilat");
  assert.equal(byId("rdl").gateStreak, 6);
  assert.equal(byId("rdl").replaces, "backext-45");
  assert.equal(byId("rdl").current, 95);
  assert.equal(byId("bb-row").current, 65);
  assert.equal(byId("row-cs-bilat").current, 55);
});

/* ================= Task 5: Upper template + cross-day history ================= */

section("upperTemplate + recentEntriesFor");
{
  test("gym upper: first 3 push + first 3 pull slots (gated pair = one slot)", () => {
    const t = T.upperTemplate(T.SEED_CONFIG, "gym");
    assert.deepEqual(
      t.map((e) => e.id),
      ["bench-db", "ohp-db", "incline-db", "bb-row", "row-cs-bilat", "pulldown", "shrug-db"]
    );
  });
  test("upper after gating: active slots total 18 sets", () => {
    const rows = T.upperTemplate(T.SEED_CONFIG, "gym").map((e) => ({
      exerciseId: e.id, name: e.name, targetSets: e.sets, sets: [], skipped: false, gateHeld: false,
      gated: !!e.gated, gateStreak: e.gateStreak || 0, replaces: e.replaces || null, gateAccepted: true,
    }));
    T.applyGateSlots(rows, [], at(2026, 8, 31)); // no QL history: bb-row's gate is closed
    const active = rows.filter((r) => !r.skipped);
    assert.equal(active.reduce((n, r) => n + r.targetSets, 0), 18);
    assert.ok(active.some((r) => r.exerciseId === "row-cs-bilat"));
    assert.ok(!active.some((r) => r.exerciseId === "bb-row"));
  });
  test("calisthenics upper: first 3 + first 3", () => {
    const t = T.upperTemplate(T.SEED_CONFIG, "calisthenics");
    assert.deepEqual(
      t.map((e) => e.id),
      ["cal-pushup", "cal-pike", "cal-diamond", "cal-pullup", "cal-scap", "cal-chinup"]
    );
  });
  test("recentEntriesFor: exerciseIds match any dayType; legacy falls back to home day", () => {
    const idx = [
      { id: "u1", date: iso(2026, 8, 30), dayType: "upper", mode: "gym", exerciseIds: ["bench-db", "pulldown"] },
      { id: "p1", date: iso(2026, 8, 28), dayType: "push", mode: "gym", exerciseIds: ["bench-db", "ohp-db"] },
      { id: "legacy", date: iso(2026, 8, 26), dayType: "push", mode: "gym" },
      { id: "leg1", date: iso(2026, 8, 25), dayType: "legs", mode: "gym" },
      { id: "r1", date: iso(2026, 8, 24), dayType: "run", mode: "run" },
    ];
    assert.deepEqual(T.recentEntriesFor(idx, "bench-db", "push", "gym").map((e) => e.id), ["u1", "p1", "legacy"]);
    assert.deepEqual(T.recentEntriesFor(idx, "pulldown", "pull", "gym").map((e) => e.id), ["u1"]);
  });
  test("recentEntriesFor caps at 6 per exercise", () => {
    const idx = Array.from({ length: 10 }, (_, i) => ({
      id: "e" + i, date: iso(2026, 8, 30 - i), dayType: "push", mode: "gym", exerciseIds: ["bench-db"],
    }));
    assert.equal(T.recentEntriesFor(idx, "bench-db", "push", "gym").length, 6);
  });
  test("homeDayOf finds the source list", () => {
    assert.equal(T.homeDayOf(T.SEED_CONFIG, "gym", "bb-row"), "pull");
    assert.equal(T.homeDayOf(T.SEED_CONFIG, "gym", "goblet"), "legs");
    assert.equal(T.homeDayOf(T.SEED_CONFIG, "gym", "not-a-lift"), null);
  });
}

/* ================= Task 6: weight stall detector ================= */

section("weightTrend + weightStall");
{
  const now = at(2026, 8, 31, 9); // Monday
  // One weigh-in per day for `days` days ending `end`; f(k) = weight k days before end.
  const series = (f, days = 21, end = now, keep = () => true) => {
    const out = [];
    for (let k = 0; k < days; k += 1) {
      const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - k, 8);
      if (keep(d)) out.push({ id: `w-${k}`, date: d.toISOString(), weight: f(k, d) });
    }
    return out;
  };
  const losing = (lbPerDay) => (k) => 200 + lbPerDay * k; // heavier k days ago = losing

  test("clean linear loss of 0.1 lb/day reads -0.7 lb/wk", () => {
    const t = T.weightTrend(series(losing(0.1)), now);
    assert.equal(t.perWeek, -0.7);
    assert.equal(t.n, 21);
  });
  test("a Mon-Wed post-refeed bump doesn't tilt the trend, whatever weekday the window ends on", () => {
    const bumped = (k, d) => losing(0.1)(k) + ([1, 2, 3].includes(d.getDay()) ? 1.5 : 0);
    for (let off = 0; off < 7; off += 1) {
      const end = new Date(2026, 7, 31 - off, 9);
      assert.equal(T.weightTrend(series(bumped, 21, end), end).perWeek, -0.7, `ending ${end.toDateString()}`);
    }
  });
  test("skipped days (every weekend + a stray Thursday) leave the slope alone", () => {
    const keep = (d) => d.getDay() !== 0 && d.getDay() !== 6 && !(d.getDate() === 27);
    const t = T.weightTrend(series(losing(0.1), 21, now, keep), now);
    assert.equal(t.perWeek, -0.7);
    assert.ok(t.n < 21);
  });
  test("too little data -> null: 5 weigh-ins, or only one week of dailies", () => {
    assert.equal(T.weightTrend(series(losing(0.1), 5), now), null);
    assert.equal(T.weightTrend(series(losing(0.1), 7), now), null);
    assert.notEqual(T.weightTrend(series(losing(0.1), 14), now), null); // two full weeks is enough
  });
  test("weigh-ins older than 21 days are ignored", () => {
    const data = [...series(() => 200), { id: "old", date: iso(2026, 7, 1, 8), weight: 230 }];
    assert.equal(T.weightTrend(data, now).perWeek, 0);
  });

  test("flat weight for four weeks = stalled", () => {
    const st = T.weightStall(series(() => 200, 28), now);
    assert.deepEqual(st.trends, [0, 0]);
    assert.equal(st.stalled, true);
  });
  test("gaining also reads as stalled (trend > -0.3)", () => {
    const st = T.weightStall(series(losing(-0.05), 28), now);
    assert.equal(st.latest, 0.35);
    assert.equal(st.stalled, true);
  });
  test("steady loss is not a stall", () => {
    const st = T.weightStall(series(losing(0.5 / 7), 28), now);
    assert.equal(st.latest, -0.5);
    assert.equal(st.stalled, false);
  });
  test("-0.3 lb/wk exactly breaks the stall chain; -0.28 does not", () => {
    assert.equal(T.weightStall(series(losing(0.3 / 7), 28), now).stalled, false);
    assert.equal(T.weightStall(series(losing(0.28 / 7), 28), now).stalled, true);
  });
  test("a check without enough data breaks the chain (no phantom stalls)", () => {
    // Only the last 20 days logged: today's check has enough, the one 7 days
    // back sees 13 days — under the two-full-weeks floor.
    const st = T.weightStall(series(() => 200, 20), now);
    assert.equal(st.latest, 0);
    assert.equal(st.trends[1], null);
    assert.equal(st.stalled, false);
  });
}

section("runWarmupSnapshot");
{
  const m = T.SEED_CONFIG.mobility;
  test("live run: five entries in the lift-session warmup shape, done flags from the checklist", () => {
    const snap = T.runWarmupSnapshot(m, { "wu-r-calf": true, "wu-r-strides": true });
    assert.equal(snap.length, 5);
    assert.deepEqual(snap[0], { id: "wu-r-calf", name: "Curb Calf Raises", done: true });
    assert.deepEqual(snap.map((w) => w.done), [true, false, false, false, true]);
    assert.ok(snap.every((w) => typeof w.name === "string" && !("dose" in w)));
  });
  test("no checklist state, or a config without a run list -> null, not an all-false list", () => {
    assert.equal(T.runWarmupSnapshot(m, undefined), null);
    assert.equal(T.runWarmupSnapshot({ v: 7, general: [] }, {}), null);
    assert.equal(T.runWarmupSnapshot(null, {}), null);
  });
  test("nothing checked but the checklist was shown -> five unticked rows (0/5 in history)", () => {
    assert.deepEqual(T.runWarmupSnapshot(m, {}).map((w) => w.done), [false, false, false, false, false]);
  });
}

/* ================= Task 7: scheduled deload week ================= */

section("deloadDue + inDeloadWeek");
{
  const now = at(2026, 8, 31, 9); // Monday 31 Aug
  // Build n lifts inside the week starting on the given Monday.
  const week = (y, m, d, n) =>
    Array.from({ length: n }, (_, i) => lift(["push", "pull", "legs"][i % 3], iso(y, m, d + i * 2)));
  // Six full training weeks: Mondays Jul 20 .. Aug 24.
  const sixWeeks = [
    ...week(2026, 8, 24, 3), ...week(2026, 8, 17, 3), ...week(2026, 8, 10, 3),
    ...week(2026, 8, 3, 3), ...week(2026, 7, 27, 3), ...week(2026, 7, 20, 3),
  ];

  test("six consecutive >=2-lift weeks: due", () => {
    const dl = T.deloadDue(sixWeeks, { deloadEveryWeeks: 6 }, now);
    assert.equal(dl.weeks, 6);
    assert.equal(dl.due, true);
    assert.equal(dl.active, false);
  });
  test("an under-floor week resets the counter (stop-start never stacks)", () => {
    const idx = [...week(2026, 8, 24, 3), ...week(2026, 8, 17, 2), ...week(2026, 8, 10, 1), ...week(2026, 8, 3, 3)];
    const dl = T.deloadDue(idx, { deloadEveryWeeks: 6 }, now);
    assert.equal(dl.weeks, 2);
    assert.equal(dl.due, false);
  });
  test("a completed deload week resets the counter even if it had lifts", () => {
    const dl = T.deloadDue(sixWeeks, { deloadEveryWeeks: 6, deloadWeekOf: "2026-08-10" }, now);
    assert.equal(dl.weeks, 2); // Aug 24 + Aug 17 only
    assert.equal(dl.due, false);
  });
  test("the in-progress week joins once it has >=2 lifts", () => {
    const idx = [...week(2026, 8, 31, 2), ...week(2026, 8, 24, 3)];
    assert.equal(T.deloadDue(idx, { deloadEveryWeeks: 6 }, now).weeks, 2);
    const one = [...week(2026, 8, 31, 1), ...week(2026, 8, 24, 3)];
    assert.equal(T.deloadDue(one, { deloadEveryWeeks: 6 }, now).weeks, 1);
  });
  test("active deload week: never due, flagged active", () => {
    const dl = T.deloadDue(sixWeeks, { deloadEveryWeeks: 6, deloadWeekOf: "2026-08-31" }, now);
    assert.equal(dl.active, true);
    assert.equal(dl.due, false);
  });
  test("deloadEveryWeeks override honored", () => {
    const idx = [...week(2026, 8, 24, 3), ...week(2026, 8, 17, 3), ...week(2026, 8, 10, 3), ...week(2026, 8, 3, 3)];
    assert.equal(T.deloadDue(idx, { deloadEveryWeeks: 4 }, now).due, true);
    assert.equal(T.deloadDue(idx, { deloadEveryWeeks: 6 }, now).due, false);
  });
  test("runs and events never feed the counter", () => {
    const idx = [
      run(iso(2026, 8, 25)), run(iso(2026, 8, 27)),
      { id: "ev", date: iso(2026, 8, 26), dayType: "event", mode: "event", ql: null },
    ];
    assert.equal(T.deloadDue(idx, { deloadEveryWeeks: 6 }, now).weeks, 0);
  });
  test("inDeloadWeek matches only the stamped week", () => {
    const rules = { deloadWeekOf: "2026-08-31" };
    assert.equal(T.inDeloadWeek(rules, at(2026, 8, 31, 8)), true);
    assert.equal(T.inDeloadWeek(rules, at(2026, 9, 6, 23)), true); // Sunday of the same week
    assert.equal(T.inDeloadWeek(rules, at(2026, 9, 7, 1)), false); // next Monday: expired
    assert.equal(T.inDeloadWeek({}, at(2026, 8, 31)), false);
  });
  test("deload pending weight math: 90% snapped, never a no-op", () => {
    assert.equal(T.roundToIncrement(385 * 0.9, 10, 385), 350);
    assert.equal(T.roundToIncrement(50 * 0.9, 5, 50), 45);
    assert.equal(T.roundToIncrement(17.5 * 0.9, 2.5, 17.5), 15);
  });
}

/* ================= core ladder ================= */

section("core ladder");
{
  const perfAt = (dateIso, reps, weight = 0) => ({ date: dateIso, sets: reps.map((r) => ({ weight, reps: r })) });
  const bent = T.SEED_CONFIG.core[0];

  test("seed ladder chains bent -> straight -> weighted; checkbox core retired (v5)", () => {
    assert.deepEqual(T.SEED_CONFIG.core.filter((e) => !e.day).map((e) => e.id), ["cchair-bent", "cchair-straight", "cchair-weighted"]);
    assert.equal(T.SEED_CONFIG.core[0].progressesTo, "cchair-straight");
    assert.equal(T.SEED_CONFIG.core[1].progressesTo, "cchair-weighted");
    assert.equal(T.SEED_CONFIG.core[2].progressesTo, undefined);
    assert.ok(T.SEED_CONFIG.mobility.v >= 5);
    assert.deepEqual(T.SEED_CONFIG.mobility.core, { push: [], pull: [], legs: [] });
  });
  test("mobility v10: pre-run list (v8) + sport-only lateral prep; lift lists untouched apart from jump rope", () => {
    const m = T.SEED_CONFIG.mobility;
    assert.equal(m.v, 10);
    assert.deepEqual(m.run.map((it) => it.id), ["wu-r-calf", "wu-r-kickback", "wu-r-abduction", "wu-r-swings", "wu-r-strides", "wu-r-lateral"]);
    assert.ok(m.run.every((it) => !it.gymOnly));
    const ids = (list) => list.map((it) => it.id);
    assert.deepEqual(ids(m.general), ["dr-9090", "dr-psoas", "dr-clam", "dr-fig4", "dr-hamstring", "dr-twist", "dr-butterfly"]);
    assert.deepEqual(ids(m.push), ["wu-p-breath", "wu-p-pec", "wu-p-tspine", "wu-p-needle", "wu-p-extrot", "wu-p-pushup"]);
    assert.deepEqual(ids(m.pull), ["wu-l-breath", "wu-l-lats", "wu-l-deadbug", "wu-l-slbridge", "wu-l-sideplank", "wu-l-bandwalk", "wu-l-quadrot", "wu-l-scapdown", "wu-l-sapd"]);
    assert.deepEqual(ids(m.legs), ["wu-g-breath", "wu-g-tfl", "wu-g-slbridge", "wu-g-sideplank", "wu-g-jumprope", "wu-g-bandwalk"]);
    const all = new Set([...m.general, ...m.push, ...m.pull, ...m.legs].map((it) => it.id));
    for (const gone of ["dr-rock", "wu-p-hipflexor", "wu-l-hipflexor", "wu-l-qlrelease", "wu-g-hipflexor", "wu-g-qlrelease", "wu-g-glutefig4",
      "wu-p-facepull", "wu-p-scappush", "wu-l-facepull", "wu-l-tspine"]) {
      assert.ok(!all.has(gone), gone);
    }
    const dose = (id) => [...m.general, ...m.legs].find((it) => it.id === id).dose;
    assert.equal(dose("dr-twist"), "30s/side");
    assert.equal(dose("dr-butterfly"), "30s");
    assert.equal(dose("wu-g-tfl"), "60s");
  });
  test("activeCoreRung: first non-graduated entry", () => {
    assert.equal(T.activeCoreRung(T.SEED_CONFIG.core).id, "cchair-bent");
    const later = T.SEED_CONFIG.core.map((e, i) => (i === 0 ? { ...e, graduated: true } : e));
    assert.equal(T.activeCoreRung(later).id, "cchair-straight");
    assert.equal(T.activeCoreRung([]), null);
  });
  test("coreRungStreak counts consecutive all-sets-at-ceiling sessions", () => {
    const perfs = [
      perfAt(iso(2026, 8, 30), [15, 15, 15]),
      perfAt(iso(2026, 8, 28), [15, 16, 15]),
      perfAt(iso(2026, 8, 26), [15, 14, 12]),
    ];
    assert.equal(T.coreRungStreak(bent, perfs), 2);
    assert.equal(T.coreRungStreak(bent, [perfAt(iso(2026, 8, 30), [15, 12, 10])]), 0);
  });
  test("cleared at 2 clean sessions -> actionable rung offer", () => {
    const perfs = [perfAt(iso(2026, 8, 30), [15, 15, 15]), perfAt(iso(2026, 8, 28), [15, 15, 15])];
    assert.equal(T.coreRungSuggestion(bent, perfs).kind, "rung");
  });
  test("one clean session -> 1-of-2 note, never a bump", () => {
    const one = [perfAt(iso(2026, 8, 30), [15, 15, 15]), perfAt(iso(2026, 8, 28), [15, 12, 10])];
    const s = T.coreRungSuggestion(bent, one);
    assert.equal(s.kind, "hold");
    assert.match(s.label, /1 of 2/);
  });
  test("an engine bump on a ladder rung becomes the bar reminder", () => {
    const s = T.coreRungSuggestion(bent, [perfAt(iso(2026, 8, 30), [15, 12, 10])]);
    assert.equal(s.kind, "hold");
    assert.match(s.label, /Rung clears at 3×15/);
  });
  test("build passes through on ladder exercises", () => {
    assert.equal(T.coreRungSuggestion(bent, [perfAt(iso(2026, 8, 30), [15, 7, 6])]).kind, "build");
  });
  test("final rung has no progressesTo and bumps normally (+5)", () => {
    const weighted = T.SEED_CONFIG.core[2];
    const s = T.coreRungSuggestion(weighted, [perfAt(iso(2026, 8, 30), [12, 12, 12], 5)]);
    assert.equal(s.kind, "bump");
    assert.equal(s.target, 10);
  });
}

section("Apple Health payloads");
{
  const at = (h, m) => new Date(2026, 9, 3, h, m).toISOString(); // local time, any TZ
  const lift = (id, start, end, extra = {}) => ({
    id, date: start, endDate: end, dayType: "push", mode: "gym",
    exercises: [{ sets: [{ reps: 5, weight: 100 }] }], ...extra,
  });
  test("healthEntry: plain-space local startDate, real duration, calories", () => {
    const e = T.healthEntry(lift("a", at(12, 5), at(13, 0)), { now: new Date(at(15, 5)) });
    // no weigh-ins -> 80 kg fallback: 2.5 net MET x 80 kg x 55/60 h = 183.3
    assert.deepEqual(e, { startDate: "10/3/2026 12:05 PM", minutesAgo: 180, minutes: 55, calories: 183 });
  });
  test("healthEntry: midnight hour reads 12 AM; missing end defaults to 45 min", () => {
    const e = T.healthEntry({ date: at(0, 30), exercises: [] });
    assert.equal(e.startDate, "10/3/2026 12:30 AM");
    assert.equal(e.minutes, 45);
  });
  test("bodyKgAt: straight line between weigh-ins, flat outside them; 80 kg when none", () => {
    const d = (m, day) => new Date(2026, m, day, 8, 0).toISOString();
    const weights = [{ id: "w2", date: d(5, 21), weight: 200 }, { id: "w1", date: d(5, 1), weight: 180 }];
    const lb = (iso) => T.bodyKgAt(weights, iso) / 0.45359237;
    assert.ok(Math.abs(lb(d(5, 11)) - 190) < 0.01); // halfway
    assert.ok(Math.abs(lb(d(5, 6)) - 185) < 0.01);
    assert.ok(Math.abs(lb(d(4, 1)) - 180) < 0.01); // before the first
    assert.ok(Math.abs(lb(d(8, 1)) - 200) < 0.01); // after the last
    assert.equal(T.bodyKgAt([], d(5, 1)), 80);
  });
  test("withStartWeight: anchors the earliest workout until a weigh-in covers it", () => {
    const d = (m, day) => new Date(2026, m, day, 8, 0).toISOString();
    const index = [{ id: "b", date: d(5, 21), mode: "gym" }, { id: "a", date: d(5, 1), mode: "gym" }, { id: "e", date: d(3, 1), mode: "event" }];
    const weights = [{ id: "w", date: d(5, 21), weight: 205 }];
    const out = T.withStartWeight(weights, index, 215);
    assert.equal(out.length, 2);
    assert.ok(Math.abs(T.bodyKgAt(out, d(5, 1)) / 0.45359237 - 215) < 0.01);
    assert.ok(Math.abs(T.bodyKgAt(out, d(5, 11)) / 0.45359237 - 210) < 0.01);
    // off when unset, when there are no workouts, or when a weigh-in is already that old
    assert.equal(T.withStartWeight(weights, index, 0), weights);
    assert.deepEqual(T.withStartWeight(weights, [], 215), weights);
    const early = [{ id: "w0", date: d(4, 1), weight: 220 }];
    assert.equal(T.withStartWeight(early, index, 215), early);
  });
  test("healthEntry calories: body weight x duration, warm-up at the lower rate", () => {
    const weights = [{ id: "w", date: at(8, 0), weight: 176.37 }]; // 80.0 kg
    // 77 min all lifting: 2.5 x 80 x 77/60 = 256.7
    assert.equal(T.healthEntry(lift("a", at(12, 22), at(13, 39)), { weights }).calories, 257);
    // 12 min warm-up + 65 lifting: 80 x (2.5x65 + 1.3x12)/60 = 237.5 (kg is 79.9999 -> 237)
    const split = T.healthEntry(lift("b", at(12, 22), at(13, 39), { liftStart: at(12, 34) }), { weights });
    assert.equal(split.calories, 237);
    assert.equal(split.minutes, 77); // logged length is still the whole session
    // a liftStart outside the session is ignored / clamped, never negative
    assert.equal(T.healthEntry(lift("c", at(12, 22), at(13, 39), { liftStart: at(11, 0) }), { weights }).calories, 257);
  });
  test("imported sessions: placeholder 75 min replaced by sets x measured pace", () => {
    const sets = (n) => [{ sets: Array.from({ length: n }, () => ({ reps: 8, weight: 50 })) }];
    const imp = (id, n, extra = {}) => ({
      id, date: "2026-01-21T17:00:00.000Z", endDate: "2026-01-21T18:15:00.000Z",
      dayType: "legs", mode: "gym", exercises: sets(n), ...extra,
    });
    const timed = (id, min, n) => ({
      id, date: "2026-09-01T16:03:36.215Z", endDate: new Date(Date.parse("2026-09-01T16:03:36.215Z") + min * 60000).toISOString(),
      dayType: "push", mode: "gym", exercises: sets(n),
    });
    assert.equal(T.hasPlaceholderDuration(imp("a", 6)), true); // by shape, no tag
    assert.equal(T.hasPlaceholderDuration(timed("t", 75, 18)), false); // real 75 min, ms-level stamps
    assert.equal(T.hasPlaceholderDuration({ ...timed("t", 40, 9), imported: "x" }), true);
    // paces 4, 5, 6 min/set (+ a 300-min outlier and the imports, both ignored) -> median 5
    const all = [timed("t1", 72, 18), timed("t2", 90, 18), timed("t3", 108, 18), timed("t4", 300, 18), imp("i1", 6), imp("i2", 18)];
    assert.equal(T.minutesPerSet(all), 5);
    assert.equal(T.minutesPerSet(all.slice(0, 2)), 4.3); // too few timed sessions -> default
    const weights = [{ id: "w", date: "2026-01-21T12:00:00.000Z", weight: 176.37 }]; // 80 kg
    const e = T.healthEntry(imp("i1", 6), { weights, minPerSet: 5 });
    assert.equal(e.minutes, 30);
    assert.equal(e.calories, 100); // 2.5 x 80 x 0.5 h
    const { payload } = T.buildHealthBackfill(all, weights);
    const mins = JSON.parse(payload).workouts.map((w) => w.minutes);
    assert.deepEqual(mins, [30, 90, 72, 90, 108, 240]); // imports first (Jan), then timed; 300 capped
  });
  test("buildHealthBackfill: lifts only, oldest first, empty sessions dropped", () => {
    const { count, payload } = T.buildHealthBackfill([
      lift("late", at(18, 0), at(19, 0)),
      lift("early", at(7, 0), at(7, 40)),
      lift("run", at(8, 0), at(8, 30), { mode: "run", run: { miles: 3 } }),
      lift("event", at(9, 0), at(9, 0), { mode: "event" }),
      lift("empty", at(10, 0), at(10, 5), { exercises: [{ sets: [] }] }),
      null,
    ]);
    const { workouts } = JSON.parse(payload);
    assert.equal(count, 2);
    assert.deepEqual(workouts.map((w) => w.startDate), ["10/3/2026 7:00 AM", "10/3/2026 6:00 PM"]);
    assert.equal(workouts[0].minutes, 40);
  });
}

/* ================= legs swap 2026-11: squat chain, step-up, SL calf, jump rope ================= */

section("legs swap: seed");
test("seed legs order: squat chain first, swaps in place", () => {
  assert.deepEqual(T.SEED_CONFIG.days.legs.map((e) => e.id),
    ["squat-hb-paused", "goblet", "legpress", "rdl", "backext-45", "stepup-db", "slcurl", "calf-sl-standing"]);
  assert.equal(T.SEED_CONFIG.migrations.legsSwapNov2026, true); // fresh seed never re-runs the migration
});
test("back squat: fresh id, gated over goblet at streak 3, rdl's plate convention", () => {
  const legs = T.SEED_CONFIG.days.legs;
  const sq = legs.find((e) => e.id === "squat-hb-paused");
  const rdl = legs.find((e) => e.id === "rdl");
  assert.equal(sq.gated, true);
  assert.equal(sq.replaces, "goblet");
  assert.equal(sq.gateStreak, 3);
  assert.equal(sq.loadType, rdl.loadType);
  assert.equal(sq.barWeight, rdl.barWeight);
  assert.equal(sq.current, 95); // total incl. bar, like rdl's 95
  assert.equal(T.plateBreakdown(sq.current, sq.barWeight), "25");
  const gob = legs.find((e) => e.id === "goblet");
  assert.equal(gob.gated, true);
  assert.equal(gob.replaces, "legpress");
});

section("legs swap: warm-up");
test("legs warm-up: jump rope exactly once, immediately before band walk; band walk last", () => {
  const legs = T.SEED_CONFIG.mobility.legs;
  const ids = legs.map((it) => it.id);
  assert.equal(ids.filter((id) => id === "wu-g-jumprope").length, 1);
  assert.equal(ids.indexOf("wu-g-jumprope") + 1, ids.indexOf("wu-g-bandwalk"));
  assert.equal(ids[ids.length - 1], "wu-g-bandwalk");
  const jr = legs.find((it) => it.id === "wu-g-jumprope");
  assert.equal(jr.dose, "3×60s · 30s rest");
  assert.ok(!jr.gymOnly);
});
test("legs warm-up: every other item unchanged from v8", () => {
  const v8 = [
    ["wu-g-breath", "90/90 Breathing", "5–8 breaths"],
    ["wu-g-tfl", "Foam Roll R TFL", "60s"],
    ["wu-g-slbridge", "SL Glute Bridge (L-first)", "L 2×10 · R 1×10"],
    ["wu-g-sideplank", "Side Plank + Hip Abduction (L-first)", "L 2×8 · R 1×8"],
    ["wu-g-bandwalk", "Lateral Band Walk", "10 steps/way"],
  ];
  const rest = T.SEED_CONFIG.mobility.legs.filter((it) => it.id !== "wu-g-jumprope");
  assert.deepEqual(rest.map((it) => [it.id, it.name, it.dose]), v8);
});

section("legs swap: migration");
{
  // Shape of the live stored config's legs list before the swap.
  const liveLegs = () => [
    { id: "rdl", name: "Romanian Deadlift", loadType: "plate-loaded", barWeight: 45, current: 95, gated: true, replaces: "backext-45", gateStreak: 6, gateAccepted: true },
    { id: "backext-45", name: "45° Back Extension", loadType: "bodyweight-plus", current: 65 },
    { id: "slpress", name: "Single-Leg Leg Press", loadType: "plate-loaded", current: 210, unilateral: true, repMin: 8, repMax: 12, warmupRamp: true },
    { id: "goblet", name: "Goblet Squat", loadType: "db-single", current: 70, gated: true, replaces: "legpress", gateAccepted: true },
    { id: "legpress", name: "Leg Press (bilateral)", loadType: "plate-loaded", current: 400 },
    { id: "slcurl", name: "Single-Leg Curl", loadType: "machine", current: 50, unilateral: true },
    { id: "calf-seated", name: "Seated Calf Raise", loadType: "machine", current: 160, repMin: 8, repMax: 12 },
  ];
  const liveCfg = () => ({ days: { push: [{ id: "bench-db", current: 60 }], pull: [{ id: "bb-row", current: 95 }], legs: liveLegs() }, calisthenics: {}, ui: { theme: "paper" } });

  test("applied once: new order, new lifts seeded, retired entries whole", () => {
    const m = T.migrateLegsSwapNov2026(liveCfg());
    assert.deepEqual(m.days.legs.map((e) => e.id),
      ["squat-hb-paused", "goblet", "legpress", "rdl", "backext-45", "stepup-db", "slcurl", "calf-sl-standing"]);
    assert.deepEqual(m.retired.slpress, liveLegs()[2]);
    assert.deepEqual(m.retired["calf-seated"], liveLegs()[6]);
    assert.equal(m.retired.slpress.current, 210);
    assert.equal(m.retired["calf-seated"].current, 160);
    assert.equal(m.migrations.legsSwapNov2026, true);
    const sq = m.days.legs[0];
    assert.equal(sq.current, 95);
    assert.equal(sq.barWeight, 45);
    assert.equal(sq.gateAccepted, undefined); // first time through is an offer-tap
    assert.equal(m.days.legs.find((e) => e.id === "stepup-db").current, 20);
    assert.equal(m.days.legs.find((e) => e.id === "calf-sl-standing").current, 0);
  });
  test("other exercises keep every field, including current (goblet 70, rdl 95)", () => {
    const m = T.migrateLegsSwapNov2026(liveCfg());
    const byId = (id) => m.days.legs.find((e) => e.id === id);
    for (const orig of liveLegs().filter((e) => !["slpress", "calf-seated"].includes(e.id))) {
      assert.deepEqual(byId(orig.id), orig, orig.id);
    }
    assert.equal(byId("goblet").current, 70);
    assert.equal(byId("rdl").current, 95);
    const before = liveCfg();
    assert.deepEqual(m.days.push, before.days.push);
    assert.deepEqual(m.days.pull, before.days.pull);
    assert.deepEqual(m.ui, before.ui);
  });
  test("second boot is a no-op (same object back)", () => {
    const m = T.migrateLegsSwapNov2026(liveCfg());
    assert.equal(T.migrateLegsSwapNov2026(m), m);
  });
  test("flag guard: a later deliberate edit is never undone", () => {
    const m = T.migrateLegsSwapNov2026(liveCfg());
    const edited = { ...m, days: { ...m.days, legs: m.days.legs.filter((e) => e.id !== "squat-hb-paused") } };
    assert.equal(T.migrateLegsSwapNov2026(edited), edited);
  });
  test("no duplicates when the new lifts already exist", () => {
    const c = liveCfg();
    c.days.legs.push({ id: "squat-hb-paused", current: 115, gated: true, replaces: "goblet", gateStreak: 3 }, { id: "stepup-db", current: 30 }, { id: "calf-sl-standing", current: 10 });
    const m = T.migrateLegsSwapNov2026(c);
    const ids = m.days.legs.map((e) => e.id);
    for (const id of ["squat-hb-paused", "stepup-db", "calf-sl-standing"]) assert.equal(ids.filter((x) => x === id).length, 1, id);
    assert.equal(m.days.legs.find((e) => e.id === "squat-hb-paused").current, 115);
    assert.equal(m.days.legs.find((e) => e.id === "stepup-db").current, 30);
    assert.equal(ids[0], "squat-hb-paused");
  });
  test("existing retired entries are kept alongside the new ones", () => {
    const c = { ...liveCfg(), retired: { "row-csdb": { id: "row-csdb", current: 75 } } };
    const m = T.migrateLegsSwapNov2026(c);
    assert.deepEqual(Object.keys(m.retired).sort(), ["calf-seated", "row-csdb", "slpress"]);
  });
}

section("legs swap: suitcase carry in core");
{
  const carry = T.SEED_CONFIG.core.find((e) => e.id === "suitcase-carry");
  test("seed: carry is a legs-day core extra, timed + unilateral + loaded", () => {
    assert.equal(T.SEED_CONFIG.core[T.SEED_CONFIG.core.length - 1].id, "suitcase-carry");
    assert.equal(carry.day, "legs");
    assert.equal(carry.timed, true);
    assert.equal(carry.unilateral, true);
    assert.equal(carry.loadType, "db-single");
    assert.equal(carry.current, 50);
    assert.equal(carry.progressesTo, undefined);
    assert.ok(!T.SEED_CONFIG.days.legs.some((e) => e.id === "suitcase-carry"));
  });
  test("ladder ignores day extras; core section drafts rung + legs extra on legs only", () => {
    const allDone = T.SEED_CONFIG.core.map((e) => (e.day ? e : { ...e, graduated: true }));
    assert.equal(T.activeCoreRung(allDone), null); // the carry is never a rung
    assert.deepEqual(T.coreSlotsFor(T.SEED_CONFIG.core, "legs").map((e) => e.id), ["cchair-bent", "suitcase-carry"]);
    assert.deepEqual(T.coreSlotsFor(T.SEED_CONFIG.core, "push").map((e) => e.id), ["cchair-bent"]);
    assert.deepEqual(T.coreSlotsFor(T.SEED_CONFIG.core, "upper").map((e) => e.id), ["cchair-bent"]);
    assert.deepEqual(T.coreSlotsFor(allDone, "legs").map((e) => e.id), ["suitcase-carry"]);
  });
  test("migration appends the carry to the live core once; ladder state untouched", () => {
    const liveCore = [
      { id: "cchair-bent", current: 0, progressesTo: "cchair-straight", graduated: true },
      { id: "cchair-straight", current: 0, progressesTo: "cchair-weighted" },
      { id: "cchair-weighted", current: 5 },
    ];
    const c = { days: { legs: [{ id: "goblet", gated: true, replaces: "legpress", current: 70 }, { id: "legpress", current: 400 }] }, core: liveCore };
    const m = T.migrateLegsSwapNov2026(c);
    assert.deepEqual(m.core.map((e) => e.id), ["cchair-bent", "cchair-straight", "cchair-weighted", "suitcase-carry"]);
    assert.deepEqual(m.core.slice(0, 3), liveCore);
    assert.equal(T.activeCoreRung(m.core).id, "cchair-straight");
    const withCarry = T.migrateLegsSwapNov2026({ ...c, core: [...liveCore, { id: "suitcase-carry", day: "legs", current: 60 }] });
    assert.equal(withCarry.core.filter((e) => e.id === "suitcase-carry").length, 1);
    assert.equal(withCarry.core[3].current, 60);
    assert.equal("core" in T.migrateLegsSwapNov2026({ days: { legs: [] } }), false); // no core yet: seed step owns it
  });
  test("migrated legs order matches the plan", () => {
    const live = { days: { legs: [
      { id: "rdl", gated: true, replaces: "backext-45", gateStreak: 6, current: 95 }, { id: "backext-45", current: 65 },
      { id: "slpress", current: 210 }, { id: "goblet", gated: true, replaces: "legpress", current: 70 }, { id: "legpress", current: 400 },
      { id: "slcurl", current: 50 }, { id: "calf-seated", current: 160 },
    ] }, core: [] };
    const m = T.migrateLegsSwapNov2026(live);
    assert.deepEqual(m.days.legs.map((e) => e.id),
      ["squat-hb-paused", "goblet", "legpress", "rdl", "backext-45", "stepup-db", "slcurl", "calf-sl-standing"]);
    assert.deepEqual(m.core.map((e) => e.id), ["suitcase-carry"]);
  });
  test("timed + unilateral + weighted: bump on the weaker side's seconds, +5 lb", () => {
    const now = at(2026, 11, 8);
    const rules = { returnAfterDays: 17, holdAfterDays: 12 };
    const perf = (L, R) => ({ date: iso(2026, 11, 5), sets: L.map((l, i) => ({ weight: 50, repsL: l, repsR: R[i] })) });
    const up = T.computeSuggestion(carry, [perf([40, 40, 40], [40, 40, 40])], { now, rules });
    assert.equal(up.kind, "bump");
    assert.equal(up.target, 55);
    assert.notEqual(T.computeSuggestion(carry, [perf([40, 40, 40], [30, 40, 40])], { now, rules }).kind, "bump");
  });
  test("timed sets carry no e1RM; rep sets unchanged", () => {
    assert.equal(T.setE1rm({ weight: 50, repsL: 40, repsR: 40 }, carry), 0);
    assert.equal(T.setE1rm({ weight: 95, reps: 12 }, { id: "rdl" }), T.epleyE1rm(95, 12));
    assert.equal(T.setE1rm({ weight: 20, repsL: 12, repsR: 9 }, { unilateral: true }), T.epleyE1rm(20, 9));
  });
}

section("legs swap: three-level gate chain");
{
  const now = at(2026, 11, 8, 12);
  const qle = (d, ql) => ({ id: "c" + d + ql, date: iso(2026, 11, d), dayType: "legs", mode: "gym", ql });
  const row = (id, extra = {}) => ({ exerciseId: id, name: id, sets: [], skipped: false, gateHeld: false, ...extra });
  const chainRows = (extra = {}) => [
    row("squat-hb-paused", { gated: true, gateStreak: 3, replaces: "goblet", gateAccepted: true, ...extra }),
    row("goblet", { gated: true, replaces: "legpress", gateAccepted: true }),
    row("legpress"),
  ];
  const state = (exs) => exs.map((e) => (e.skipped ? "skip" : "on"));

  test("(a) streak >= 3, squat accepted: squat active, goblet + legpress skipped", () => {
    const exs = T.applyGateSlots(chainRows(), [qle(7, "same-or-better"), qle(4, "same-or-better"), qle(1, "same-or-better")], now);
    assert.deepEqual(state(exs), ["on", "skip", "skip"]);
    assert.match(exs[1].gateReason, /swapped out for squat-hb-paused/);
    assert.match(exs[2].gateReason, /swapped out for squat-hb-paused/);
    assert.ok(!exs[1].gateOpen); // goblet is not re-offered while the squat is in
  });
  test("(a') squat active still skips legpress when goblet was never accepted", () => {
    const rows = chainRows();
    rows[1].gateAccepted = false;
    const exs = T.applyGateSlots(rows, [qle(7, "same-or-better"), qle(4, "same-or-better"), qle(1, "same-or-better")], now);
    assert.deepEqual(state(exs), ["on", "skip", "skip"]);
  });
  test("(b) latest passed, streak < 3: squat held, goblet active, legpress skipped", () => {
    const exs = T.applyGateSlots(chainRows(), [qle(7, "same-or-better"), qle(4, "dismissed"), qle(1, "same-or-better")], now);
    assert.deepEqual(state(exs), ["skip", "on", "skip"]);
    assert.equal(exs[0].gateReason, "streak 1/3");
    assert.match(exs[2].gateReason, /swapped out for goblet/);
  });
  test("(c) latest worse: squat and goblet held, legpress active", () => {
    const exs = T.applyGateSlots(chainRows(), [qle(7, "worse"), qle(4, "same-or-better"), qle(1, "same-or-better")], now);
    assert.deepEqual(state(exs), ["skip", "skip", "on"]);
    assert.equal(exs[1].gateReason, "last QL check worse");
  });
  test("streak >= 3 but squat not yet accepted: squat offered, goblet active, legpress skipped", () => {
    const exs = T.applyGateSlots(chainRows({ gateAccepted: false }), [qle(7, "same-or-better"), qle(4, "same-or-better"), qle(1, "same-or-better")], now);
    assert.deepEqual(state(exs), ["skip", "on", "skip"]);
    assert.equal(exs[0].gateOpen, true);
  });
  test("upperTemplate slot grouping keeps a whole chain in one slot", () => {
    const cfg = { days: { push: [
      { id: "a", gated: true, replaces: "b" }, { id: "b", gated: true, replaces: "c" }, { id: "c" }, { id: "d" }, { id: "e" },
    ], pull: [] } };
    assert.deepEqual(T.upperTemplate(cfg).map((e) => e.id), ["a", "b", "c", "d", "e"]); // slots: [a,b,c], [d], [e]
  });
}

section("legs swap: unilateral db-single suggestions use min(L, R)");
{
  const now = at(2026, 11, 8);
  const rules = { returnAfterDays: 17, holdAfterDays: 12 };
  const perf = (L, R, weight) => ({ date: iso(2026, 11, 5), sets: L.map((l, i) => ({ weight, repsL: l, repsR: R[i] })) });
  const seeded = (id) => T.SEED_CONFIG.days.legs.find((e) => e.id === id);
  for (const id of ["stepup-db", "calf-sl-standing"]) {
    const ex = seeded(id);
    test(`${id}: 12/12 both sides bumps; 12 L / 9 R does not`, () => {
      assert.equal(ex.unilateral, true);
      assert.equal(ex.loadType, "db-single");
      const both = T.computeSuggestion(ex, [perf([12, 12, 12], [12, 12, 12], ex.current)], { now, rules });
      assert.equal(both.kind, "bump");
      const lopsided = T.computeSuggestion(ex, [perf([12, 12, 12], [9, 12, 12], ex.current)], { now, rules });
      assert.notEqual(lopsided.kind, "bump");
      const mirrored = T.computeSuggestion(ex, [perf([9, 12, 12], [12, 12, 12], ex.current)], { now, rules });
      assert.deepEqual(mirrored, lopsided); // the weaker side decides, whichever it is
    });
  }
  test("setEffectiveReps reads the weaker side", () => {
    assert.equal(T.setEffectiveReps({ repsL: 12, repsR: 9 }, true), 9);
    assert.equal(T.setEffectiveReps({ repsL: 8, repsR: 11 }, true), 8);
  });
}

/* ================= run kinds: easy vs sport ================= */

section("run kind + sport record");
{
  test("legacy run / entry with no kind reads as easy", () => {
    assert.equal(T.runKindOf({ miles: 3, seconds: 1800, source: "gps" }), "easy");
    assert.equal(T.runKindOf(run(iso(2026, 11, 1))), "easy");
    assert.equal(T.runKindOf(undefined), "easy");
    assert.equal(T.runHeadline({ miles: 3, seconds: 1800 }), "3 mi · 30:00 · 10:00/mi"); // easy headline unchanged
  });
  test("sport run saves with kind + run.sport counts (clamped), headline names the blocks", () => {
    const r = T.makeRunRecord({ miles: 0, seconds: 1500, splits: [], source: "manual", kind: "sport", sport: { strides: 6, shuttles: 9, bounds: 2 }, phase: 1 });
    assert.equal(r.kind, "sport");
    assert.deepEqual(r.sport, { phase: 1, strides: 6, shuttles: 4, bounds: 0 }); // bounds only count in phase 3
    assert.equal(r.splits, undefined);
    assert.equal(T.runKindOf(r), "sport");
    assert.equal(T.runHeadline(r), "Sport · strides 6/6 · shuttles 4/4");
    const p3 = T.makeRunRecord({ miles: 1.2, seconds: 1800, source: "gps", kind: "sport", sport: { strides: 5, shuttles: 3, bounds: 3 }, phase: 3 });
    assert.equal(T.runHeadline(p3), "Sport · strides 5/6 · shuttles 3/4 · bounds 3/3");
  });
  test("easy run record: kind easy, no sport block", () => {
    const r = T.makeRunRecord({ miles: 3, seconds: 1800, splits: [], source: "gps", kind: "easy", sport: { strides: 3 }, phase: 2 });
    assert.equal(r.kind, "easy");
    assert.equal(r.sport, undefined);
  });
}

section("runInputValid");
{
  test("sport: miles 0 with seconds > 0 saves; seconds still required", () => {
    assert.equal(T.runInputValid("sport", 0, 1500), true);
    assert.equal(T.runInputValid("sport", 1.5, 1500), true);
    assert.equal(T.runInputValid("sport", 0, 0), false);
  });
  test("easy: miles 0 still rejected; existing rule otherwise", () => {
    assert.equal(T.runInputValid("easy", 0, 1800), false);
    assert.equal(T.runInputValid("easy", 3, 0), false);
    assert.equal(T.runInputValid("easy", 3, 1800), true);
    assert.equal(T.runInputValid(undefined, 0, 1800), false); // legacy = easy
  });
}

section("sportPhase");
{
  const sportRuns = (n) => Array.from({ length: n }, (_, i) => run(iso(2026, 10, 1 + i), { runKind: "sport" }));
  const easyRuns = (n) => Array.from({ length: n }, (_, i) => run(iso(2026, 9, 1 + i)));
  test("0 / 4 / 8 prior sport runs -> phase 1 / 2 / 3", () => {
    assert.equal(T.sportPhase(sportRuns(0)), 1);
    assert.equal(T.sportPhase(sportRuns(3)), 1);
    assert.equal(T.sportPhase(sportRuns(4)), 2);
    assert.equal(T.sportPhase(sportRuns(7)), 2);
    assert.equal(T.sportPhase(sportRuns(8)), 3);
  });
  test("easy runs and lifts don't count toward phase", () => {
    assert.equal(T.sportPhase([...easyRuns(12), lift("legs", iso(2026, 10, 20))]), 1);
    assert.equal(T.sportPhase([...sportRuns(3), ...easyRuns(10)]), 1);
  });
  test("only runs before the given date count (backfill / edit snapshot)", () => {
    const idx = sportRuns(8); // Oct 1..8
    assert.equal(T.sportPhase(idx, iso(2026, 10, 5)), 2); // Oct 1..4 prior
    assert.equal(T.sportPhase(idx, iso(2026, 10, 1)), 1);
  });
}

section("runSuggestion: run kind");
{
  const now = at(2026, 11, 12, 9); // Thursday
  const easyRun = (d) => run(iso(2026, 11, d), { runKind: "easy" });
  const sportRun = (d) => run(iso(2026, 11, d), { runKind: "sport" });
  test("no sport run in 7 days -> sport (legacy kind-less runs count as easy)", () => {
    const chip = T.runSuggestion([run(iso(2026, 11, 9))], "push", now);
    assert.equal(chip.kind, "go");
    assert.equal(chip.runKind, "sport");
    assert.equal(chip.label, "Run today — sport · 2 of 2 this week");
    assert.equal(chip.note, null);
  });
  test("sport run already in 7 days -> easy", () => {
    const chip = T.runSuggestion([sportRun(9)], "pull", now);
    assert.equal(chip.runKind, "easy");
    assert.equal(chip.label, "Run today — easy · 2 of 2 this week");
  });
  test("sport run 8 days ago no longer counts -> sport", () => {
    assert.equal(T.runSuggestion([easyRun(10), sportRun(4)], "push", now).runKind, "sport");
  });
  test("legs within 24 h -> easy with the recovery note", () => {
    const idx = [lift("legs", new Date(2026, 10, 11, 18).toISOString()), easyRun(9)];
    const chip = T.runSuggestion(idx, "push", now);
    assert.equal(chip.kind, "go");
    assert.equal(chip.runKind, "easy");
    assert.equal(chip.note, "Sport session after legs recovery — easy today");
  });
  test("legs more than 24 h ago doesn't block sport", () => {
    const idx = [lift("legs", new Date(2026, 10, 11, 8).toISOString()), easyRun(9)];
    assert.equal(T.runSuggestion(idx, "push", now).runKind, "sport");
  });
  test("urgent chips name the kind; existing gates and precedence unchanged", () => {
    assert.equal(T.runSuggestion([], "push", now).label, "No runs this week — run today · sport");
    assert.equal(T.runSuggestion([easyRun(6)], "push", now).label, "Run today — sport · been 5 days");
    assert.deepEqual(T.runSuggestion([easyRun(6)], "legs", now), { kind: "hold", label: "No run — legs up next", note: "Been 5 days — a run opens up right after legs" });
    assert.deepEqual(T.runSuggestion([easyRun(10), sportRun(8)], "push", now), { kind: "done", label: "Runs done ✓" });
    assert.equal(T.runSuggestion([easyRun(11)], "push", now), null); // ran yesterday
  });
  test("suggestRunKind matches the chip (tracker default)", () => {
    assert.equal(T.suggestRunKind([sportRun(9)], now).runKind, "easy");
    assert.equal(T.suggestRunKind([], now).runKind, "sport");
  });
}

section("run warm-up: sport-only lateral prep");
{
  const m = T.SEED_CONFIG.mobility;
  test("wu-r-lateral appears for sport runs only, exactly once, last", () => {
    const sport = T.runWarmupItems(m, "sport").map((it) => it.id);
    assert.equal(sport.filter((id) => id === "wu-r-lateral").length, 1);
    assert.equal(sport[sport.length - 1], "wu-r-lateral");
    assert.ok(!T.runWarmupItems(m, "easy").some((it) => it.id === "wu-r-lateral"));
    assert.ok(!T.runWarmupItems(m, undefined).some((it) => it.id === "wu-r-lateral"));
    const it = m.run.find((x) => x.id === "wu-r-lateral");
    assert.deepEqual(it, { id: "wu-r-lateral", name: "Lateral Shuffle + Carioca", dose: "2×15 m each way", note: "Low hips, quick feet, no crossing-step lean. Prep for the shuttles.", sportOnly: true });
  });
  test("snapshot follows the kind: easy 5 rows, sport 6", () => {
    assert.equal(T.runWarmupSnapshot(m, {}, "easy").length, 5);
    const snap = T.runWarmupSnapshot(m, { "wu-r-lateral": true }, "sport");
    assert.equal(snap.length, 6);
    assert.deepEqual(snap[5], { id: "wu-r-lateral", name: "Lateral Shuffle + Carioca", done: true });
  });
}

/* ================= makeup sessions ================= */

// Index entries as the app saves them: newest first, exerciseIds listed.
const logged = (dayType, dateIso, exerciseIds, extra = {}) => lift(dayType, dateIso, { exerciseIds, ...extra });
const newestFirst = (entries) => [...entries].sort((a, b) => (a.date < b.date ? 1 : -1));
const clone = (x) => JSON.parse(JSON.stringify(x));

section("makeup: clocks and counters");
{
  const now = at(2026, 12, 10);
  // Six straight weeks of two lifts (deload due) + this week's two, then a makeup per day on top.
  const weeks = [];
  for (let k = 0; k < 6; k += 1) {
    weeks.push(lift("push", new Date(2026, 11, 7 - 7 * k, 12).toISOString()), lift("legs", new Date(2026, 11, 8 - 7 * k, 12).toISOString()));
  }
  const base = newestFirst([...weeks, lift("pull", iso(2026, 12, 1))]);
  const makeup = (d, h) => logged("makeup", iso(2026, 12, d, h), ["bench-db", "pulldown", "rdl"], { ql: null });
  const withMakeups = newestFirst([...base, makeup(7, 18), makeup(8, 18), makeup(9, 18), makeup(10, 9)]);

  test("pickNextDay: same day, same ages", () => {
    assert.deepEqual(T.pickNextDay(withMakeups, now, {}), T.pickNextDay(base, now, {}));
  });
  test("weekStatus: same counts and state", () => {
    assert.deepEqual(T.weekStatus(withMakeups, now), T.weekStatus(base, now));
    assert.equal(T.weekStatus(withMakeups, now).thisWeek, 2);
  });
  test("deloadDue: same counter; makeups alone never make a training week", () => {
    assert.deepEqual(T.deloadDue(withMakeups, {}, now), T.deloadDue(base, {}, now));
    const only = [makeup(9, 18), makeup(8, 18), makeup(7, 18)];
    assert.equal(T.deloadDue(only, {}, now).weeks, 0);
  });
  test("history made of only makeups still reads as a fresh start", () => {
    assert.equal(T.pickNextDay([makeup(9, 18)], now, {}).age.push, Infinity);
  });
}

section("makeup: feeds exercise history");
{
  const idx = [
    logged("makeup", iso(2026, 12, 9), ["curl-db", "slcurl"]),
    logged("pull", iso(2026, 12, 8), ["bb-row", "pulldown"]),
    logged("pull", iso(2026, 12, 2), ["row-cs-bilat", "curl-db"]),
  ];
  test("recentEntriesFor returns makeup entries alongside regular ones", () => {
    assert.deepEqual(T.recentEntriesFor(idx, "curl-db", "pull", "gym").map((e) => e.dayType), ["makeup", "pull"]);
    assert.deepEqual(T.recentEntriesFor(idx, "slcurl", "legs", "gym").map((e) => e.dayType), ["makeup"]);
    assert.deepEqual(T.recentEntriesFor(idx, "pulldown", "pull", "gym").map((e) => e.dayType), ["pull"]);
  });
}

section("missedExercises");
{
  const cfg = T.SEED_CONFIG;
  const fixture = newestFirst([
    logged("pull", iso(2026, 12, 2), ["row-cs-bilat", "pulldown", "shrug-db"]),
    logged("legs", iso(2026, 12, 3, 10), ["squat-hb-paused", "rdl", "stepup-db", "slcurl", "calf-sl-standing"]),
    logged("pull", iso(2026, 12, 3, 11), ["curl-db", "facepull"]),
    logged("push", iso(2026, 12, 3, 12), ["pushdown-rope"]),
    logged("push", iso(2026, 12, 5), ["bench-db", "ohp-db", "incline-db", "lat-raise"]),
    logged("pull", iso(2026, 12, 8), ["bb-row", "pulldown", "shrug-db"]),
    logged("legs", iso(2026, 12, 9), ["squat-hb-paused", "rdl", "stepup-db", "calf-sl-standing", "cchair-bent"]),
  ]);
  const missed = (idx, now, c = cfg) => T.missedExercises(c, newestFirst(idx), now);
  const now = at(2026, 12, 10);
  const PUSH = cfg.days.push.map((e) => e.id);

  test("fixture as of 12-10: pushdown, face pulls, curl, single-leg curl", () => {
    assert.deepEqual(missed(fixture, now), ["pushdown-rope", "facepull", "curl-db", "slcurl"]);
  });
  test("fixture cut off at 12-04: the 12-02 pull lifts aren't missed (nothing is)", () => {
    const cut = fixture.filter((e) => e.date < iso(2026, 12, 4, 0));
    assert.deepEqual(missed(cut, at(2026, 12, 4)), []);
  });
  test("a makeup clears what it covers", () => {
    const idx = [...fixture, logged("makeup", iso(2026, 12, 10, 8), ["pushdown-rope", "slcurl"])];
    assert.deepEqual(missed(idx, now), ["facepull", "curl-db"]);
  });
  test("a makeup is never the session being judged", () => {
    const idx = [logged("push", iso(2026, 12, 8), PUSH), logged("makeup", iso(2026, 12, 9), ["bench-db"])];
    assert.deepEqual(missed(idx, now), []);
  });
  test("same-day split sessions read as one, in either order", () => {
    const a = ["bench-db"];
    const b = ["ohp-db", "incline-db", "lat-raise"];
    for (const [am, pm] of [[a, b], [b, a]]) {
      const idx = [logged("push", iso(2026, 12, 8, 9), am), logged("push", iso(2026, 12, 8, 18), pm)];
      assert.deepEqual(missed(idx, now), ["pushdown-rope"]);
    }
  });
  test("next-day top-up of the first slot doesn't put the full session's lifts back", () => {
    const idx = [logged("push", iso(2026, 12, 7), PUSH.slice(1)), logged("push", iso(2026, 12, 8), ["bench-db"])];
    assert.deepEqual(missed(idx, now), []);
  });
  test("skipping the first slot still flags it", () => {
    assert.deepEqual(missed([logged("push", iso(2026, 12, 8), PUSH.slice(1))], now), ["bench-db"]);
  });
  test("a session cut short after the first lift flags the rest", () => {
    const idx = [logged("push", iso(2026, 12, 2), PUSH), logged("push", iso(2026, 12, 8), ["bench-db"])];
    assert.deepEqual(missed(idx, now), PUSH.slice(1));
  });
  test("upper: only its own template slots were planned", () => {
    const idx = [logged("upper", iso(2026, 12, 8), ["bench-db", "ohp-db", "bb-row", "pulldown"])];
    assert.deepEqual(missed(idx, now), ["incline-db", "shrug-db"]);
  });
  test("10-day window: day 10 counts, day 11 doesn't", () => {
    const idx = [logged("push", iso(2026, 12, 1), PUSH.slice(0, 4))];
    assert.deepEqual(missed(idx, at(2026, 12, 11)), ["pushdown-rope"]);
    assert.deepEqual(missed(idx, at(2026, 12, 12)), []);
  });
  test("entries without exerciseIds, bodyweight days, runs and empty history flag nothing", () => {
    assert.deepEqual(missed([], now), []);
    assert.deepEqual(missed([lift("push", iso(2026, 12, 8)), run(iso(2026, 12, 9))], now), []);
    assert.deepEqual(missed([logged("push", iso(2026, 12, 8), ["cal-pushup"], { mode: "calisthenics" })], now), []);
  });
  test("core is never flagged", () => {
    const idx = [logged("legs", iso(2026, 12, 9), cfg.days.legs.map((e) => e.id))];
    assert.deepEqual(missed(idx, now), []);
  });

  // Gated chains. LEGS_REST = every legs slot except the squat chain.
  const LEGS_REST = ["rdl", "stepup-db", "slcurl", "calf-sl-standing"];
  test("gated chain: doing any member satisfies the slot", () => {
    for (const member of ["squat-hb-paused", "goblet", "legpress"]) {
      assert.deepEqual(missed([logged("legs", iso(2026, 12, 8), [member, ...LEGS_REST])], now), []);
    }
    const pull = ["pulldown", "shrug-db", "facepull", "curl-db"];
    assert.deepEqual(missed([logged("pull", iso(2026, 12, 8), ["row-cs-bilat", ...pull])], now), []);
    assert.deepEqual(missed([logged("pull", iso(2026, 12, 8), ["bb-row", ...pull])], now), []);
  });
  test("gated chain missed: pre-checks only the member the gates would run", () => {
    const accepted = clone(cfg);
    for (const ex of accepted.days.legs) if (ex.gated) ex.gateAccepted = true;
    const skippedSquat = (...answers) => answers.map((ql, i) =>
      logged("legs", iso(2026, 12, 8 - i), i === 0 ? LEGS_REST : ["goblet", ...LEGS_REST], { ql }));
    const ok = "same-or-better";
    assert.deepEqual(missed(skippedSquat(ok, ok, ok), now, accepted), ["squat-hb-paused"]);
    assert.deepEqual(missed(skippedSquat(ok, "worse"), now, accepted), ["goblet"]);
    assert.deepEqual(missed(skippedSquat("worse"), now, accepted), ["legpress"]);
    assert.deepEqual(missed(skippedSquat(ok, ok, ok), now, cfg), ["legpress"]); // gate open, swap never accepted
  });
}

section("makeup: QL condition");
{
  const cfg = T.SEED_CONFIG;
  const all = [...cfg.days.push, ...cfg.days.pull, ...cfg.days.legs, ...cfg.core];
  const row = (id, sets = [{ weight: 50, reps: 10 }]) => {
    const ex = all.find((e) => e.id === id);
    return { exerciseId: id, name: ex.name, gated: !!ex.gated, sets };
  };
  const needs = (...rows) => T.needsQlCheck(cfg, "makeup", "gym", rows);
  test("RDL yes, step-up yes", () => {
    assert.equal(needs(row("rdl")), true);
    assert.equal(needs(row("stepup-db")), true);
  });
  test("single-leg curl only no, calf raise only no, bicep curl only no", () => {
    assert.equal(needs(row("slcurl")), false);
    assert.equal(needs(row("calf-sl-standing")), false);
    assert.equal(needs(row("slcurl"), row("calf-sl-standing"), row("curl-db")), false);
    assert.equal(needs(row("curl-db")), false);
  });
  test("a gated lift from another day counts (barbell row)", () => {
    assert.equal(needs(row("bb-row"), row("curl-db")), true);
    assert.equal(needs(row("row-cs-bilat")), false);
  });
  test("picked but not logged doesn't count", () => {
    assert.equal(needs(row("rdl", []), row("stepup-db", []), row("curl-db")), false);
  });
  test("core: the suitcase carry is a legs-day exercise; the ladder rung isn't", () => {
    assert.equal(needs(row("suitcase-carry")), true);
    assert.equal(needs(row("cchair-bent")), false);
  });
  test("regular days keep the old rule", () => {
    assert.equal(T.needsQlCheck(cfg, "legs", "gym", [row("slcurl")]), true);
    assert.equal(T.needsQlCheck(cfg, "pull", "gym", [row("bb-row")]), true);
    assert.equal(T.needsQlCheck(cfg, "pull", "gym", [row("curl-db")]), false);
    assert.equal(T.needsQlCheck(cfg, "legs", "calisthenics", []), false);
  });
  test("suggestRunKind: a QL-bearing makeup within 24 h means easy; others don't", () => {
    const now = at(2026, 12, 10, 12);
    const mk = (d, h, extra) => [logged("makeup", iso(2026, 12, d, h), ["rdl"], extra)];
    assert.equal(T.suggestRunKind(mk(9, 18, { ql: null }), now).runKind, "easy");
    assert.equal(T.suggestRunKind(mk(9, 18, { ql: "same-or-better" }), now).runKind, "easy");
    assert.equal(T.suggestRunKind(mk(9, 18, {}), now).runKind, "sport");
    assert.equal(T.suggestRunKind(mk(9, 8, { ql: null }), now).runKind, "sport"); // over 24 h ago
  });
  test("prompt copy names the makeup", () => {
    assert.match(T.qlPromptText({ dayType: "makeup", date: iso(2026, 12, 9) }), /^Makeup session Dec 9 — how's the right QL/);
    assert.match(T.qlPromptText({ dayType: "legs", date: iso(2026, 12, 9) }), /^Legs day Dec 9 —/);
  });
}

section("makeup: plan and warm-ups");
{
  const cfg = T.SEED_CONFIG;
  const m = cfg.mobility;
  const ids = (list) => list.map((e) => e.id);
  test("core choices: active rung + day extras", () => {
    assert.deepEqual(ids(T.makeupCoreChoices(cfg.core)), ["cchair-bent", "suitcase-carry"]);
    const grad = clone(cfg.core);
    grad[0].graduated = true;
    assert.deepEqual(ids(T.makeupCoreChoices(grad)), ["cchair-straight", "suitcase-carry"]);
  });
  test("plan: keeps order, splits lifts from core, adds no core of its own, drops unknown ids", () => {
    const p = T.makeupPlan(cfg, ["slcurl", "cchair-bent", "curl-db", "gone"]);
    assert.deepEqual(ids(p.lifts), ["slcurl", "curl-db"]);
    assert.deepEqual(ids(p.core), ["cchair-bent"]);
    assert.deepEqual(T.makeupPlan(cfg, ["curl-db"]).core, []);
  });
  // Draft-shaped rows, straight from the seed config.
  const all = [...Object.values(cfg.days).flat(), ...cfg.core];
  const pick = (...want) => want.map((id) => {
    const e = all.find((x) => x.id === id);
    return { exerciseId: id, name: e.name, warmupRamp: !!e.warmupRamp, unilateral: !!e.unilateral, coreSlot: cfg.core.includes(e), skipped: false };
  });
  const drills = (...want) => ids(T.makeupWarmup(cfg, pick(...want)));
  test("warm-up: only what the picked lifts need, not their whole days", () => {
    assert.deepEqual(drills("slcurl", "curl-db"), ["wu-l-slbridge"]);
    assert.deepEqual(drills("pushdown-rope", "facepull", "curl-db", "slcurl"), ["wu-l-quadrot", "wu-l-slbridge", "wu-p-extrot"]);
    assert.deepEqual(drills("bench-db"), ["wu-p-pec", "wu-p-tspine", "wu-p-extrot", "wu-p-pushup"]);
    assert.deepEqual(drills("pulldown"), ["wu-l-lats", "wu-l-scapdown", "wu-l-sapd"]);
    assert.deepEqual(drills("calf-sl-standing"), ["wu-g-jumprope"]);
    assert.deepEqual(drills("cchair-bent"), ["wu-l-deadbug"]);
    assert.deepEqual(drills("suitcase-carry"), ["wu-l-sideplank"]);
    assert.deepEqual(drills("pushdown-rope", "curl-db"), []);
    assert.deepEqual(drills(), []);
  });
  test("warm-up: leg and arm lifts with shared words aren't confused", () => {
    const named = (name) => ids(T.makeupWarmup(cfg, [{ exerciseId: "x", name }]));
    assert.ok(named("Leg Press (bilateral)").includes("wu-g-bandwalk") && !named("Leg Press (bilateral)").includes("wu-p-pec"));
    assert.deepEqual(named("Hammer Curl"), []);
    assert.deepEqual(named("Seated Leg Curl"), ["wu-l-slbridge"]);
    assert.ok(named("45° Back Extension").includes("wu-l-deadbug"));
    assert.ok(named("Overhead Press").includes("wu-p-needle"));
    assert.deepEqual(named("Overhead Tricep Extension"), []);
  });
  test("warm-up: every lift and core exercise in the plan is recognised", () => {
    const noDay = { ...cfg, days: {}, core: [] }; // no home day, so no whole-day fallback to hide behind
    for (const e of all) {
      const got = T.makeupWarmup(noDay, [{ exerciseId: e.id, name: e.name }]);
      assert.ok(got.length > 0 || ["pushdown-rope", "curl-db"].includes(e.id), e.name);
    }
  });
  test("warm-up: shared drill listed once, naming each lift it's for; one mid-back rotation", () => {
    const got = T.makeupWarmup(cfg, pick("ohp-db", "facepull", "lat-raise"));
    assert.deepEqual(ids(got), ["wu-p-tspine", "wu-p-needle", "wu-p-extrot"]);
    assert.deepEqual(got[1].forLifts, ["Seated DB Shoulder Press", "Face Pulls"]);
    assert.deepEqual(got[2].forLifts, ["Seated DB Shoulder Press", "Face Pulls", "Lateral Raises"]);
  });
  test("warm-up: held/skipped lifts don't count; a drill already ticked stays", () => {
    const rows2 = pick("rdl", "slcurl");
    rows2[0].skipped = true;
    assert.deepEqual(ids(T.makeupWarmup(cfg, rows2)), ["wu-l-slbridge"]);
    assert.deepEqual(ids(T.makeupWarmup(cfg, rows2, { "wu-l-deadbug": true, "wu-g-jumprope": false })), ["wu-l-deadbug", "wu-l-slbridge"]);
  });
  test("warm-up: an unrecognised exercise brings its whole day, without duplicates", () => {
    const c = clone(cfg);
    c.days.legs.push({ id: "custom-1", name: "Mystery Machine" });
    const got = T.makeupWarmup(c, [...pick("slcurl"), { exerciseId: "custom-1", name: "Mystery Machine" }]);
    const names = got.map((it) => it.name);
    assert.equal(new Set(names).size, names.length);
    assert.ok(["Jump Rope", "Foam Roll R TFL", "Lateral Band Walk"].every((n) => names.includes(n)));
    assert.deepEqual(got.find((it) => /Glute Bridge/.test(it.name)).forLifts, ["Single-Leg Curl", "Mystery Machine"]);
  });
  test("warm-up: daily reset first and whole, then the generated drills", () => {
    const wu = T.warmupItemsFor(m, "makeup", "gym", T.makeupWarmup(cfg, pick("slcurl")));
    assert.deepEqual(ids(wu.general), ids(m.general));
    assert.deepEqual(ids(wu.day), ["wu-l-slbridge"]);
    assert.deepEqual(T.warmupItemsFor(m, "makeup", "gym").day, []);
  });
  test("coldLifts: light set for a lift nothing has warmed up; ramp for a big one", () => {
    assert.deepEqual(T.coldLifts(pick("pushdown-rope", "curl-db", "slcurl")), { "pushdown-rope": "light", "curl-db": "light", slcurl: "light" });
    assert.deepEqual(T.coldLifts(pick("incline-db", "pushdown-rope")), { "incline-db": "ramp" });
    assert.deepEqual(T.coldLifts(pick("legpress", "stepup-db")), { legpress: "ramp" });
    assert.deepEqual(T.coldLifts(pick("stepup-db")), { "stepup-db": "light" }); // one leg at a time: one easy set
  });
  test("coldLifts: own ramp, skipped and core rows left alone; a skipped lift warms nothing", () => {
    assert.deepEqual(T.coldLifts(pick("bench-db", "lat-raise", "cchair-bent")), {});
    const r = pick("bench-db", "pushdown-rope");
    r[0].skipped = true;
    assert.deepEqual(T.coldLifts(r), { "pushdown-rope": "light" });
  });
  test("regular days' warm-ups are unchanged by the new argument", () => {
    assert.deepEqual(T.warmupItemsFor(m, "push", "gym", m.legs), T.warmupItemsFor(m, "push", "gym"));
    assert.ok(T.warmupItemsFor(m, "upper", "gym").day.some((it) => it.id === "wu-l-lats"));
  });
}

/* ================= redesigned screens ================= */

section("nextOpenExercise");
{
  const ex = (exerciseId, n, extra = {}) => ({ exerciseId, sets: Array(n).fill({}), targetSets: 3, skipped: false, ...extra });
  test("fresh session: first lift; skipped rows passed over", () => {
    assert.equal(T.nextOpenExercise([ex("a", 0), ex("b", 0)]), "a");
    assert.equal(T.nextOpenExercise([ex("a", 0, { skipped: true }), ex("b", 0)]), "b");
  });
  test("reload: the exercise under way wins over an untouched earlier one", () => {
    assert.equal(T.nextOpenExercise([ex("a", 0), ex("b", 2), ex("c", 0)]), "b");
    assert.equal(T.nextOpenExercise([ex("a", 3), ex("b", 0)]), "b");
  });
  test("after finishing one: the next down, then back to any left behind", () => {
    assert.equal(T.nextOpenExercise([ex("a", 0), ex("b", 2), ex("c", 0)], "b"), "c");
    assert.equal(T.nextOpenExercise([ex("a", 0), ex("b", 3), ex("c", 2)], "c"), "a");
  });
  test("core comes after every lift, wherever it sits in the list", () => {
    assert.equal(T.nextOpenExercise([ex("core", 0, { coreSlot: true }), ex("a", 0)]), "a");
    assert.equal(T.nextOpenExercise([ex("core", 0, { coreSlot: true }), ex("a", 2)], "a"), "core");
  });
  test("everything done: null", () => {
    assert.equal(T.nextOpenExercise([ex("a", 3), ex("b", 2)], "b"), null);
    assert.equal(T.nextOpenExercise([ex("a", 3), ex("b", 4)]), null);
    assert.equal(T.nextOpenExercise([]), null);
  });
}

section("rest timers");
{
  const t = (id, until, extra = {}) => ({ id, until, total: 90, label: id, ...extra });
  const ex = (exerciseId, n, extra = {}) => ({ exerciseId, name: exerciseId, sets: Array(n).fill({}), targetSets: 3, skipped: false, ...extra });
  test("superset: logging one leaves the other's timer running", () => {
    const got = T.startRest([t("pushdown", 5000)], t("facepull", 9000), [ex("pushdown", 1), ex("facepull", 1)], 1000);
    assert.deepEqual(got.map((r) => [r.id, r.until]), [["pushdown", 5000], ["facepull", 9000]]);
  });
  test("another set of the same exercise restarts only its own", () => {
    const got = T.startRest([t("a", 5000), t("b", 6000)], t("a", 9000), [ex("a", 2), ex("b", 1)], 1000);
    assert.deepEqual(got.map((r) => [r.id, r.until]), [["b", 6000], ["a", 9000]]);
  });
  test("others that are over, finished, skipped or gone are dropped; the new one always starts", () => {
    const list = [t("over", 900), t("finished", 5000), t("skipped", 5000), t("gone", 5000)];
    const got = T.startRest(list, t("a", 9000), [ex("over", 1), ex("finished", 3), ex("skipped", 1, { skipped: true }), ex("a", 3)], 1000);
    assert.deepEqual(got.map((r) => r.id), ["a"]);
    assert.deepEqual(T.startRest(undefined, t("a", 9000), [], 1000).map((r) => r.id), ["a"]);
  });
  test("settle: each timer ends on its own, shows for 6s from when it's noticed", () => {
    const a = [t("a", 5000), t("b", 60000)];
    assert.equal(T.settleRests(a, 4000), a); // unchanged: same list
    const b = T.settleRests(a, 50000); // noticed 45s late: app was in the background
    assert.deepEqual(b.map((r) => r.doneAt), [50000, undefined]);
    assert.equal(T.settleRests(b, 55999), b);
    assert.deepEqual(T.settleRests(b, 56000).map((r) => r.id), ["b"]);
    const none = [];
    assert.equal(T.settleRests(none, 0), none);
  });
  test("saved timers: running ones resume; an older draft's single timer finds its exercise", () => {
    assert.deepEqual(T.savedRests({ rests: [t("a", 900), t("b", 5000)] }, 1000).map((r) => r.id), ["b"]);
    const old = { rest: { until: 5000, total: 90, label: "Face Pulls warm-up" }, exercises: [{ exerciseId: "facepull", name: "Face Pulls" }] };
    assert.deepEqual(T.savedRests(old, 1000).map((r) => r.id), ["facepull"]);
    assert.deepEqual(T.savedRests({ exercises: [] }, 1000), []);
  });
}

section("historyWeeks");
{
  const idx = [
    lift("makeup", iso(2026, 12, 10)),
    lift("pull", iso(2026, 12, 8)),
    lift("legs", iso(2026, 12, 7)), // Monday
    run(iso(2026, 12, 6)), // Sunday: the week before
    lift("push", iso(2026, 12, 1)),
    { id: "e", date: iso(2025, 12, 31), dayType: "event", mode: "event" },
    lift("push", iso(2025, 12, 20)),
  ];
  const w = T.historyWeeks(idx, at(2026, 12, 10));
  test("Mon-Sun groups, newest first, nothing lost", () => {
    assert.deepEqual(w.map((x) => x.title), ["This week", "Nov 30 – Dec 6", "Dec 29 – Jan 4", "Dec 15 – Dec 21, 2025"]);
    assert.deepEqual(w.flatMap((x) => x.entries), idx);
  });
  test("counts: makeups apart from lifts; runs and events named", () => {
    assert.deepEqual(w.map((x) => x.count), ["2 lifts, 1 makeup", "1 lift, 1 run", "1 event", "1 lift"]);
  });
  test("empty history: no weeks", () => assert.deepEqual(T.historyWeeks([], at(2026, 12, 10)), []));
}

section("Apple Health: what's left to send");
{
  const idx = [lift("push", iso(2026, 12, 10)), run(iso(2026, 12, 9)), lift("legs", iso(2026, 12, 8))].map((e, i) => ({ ...e, id: "abc"[i] }));
  test("unsentLifts: queued lifts still in history, newest first; runs and deleted ones ignored", () => {
    assert.deepEqual(T.unsentLifts({ queue: ["c", "b", "gone", "a"], asked: true }, idx).map((e) => e.id), ["a", "c"]);
    assert.deepEqual(T.unsentLifts(null, idx), []);
    assert.deepEqual(T.unsentLifts(T.NO_HEALTH, idx), []);
  });
  test("withQueued: add without duplicates, take out, keep the rest", () => {
    const h = { queue: ["a", "b"], asked: true };
    assert.deepEqual(T.withQueued(h, ["b", "c"], true), { queue: ["a", "b", "c"], asked: true });
    assert.deepEqual(T.withQueued(h, ["a", "z"], false), { queue: ["b"], asked: true });
    assert.deepEqual(h.queue, ["a", "b"]);
  });
  test("healthHandoff: one lift uses Log Lift, several use Backfill Lifts", () => {
    const ses = (id, day) => ({ id, date: iso(2026, 12, day), dayType: "push", mode: "gym", exercises: [{ name: "DB Bench Press", sets: [{ weight: 70, reps: 10 }] }] });
    const one = T.healthHandoff([ses("a", 10)], []);
    assert.ok(one.shortcut === "Log Lift" && JSON.parse(one.payload).startDate.startsWith("12/10/2026"));
    const two = T.healthHandoff([ses("a", 10), ses("b", 8)], []);
    assert.equal(two.shortcut, "Backfill Lifts");
    assert.deepEqual(JSON.parse(two.payload).workouts.map((w) => w.startDate.split(" ")[0]), ["12/8/2026", "12/10/2026"]);
  });
}

test("healthLifts: what the iPhone app saves, oldest first, runs and empty ones out", () => {
  const ses = (id, day, extra = {}) => ({ id, date: iso(2026, 12, day, 9), endDate: iso(2026, 12, day, 10), dayType: "push", mode: "gym", exercises: [{ name: "DB Bench Press", sets: [{ weight: 70, reps: 10 }] }], ...extra });
  const out = T.healthLifts([ses("b", 10), ses("a", 8, { mode: "calisthenics" }), ses("r", 9, { mode: "run" }), ses("e", 7, { exercises: [] })], []);
  assert.deepEqual(out.map((l) => [l.id, l.start, l.minutes, l.functional]), [["a", +new Date(iso(2026, 12, 8, 9)), 60, true], ["b", +new Date(iso(2026, 12, 10, 9)), 60, false]]);
  assert.ok(out.every((l) => l.calories > 0 && typeof l.name === "string"));
});

section("rest-timer alerts");
{
  const r = (id, until, extra = {}) => ({ id, until, total: 90, label: id.toUpperCase(), ...extra });
  test("restAlerts: running timers only", () => {
    const list = [r("a", 1000), r("b", 900, { doneAt: 1001 }), r("c", 60000), r("d", 90000, { doneAt: 1 })];
    assert.deepEqual(T.restAlerts(list, false, 1000), [{ id: "c", label: "C", until: 60000 }]);
  });
  test("restAlerts: on screen, called off for the last 5 seconds", () => {
    assert.equal(T.restAlerts([r("a", 10000)], true, 4999).length, 1);
    assert.equal(T.restAlerts([r("a", 10000)], true, 5000).length, 0);
    assert.equal(T.restAlerts([r("a", 10000)], false, 5000).length, 1);
  });
  const { tidyUrl } = await import("../src/push.js");
  test("tidyUrl: a pasted Cloudflare address, with or without https", () => {
    for (const t of ["ppl-timer.me.workers.dev", " https://ppl-timer.me.workers.dev/ ", "https://ppl-timer.me.workers.dev/x?y"]) {
      assert.equal(tidyUrl(t), "https://ppl-timer.me.workers.dev");
    }
    for (const t of ["", null, "ppl timer", "pppl", "http://ppl-timer.me.workers.dev", "javascript:alert(1)"]) assert.equal(tidyUrl(t), null, t);
  });
}

section("sheet backup status");
{
  const { syncStatus, isNetworkError } = await import("../src/sync-status.js");
  const now = at(2026, 12, 10).getTime();
  const H = 3600 * 1000;
  const st = (o) => syncStatus({ configured: true, now, lastSyncAt: now - H, ...o });
  const quiet = (s) => assert.ok(!s.problem && s.bar === "", s.text);
  test("nothing to do, no bar: synced, syncing, not set up", () => {
    quiet(st({}));
    assert.match(st({}).text, /^Synced \d+:\d\d [AP]M$/);
    assert.match(st({ lastSyncAt: now - 48 * H }).text, /^Synced Dec 8, /);
    quiet(st({ starting: true, pendingAt: [now - 90 * H], refused: true })); // first try of this launch
    assert.equal(st({ syncing: true, pendingAt: [now] }).text, "Syncing…");
    quiet(st({ configured: false, pendingAt: [now - 900 * H], refused: true }));
    assert.equal(st({ configured: false }).text, "Not set up");
  });
  test("changes waiting: quiet for a day, then a problem", () => {
    quiet(st({ pendingAt: [now - 23 * H], online: false }));
    assert.equal(st({ pendingAt: [now, now], online: false }).text, "2 changes waiting (offline)");
    assert.equal(st({ pendingAt: [now] }).text, "1 change waiting");
    const late = st({ pendingAt: [now, now - 25 * H] });
    assert.ok(late.problem && /behind/.test(late.bar) && /^2 changes waiting since Dec 9, /.test(late.text), late.text);
  });
  test("the sheet refusing changes is a problem at once; a bad connection isn't", () => {
    const s = st({ refused: true });
    assert.ok(s.problem && /error/.test(s.bar));
    assert.ok(st({ refused: true, syncing: true }).problem && st({ pendingAt: [now - 25 * H], syncing: true }).problem); // stays up through retries
    assert.ok(isNetworkError(new TypeError("Load failed")) && isNetworkError({ name: "AbortError" }));
    assert.ok(!isNetworkError(new Error("bad token")) && !isNetworkError(new SyntaxError("Unexpected token <")));
  });
}

/* ================= summary ================= */

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
