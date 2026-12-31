import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer,
} from "recharts";
import {
  Dumbbell, History as HistoryIcon, TrendingUp, Settings as SettingsIcon,
  Plus, Minus, X, Check, ChevronLeft, ChevronDown, ChevronUp, MoreVertical,
  Trash2, Pencil, Ban, RotateCcw, AlertTriangle, Loader2, ArrowUp, ArrowDown,
  Heart, Flame, ChevronRight, Shield, Scale,
} from "lucide-react";

/* ============================================================
   PPL Workout Tracker — single-file Claude artifact
   Storage: window.storage (async KV) with in-memory fallback.
   Keys: "config", "sessions-index", "session:{id}", "draft", "health",
         "records", "weights"
   ============================================================ */

/* ---------- storage adapter ---------- */

const memStore = new Map();

function nativeStorage() {
  try {
    if (typeof window !== "undefined" && window.storage && typeof window.storage.get === "function") {
      return window.storage;
    }
  } catch (e) { /* window not available */ }
  return null;
}

const store = {
  isNative() { return !!nativeStorage(); },
  // get() on a missing key throws in the artifact env — treat as "no data yet" (null).
  async get(key) {
    const ns = nativeStorage();
    try {
      if (ns) {
        const res = await ns.get(key);
        if (!res || res.value == null) return null;
        return JSON.parse(res.value);
      }
      if (!memStore.has(key)) return null;
      return JSON.parse(memStore.get(key));
    } catch (e) {
      return null;
    }
  },
  async set(key, value) {
    let str;
    try { str = JSON.stringify(value); } catch (e) { return false; }
    const ns = nativeStorage();
    if (ns) {
      try { await ns.set(key, str); return true; } catch (e) { return false; }
    }
    memStore.set(key, str);
    return true;
  },
  async remove(key) {
    const ns = nativeStorage();
    if (ns) {
      try { await ns.delete(key); } catch (e) { /* already gone */ }
      return;
    }
    memStore.delete(key);
  },
};

/* ---------- seed config ---------- */

export const SEED_CONFIG = {
  // QL-recovery program: daily reset + per-day warm-ups + per-day core (after lifts)
  // + a standing pre-run list for GPS runs.
  mobility: {
    v: 10,
    general: [
      { id: "dr-9090", name: "90/90 Breathing", dose: "1 min", note: "Feet on wall. Inhale 4s, exhale 8s." },
      { id: "dr-psoas", name: "Supine Psoas Stretch", dose: "R 90s · L 60s", note: "Edge of bed, opposite knee to chest, leg hangs." },
      { id: "dr-clam", name: "Right-Side Clam", dose: "45s", note: "Lie on L side. Open R knee, 3s hold, 10 reps." },
      { id: "dr-fig4", name: "Supine Figure-4", dose: "60s/side", note: "Ankle over knee, pull thigh in." },
      { id: "dr-hamstring", name: "Supine Hamstring Stretch", dose: "45s/side", note: "Towel around foot, leg to ceiling." },
      { id: "dr-twist", name: "Supine Spinal Twist", dose: "30s/side", note: "Knee across body, opposite arm out." },
      { id: "dr-butterfly", name: "Supine Butterfly", dose: "30s", note: "Progress check: soles together, knees fall out. R vs L symmetry." },
    ],
    push: [
      { id: "wu-p-breath", name: "90/90 Breathing", dose: "5–8 breaths", note: "Feet on wall, hips/knees 90°. Press heels in. Exhale mouth 5–8s, sigh at end. Inhale nose into lateral ribs. Pause 3–5s after exhale." },
      { id: "wu-p-pec", name: "LB Pec Release", dose: "45s/side", note: "Face wall, ball below collarbone near shoulder. Lean in, roll slowly. Hold tender spots 5–10s. Focus pec minor area." },
      { id: "wu-p-tspine", name: "Foam Roll T-Spine", dose: "45s", note: "Roller under mid-back, hands behind head. Extend over roller. Move 1 inch per segment. Low back stays still." },
      { id: "wu-p-needle", name: "Thread-the-Needle", dose: "6/side", note: "Hands & knees. Slide R hand under L arm, R shoulder drops. Reverse — rotate R hand to ceiling. Slow, feel mid-back." },
      { id: "wu-p-extrot", name: "Cable Ext. Rotations", dose: "15/arm", note: "Cable at elbow height, lightest. Sideways, far hand. Pin elbow at 90°. Rotate forearm out. Slow return.", gymOnly: true },
      { id: "wu-p-pushup", name: "Push-Ups", dose: "8–10", note: "Hands wider than shoulders. Chest to floor. 1s scap protraction at the top (push the floor away). Bench rehearsal." },
    ],
    pull: [
      { id: "wu-l-breath", name: "90/90 Breathing", dose: "5–8 breaths", note: "Feet on wall, hips/knees 90°. Press heels in. Exhale mouth 5–8s, sigh at end. Inhale nose into lateral ribs. Pause 3–5s after exhale." },
      { id: "wu-l-lats", name: "Foam Roll Lats", dose: "45s/side", note: "Side-lying, roller under armpit. Arm overhead, thumb up. Roll armpit to mid-ribcage. Hold tender spots 5–10s." },
      { id: "wu-l-deadbug", name: "Dead Bugs", dose: "2×8/side", note: "On back, arms up, knees 90°. Press low back flat. Lower opposite arm/leg. Teaches bracing for rows." },
      { id: "wu-l-slbridge", name: "SL Glute Bridge (L-first)", dose: "L 2×10 · R 1×10", note: "3s hold at top. Left first. Heel drive, ribs down, no lumbar arch. Hamstring cramp = shorten ROM. Only the left progresses until it matches right." },
      { id: "wu-l-sideplank", name: "Side Plank + Hip Abduction (L-first)", dose: "L 2×8 · R 1×8", note: "Left forearm down first. Top leg abducts, toes forward. Hip sags or rolls back = end set. Knee-bent regression OK (no kneecap load). Only the left progresses until it matches right." },
      { id: "wu-l-bandwalk", name: "Lateral Band Walk", dose: "10 steps/way", note: "Mini band above ankles, quarter-squat. Lead with heel, toes forward. Control trail leg. Stay low." },
      { id: "wu-l-quadrot", name: "Quad. T-Spine Rotations", dose: "8/side", note: "Hands & knees, R hand behind head. R elbow to L wrist, then to ceiling. Eyes follow. Hips stay square." },
      { id: "wu-l-scapdown", name: "Cable Scap Pull-Downs", dose: "12–15", note: "Cable high, lightest, wide bar. Arms extended. Pull scaps down & together without bending elbows. Hold 1s.", gymOnly: true },
      { id: "wu-l-sapd", name: "Cable SA Pull-Downs", dose: "12–15", note: "Cable high, light. Arms at shoulder height. Pull to thighs in arc, arms straight. Squeeze lats 1s. Slow return.", gymOnly: true },
    ],
    legs: [
      { id: "wu-g-breath", name: "90/90 Breathing", dose: "5–8 breaths", note: "Feet on wall, hips/knees 90°. Press heels in. Exhale mouth 5–8s, sigh at end. Inhale nose into lateral ribs. Pause 3–5s after exhale." },
      { id: "wu-g-tfl", name: "Foam Roll R TFL", dose: "60s", note: "Side-lying, roller just below front of hip bone (ASIS). Small rolls over the TFL bulb. Hold tender spots 10s. Releases lateral pelvic tilt contributor." },
      { id: "wu-g-slbridge", name: "SL Glute Bridge (L-first)", dose: "L 2×10 · R 1×10", note: "3s hold at top. Left first. Heel drive, ribs down, no lumbar arch. Hamstring cramp = shorten ROM. Only the left progresses until it matches right." },
      { id: "wu-g-sideplank", name: "Side Plank + Hip Abduction (L-first)", dose: "L 2×8 · R 1×8", note: "Left forearm down first. Top leg abducts, toes forward. Hip sags or rolls back = end set. Knee-bent regression OK (no kneecap load). Only the left progresses until it matches right." },
      { id: "wu-g-jumprope", name: "Jump Rope", dose: "3×60s · 30s rest", note: "Low two-foot skips, quiet landings on the balls of the feet, knees soft. Progress to alternating feet once it's smooth. Stop if the left arch or kneecap complains." },
      { id: "wu-g-bandwalk", name: "Lateral Band Walk", dose: "10 steps/way", note: "Mini band above ankles, quarter-squat. Lead with heel, toes forward. Control trail leg. Stay low." },
    ],
    // Pre-run. Standing, no equipment — after the lift-day warm-up or on its
    // own. Not routed through warmupItemsFor: nothing here should dedupe
    // against the daily reset.
    run: [
      { id: "wu-r-calf", name: "Curb Calf Raises", dose: "15 double + 8/side single", note: "Heel off a curb. Full stretch at the bottom, slow eccentric. Plantar-fascia loading, not just a warm-up." },
      { id: "wu-r-kickback", name: "Standing Glute Kickbacks", dose: "12/side · L first", note: "Hand on a pole. Kick straight back, 1s squeeze. Glute drives it — no lumbar arch." },
      { id: "wu-r-abduction", name: "Standing Hip Abduction", dose: "12/side · L first", note: "Same pole. Leg out to the side, toes forward, torso still." },
      { id: "wu-r-swings", name: "Leg Swings", dose: "10 F/B + 10 side/side per leg", note: "Hand on a pole. Controlled range, no bounce." },
      { id: "wu-r-strides", name: "Easy Jog + Strides", dose: "2 min jog · 3×15s", note: "2 min shuffle pace, then 3 strides: build over 5s to ~80%, hold 5–8s, ease off. Walk 30–45s between. Then real pace." },
      { id: "wu-r-lateral", name: "Lateral Shuffle + Carioca", dose: "2×15 m each way", note: "Low hips, quick feet, no crossing-step lean. Prep for the shuttles.", sportOnly: true },
    ],
    // The old checkbox core moved to config.core as real logged exercises
    // (v5). Side plank and SL glute bridge are back as L-first warm-ups on
    // pull + legs (v6) and remain the Phase 1→2 advancement testers: side-plank
    // R/L symmetry and SL bridge R/L parity.
    core: { push: [], pull: [], legs: [] },
  },
  // After-lifts core: real logged exercises in their own section, kept out of
  // the day's set counts. A performance-gated variant ladder: only the first
  // non-graduated rung is drafted; clearing a rung (every set at the rep
  // ceiling, two sessions running) offers the next variant — fresh id per
  // rung so histories are never spliced. The final rung has no progressesTo
  // and hands progression back to the normal +5 bump engine.
  core: [
    { id: "cchair-bent", name: "Captain's Chair Knee Raises", sets: 3, repMin: 8, repMax: 15, increment: 5, unit: "lb", loadType: "bodyweight-plus", current: 0, restSec: 90, progressesTo: "cchair-straight", note: "Forearms on pads, back on the rest — not a bar hang. Posterior tilt at the top, no swing, 3s lower; sloppy reps don't count. Stop if the right QL grips." },
    { id: "cchair-straight", name: "Captain's Chair Straight-Leg Raises", sets: 3, repMin: 8, repMax: 15, increment: 5, unit: "lb", loadType: "bodyweight-plus", current: 0, restSec: 90, progressesTo: "cchair-weighted", note: "Legs straight, same strictness. Add a 2s pause at the top before calling this rung cleared." },
    { id: "cchair-weighted", name: "Weighted Captain's Chair Raises", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "bodyweight-plus", current: 5, restSec: 90, note: "DB pinched between the feet. Normal +5 progression from here." },
    // Day extra, not a ladder rung: `day` drafts it alongside the active rung
    // on that day only. Timed + unilateral: seconds per side; loads bump +5.
    { id: "suitcase-carry", name: "Suitcase Carry", day: "legs", sets: 3, repMin: 30, repMax: 40, timed: true, unilateral: true, increment: 5, unit: "lb", loadType: "db-single", current: 50, restSec: 60, note: "One DB at your side, walk slow. Ribs stacked over pelvis, no lean. Seconds per side. Left hand = trains the right QL — do an extra set left-hand if time allows." },
  ],
  // Frequency / gating thresholds. Stored in config so they sync to the sheet
  // and can be hand-tuned; missing keys are backfilled from here at boot.
  rules: {
    staleDays: 8, // a muscle bucket this many days old is "stale" and jumps the queue
    returnAfterDays: 17, // exercise untouched this long -> "back from break" restart at 85/90%
    holdAfterDays: 12, // exercise untouched this long -> a would-be bump becomes a hold
    deloadEveryWeeks: 6, // consecutive >=2-lift weeks before a scheduled deload week is offered
    // deloadWeekOf ("YYYY-MM-DD" Monday) is stamped at runtime when one starts.
  },
  days: {
    push: [
      { id: "bench-db", name: "DB Bench Press", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "db-pair", current: 70, restSec: 120, warmupRamp: true },
      { id: "ohp-db", name: "Seated DB Shoulder Press", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "db-pair", current: 45, restSec: 120 },
      { id: "incline-db", name: "DB Incline Bench Press", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "db-pair", current: 45, restSec: 120 },
      { id: "lat-raise", name: "Lateral Raises", sets: 3, repMin: 12, repMax: 15, increment: 2.5, unit: "lb", loadType: "db-pair", current: 17.5, restSec: 90 },
      { id: "pushdown-rope", name: "Rope Pushdown", sets: 3, repMin: 10, repMax: 12, increment: 5, unit: "lb", loadType: "stack", current: 120, restSec: 90 },
    ],
    pull: [
      // Gated slot: proper pull vs supported fallback. bb-row is fresh — the
      // pre-injury barbell row history lives under another id and stays there.
      // row-csdb (single-arm) retired 2025-08: left-arm rows fire the right QL
      // via contralateral anti-rotation, muddying every check the gates read.
      { id: "bb-row", name: "Bent-Over Barbell Row", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "plate-loaded", barWeight: 45, current: 65, restSec: 120, warmupRamp: true, gated: true, replaces: "row-cs-bilat", gateStreak: 3, note: "3-1-3-0 tempo for the first 3 sessions" },
      { id: "row-cs-bilat", name: "Chest-Supported DB Row (bilateral)", sets: 3, repMin: 10, repMax: 12, increment: 5, unit: "lb", loadType: "db-pair", current: 55, restSec: 120, warmupRamp: true, note: "45° bench" },
      { id: "pulldown", name: "Lat Pulldown", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "stack", current: 120, restSec: 120 },
      { id: "shrug-db", name: "Seated DB Shrugs", sets: 3, repMin: 10, repMax: 12, increment: 5, unit: "lb", loadType: "db-pair", current: 75, restSec: 90 },
      { id: "facepull", name: "Face Pulls", sets: 3, repMin: 15, repMax: 20, increment: 5, unit: "lb", loadType: "stack", current: 115, restSec: 90 },
      { id: "curl-db", name: "Seated DB Bicep Curl", sets: 3, repMin: 10, repMax: 12, increment: 5, unit: "lb", loadType: "db-pair", current: 35, restSec: 90 },
    ],
    legs: [
      // Squat lineage, a three-level gated chain: back squat (streak >= 3) ->
      // goblet (last check passed) -> bilateral leg press. Fresh id on purpose —
      // the old "Squat" history lives under slpress and stays there. `current`
      // is the total incl. the 45 bar, same as rdl/bb-row.
      { id: "squat-hb-paused", name: "Paused High-Bar Back Squat", sets: 3, repMin: 8, repMax: 12, increment: 10, unit: "lb", loadType: "plate-loaded", barWeight: 45, current: 95, restSec: 120, warmupRamp: true, gated: true, replaces: "goblet", gateStreak: 3, note: "2s pause in the hole. Film the bar-only ramp set from behind — hips drifting left or right foot going light = goblet today." },
      { id: "goblet", name: "Goblet Squat", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "db-single", current: 50, restSec: 120, gated: true, replaces: "legpress" },
      { id: "legpress", name: "Leg Press (bilateral)", sets: 3, repMin: 10, repMax: 12, increment: 10, unit: "lb", loadType: "plate-loaded", current: 385, restSec: 120 },
      // Gated slot: RDL (streak >= 6) vs the back extension holding its place.
      // Fresh id on purpose — backext-45 WAS the RDL through July and keeps
      // that history; resurrecting it would splice two movements together.
      { id: "rdl", name: "Romanian Deadlift", sets: 3, repMin: 8, repMax: 12, increment: 10, unit: "lb", loadType: "plate-loaded", barWeight: 45, current: 95, restSec: 120, warmupRamp: true, gated: true, replaces: "backext-45", gateStreak: 6, note: "3s eccentric for the first 3 sessions" },
      { id: "backext-45", name: "45° Back Extension", sets: 3, repMin: 12, repMax: 12, increment: 5, unit: "lb", loadType: "bodyweight-plus", current: 50, restSec: 90 },
      // stepup-db replaced slpress and calf-sl-standing replaced calf-seated
      // (2026-11); the retired entries live in config.retired.
      { id: "stepup-db", name: "DB Step-Up", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "db-single", current: 20, unilateral: true, restSec: 90, note: "Goblet-hold. Box ~knee height. Drive through the top heel, no push-off from the back foot. Left first." },
      { id: "slcurl", name: "Single-Leg Curl", sets: 3, repMin: 10, repMax: 12, increment: 5, unit: "lb", loadType: "machine", current: 60, unilateral: true, restSec: 90 },
      { id: "calf-sl-standing", name: "Single-Leg Standing Calf Raise", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "db-single", current: 0, unilateral: true, restSec: 90, note: "Off a step. Full heel stretch at the bottom, 1s pause at top, 3s lower. DB in the same-side hand once set 1 hits 12 at bodyweight. Other hand on a rail for balance only." },
    ],
  },
  calisthenics: {
    push: [
      { id: "cal-pushup", name: "Push-Ups", sets: 3, amrap: true, note: "Progress: feet-elevated → decline as reps climb", restSec: 120 },
      { id: "cal-pike", name: "Pike Push-Ups", sets: 3, repMin: 8, repMax: 12, note: "Shoulder-press stand-in", restSec: 90 },
      { id: "cal-diamond", name: "Diamond Push-Ups", sets: 3, repMin: 10, repMax: 12, note: "Triceps focus", restSec: 90 },
      { id: "cal-yraise", name: "Prone Y-Raises", sets: 3, repMin: 15, repMax: 15, note: "Lateral/rear-delt stand-in — limited overload, keep it slow and strict", restSec: 90 },
    ],
    pull: [
      { id: "cal-pullup", name: "Pull-Ups", sets: 3, amrap: true, needsBar: true, fallback: "No bar: table inverted rows", restSec: 120 },
      { id: "cal-scap", name: "Scapular Pulls", sets: 3, repMin: 8, repMax: 8, needsBar: true, fallback: "No bar: towel rows (slow)", restSec: 90 },
      { id: "cal-chinup", name: "Chin-Ups", sets: 3, amrap: true, needsBar: true, note: "Biceps emphasis", fallback: "No bar: towel curls / backpack curls", restSec: 120 },
      { id: "cal-tw", name: "Prone T-W Raises", sets: 3, repMin: 15, repMax: 15, note: "Face-pull stand-in", restSec: 90 },
    ],
    legs: [
      { id: "cal-split", name: "Supported Split Squats", sets: 3, repMin: 10, repMax: 12, unilateral: true, note: "Hold a doorframe/chair. Knee-friendly depth — stop if right QL flares.", restSec: 120 },
      { id: "cal-bridge", name: "Single-Leg Glute Bridge", sets: 3, repMin: 12, repMax: 12, unilateral: true, note: "3-second hold at the top", restSec: 90 },
      { id: "cal-slide", name: "Sliding / Heel-Walk Leg Curls", sets: 3, repMin: 8, repMax: 10, note: "Socks on smooth floor, or slow heel-walks from bridge", restSec: 90 },
      { id: "cal-calf", name: "Single-Leg Calf Raises", sets: 3, repMin: 15, repMax: 15, unilateral: true, note: "Full stretch at the bottom, pause at the top", restSec: 90 },
      { id: "cal-wallsit", name: "Wall Sit", sets: 2, repMin: 45, repMax: 45, timed: true, restSec: 90 },
    ],
  },
  // One-time boot migrations already reflected in this seed.
  migrations: { legsSwapNov2026: true },
};

/* One-time legs swap for stored configs (exported for tests). Back squat
   heads the squat chain (squat -> goblet -> legpress moves to the front),
   stepup-db takes slpress's slot, calf-sl-standing takes calf-seated's,
   suitcase-carry joins the after-lifts core as a legs-day extra.
   The removed entries are kept whole in config.retired so they can be
   restored; their sessions and records are untouched. Every other entry is
   carried over as the same object. Guarded by config.migrations so a later
   deliberate edit is never undone; returns the same object when there is
   nothing to do. */
export function migrateLegsSwapNov2026(c) {
  if (!c || !c.days || (c.migrations && c.migrations.legsSwapNov2026)) return c;
  const seedOf = (id) => SEED_CONFIG.days.legs.find((e) => e.id === id);
  const retired = { ...(c.retired || {}) };
  let legs = [...(c.days.legs || [])];
  const swap = (oldId, newId, anchorId) => {
    let i = legs.findIndex((e) => e.id === oldId);
    if (i >= 0) {
      retired[oldId] = legs[i];
      legs.splice(i, 1);
    } else {
      i = legs.findIndex((e) => e.id === anchorId);
    }
    if (!legs.some((e) => e.id === newId)) legs.splice(i < 0 ? legs.length : i, 0, seedOf(newId));
  };
  swap("slpress", "stepup-db", "slcurl");
  swap("calf-seated", "calf-sl-standing", null);
  const chain = ["squat-hb-paused", "goblet", "legpress"];
  const head = chain.map((id) => legs.find((e) => e.id === id) || (id === "squat-hb-paused" ? seedOf(id) : null)).filter(Boolean);
  legs = [...head, ...legs.filter((e) => !chain.includes(e.id))];
  // Suitcase carry joins the after-lifts core (legs only). A config with no
  // core yet gets it from the core-ladder seed step instead.
  const carry = SEED_CONFIG.core.find((e) => e.id === "suitcase-carry");
  const core = Array.isArray(c.core) && !c.core.some((e) => e.id === carry.id) ? [...c.core, carry] : c.core;
  return {
    ...c,
    days: { ...c.days, legs },
    ...(core !== undefined ? { core } : {}),
    retired,
    migrations: { ...(c.migrations || {}), legsSwapNov2026: true },
  };
}

/* ---------- constants & small utils ---------- */

const DAY_KEYS = ["push", "pull", "legs"];
const EVENT_LABEL = { golf: "Golf", bowling: "Bowling", softball: "Softball" };
const DAY_LABEL = { push: "Push", pull: "Pull", legs: "Legs", upper: "Upper", run: "Run", event: "Event", makeup: "Makeup" };
// "Push day", but "Makeup session": a makeup isn't a day of the split.
export const dayPhrase = (dayType) => (dayType === "makeup" ? "Makeup session" : `${DAY_LABEL[dayType] || dayType} day`);
const LOAD_LABEL = {
  "db-pair": "per DB", "db-single": "DB", stack: "stack",
  machine: "machine", "plate-loaded": "loaded", "bodyweight-plus": "BW +",
};
const LOAD_TYPES = ["db-pair", "db-single", "stack", "machine", "plate-loaded", "bodyweight-plus"];

/* Warm-up / core compliance. Item lists are derived from config.mobility the
   same way everywhere so the logging screen and the saved session agree. */
function mobilityFilter(items, mode) {
  return (items || []).filter((it) => !(mode === "calisthenics" && it.gymOnly));
}
// makeupItems (makeup only): the drills generated from its exercises — see makeupWarmup.
export function warmupItemsFor(mobility, dayType, mode, makeupItems = []) {
  if (!mobility) return { general: [], day: [] };
  const general = mobilityFilter(mobility.general, mode);
  // An item listed in the daily reset wins the dupe battle with the day warm-up.
  // Upper has no list of its own: merge push + pull, deduped by name.
  const days = dayType === "upper" ? ["push", "pull"] : [dayType];
  const source = dayType === "makeup" ? makeupItems : days.flatMap((k) => mobility[k] || []);
  const names = new Set(general.map((it) => it.name.trim().toLowerCase()));
  const day = [];
  for (const it of mobilityFilter(source, mode)) {
    const key = it.name.trim().toLowerCase();
    if (names.has(key)) continue;
    names.add(key);
    day.push(it);
  }
  return { general, day };
}
function coreItemsFor(mobility, dayType, mode) {
  if (!mobility || !mobility.core || dayType === "makeup") return []; // makeup core is opt-in, picked as exercises
  const source = dayType === "upper" ? [...(mobility.core.push || []), ...(mobility.core.pull || [])] : mobility.core[dayType];
  const seen = new Set();
  return mobilityFilter(source, mode).filter((it) => {
    const key = it.name.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
// Pre-run checklist snapshot, same shape as a lift session's `warmup` so
// History and the session viewer render it unchanged. Null when there's no
// list (older config) or no checklist state was passed.
// sportOnly items (lateral prep for the shuttles) show on sport runs only.
export function runWarmupItems(mobility, kind) {
  const items = mobility && Array.isArray(mobility.run) ? mobility.run : [];
  return items.filter((it) => kind === "sport" || !it.sportOnly);
}
export function runWarmupSnapshot(mobility, warmupDone, kind) {
  const items = runWarmupItems(mobility, kind);
  if (!warmupDone || items.length === 0) return null;
  return items.map((it) => ({ id: it.id, name: it.name, done: !!warmupDone[it.id] }));
}
// "2×10/side" → 2 rounds, "3×30–40yd/side" → 3. No leading count = one yes/no round —
// which is also how anything hard to count (carries, holds) gets credit: a round done is a round done.
function doseRounds(dose) {
  const m = /^(\d+)\s*[×x]/.exec(dose || "");
  return m ? Math.max(1, Number(m[1])) : 1;
}
const CHART = { line: "#65a30d", vol: "#71717a", grid: "#27272a", tick: "#71717a", surface: "#18181b", cursor: "#3f3f46" };

/* ---------- themes (designed + WCAG-verified) ----------
   Base classes stay dark-theme Tailwind; the active theme overrides them via
   generated CSS. "paper" is the light default; "dark" is the refined dark. */
const THEMES = {
  paper: {
    scheme: "light",
    page: "#F3F0E8", pageGlass: "#F3F0E8EB", card: "#FFFDF8", well: "#EDE8DC",
    btn: "#E6E0D2", segActive: "#938E7C", line: "#E2DACA", line2: "#CCC3AF",
    ink: "#221F19", ink2: "#443F33", ink3: "#5D5646", ink4: "#6A634F", ink5: "#979078",
    accent: "#4F6E11", onAccent: "#FDFCF7", accentText: "#3E5610",
    warn: "#C0620C", warnText: "#96490A", danger: "#A62B22", success: "#1C7A54",
    chartLine: "#4F6E11", chartVol: "#8B8471", chartGrid: "#E6DFD0", chartTick: "#6A634F",
  },
  dark: {
    scheme: "dark",
    page: "#121215", pageGlass: "#121215EB", card: "#1C1C20", well: "#161619",
    btn: "#27272C", segActive: "#3E3E45", line: "#2C2C32", line2: "#3C3C44",
    ink: "#FAFAFA", ink2: "#E3E3E8", ink3: "#B0B0B8", ink4: "#90909A", ink5: "#6E6E78",
    accent: "#A3E635", onAccent: "#0C1004", accentText: "#BEF264",
    warn: "#FBBF24", warnText: "#FCD34D", danger: "#F87171", success: "#34D399",
    chartLine: "#65A30D", chartVol: "#8A8A94", chartGrid: "#2E2E35", chartTick: "#9C9CA6",
  },
};

function themeCss(t) {
  return `
html{color-scheme:${t.scheme}}
.bg-black{background:${t.page}!important}
[class*="bg-black/90"],[class*="bg-zinc-950/90"]{background:${t.pageGlass}!important}
.bg-zinc-900{background:${t.card}!important}
.bg-zinc-950{background:${t.well}!important}
.bg-zinc-800{background:${t.btn}!important}
.bg-zinc-700{background:${t.segActive}!important}
[class*="active:bg-zinc-800"]:active,[class*="active:bg-zinc-700"]:active{background:${t.line2}!important}
[class*="active:bg-lime-300"]:active{background:${t.accent}!important}
.border-zinc-800{border-color:${t.line}!important}
.border-zinc-700,.border-zinc-600{border-color:${t.line2}!important}
[class*="divide-zinc-800"]>*{border-color:${t.line}!important}
.text-zinc-50,.text-zinc-100{color:${t.ink}!important}
.text-zinc-200,.text-zinc-300{color:${t.ink2}!important}
.text-zinc-400{color:${t.ink3}!important}
.text-zinc-500{color:${t.ink4}!important}
.text-zinc-600{color:${t.ink5}!important}
.bg-lime-400{background:${t.accent}!important;color:${t.onAccent}!important}
.bg-lime-400 .text-black{color:${t.onAccent}!important}
.text-lime-400,.text-lime-300{color:${t.accentText}!important}
.border-lime-400,[class*="border-lime-400/50"],[class*="border-lime-400/40"]{border-color:${t.accent}!important}
.text-amber-400,.text-amber-300{color:${t.warnText}!important}
[class*="border-amber-400"]{border-color:${t.warn}!important}
.text-red-400,.text-red-300{color:${t.danger}!important}
.border-red-500,[class*="border-red-900"]{border-color:${t.danger}!important}
.bg-red-500{background:${t.danger}!important}
.bg-green-500{background:${t.success}!important}
.text-green-400{color:${t.success}!important}
`;
}

const AUTO_FINISH_MS = 3 * 3600 * 1000; // idle threshold before an open workout self-finishes
const round2 = (n) => Math.round(n * 100) / 100;
const fmtW = (n) => (n == null || Number.isNaN(Number(n)) ? "—" : String(round2(Number(n))));
const pad2 = (n) => String(n).padStart(2, "0");
const makeSessionId = (d) =>
  `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
const uid = () => Math.random().toString(36).slice(2, 8);

function shortDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
function fullDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}
function daysAgo(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "1d ago";
  return `${days}d ago`;
}
const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
const byDateAsc = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/* ---------- e1RM + plate math (exported for tests) ---------- */

// Epley estimate; most reliable in the 2-10 rep range.
export const epleyE1rm = (w, r) => (Number(w) > 0 && Number(r) > 0 ? Math.round(Number(w) * (1 + Number(r) / 30)) : 0);
// Per-set e1RM for an exercise row; timed sets log seconds, not reps, so none.
export const setE1rm = (set, ex) => (ex && ex.timed ? 0 : epleyE1rm(Number(set.weight) || 0, setEffectiveReps(set, !!(ex && ex.unilateral))));

// Warm-up ramp: light bar/DBs, then 50% and 75% of the working weight,
// snapped to the exercise's real-world increment.
export function rampWeights(working, increment) {
  if (!(Number(working) > 0)) return null;
  const inc = Number(increment) > 0 ? Number(increment) : 5;
  const snap = (x) => Math.max(inc, Math.round(x / inc) * inc);
  return { half: round2(snap(working * 0.5)), threeQ: round2(snap(working * 0.75)) };
}

// Per-side plate breakdown for a total loaded weight. Plate sizes match
// what's actually on hand — no 35s.
// `barWeight` is the empty bar's own weight (e.g. 45 for a standard Olympic
// barbell) — it doesn't sit on either side, so it comes off the total before
// splitting the rest across the two sides.
export function plateBreakdown(total, barWeight = 0) {
  const bar = Number(barWeight) > 0 ? Number(barWeight) : 0;
  const side = ((Number(total) || 0) - bar) / 2;
  if (side <= 0) return "";
  const plates = [45, 25, 10, 5, 2.5];
  let rem = side;
  const parts = [];
  for (const p of plates) {
    const n = Math.floor((rem + 0.001) / p);
    if (n > 0) {
      parts.push(n > 1 ? `${n}×${fmtW(p)}` : fmtW(p));
      rem = round2(rem - n * p);
    }
  }
  if (rem > 0.09) parts.push(`+${fmtW(rem)}`);
  return parts.join(" + ");
}

function fmtClock(totalSec) {
  const s = Math.max(0, Math.round(totalSec));
  return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
}

// Run durations: M:SS under an hour, H:MM:SS over.
function fmtDur(totalSec) {
  const s = Math.max(0, Math.round(totalSec));
  if (s < 3600) return fmtClock(s);
  return `${Math.floor(s / 3600)}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`;
}

function fmtPace(seconds, miles) {
  if (!(Number(miles) > 0.05) || !(Number(seconds) > 0)) return "—";
  const sp = Math.round(Number(seconds) / Number(miles));
  return `${Math.floor(sp / 60)}:${pad2(sp % 60)}/mi`;
}

export function runHeadline(run) {
  if (runKindOf(run) === "sport") {
    const sp = run.sport || {};
    return `Sport · strides ${sp.strides || 0}/${SPORT_TARGETS.strides} · shuttles ${sp.shuttles || 0}/${SPORT_TARGETS.shuttles}`
      + (sp.phase === 3 ? ` · bounds ${sp.bounds || 0}/${SPORT_TARGETS.bounds}` : "");
  }
  const pace = fmtPace(run.seconds, run.miles);
  return `${fmtW(run.miles)} mi · ${fmtDur(run.seconds)}${pace !== "—" ? ` · ${pace}` : ""}`;
}

/* ---------- run kinds: easy vs sport (exported for tests) ----------
   A run record (or index entry, via runKind) with no kind is an easy run —
   every run logged before kinds existed. No migration. */
export function runKindOf(runOrEntry) {
  if (!runOrEntry) return "easy";
  return (runOrEntry.kind || runOrEntry.runKind) === "sport" ? "sport" : "easy";
}
export const SPORT_TARGETS = { strides: 6, shuttles: 4, bounds: 3 };
// Session-count progression. Derived from history, never stored as state;
// saveRun snapshots it onto run.sport.phase so history shows what was prescribed.
export const SPORT_PHASES = {
  1: { strides: "~80%", shuttles: "~75% — plant and go, no hard cuts", bounds: false },
  2: { strides: "~90%", shuttles: "Full effort", bounds: false },
  3: { strides: "Full effort", shuttles: "Full effort", bounds: true },
};
// Sport runs strictly before `beforeIso` (default: all of them). 0–3 → 1, 4–7 → 2, 8+ → 3.
export function sportPhase(index, beforeIso) {
  const prior = (index || []).filter((e) => e && e.dayType === "run" && runKindOf(e) === "sport" && (!beforeIso || e.date < beforeIso)).length;
  return prior >= 8 ? 3 : prior >= 4 ? 2 : 1;
}
// Sport sessions may skip distance (shuttles in a park, no GPS route); time is always required.
export function runInputValid(kind, miles, seconds) {
  if (!(Number(seconds) > 0)) return false;
  return kind === "sport" ? Number(miles) >= 0 : Number(miles) > 0;
}
export function makeRunRecord({ miles, seconds, splits, source, kind, sport, phase }) {
  const run = { miles, seconds, splits: splits && splits.length ? splits : undefined, source, kind: kind === "sport" ? "sport" : "easy" };
  if (run.kind !== "sport") return run;
  const n = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
  const sp = sport || {};
  return {
    ...run,
    sport: {
      phase,
      strides: n(sp.strides, SPORT_TARGETS.strides),
      shuttles: n(sp.shuttles, SPORT_TARGETS.shuttles),
      bounds: phase === 3 ? n(sp.bounds, SPORT_TARGETS.bounds) : 0,
    },
  };
}

/* ---------- progression logic (exported for tests) ---------- */

// Weaker-side reps for a logged set; unilateral progression gates on min(L, R).
export function setEffectiveReps(set, unilateral) {
  if (unilateral) return Math.min(Number(set.repsL) || 0, Number(set.repsR) || 0);
  return Number(set.reps) || 0;
}

// A weight drop of roughly 5-10%, snapped to the exercise's increment.
export function deloadTarget(current, increment) {
  const inc = Number(increment) > 0 ? Number(increment) : 5;
  let t = Math.floor((current * 0.925) / inc) * inc;
  if (t >= current) t = current - inc;
  if (current - t > current * 0.10 && t + inc < current) t += inc; // pull back inside ~10% when possible
  return Math.max(inc, round2(t));
}

// Hold-session working weight: current working weight × rules.holdPct
// (default 0.85 for ramped-compound lifts, 0.90 otherwise — same split the
// break-modifier "back from break" restart already uses), snapped to the
// increment, never a no-op.
export function holdTarget(ex, rules) {
  const pct = Number(rules && rules.holdPct) > 0 ? Number(rules.holdPct) : (ex.warmupRamp ? 0.85 : 0.90);
  return roundToIncrement((Number(ex.current) || 0) * pct, ex.increment, ex.current);
}

// Nearest multiple of increment; when that lands exactly on `avoid` (the
// current weight), step down one increment so a restart is never a no-op.
export function roundToIncrement(value, increment, avoid) {
  const inc = Number(increment) > 0 ? Number(increment) : 5;
  let t = Math.round(value / inc) * inc;
  if (avoid != null && Math.abs(t - avoid) < 0.001) t -= inc;
  return Math.max(inc, round2(t));
}

// perfs: newest-first performances of ONE exercise (each { sets, hold? }).
// A "hold" session (CNS-limited day, loads deliberately reduced) counts as
// recent exposure for the break clock below — it's still real time under the
// bar — but stays invisible to bump/build/deload progression: `real` (perfs
// with hold perfs stripped out) is what set 1/floor/streak logic reasons
// about, so a hold day can never trigger a bump, count as a floor failure,
// or feed the deload streak.
// Rules (on `real`): set 1 at the ceiling AND all sets at/above the floor ->
// bump; set 1 at the ceiling but a set under the floor -> hold & rebuild;
// set 1 under the ceiling, all in range -> hold & add reps;
// 2+ consecutive sessions AT THE CURRENT WEIGHT with MULTIPLE sets under the
// floor -> suggest a drop. Failures at a different (older) weight say nothing
// about the current one, so they break the streak — otherwise taking a deload
// would chain straight into the next suggestion after a single rebuild session.
// opts { now, rules, gateOpen }: with `now`, break rules run first — an
// exercise untouched >= returnAfterDays restarts at 85% (ramped compound) /
// 90%, and one untouched >= holdAfterDays turns a would-be bump into a hold.
// "Untouched" is measured from perfs[0] (newest of any kind, holds included),
// not from `real[0]` — a hold session today keeps the clock fresh even
// though it can't otherwise move progression.
// gateOpen === false (a closed QL gate at session start) also blocks bumps.
export function computeSuggestion(ex, perfs, opts = {}) {
  if (!Array.isArray(perfs) || perfs.length === 0) return null;
  const real = perfs.filter((p) => !p.hold);
  if (real.length === 0) return null;
  const last = real[0];
  if (!last || !Array.isArray(last.sets) || last.sets.length === 0) return null;
  const cur = Number(ex.current) || 0;
  const repsOf = (perf) => perf.sets.map((s) => setEffectiveReps(s, ex.unilateral));

  const rules = opts.rules || {};
  const daysSince = opts.now ? calDaysBetween(perfs[0].date, opts.now) : 0;
  const returnAfter = Number(rules.returnAfterDays) > 0 ? Number(rules.returnAfterDays) : 17;
  const holdAfter = Number(rules.holdAfterDays) > 0 ? Number(rules.holdAfterDays) : 12;
  if (opts.now && cur > 0 && daysSince >= returnAfter) {
    const target = roundToIncrement(cur * (ex.warmupRamp ? 0.85 : 0.90), ex.increment, cur);
    return { kind: "return", target, label: `Back from break → ${fmtW(target)}` };
  }

  let streak = 0;
  for (const perf of real) {
    const below = repsOf(perf).filter((v) => v < ex.repMin).length;
    const topW = Math.max(...perf.sets.map((s) => Number(s.weight) || 0));
    if (below >= 2 && Math.abs(topW - cur) < 0.01) streak += 1; else break;
  }
  if (streak >= 2) {
    const target = deloadTarget(cur, ex.increment);
    return { kind: "deload", target, label: `Drop to ${fmtW(target)}?` };
  }

  const vals = repsOf(last);
  if (vals[0] >= ex.repMax && vals.every((v) => v >= ex.repMin)) {
    if (opts.now && daysSince >= holdAfter) {
      return { kind: "hold", target: cur, stale: true, label: `Hold — ${holdAfter}+ days` };
    }
    if (opts.gateOpen === false) {
      return { kind: "hold", target: cur, stale: true, label: "Bump held — QL gate" };
    }
    const target = round2(cur + (Number(ex.increment) || 0));
    return { kind: "bump", target, label: `Go to ${fmtW(target)}` };
  }
  if (vals.some((v) => v < ex.repMin)) {
    return { kind: "build", target: cur, label: `Stay at ${fmtW(cur)} — build sets to ${ex.repMin}+` };
  }
  return { kind: "hold", target: cur, label: `Stay at ${fmtW(cur)} — add reps` };
}

// sessions: newest-first list of full session objects for one dayType+mode.
export function findRecentPerfs(sessions, exerciseId, limit = 4) {
  const out = [];
  for (const s of sessions) {
    const ex = (s.exercises || []).find((e) => e.exerciseId === exerciseId && e.sets && e.sets.length > 0);
    if (ex) {
      out.push({ date: s.date, sessionId: s.id, sets: ex.sets, note: ex.note || "", hold: !!s.hold });
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function findLastPerf(sessions, exerciseId) {
  return findRecentPerfs(sessions, exerciseId, 1)[0] || null;
}

/* ---------- frequency clocks: which day is next (exported for tests) ---------- */

// Lifting sessions drive the clocks; runs and events sit outside them.
export const isLiftEntry = (e) => !!e && e.mode !== "run" && e.mode !== "event";
// Sessions that count as a training day (week status, deload counter). A
// makeup is real lifting, so it stays an isLiftEntry and feeds exercise
// history, but it finishes an earlier day rather than being one of its own.
export const isSplitSession = (e) => isLiftEntry(e) && e.dayType !== "makeup";

// Calendar-day difference in local time, so "day 11" flips at midnight the way
// a person counts it. (daysAgo() elsewhere uses 24h blocks; the clocks can't —
// upper-vs-push tie-breaking relies on same-day sessions tying exactly.)
export function calDaysBetween(iso, now = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return Infinity;
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

// No "makeup" here on purpose: a makeup never resets a clock.
const BUCKET_COVERS = { push: ["push"], pull: ["pull"], legs: ["legs"], upper: ["push", "pull"] };

/* Three clocks — push, pull, legs — each reading days since that bucket was
   last trained (an Upper day resets both push and pull). The suggestion is
   whichever candidate clears the oldest clock; `upper` is a candidate only
   when push and pull are BOTH stale, valued at max(age.push, age.pull).
   Trained every 2-3 days this reproduces PPL with no rotation state; after a
   layoff it self-heals stalest-first; at ~2x/week it settles into Legs/Upper.
   Ties: legs > upper > push > pull. Upper's value always equals the staler of
   push/pull, so it must outrank them to ever fire; legs outranks upper so a
   fully stale board clears the legs clock first. */
export function pickNextDay(index, now = new Date(), rules) {
  const staleDays = Number(rules && rules.staleDays) > 0 ? Number(rules.staleDays) : 8;
  const age = { push: Infinity, pull: Infinity, legs: Infinity };
  for (const e of index) {
    if (!isLiftEntry(e)) continue;
    const covers = BUCKET_COVERS[e.dayType];
    if (!covers) continue;
    const d = calDaysBetween(e.date, now);
    for (const b of covers) if (d < age[b]) age[b] = d;
  }
  if (DAY_KEYS.every((b) => age[b] === Infinity)) {
    return { day: "push", reason: "rotation", age }; // empty history: PPL starts at Push
  }
  const stale = DAY_KEYS.filter((b) => age[b] >= staleDays);
  const candidates = DAY_KEYS.map((b) => ({ day: b, clears: age[b] }));
  if (age.push >= staleDays && age.pull >= staleDays) {
    candidates.push({ day: "upper", clears: Math.max(age.push, age.pull) });
  }
  const RANK = { pull: 0, push: 1, upper: 2, legs: 3 };
  candidates.sort((a, b) => (a.clears === b.clears ? RANK[b.day] - RANK[a.day] : b.clears - a.clears));
  return { day: candidates[0].day, reason: stale.length > 0 ? "stale" : "rotation", age };
}

/* ---------- week status: Mon-Sun frequency accounting (exported for tests) ---------- */

// Local-midnight Monday of the week containing d.
export function weekStartOf(d) {
  const dow = (d.getDay() + 6) % 7; // Mon=0 … Sun=6
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
}

/* Lifting sessions per Mon-Sun week, current week last in `last4`.
   State is pace-based, not raw-count-based, so Monday doesn't read as a
   failure: ok = 3 hit or comfortably reachable; floor = tight (would need
   to lift essentially every remaining day); below = 3 is mathematically
   gone. weeksUnder3 counts completed weeks outright, but the in-progress
   week only once it can no longer reach 3. */
export function weekStatus(index, now = new Date()) {
  const ws = weekStartOf(now);
  const starts = [3, 2, 1, 0].map((k) => new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() - 7 * k));
  const counts = starts.map((s) => {
    const end = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7);
    return index.filter((e) => {
      if (!isSplitSession(e)) return false;
      const t = new Date(e.date);
      return t >= s && t < end;
    }).length;
  });
  const thisWeek = counts[3];
  const daysLeft = 7 - ((now.getDay() + 6) % 7); // remaining days, today included
  const needed = Math.max(0, 3 - thisWeek);
  const state = thisWeek >= 3 ? "ok" : needed > daysLeft ? "below" : needed >= daysLeft - 1 ? "floor" : "ok";
  const weeksUnder3 = counts.slice(0, 3).filter((n) => n < 3).length + (needed > daysLeft ? 1 : 0);
  return { thisWeek, last4: counts, weeksUnder3, state };
}

/* ---------- QL checks: streak, gates, prompt selection (exported for tests) ---------- */

const QL_MIN_HOURS = 12;
const QL_MAX_HOURS = 120;

// QL-bearing entries (ql !== undefined), newest first, excluding entries too
// fresh for their prompt to have fired — a <12h pending check must not close
// gates or zero the streak when there was never a chance to answer it.
export function qlBearingEntries(index, now = new Date()) {
  const cutoff = now.getTime() - QL_MIN_HOURS * 3600000;
  return index
    .filter((e) => e.ql !== undefined && new Date(e.date).getTime() <= cutoff)
    .sort(byDateDesc);
}

// Consecutive "same-or-better" answers, newest backward. A pending (null),
// dismissed, or "worse" entry breaks it — a skipped or expired check is not a pass.
export function qlStreak(index, now = new Date()) {
  let n = 0;
  for (const e of qlBearingEntries(index, now)) {
    if (e.ql === "same-or-better") n += 1;
    else break;
  }
  return n;
}

/* Per-exercise QL gate. An exercise with gateStreak needs the shared streak
   at that length (RDL 6, BB row 3); a plain gated exercise needs the most
   recent check to be a pass (goblet). Non-gated exercises are always open. */
export function gateOpenFor(ex, index, now = new Date()) {
  if (!ex || !ex.gated) return true;
  if (Number(ex.gateStreak) > 0) return qlStreak(index, now) >= Number(ex.gateStreak);
  const latest = qlBearingEntries(index, now)[0];
  return !!latest && latest.ql === "same-or-better";
}

// Short reason string for held rows and gate badges.
export function gateReason(ex, index, now = new Date()) {
  if (Number(ex.gateStreak) > 0) return `streak ${qlStreak(index, now)}/${Number(ex.gateStreak)}`;
  const latest = qlBearingEntries(index, now)[0];
  if (!latest) return "no QL check yet";
  if (latest.ql === null) return "last QL check pending";
  if (latest.ql === "worse") return "last QL check worse";
  if (latest.ql === "dismissed") return "last QL check skipped";
  return "last QL check passed";
}

/* Boot-time prompt selection: the newest unanswered check prompts if it sits
   inside the 12-120h window; ALL older unanswered ones are dismissed so they
   break the streak instead of dangling at null forever. */
export function qlPromptPick(index, now = new Date()) {
  const nulls = index.filter((e) => e.ql === null).sort(byDateDesc);
  if (nulls.length === 0) return { prompt: null, dismissIds: [] };
  const hrs = (now.getTime() - new Date(nulls[0].date).getTime()) / 3600000;
  return {
    prompt: hrs >= QL_MIN_HOURS && hrs <= QL_MAX_HOURS ? nulls[0] : null,
    dismissIds: nulls.slice(1).map((e) => e.id),
  };
}

// Prompt copy names the session that needs the check.
export function qlPromptText(entry) {
  if (entry.dayType === "run") return `After your run ${fullDate(entry.date)} — how's the right QL today?`;
  if (entry.dayType === "event") return `After ${(entry.headline || "the event").toLowerCase()} ${fullDate(entry.date)} — how's the right QL today?`;
  return `${dayPhrase(entry.dayType)} ${shortDate(entry.date)} — how's the right QL today?`;
}

/* Gated-slot evaluation for a fresh draft. A gated lift is active only when
   its gate is open AND its swap has been accepted once (offer-tap); the
   fallback skips while the proper lift is active. Rows that already carry
   logged sets are never touched (reopen flow). Mutates and returns the list.
   Chains (squat -> goblet -> legpress): an active lift skips its whole
   fallback chain, and a swapped-out gated fallback is not re-evaluated —
   its own gate must not resurrect it or its fallback. */
export function applyGateSlots(exercises, index, now = new Date()) {
  const swapped = new Set();
  for (const de of exercises) {
    if (!de.gated || (de.sets && de.sets.length > 0) || swapped.has(de)) continue;
    const open = gateOpenFor(de, index, now);
    de.gateOpen = open;
    de.gateReason = gateReason(de, index, now);
    const active = open && de.gateAccepted;
    if (!active) {
      de.skipped = true;
      de.gateHeld = true;
    } else {
      for (let fb = exercises.find((x) => x.exerciseId === de.replaces); fb && fb !== de && !swapped.has(fb);
        fb = exercises.find((x) => x.exerciseId === fb.replaces)) {
        swapped.add(fb);
        if (!fb.sets || fb.sets.length === 0) {
          fb.skipped = true;
          fb.gateHeld = true;
          fb.gateReason = `swapped out for ${de.name}`;
        }
      }
    }
  }
  return exercises;
}

/* ---------- scheduled deload week (exported for tests) ---------- */

// Is d inside the stamped deload week? The stamp is that week's Monday as a
// local "YYYY-MM-DD"; it expires by date comparison and is never cleared —
// afterwards it serves as the counter's reset marker.
export function inDeloadWeek(rules, d = new Date()) {
  const stamp = rules && rules.deloadWeekOf;
  if (!stamp) return false;
  const ws = weekStartOf(d);
  return stamp === `${ws.getFullYear()}-${pad2(ws.getMonth() + 1)}-${pad2(ws.getDate())}`;
}

/* Counter of consecutive Mon-Sun weeks with >= 2 lifting sessions since the
   last reset. Resets on a completed deload week or any completed week with
   <= 1 lift — an under-floor week is a de facto deload, so a stop-start
   month never stacks toward another one. The in-progress week joins the
   count once it already has >= 2 lifts. Due when the counter reaches
   rules.deloadEveryWeeks (and no deload week is currently active). */
export function deloadDue(index, rules, now = new Date()) {
  const every = Number(rules && rules.deloadEveryWeeks) > 0 ? Number(rules.deloadEveryWeeks) : 6;
  const stamp = (rules && rules.deloadWeekOf) || null;
  const anchor = weekStartOf(now);
  const keyOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const active = stamp === keyOf(anchor);
  const liftsIn = (start) => {
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
    return index.filter((e) => {
      if (!isSplitSession(e)) return false;
      const t = new Date(e.date);
      return t >= start && t < end;
    }).length;
  };
  let weeks = 0;
  if (!active && liftsIn(anchor) >= 2) weeks += 1;
  for (let k = 1; k <= 104; k += 1) {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - 7 * k);
    if (stamp === keyOf(start)) break; // completed deload week
    if (liftsIn(start) >= 2) weeks += 1;
    else break; // under-floor week = de facto deload
  }
  return { weeks, due: !active && weeks >= every, active };
}

/* ---------- after-lifts core ladder (exported for tests) ---------- */

// The rung currently in rotation: first core entry not yet graduated.
// Day extras (entries with `day`) are not rungs.
export function activeCoreRung(coreList) {
  return (coreList || []).find((ex) => !ex.graduated && !ex.day) || null;
}

// Everything the after-lifts core section drafts for a day: the active rung,
// then that day's extras.
export function coreSlotsFor(coreList, dayType) {
  const rung = activeCoreRung(coreList);
  return [...(rung ? [rung] : []), ...(coreList || []).filter((ex) => ex.day && ex.day === dayType)];
}

// Consecutive recent performances (newest first) with EVERY set at/above the
// rep ceiling — the ladder's graduation currency. 2+ clears the rung. Hold
// perfs are invisible here too (same as computeSuggestion's deload streak):
// filtered out rather than counted or allowed to break the streak.
export function coreRungStreak(ex, perfs) {
  let n = 0;
  for (const p of (perfs || []).filter((p) => !p.hold)) {
    const sets = (p && p.sets) || [];
    if (sets.length > 0 && sets.every((s) => setEffectiveReps(s, ex.unilateral) >= ex.repMax)) n += 1;
    else break;
  }
  return n;
}

/* Suggestion for a ladder exercise (one with progressesTo): its progression
   is the next variant, never a load bump. Cleared (streak >= 2) -> an
   actionable "rung" offer; one clean session -> progress note; a would-be
   bump otherwise -> informational reminder of the bar. Anything else falls
   through to the normal engine (build / add reps / deload still apply). */
export function coreRungSuggestion(ex, perfs, opts = {}) {
  if (!ex.progressesTo) return computeSuggestion(ex, perfs, opts);
  const streak = coreRungStreak(ex, perfs);
  if (streak >= 2) return { kind: "rung", label: "Rung cleared — swap in next variant" };
  const base = computeSuggestion(ex, perfs, opts);
  if (streak === 1) return { kind: "hold", target: ex.current, label: `1 of 2 clean sessions at ${ex.repMax}s` };
  if (base && base.kind === "bump") {
    return { kind: "hold", target: ex.current, label: `Rung clears at ${ex.sets}×${ex.repMax}, twice` };
  }
  return base;
}

/* ---------- Upper template + cross-day history lookup (exported for tests) ---------- */

// Group a day list into slots: a gated lift and its fallback chain are one slot.
function slotGroups(list) {
  const groups = [];
  const used = new Set();
  const byId = new Map((list || []).map((e) => [e.id, e]));
  for (const ex of list || []) {
    if (used.has(ex.id)) continue;
    if (ex.gated && ex.replaces && byId.has(ex.replaces)) {
      const group = [ex];
      used.add(ex.id);
      for (let fb = byId.get(ex.replaces); fb && !used.has(fb.id); fb = byId.get(fb.replaces)) {
        group.push(fb);
        used.add(fb.id);
      }
      groups.push(group);
    } else {
      groups.push([ex]);
      used.add(ex.id);
    }
  }
  return groups;
}

/* Upper = the first three SLOTS of push + the first three of pull, generated
   at runtime — never stored as a fourth day. A gated pair contributes both
   members here; applyGateSlots activates one on the draft, so a live bb-row
   rides into Upper exactly as it does on pull day. */
export function upperTemplate(config, mode = "gym") {
  const days = (mode === "gym" ? config.days : config.calisthenics) || {};
  const pick = (day) => slotGroups(days[day] || []).slice(0, 3).flat();
  return [...pick("push"), ...pick("pull")];
}

// The config day an exercise belongs to (its "home" for legacy lookups).
export function homeDayOf(config, mode, exerciseId) {
  const days = (mode === "gym" ? config.days : config.calisthenics) || {};
  for (const k of DAY_KEYS) if ((days[k] || []).some((e) => e.id === exerciseId)) return k;
  return null;
}

/* Which index entries might hold history for one exercise: entries carrying
   exerciseIds match across any dayType (bench on an Upper day feeds the next
   Push day and vice versa); entries predating that field fall back to the old
   same-dayType+mode filter. Cap 6 entries per exercise, like the old per-day
   load cap. */
export function recentEntriesFor(index, exerciseId, homeDay, mode, cap = 6) {
  const out = [];
  for (const e of index) {
    if (!isLiftEntry(e)) continue;
    const hit = Array.isArray(e.exerciseIds)
      ? e.exerciseIds.includes(exerciseId)
      : e.dayType === homeDay && e.mode === mode;
    if (hit) {
      out.push(e);
      if (out.length >= cap) break;
    }
  }
  return out;
}

/* ---------- makeup sessions (exported for tests) ----------
   A makeup is a hand-picked list of exercises from any day, for lifts skipped
   earlier. dayType "makeup", mode "gym". */

// Core the picker offers: the active ladder rung + every day's extras.
export function makeupCoreChoices(coreList) {
  const rung = activeCoreRung(coreList);
  return [...(rung ? [rung] : []), ...(coreList || []).filter((ex) => ex.day)];
}

// Config entries for a list of exercise ids, in that order. Looks through the
// whole core list, not just the choices above, so reopening an old makeup
// still finds a rung that has since graduated.
export function makeupPlan(config, ids) {
  const allLifts = DAY_KEYS.flatMap((k) => config.days[k] || []);
  const lifts = [];
  const core = [];
  for (const id of new Set(ids || [])) {
    const lift = allLifts.find((e) => e.id === id);
    const rung = lift ? null : (config.core || []).find((e) => e.id === id);
    if (lift) lifts.push(lift);
    else if (rung) core.push(rung);
  }
  return { lifts, core };
}

// What a session of this type drafts: its lifts, then its after-lifts core.
// `ids` is the hand-picked list and only matters for a makeup.
function sessionPlan(config, dayType, mode, ids) {
  if (dayType === "makeup") return makeupPlan(config, ids);
  return {
    lifts: dayType === "upper"
      ? upperTemplate(config, mode)
      : (mode === "gym" ? config.days[dayType] : config.calisthenics[dayType]) || [],
    core: mode === "gym" ? coreSlotsFor(config.core, dayType) : [],
  };
}

// The split day a gym exercise belongs to. A core day extra (suitcase carry)
// belongs to the day it's drafted on; ladder rungs run every day, so null.
function gymHomeDay(config, exerciseId) {
  const extra = (config.core || []).find((e) => e.id === exerciseId);
  return homeDayOf(config, "gym", exerciseId) || (extra && extra.day) || null;
}

/* Generated makeup warm-up. Each lift is recognised by name (so renamed and
   added exercises work too; first match wins), which gives:
     works    muscles it uses, main one first
     compound heavy enough to deserve a full ramp when it comes cold
     drills   items from the push/pull/legs warm-ups that prepare it
   No drills means a small isolation lift: its light set is the warm-up. */
const LIFT_PREP = [
  { match: /carry/, works: [], drills: ["wu-l-sideplank"] },
  { match: /captain|(knee|leg) raise|crunch|plank|\babs?\b/, works: [], drills: ["wu-l-deadbug"] },
  { match: /calf/, works: ["calves"], drills: ["wu-g-jumprope"] },
  { match: /(leg|hamstring|nordic).*curl/, works: ["hamstrings"], drills: ["wu-l-slbridge"] },
  { match: /deadlift|\brdl\b|good ?morning|back ext|hip thrust/, works: ["hamstrings", "glutes"], compound: true, drills: ["wu-l-deadbug", "wu-l-slbridge", "wu-l-sideplank"] },
  { match: /squat|leg press|lunge|step-?up|leg ext/, works: ["quads", "glutes"], compound: true, drills: ["wu-g-tfl", "wu-l-slbridge", "wu-l-sideplank", "wu-g-jumprope", "wu-g-bandwalk"] },
  // A row with no chest support is also a held hinge: brace the trunk first.
  { match: /(bent|barbell|pendlay).*\brow/, works: ["back", "biceps", "traps", "rear delts"], compound: true, drills: ["wu-l-quadrot", "wu-l-deadbug", "wu-l-slbridge", "wu-l-scapdown"] },
  { match: /\brows?\b/, works: ["back", "biceps", "traps", "rear delts"], compound: true, drills: ["wu-l-quadrot", "wu-l-scapdown"] },
  { match: /pull-?down|pull-?up|chin-?up/, works: ["back", "biceps"], compound: true, drills: ["wu-l-lats", "wu-l-scapdown", "wu-l-sapd"] },
  { match: /face ?pull|rear[- ]delt|reverse fly/, works: ["rear delts"], drills: ["wu-l-quadrot", "wu-p-extrot"] },
  { match: /shrug/, works: ["traps"], drills: ["wu-l-scapdown"] },
  { match: /push-?down|tricep|skull|\bdips?\b/, works: ["triceps"], drills: [] },
  { match: /curl/, works: ["biceps"], drills: [] },
  { match: /(shoulder|overhead|military|arnold).*press/, works: ["shoulders", "triceps"], compound: true, drills: ["wu-p-tspine", "wu-p-needle", "wu-p-extrot"] },
  { match: /(lateral|front|side).*raise/, works: ["shoulders"], drills: ["wu-p-extrot"] },
  { match: /bench|chest|press|push-?up|\bfl(y|ies|ye)\b/, works: ["chest", "shoulders", "triceps"], compound: true, drills: ["wu-p-pec", "wu-p-tspine", "wu-p-extrot", "wu-p-pushup"] },
];
const liftPrep = (e) => LIFT_PREP.find((r) => r.match.test(String(e.name || "").toLowerCase())) || null;

// Order to do them in: loosen, rotate, switch on, then the moving ones.
const DRILL_ORDER = [
  "wu-p-pec", "wu-p-tspine", "wu-l-lats", "wu-g-tfl", "wu-p-needle", "wu-l-quadrot",
  "wu-l-deadbug", "wu-l-slbridge", "wu-l-sideplank", "wu-p-extrot", "wu-l-scapdown", "wu-l-sapd",
  "wu-p-pushup", "wu-g-jumprope", "wu-g-bandwalk",
];

/* The drills a makeup's exercises call for, each with forLifts: the names of
   the lifts it's there for. Skipped rows don't count (that includes lifts held
   by a QL gate), but a drill already ticked off stays. A lift LIFT_PREP can't
   recognise brings its whole day's warm-up. */
export function makeupWarmup(config, exercises, done = {}) {
  const mobility = config.mobility || {};
  const library = DAY_KEYS.flatMap((k) => mobility[k] || []);
  const picked = new Map(); // by name: the same drill has a different id on each day
  const add = (item, lift) => {
    if (!item) return;
    const key = item.name.trim().toLowerCase();
    if (!picked.has(key)) picked.set(key, { ...item, forLifts: [] });
    const { forLifts } = picked.get(key);
    if (lift && !forLifts.includes(lift)) forLifts.push(lift);
  };
  const active = (exercises || []).filter((e) => !e.skipped);
  // Both are mid-back rotations; one is enough.
  const threading = active.some((e) => { const p = liftPrep(e); return p && p.drills.includes("wu-p-needle"); });
  for (const e of active) {
    const prep = liftPrep(e);
    if (prep) {
      for (const id of prep.drills) {
        const use = id === "wu-l-quadrot" && threading ? "wu-p-needle" : id;
        add(library.find((it) => it.id === use), e.name);
      }
    } else {
      for (const it of mobility[gymHomeDay(config, e.exerciseId)] || []) add(it, e.name);
    }
  }
  for (const it of library) if (done[it.id]) add(it, null);
  const rank = (it) => { const i = DRILL_ORDER.indexOf(it.id); return i < 0 ? DRILL_ORDER.length : i; };
  return [...picked.values()].sort((a, b) => rank(a) - rank(b));
}

/* Lifts that come cold in a makeup: nothing earlier in the session has worked
   their main muscle, as it would have on their own day (rope pushdowns after
   benching). Maps exerciseId to "ramp" (the full three-step warm-up) or
   "light" (one easy set). Lifts with their own ramp already have it covered. */
export function coldLifts(exercises) {
  const warm = new Set();
  const cold = {};
  for (const e of exercises || []) {
    if (e.skipped || e.coreSlot) continue;
    const prep = liftPrep(e);
    const works = prep ? prep.works : [];
    if (!e.warmupRamp && !warm.has(works[0])) cold[e.exerciseId] = prep && prep.compound && !e.unilateral ? "ramp" : "light";
    works.forEach((m) => warm.add(m));
  }
  return cold;
}

// Legs work that doesn't load the QL. The name match covers lifts added by
// hand in Settings, which get random ids.
const isQlExempt = (e) =>
  ["slcurl", "calf-sl-standing", "calf-seated"].includes(e.exerciseId) || /\bcalf\b|\bsingle[- ]leg curl/i.test(e.name || "");

/* Does this session need a next-day QL check? Legs day always does, and so
   does any gym session where a gated lift logged sets. A makeup has no day to
   go by, so its legs exercises decide: any that logged sets, bar the exempt
   ones. exercises: draft rows ({ exerciseId, name, gated, sets }). */
export function needsQlCheck(config, dayType, mode, exercises) {
  if (mode !== "gym") return false;
  if (dayType === "legs") return true;
  const logged = (exercises || []).filter((e) => e.sets && e.sets.length > 0);
  if (logged.some((e) => e.gated)) return true;
  return dayType === "makeup" && logged.some((e) => gymHomeDay(config, e.exerciseId) === "legs" && !isQlExempt(e));
}

const MISSED_WINDOW_DAYS = 10;
const TOP_UP_DAYS = 2;

/* Ids of lifts skipped in the latest session of each bucket and not done
   since — the makeup checklist's pre-checked rows. Core is never included.

   The hard part is which session counts as "the latest". Before makeups
   existed, skipped lifts were logged as a second push/pull session, so the
   newest "pull" may be just curls + face pulls; judged against the full pull
   plan it would make the rows done the day before look missed. So:
   - Same-bucket sessions on one calendar day are read as one session.
   - A MAIN session hits at least half of its planned slots. It always counts.
   - A shorter one counts only if it includes the bucket's first slot (a real
     session cut short: benched, then left) and there's no main session in the
     TOP_UP_DAYS before it. Otherwise it's a top-up of that earlier session:
     not judged itself, but its lifts still count as done. */
export function missedExercises(config, index, now = new Date()) {
  const lifts = (index || [])
    .filter((e) => isLiftEntry(e) && Array.isArray(e.exerciseIds))
    .map((e) => ({ ...e, ago: calDaysBetween(e.date, now) }))
    .filter((e) => e.ago >= 0 && e.ago <= MISSED_WINDOW_DAYS);
  const upperIds = new Set(upperTemplate(config).map((ex) => ex.id));
  const hit = (slot, ids) => slot.some((ex) => ids.includes(ex.id));
  const hits = (slots, ids) => slots.filter((slot) => hit(slot, ids)).length;
  const missed = [];
  for (const bucket of DAY_KEYS) {
    const allSlots = slotGroups(config.days[bucket]);
    if (allSlots.length === 0) continue;
    const upperSlots = allSlots.filter((slot) => slot.some((ex) => upperIds.has(ex.id)));
    const byDay = new Map(); // days ago -> that day's merged session
    for (const e of lifts) {
      if (e.mode !== "gym" || !(BUCKET_COVERS[e.dayType] || []).includes(bucket)) continue;
      const slots = e.dayType === "upper" ? upperSlots : allSlots;
      const n = hits(slots, e.exerciseIds);
      const day = byDay.get(e.ago) || { ago: e.ago, ids: [], slots, best: n };
      day.ids.push(...e.exerciseIds);
      if (n > day.best) { day.slots = slots; day.best = n; } // the fullest session sets the day's plan
      byDay.set(e.ago, day);
    }
    const sessions = [...byDay.values()].sort((a, b) => a.ago - b.ago); // newest first
    const isMain = (s) => hits(s.slots, s.ids) * 2 >= s.slots.length;
    const latest = sessions.find((s) =>
      isMain(s) ||
      (hit(s.slots[0], s.ids) && !sessions.some((o) => o.ago > s.ago && o.ago <= s.ago + TOP_UP_DAYS && isMain(o))));
    if (!latest) continue;
    const done = lifts.filter((e) => e.ago <= latest.ago).flatMap((e) => e.exerciseIds);
    for (const slot of latest.slots) {
      if (hit(slot, done)) continue;
      // A gated chain is one slot: suggest only the member the gates would run today.
      const rows = applyGateSlots(slot.map((ex) => ({ ...ex, exerciseId: ex.id, sets: [] })), index, now);
      const active = rows.find((r) => !r.skipped);
      if (active) missed.push(active.id);
    }
  }
  return missed;
}

/* ---------- screen helpers (exported for tests) ---------- */

/* Which exercise the logging screen opens: lifts first, then core, passing
   over skipped and finished ones. With no afterId (screen just opened), one
   already under way wins. After finishing afterId, the next one down the list,
   wrapping back to any left behind. Null when everything is done. */
export function nextOpenExercise(exercises, afterId) {
  const order = [...exercises.filter((e) => !e.coreSlot), ...exercises.filter((e) => e.coreSlot)];
  const todo = (e) => !e.skipped && e.exerciseId !== afterId && e.sets.length < e.targetSets;
  const from = order.findIndex((e) => e.exerciseId === afterId) + 1;
  const next = (!afterId && order.find((e) => todo(e) && e.sets.length > 0)) || order.slice(from).find(todo) || order.find(todo);
  return next ? next.exerciseId : null;
}

/* Rest timers, one per exercise ({ id: exerciseId, until, total, label }), so
   the two halves of a superset count down side by side. */

// Start (or restart) one exercise's timer. The others keep running, except any
// that are over or whose exercise is finished or skipped: nothing left to rest for.
export function startRest(rests, timer, exercises, now = Date.now()) {
  const waiting = (r) => exercises.some((e) => e.exerciseId === r.id && !e.skipped && e.sets.length < e.targetSets);
  return [...(rests || []).filter((r) => r.id !== timer.id && r.until > now && waiting(r)), timer];
}

// Stamp doneAt on timers that just ran out, and drop them 6s later. Counted from
// when it's noticed, not from `until`: the app may have been in the background.
// Returns the same list when nothing changed.
export function settleRests(rests, now = Date.now()) {
  if (!rests.some((r) => (r.doneAt ? now - r.doneAt >= 6000 : r.until <= now))) return rests;
  return rests
    .filter((r) => !r.doneAt || now - r.doneAt < 6000)
    .map((r) => (!r.doneAt && r.until <= now ? { ...r, doneAt: now } : r));
}

// Timers saved with a draft that are still running. Drafts from before
// per-exercise timers hold a single `rest`, named but with no id.
export function savedRests(draft, now = Date.now()) {
  const old = draft.rest && (draft.exercises || []).find((e) => String(draft.rest.label).startsWith(e.name));
  const list = draft.rests || (old ? [{ ...draft.rest, id: old.exerciseId }] : []);
  return list.filter((r) => r.until > now);
}

// Timers that should alert the phone when they end: the running ones. With the
// app on screen it chimes by itself, so an alert is called off 5s before it's due.
export function restAlerts(rests, visible, now = Date.now()) {
  return rests.filter((r) => !r.doneAt && r.until > now + (visible ? 5000 : 0)).map(({ id, label, until }) => ({ id, label, until }));
}

// History grouped into Mon-Sun weeks, keeping the index's newest-first order.
export function historyWeeks(index, now = new Date()) {
  const thisWeek = weekStartOf(now).getTime();
  const weeks = [];
  for (const e of index) {
    const start = weekStartOf(new Date(e.date));
    const key = String(start.getTime());
    let w = weeks[weeks.length - 1];
    if (!w || w.key !== key) {
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
      const year = end.getFullYear() === now.getFullYear() ? "" : `, ${end.getFullYear()}`;
      w = { key, title: start.getTime() === thisWeek ? "This week" : `${shortDate(start)} – ${shortDate(end)}${year}`, entries: [] };
      weeks.push(w);
    }
    w.entries.push(e);
  }
  for (const w of weeks) {
    const n = (fn, one) => { const c = w.entries.filter(fn).length; return c > 0 ? `${c} ${one}${c === 1 ? "" : "s"}` : null; };
    w.count = [
      n(isSplitSession, "lift"), n((e) => e.dayType === "makeup", "makeup"),
      n((e) => e.mode === "run", "run"), n((e) => e.mode === "event", "event"),
    ].filter(Boolean).join(", ");
  }
  return weeks;
}

// One-line explanation for the home screen.
export function nextDayReason(pick) {
  if (pick.reason !== "stale") return "Next in rotation";
  if (pick.day === "upper") return "Push + pull both stale — Upper covers both";
  const n = pick.age[pick.day];
  if (n === Infinity) return `Stale — ${DAY_LABEL[pick.day].toLowerCase()} never logged`;
  return `Stale — ${n} day${n === 1 ? "" : "s"} since ${DAY_LABEL[pick.day].toLowerCase()}`;
}

function setVolume(set, unilateral) {
  const w = Number(set.weight) || 0;
  return round2(w * setEffectiveReps(set, unilateral));
}

function fmtSetShort(set, ex) {
  if (ex.unilateral) {
    const l = Number(set.repsL) || 0;
    const r = Number(set.repsR) || 0;
    const u = ex.timed ? "s" : "";
    return l === r ? `${l}${u}/side` : `L${l}${u}·R${r}${u}`;
  }
  if (ex.timed) return `${Number(set.reps) || 0}s`;
  return String(Number(set.reps) || 0);
}

function fmtPerfLine(perf, ex) {
  const sets = perf.sets;
  const weights = [...new Set(sets.map((s) => s.weight).filter((w) => w != null))];
  const reps = sets.map((s) => fmtSetShort(s, ex)).join(", ");
  if (weights.length === 0) return reps;
  if (weights.length === 1) return `${fmtW(weights[0])} × ${reps}`;
  return sets.map((s) => `${fmtW(s.weight)}×${fmtSetShort(s, ex)}`).join(", ");
}

function bestSetOf(ex) {
  if (!ex.sets || ex.sets.length === 0) return null;
  return ex.sets.reduce((a, b) => {
    const wa = Number(a.weight) || 0;
    const wb = Number(b.weight) || 0;
    if (wb !== wa) return wb > wa ? b : a;
    return setEffectiveReps(b, ex.unilateral) > setEffectiveReps(a, ex.unilateral) ? b : a;
  });
}

function headlineFor(exercises) {
  const ex = exercises.find((e) => e.sets && e.sets.length > 0);
  if (!ex) return "";
  const best = bestSetOf(ex);
  if (!best) return "";
  const rep = fmtSetShort(best, ex);
  if (Number(best.weight) > 0) return `${ex.name} ${fmtW(best.weight)}×${rep}`; // bodyweight reads "×12", not "0×12"
  return `${ex.name} ×${rep}`;
}

function countSets(exercises) {
  return exercises.reduce((n, e) => n + ((e.sets && e.sets.length) || 0), 0);
}

/* ---------- Apple Health bridge (via the iOS Shortcuts app) ---------- */
// Artifacts can't call HealthKit, so we hand a JSON payload to a user-made
// "Log Lift" shortcut whose Log Workout action writes the session to Health.

// Active-calorie estimate: (MET − 1) × body kg × hours, with Compendium of
// Physical Activities values — 3.5 MET for multi-exercise resistance training,
// 2.3 for the mild stretching/mobility done before the first set. Health logs
// these as active energy, so the resting 1 MET comes off. Still an estimate:
// no heart rate, and rest length isn't measured.
const LIFT_NET_MET = 2.5;
const WARMUP_NET_MET = 1.3;
const LB_TO_KG = 0.45359237;
const FALLBACK_BODY_KG = 80; // only when no weigh-in has ever been logged

// Body weight (kg) at a session's date: a straight line between the
// weigh-ins on either side, held flat before the first and after the last —
// so a backfilled workout uses what you weighed then, not now.
export function bodyKgAt(weights, dateIso) {
  const t = new Date(dateIso).getTime();
  const pts = (weights || [])
    .map((w) => ({ t: new Date(w.date).getTime(), lb: Number(w.weight) }))
    .filter((p) => Number.isFinite(p.t) && p.lb > 0)
    .sort((a, b) => a.t - b.t);
  if (pts.length === 0) return FALLBACK_BODY_KG;
  if (!Number.isFinite(t) || t <= pts[0].t) return pts[0].lb * LB_TO_KG;
  const last = pts[pts.length - 1];
  if (t >= last.t) return last.lb * LB_TO_KG;
  const hi = pts.findIndex((p) => p.t >= t);
  const a = pts[hi - 1], b = pts[hi];
  return (a.lb + ((b.lb - a.lb) * (t - a.t)) / (b.t - a.t)) * LB_TO_KG;
}

// Workouts logged before the first weigh-in have nothing to interpolate
// from, so an optional "weight at first workout" becomes an extra point at
// the earliest session's date. Ignored once a weigh-in is at least that old.
export function withStartWeight(weights, index, startLb) {
  const lb = Number(startLb);
  const first = (index || []).reduce((m, e) => {
    const t = e.mode === "event" ? NaN : new Date(e.date).getTime();
    return Number.isFinite(t) && t < m ? t : m;
  }, Infinity);
  if (!(lb > 0) || first === Infinity) return weights || [];
  const covered = (weights || []).some((w) => new Date(w.date).getTime() <= first);
  return covered ? weights : [...(weights || []), { id: "health-start", date: new Date(first).toISOString(), weight: lb }];
}

// Sessions imported from the pre-app log carry a made-up 75-minute length
// (12:00–1:15 for every one), so their duration says nothing about the work
// done. Spot them by the import tag, or by that exact to-the-millisecond shape.
export function hasPlaceholderDuration(session) {
  if (!session) return false;
  if (session.imported) return true;
  const a = new Date(session.date).getTime();
  const b = new Date(session.endDate).getTime();
  return b - a === 75 * 60000 && a % 60000 === 0;
}

// Typical minutes per logged set, from sessions the app actually timed —
// the median, so one session left open for hours can't skew it.
const DEFAULT_MIN_PER_SET = 4.3; // until there are enough timed sessions to measure
export function minutesPerSet(sessions) {
  const paces = [];
  for (const s of sessions || []) {
    if (!s || s.run || s.mode === "event" || s.mode === "run" || hasPlaceholderDuration(s) || !s.endDate) continue;
    const sets = countSets(s.exercises || []);
    const min = (new Date(s.endDate).getTime() - new Date(s.date).getTime()) / 60000;
    if (sets > 0 && min >= 10 && min <= 240) paces.push(min / sets);
  }
  if (paces.length < 3) return DEFAULT_MIN_PER_SET;
  paces.sort((a, b) => a - b);
  const mid = paces.length >> 1;
  return paces.length % 2 ? paces[mid] : (paces[mid - 1] + paces[mid]) / 2;
}

// The fields one Log Workout action needs. minutes stays the full session
// (that's what Health shows as the workout's length); only the calories
// treat the pre-first-set warm-up at the lower rate. Sessions saved before
// liftStart existed have no split and count entirely at the lifting rate.
export function healthEntry(session, { now = new Date(), weights, minPerSet = DEFAULT_MIN_PER_SET } = {}) {
  const start = new Date(session.date);
  const end = session.endDate ? new Date(session.endDate) : new Date(start.getTime() + 45 * 60000);
  let minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  if (!Number.isFinite(minutes) || minutes < 1) minutes = 45;
  // Placeholder length -> estimate from the sets actually logged instead.
  if (hasPlaceholderDuration(session)) minutes = Math.max(5, Math.round(countSets(session.exercises || []) * minPerSet));
  if (minutes > 240) minutes = 240;
  // Built by hand: toLocaleTimeString emits a narrow no-break space before
  // AM/PM on current iOS, which Shortcuts' date parsing can choke on.
  const local = (d) => {
    const h = d.getHours() % 12 || 12;
    const m = String(d.getMinutes()).padStart(2, "0");
    return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()} ${h}:${m} ${d.getHours() < 12 ? "AM" : "PM"}`;
  };
  let warmMin = session.liftStart ? (new Date(session.liftStart).getTime() - start.getTime()) / 60000 : 0;
  if (!Number.isFinite(warmMin) || warmMin < 0) warmMin = 0;
  if (warmMin > minutes) warmMin = minutes;
  const kg = bodyKgAt(weights, session.date);
  return {
    startDate: local(start),
    minutesAgo: Math.max(0, Math.round((now.getTime() - start.getTime()) / 60000)),
    minutes,
    calories: Math.max(1, Math.round((kg * (LIFT_NET_MET * (minutes - warmMin) + WARMUP_NET_MET * warmMin)) / 60)),
  };
}

export function buildHealthPayload(session, weights) {
  const sets = countSets(session.exercises || []);
  return JSON.stringify(
    {
      ...healthEntry(session, { weights }),
      workoutType: session.mode === "calisthenics" ? "Functional Strength Training" : "Traditional Strength Training",
      sets,
      summary: `${dayPhrase(session.dayType)} — ${sets} sets · ${headlineFor(session.exercises || [])}`,
    },
    null,
    2
  );
}

// Every lifting session, oldest first, for a one-time catch-up run. Runs and
// logged events stay out, as do sessions with no sets logged.
export function buildHealthBackfill(sessions, weights) {
  const minPerSet = minutesPerSet(sessions);
  const workouts = liftsWithSets(sessions).map((s) => healthEntry(s, { weights, minPerSet }));
  return { count: workouts.length, payload: JSON.stringify({ workouts }) };
}
function liftsWithSets(sessions) {
  return sessions
    .filter((s) => s && !s.run && s.mode !== "event" && s.mode !== "run" && countSets(s.exercises || []) > 0)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}
// The same, for the iPhone app, which talks to Health itself.
export function healthLifts(sessions, weights) {
  const minPerSet = minutesPerSet(sessions);
  return liftsWithSets(sessions).map((s) => {
    const { minutes, calories } = healthEntry(s, { weights, minPerSet });
    return { id: s.id, name: dayPhrase(s.dayType), start: new Date(s.date).getTime(), minutes, calories, functional: s.mode === "calisthenics" };
  });
}

/* What's still to be sent. The app can't read Health, so it goes by what it
   has handed over: { queue: lift ids not sent yet, asked: whether the user has
   said which older lifts are missing }. Device-local, like Health itself. */
export const NO_HEALTH = { queue: [], asked: false };
export function unsentLifts(health, index) {
  const queue = new Set((health || NO_HEALTH).queue);
  return (index || []).filter((e) => queue.has(e.id) && isLiftEntry(e));
}
export function withQueued(health, ids, queued) {
  const rest = health.queue.filter((id) => !ids.includes(id));
  return { ...health, queue: queued ? [...rest, ...ids] : rest };
}
// One lift goes through the everyday shortcut, several through the one that loops.
export function healthHandoff(sessions, weights) {
  if (sessions.length === 1) return { shortcut: "Log Lift", payload: buildHealthPayload(sessions[0], weights) };
  return { shortcut: "Backfill Lifts", payload: buildHealthBackfill(sessions, weights).payload };
}

const onIPhone = () => /iPhone|iPad|iPod/.test((typeof navigator !== "undefined" && navigator.userAgent) || "");

// The iPhone app around this page (ios/), or null in a browser.
const native = () => (typeof window !== "undefined" && window.__pplNative) || null;

// Keep the screen on until the returned function is called.
function holdAwake() {
  const app = native();
  if (app) return app.keepAwake();
  let lock = null;
  let released = false;
  const acquire = async () => {
    try {
      if (navigator.wakeLock && document.visibilityState === "visible" && !released) {
        lock = await navigator.wakeLock.request("screen");
      }
    } catch (e) { /* unsupported or denied */ }
  };
  acquire();
  const onVis = () => { if (document.visibilityState === "visible") acquire(); };
  document.addEventListener("visibilitychange", onVis);
  return () => {
    released = true;
    document.removeEventListener("visibilitychange", onVis);
    try { if (lock) lock.release(); } catch (e) { /* already released */ }
  };
}

function runShortcut(name) {
  try {
    // location, not window.open: after the clipboard await the tap's user
    // activation is gone, so iOS blocks a popup but still hands off a URL scheme.
    if (onIPhone()) {
      window.location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}`;
    }
  } catch (e) { /* blocked scheme — clipboard path still works */ }
}

async function copyToClipboard(text) {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* fall through to execCommand */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
}

// `sent`: already handed over, so this is a quiet "again" rather than the main thing.
function HealthLogButton({ session, weights, sent, onSend }) {
  const [showRaw, setShowRaw] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <button
        onClick={async () => { if (!(await onSend([session]))) setShowRaw(true); }}
        className={`flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold active:bg-zinc-800 ${TRANS} ${sent ? "text-zinc-500" : "border border-zinc-700 text-zinc-200"}`}
      >
        {sent ? <Check size={16} className="text-lime-400" /> : <Heart size={16} className="text-lime-400" />}
        {!sent ? "Send to Apple Health" : native() ? "In Apple Health" : "Sent to Apple Health · send again"}
      </button>
      {showRaw && (
        <textarea
          readOnly
          rows={5}
          value={buildHealthPayload(session, weights)}
          onFocus={(e) => e.target.select()}
          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-400 outline-none"
        />
      )}
    </div>
  );
}

/* Apple Health on Home and History: the lifts still to send and one button for
   all of them; or, right after sending, a way to take it back. `hc` is the
   app's health controller. */
function HealthCard({ hc, loadSession }) {
  const { unsent, justSent } = hc;
  const key = unsent.map((e) => e.id).join();
  const [sessions, setSessions] = useState(null); // loaded ahead: iOS only allows a copy straight from the tap
  useEffect(() => {
    let alive = true;
    setSessions(null);
    Promise.all(unsent.map((e) => loadSession(e.id))).then((list) => { if (alive) setSessions(list.filter(Boolean)); });
    return () => { alive = false; };
  }, [key]);

  const card = "rounded-2xl border border-zinc-800 bg-zinc-900 pl-4 pr-3";
  const btn = `h-11 rounded-xl bg-zinc-800 px-3 text-sm font-semibold active:bg-zinc-700 ${TRANS}`;
  if (justSent) {
    return (
      <div className={`flex items-center gap-2 py-1 ${card}`}>
        <Check size={16} strokeWidth={3} className="shrink-0 text-lime-400" />
        <div className="min-w-0 flex-1 text-sm text-zinc-200">Sent {justSent.length === 1 ? "" : `${justSent.length} workouts `}to Apple Health</div>
        <button onClick={hc.putBack} className={`h-11 shrink-0 rounded-xl px-2 text-sm font-semibold text-zinc-400 active:bg-zinc-800 ${TRANS}`}>Didn't work</button>
        <button aria-label="dismiss health card" onClick={hc.dismissSent} className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-zinc-500">
          <X size={18} />
        </button>
      </div>
    );
  }
  if (hc.needsSetup) {
    return (
      <button onClick={hc.openSetup} className={`flex min-h-12 items-center gap-3 py-2 text-left active:bg-zinc-800 ${card} ${TRANS}`}>
        <Heart size={16} className="shrink-0 text-lime-400" />
        <span className="min-w-0 flex-1 text-sm font-semibold text-zinc-100">Any workouts missing from Apple Health?</span>
        <ChevronRight size={18} className="shrink-0 text-zinc-500" />
      </button>
    );
  }
  if (unsent.length === 0) return null;
  const n = unsent.length;
  return (
    <div className={`flex flex-col gap-2 py-3 ${card}`}>
      <div className="flex items-start gap-3">
        <Heart size={16} className="mt-0.5 shrink-0 text-lime-400" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-zinc-100">{n} workout{n === 1 ? "" : "s"} not in Apple Health</div>
          <div className="truncate text-xs text-zinc-500">{unsent.map((e) => `${DAY_LABEL[e.dayType] || e.dayType} ${shortDate(e.date)}`).join(", ")}</div>
        </div>
      </div>
      <div className="flex gap-2">
        <button disabled={!sessions || sessions.length === 0} onClick={() => hc.send(sessions)} className={`flex-1 text-lime-300 ${btn}`}>{n === 1 ? "Send to Health" : `Send all ${n}`}</button>
        <button onClick={hc.markAllSent} className={`text-zinc-300 ${btn}`}>Already there</button>
      </div>
    </div>
  );
}

// One-time: which lifts from before the app kept track are missing from Health.
// Nothing is checked to start with, so a careless tap can't log duplicates.
function HealthSetup({ index, hc, loadSession }) {
  const lifts = index.filter(isLiftEntry);
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState(() => new Map()); // id -> session, null while loading
  const put = (id, v) => setPicked((prev) => { const m = new Map(prev); if (v === undefined) m.delete(id); else m.set(id, v); return m; });
  const toggle = async (id) => {
    if (picked.has(id)) { put(id, undefined); return; }
    put(id, null);
    const sess = await loadSession(id);
    setPicked((prev) => { if (!prev.has(id)) return prev; const m = new Map(prev); if (sess) m.set(id, sess); else m.delete(id); return m; });
  };
  const n = picked.size;
  const ready = [...picked.values()].every(Boolean);
  const shown = all ? lifts : lifts.slice(0, 20);
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black">
      <div className="mx-auto max-w-md px-4 pt-4">
        <header className="sticky top-0 z-10 -mx-4 border-b border-zinc-800 bg-black/90 px-4 py-3 backdrop-blur" style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}>
          <div className="flex items-center gap-2">
            <button onClick={hc.closeSetup} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-400 active:bg-zinc-800" aria-label="back">
              <ChevronLeft size={22} />
            </button>
            <div>
              <div className="text-base font-bold">Missing from Apple Health</div>
              <div className="text-xs text-zinc-500">Check any you haven't sent. The app keeps track from here.</div>
            </div>
          </div>
        </header>
        <div className="flex flex-col gap-3 pt-4">
          <div className="flex flex-col divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-900">
            {shown.map((e) => {
              const checked = picked.has(e.id);
              return (
                <button key={e.id} role="checkbox" aria-checked={checked} onClick={() => toggle(e.id)} className="flex min-h-12 items-center gap-3 px-4 py-2 text-left">
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${TRANS} ${checked ? "border-lime-400 bg-lime-400 text-black" : "border-zinc-600"}`}>
                    {checked ? <Check size={14} /> : null}
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-semibold text-zinc-100">{DAY_LABEL[e.dayType] || e.dayType}</span>
                  <span className="shrink-0 text-xs text-zinc-500">{fullDate(e.date)}</span>
                </button>
              );
            })}
          </div>
          {!all && lifts.length > shown.length && (
            <button onClick={() => setAll(true)} className="h-11 text-sm font-semibold text-zinc-400">Show all {lifts.length}</button>
          )}
        </div>
        <div className="sticky bottom-0 -mx-4 mt-4 border-t border-zinc-800 bg-black/90 px-4 pt-3 backdrop-blur" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}>
          {n > 1 && !native() && <div className="pb-2 text-center text-xs text-zinc-500">Sending several uses your “Backfill Lifts” shortcut. Setup is in Settings.</div>}
          <button
            disabled={!ready}
            onClick={() => hc.finishSetup([...picked.values()])}
            className={`h-14 w-full rounded-2xl bg-lime-400 text-base font-bold text-black active:bg-lime-300 ${TRANS} ${ready ? "" : "opacity-40"}`}
          >
            {n === 0 ? "None are missing" : `Send ${n} to Health`}
          </button>
        </div>
      </div>
    </div>
  );
}

function HealthBackfill({ index, weights, loadSession, pushToast, onSentAll }) {
  const [sessions, setSessions] = useState(null);
  const [prepared, setPrepared] = useState(null); // { count, payload }
  const [loading, setLoading] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const prepare = async () => {
    setLoading(true);
    try {
      const lifts = index.filter((e) => e.mode !== "run" && e.mode !== "event");
      const sessions = await Promise.all(lifts.map((e) => loadSession(e.id)));
      setSessions(sessions);
      setPrepared(buildHealthBackfill(sessions, weights));
    } finally {
      setLoading(false);
    }
  };
  const send = async () => {
    // Rebuilt at tap time so minutesAgo doesn't drift by however long the
    // button sat there after Prepare.
    const fresh = buildHealthBackfill(sessions, weights);
    setPrepared(fresh);
    const ok = await copyToClipboard(fresh.payload);
    if (ok) {
      pushToast(`Copied ${fresh.count} workouts — run “Backfill Lifts”`, { tone: "success", ttl: 6000 });
      onSentAll();
      runShortcut("Backfill Lifts");
    } else {
      setShowRaw(true);
      pushToast("Couldn't reach the clipboard — copy the text below instead", { tone: "error" });
    }
  };
  const btn = `flex h-11 items-center justify-center gap-2 rounded-xl border border-zinc-700 px-4 text-sm font-semibold text-zinc-200 active:bg-zinc-800 ${TRANS}`;
  return (
    <div className="flex flex-col gap-2">
      {!prepared ? (
        <button onClick={prepare} disabled={loading} className={btn}>
          {loading ? <Loader2 size={16} className="animate-spin" /> : <Heart size={16} className="text-lime-400" />}
          Prepare backfill
        </button>
      ) : prepared.count === 0 ? (
        <div className="text-xs text-zinc-500">No lifting sessions to send.</div>
      ) : (
        <button onClick={send} className={btn}>
          <Heart size={16} className="text-lime-400" /> Send all {prepared.count} lifts to Health
        </button>
      )}
      {showRaw && prepared && (
        <textarea
          readOnly
          rows={5}
          value={prepared.payload}
          onFocus={(e) => e.target.select()}
          className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-400 outline-none"
        />
      )}
    </div>
  );
}

/* ---------- tiny UI primitives ---------- */

const TRANS = "transition-colors motion-reduce:transition-none";

function Spinner({ label }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-zinc-500">
      <Loader2 size={28} className="animate-spin motion-reduce:animate-none" />
      <div className="text-sm">{label || "Loading…"}</div>
    </div>
  );
}

function EmptyState({ icon, title, hint }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 px-6 py-10 text-center">
      <div className="text-zinc-600">{icon}</div>
      <div className="font-semibold text-zinc-200">{title}</div>
      {hint ? <div className="text-sm text-zinc-500">{hint}</div> : null}
    </div>
  );
}

// Two-step destructive confirm: first tap arms, second tap fires.
function useArmed(ms = 2600) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), ms);
    return () => clearTimeout(t);
  }, [armed, ms]);
  return [armed, setArmed];
}

function Seg({ options, value, onChange }) {
  return (
    <div className="flex rounded-xl bg-zinc-900 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`h-11 flex-1 rounded-lg text-sm font-semibold ${TRANS} ${
            value === o.value ? "bg-zinc-700 text-zinc-50" : "text-zinc-500 active:bg-zinc-800"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// Stepper with tap-to-type on the number. Touch targets are 48px.
// `wide` fills its container, for two steppers side by side.
function Stepper({ value, onChange, step = 1, min = 0, max = 9999, unit, small, wide }) {
  const [editing, setEditing] = useState(false);
  const [txt, setTxt] = useState("");
  const commit = () => {
    setEditing(false);
    const n = parseFloat(txt.replace(",", "."));
    if (!Number.isNaN(n)) onChange(Math.min(max, Math.max(min, round2(n))));
  };
  const len = fmtW(value).length;
  const size = small ? "text-xl" : wide && len > 4 ? "text-base" : wide && len > 3 ? "text-xl" : "text-2xl";
  const btn = `${small ? "h-11 w-11" : wide ? "h-12 w-11" : "h-12 w-12"} shrink-0 rounded-xl bg-zinc-800 text-zinc-200 flex items-center justify-center active:bg-zinc-700 ${TRANS}`;
  return (
    <div className={`flex items-center gap-1 ${wide ? "w-full" : ""}`}>
      <button aria-label="decrease" className={btn} onClick={() => onChange(Math.max(min, round2((Number(value) || 0) - step)))}>
        <Minus size={20} />
      </button>
      {editing ? (
        <input
          autoFocus
          inputMode="decimal"
          value={txt}
          onChange={(e) => setTxt(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
          className={`h-12 ${wide ? "w-0 min-w-0 flex-1" : "w-20"} rounded-xl border border-lime-400 bg-zinc-950 text-center text-lg font-bold text-zinc-50 outline-none`}
        />
      ) : (
        <button onClick={() => { setTxt(String(value ?? "")); setEditing(true); }} className={`h-12 ${wide ? "min-w-0 flex-1" : "w-20"} text-center`}>
          <span className={`${size} font-bold tabular-nums text-zinc-50`}>{fmtW(value)}</span>
          {unit ? <span className="ml-1 text-xs text-zinc-500">{unit}</span> : null}
        </button>
      )}
      <button aria-label="increase" className={btn} onClick={() => onChange(Math.min(max, round2((Number(value) || 0) + step)))}>
        <Plus size={20} />
      </button>
    </div>
  );
}

function Toasts({ toasts }) {
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${
            t.tone === "error"
              ? "border-red-900 bg-zinc-900 text-red-200"
              : t.tone === "success"
                ? "border-zinc-700 bg-zinc-900 text-lime-300"
                : "border-zinc-700 bg-zinc-900 text-zinc-200"
          }`}
        >
          {t.tone === "error" ? <AlertTriangle size={16} className="shrink-0 text-red-400" /> : null}
          <div className="flex-1">{t.msg}</div>
          {t.action ? (
            <button onClick={t.action.fn} className="h-11 shrink-0 rounded-lg bg-zinc-800 px-3 font-semibold text-lime-300 active:bg-zinc-700">
              {t.action.label}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/* ---------- main app ---------- */

export default function App() {
  const [phase, setPhase] = useState("loading");
  const [config, setConfig] = useState(null);
  const [index, setIndex] = useState([]);
  const [weights, setWeights] = useState([]); // body-weight log, newest first
  const [draft, setDraftState] = useState(null);
  const [tab, setTab] = useState("workout");
  const [homeMode, setHomeMode] = useState("gym");
  const [toasts, setToasts] = useState([]);
  const [qlPrompt, setQlPrompt] = useState(null); // index entry awaiting QL answer
  const [viewer, setViewer] = useState(null); // { id } — full-screen session viewer
  const [runOverlay, setRunOverlay] = useState(null); // null | "live" | "manual" — full-screen run tracker
  const [starting, setStarting] = useState(false);
  const [health, setHealthState] = useState(NO_HEALTH); // what's still to go to Apple Health
  const healthRef = useRef(NO_HEALTH);
  const [justSent, setJustSent] = useState(null); // ids last handed to Health, while they can be put back
  const [healthSetup, setHealthSetup] = useState(false);
  const recordsRef = useRef({}); // { exerciseId: { weight, e1rm, date } } — all-time bests for PR flags
  const [rests, setRests] = useState([]); // rest timers, see startRest — app-level so they survive tab switches
  const [jumpTo, setJumpTo] = useState(null); // exerciseId to open on the logging screen (tapped its timer)
  const [tick, restTick] = useState(0);
  const audioRef = useRef(null);

  const resting = rests.length > 0;
  const soundOn = !config || !config.ui || config.ui.sound !== false;
  useEffect(() => {
    if (!resting) { releaseAudio(audioRef); return undefined; }
    const t = setInterval(() => restTick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [resting]);
  useEffect(() => {
    const next = settleRests(rests);
    if (next === rests) return;
    setRests(next);
    // Not for one that ended while you were in another app: its alert already rang.
    const justDone = next.some((r) => r.doneAt && r.doneAt - r.until < 3000 && !rests.some((o) => o.id === r.id && o.doneAt));
    if (justDone && soundOn) playChime(audioRef);
  }, [rests, tick]);
  // Audio is let go of when you leave the app. Back mid-rest, any tap turns it on
  // again; without one, the alert below rings instead of the chime.
  useEffect(() => {
    if (!resting || !soundOn) return undefined;
    const onVis = () => { if (document.visibilityState !== "visible" && onIPhone()) releaseAudio(audioRef); };
    const onTap = () => { if (!native()) ensureAudio(audioRef); };
    document.addEventListener("visibilitychange", onVis);
    document.addEventListener("touchend", onTap);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("touchend", onTap);
    };
  }, [resting, soundOn]);
  // Alerts for when the phone is locked: by the iPhone app, or by web push once set up.
  const alertsSent = useRef("[]");
  useEffect(() => {
    const send = () => {
      const app = native();
      if (!app && (typeof window === "undefined" || !window.__pplPush)) return;
      // The app stays quiet by itself while it's on screen, so nothing is called off.
      const alerts = restAlerts(rests, !app && document.visibilityState === "visible" && (!soundOn || (!!audioRef.current && audioRef.current.state === "running")));
      const key = JSON.stringify(alerts);
      if (key === alertsSent.current) return;
      alertsSent.current = key;
      if (app) app.timers(alerts.map((a) => ({ ...a, start: a.until - 1000 * rests.find((r) => r.id === a.id).total })));
      else window.__pplPush.sync(alerts);
    };
    send();
    document.addEventListener("visibilitychange", send);
    return () => document.removeEventListener("visibilitychange", send);
  }, [rests, tick]);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const open = (id) => {
      if (!draftRef.current) return;
      setTab("workout");
      if (draftRef.current.exercises.some((x) => x.exerciseId === id)) setJumpTo(id);
    };
    const onNative = (e) => open(e.detail);
    window.addEventListener("ppl-open-exercise", onNative);
    if (!window.__pplPush || !("serviceWorker" in navigator)) return () => window.removeEventListener("ppl-open-exercise", onNative);
    const onOpen = (e) => { if (e.data && e.data.type === "ppl-open-exercise") open(e.data.id); };
    const onShow = () => { if (document.visibilityState === "visible") window.__pplPush.clearShown(); };
    navigator.serviceWorker.addEventListener("message", onOpen);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.removeEventListener("ppl-open-exercise", onNative);
      navigator.serviceWorker.removeEventListener("message", onOpen);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);
  const onSetLogged = useCallback((timer) => {
    if (soundOn && !native()) ensureAudio(audioRef);
    setRests((list) => startRest(list, timer, draftRef.current ? draftRef.current.exercises : []));
  }, [soundOn]);
  const adjustRest = useCallback((id, d) => setRests((list) => list.map((r) => (r.id === id ? { ...r, until: Math.max(Date.now(), r.until + d * 1000) } : r))), []);
  const endRest = useCallback((id) => setRests((list) => list.filter((r) => r.id !== id)), []);

  // Keep the screen awake during an active workout (toggleable) so the rest
  // timer stays visible on the bench — the PWA substitute for lock-screen timers.
  const hasDraft = !!draft;
  const keepAwake = !config || !config.ui || config.ui.keepAwake !== false;
  useEffect(() => {
    if (!hasDraft || !keepAwake) return undefined;
    return holdAwake();
  }, [hasDraft, keepAwake]);

  const draftRef = useRef(null);
  const sessionCache = useRef(new Map());
  const toastId = useRef(0);
  const draftTimer = useRef(null);

  /* --- toasts --- */
  const pushToast = useCallback((msg, opts = {}) => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((t) => [...t.slice(-2), { id, msg, tone: opts.tone, action: opts.action }]);
    const ttl = opts.ttl || (opts.action ? 8000 : 3200);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ttl);
  }, []);

  // Failed writes surface a retry toast — a save must never fail silently.
  const persist = useCallback(async (key, value, label) => {
    const ok = await store.set(key, value);
    if (!ok) {
      pushToast(`Couldn't save ${label}`, {
        tone: "error",
        action: { label: "Retry", fn: () => persist(key, value, label) },
      });
    }
    return ok;
  }, [pushToast]);

  const loadSession = useCallback(async (id) => {
    if (sessionCache.current.has(id)) return sessionCache.current.get(id);
    const s = await store.get(`session:${id}`);
    if (s) sessionCache.current.set(id, s);
    return s;
  }, []);

  /* --- draft mutation + checkpointing --- */
  const setDraft = useCallback((next, save) => {
    if (next) next = { ...next, touchedAt: Date.now() }; // staleness clock for auto-finish
    draftRef.current = next;
    setDraftState(next);
    if (draftTimer.current) clearTimeout(draftTimer.current);
    if (next == null || save === "none") return;
    if (save === "now") {
      persist("draft", next, "workout");
    } else {
      const snap = next;
      draftTimer.current = setTimeout(() => persist("draft", snap, "workout"), 1500);
    }
  }, [persist]);

  const mutateDraft = useCallback((mut, save) => {
    const cur = draftRef.current;
    if (!cur) return;
    setDraft(mut(cur), save);
  }, [setDraft]);

  const updateHealth = useCallback((fn) => {
    healthRef.current = fn(healthRef.current);
    setHealthState(healthRef.current);
    persist("health", healthRef.current, "Apple Health list");
  }, [persist]);

  // iPhone app only: write lifts straight to Health. True if they're all in.
  const saveToHealth = useCallback(async (sessions, weightLog) => {
    const lifts = healthLifts(sessions, weightLog);
    try {
      const ids = await native().healthSave(lifts);
      updateHealth((h) => withQueued(h, ids, false));
      pushToast(lifts.length === 1 ? "Added to Apple Health" : `${lifts.length} workouts added to Apple Health`, { tone: "success" });
      return true;
    } catch (e) {
      pushToast(`Not in Apple Health: ${(e && e.message) || e}`, { tone: "error", ttl: 8000 });
      return false;
    }
  }, [pushToast, updateHealth]);

  /* --- boot --- */
  useEffect(() => {
    let alive = true;
    (async () => {
      const [cfg, idx, dr, recs, wts, hl] = await Promise.all([
        store.get("config"),
        store.get("sessions-index"),
        store.get("draft"),
        store.get("records"),
        store.get("weights"),
        store.get("health"),
      ]);
      if (!alive) return;
      if (hl && Array.isArray(hl.queue)) {
        healthRef.current = { ...NO_HEALTH, ...hl };
        setHealthState(healthRef.current);
      }
      recordsRef.current = recs && typeof recs === "object" ? recs : {};
      setWeights(
        Array.isArray(wts)
          ? wts.filter((e) => e && e.id && e.date && Number(e.weight) > 0).sort(byDateDesc)
          : []
      );
      let c = cfg;
      const hadRules = !!(cfg && cfg.rules); // pre-gating configs need the exercise migration below
      if (!c || !c.days || !c.calisthenics) {
        c = SEED_CONFIG;
        persist("config", SEED_CONFIG, "starting config");
      } else if (!c.mobility || c.mobility.v !== SEED_CONFIG.mobility.v) {
        // Older stored configs predate this warm-up/core routine — replace with the seed.
        c = { ...c, mobility: SEED_CONFIG.mobility };
        persist("config", c, "warm-ups");
      }
      // Backfill missing frequency/gating thresholds (new keys arrive over time).
      if (!c.rules || Object.keys(SEED_CONFIG.rules).some((k) => c.rules[k] === undefined)) {
        c = { ...c, rules: { ...SEED_CONFIG.rules, ...(c.rules || {}) } };
        persist("config", c, "rules");
      }
      // One-time gated-lift migration for stored configs that predate the QL
      // gating build: seed rdl + goblet into legs and replace the single-arm
      // row slot with bb-row + the bilateral chest-supported row. row-csdb
      // leaves the plan; its sessions and records are untouched. Guarded by
      // hadRules so a later deliberate deletion is never re-added.
      if (!hadRules) {
        const seedOf = (day, id) => SEED_CONFIG.days[day].find((e) => e.id === id);
        const withInsert = (list, targetId, seeded) => {
          if (!seeded || list.some((e) => e.id === seeded.id)) return list;
          const i = list.findIndex((e) => e.id === targetId);
          const next = [...list];
          next.splice(i < 0 ? next.length : i, 0, seeded);
          return next;
        };
        let legs = c.days.legs || [];
        legs = withInsert(legs, "backext-45", seedOf("legs", "rdl"));
        legs = withInsert(legs, "legpress", seedOf("legs", "goblet"));
        let pull = [...(c.days.pull || [])];
        if (!pull.some((e) => e.id === "bb-row")) {
          const i = pull.findIndex((e) => e.id === "row-csdb");
          pull.splice(i < 0 ? 0 : i, i < 0 ? 0 : 1, seedOf("pull", "bb-row"), seedOf("pull", "row-cs-bilat"));
        }
        c = { ...c, days: { ...c.days, legs, pull } };
        persist("config", c, "gated lifts");
      }
      {
        const migrated = migrateLegsSwapNov2026(c);
        if (migrated !== c) {
          c = migrated;
          persist("config", c, "legs swap");
        }
      }
      // After-lifts core ladder arrives once; absence-guarded so a deliberate
      // emptying of the list is respected on later boots.
      if (c.core === undefined) {
        c = { ...c, core: SEED_CONFIG.core };
        persist("config", c, "core ladder");
      }
      // Fill missing per-exercise rest durations (seed value by id, else 120 gym / 90 bodyweight).
      {
        let restChanged = false;
        const fillRest = (list, seedList, dflt) =>
          (list || []).map((ex) => {
            const seeded = (seedList || []).find((s) => s.id === ex.id);
            const patch = {};
            if (!ex.restSec) patch.restSec = (seeded && seeded.restSec) || dflt;
            if (ex.warmupRamp === undefined && seeded && seeded.warmupRamp) patch.warmupRamp = true;
            if (Object.keys(patch).length === 0) return ex;
            restChanged = true;
            return { ...ex, ...patch };
          });
        const days = {};
        DAY_KEYS.forEach((k) => { days[k] = fillRest(c.days[k], SEED_CONFIG.days[k], 120); });
        const cal = {};
        DAY_KEYS.forEach((k) => { cal[k] = fillRest(c.calisthenics[k], SEED_CONFIG.calisthenics[k], 90); });
        if (restChanged) {
          c = { ...c, days, calisthenics: cal };
          persist("config", c, "rest timers");
        }
      }
      let list = Array.isArray(idx) ? [...idx].sort(byDateDesc) : [];
      // 24h QL check: the newest unanswered entry of any QL-bearing kind
      // (legs day, gated-lift day, run, event) prompts inside the 12-120h
      // window; older unanswered ones are dismissed so the streak reads them
      // as misses instead of leaving them at null forever.
      const qlPick = qlPromptPick(list, new Date());
      if (qlPick.dismissIds.length > 0) {
        const ids = new Set(qlPick.dismissIds);
        list = list.map((e) => (ids.has(e.id) ? { ...e, ql: "dismissed" } : e));
        persist("sessions-index", list, "history");
      }
      setConfig(c);
      setIndex(list);
      if (dr && Array.isArray(dr.exercises)) {
        draftRef.current = dr;
        setDraftState(dr);
        setRests(savedRests(dr)); // resume running rest timers
        pushToast("Resumed in-progress workout");
      }
      if (qlPick.prompt) setQlPrompt(qlPick.prompt);
      setPhase("ready");
    })();
    return () => { alive = false; };
  }, [persist, pushToast]);

  /* --- QL check answer --- */
  const answerQl = useCallback(async (entryId, answer) => {
    setQlPrompt(null);
    setIndex((prev) => {
      const next = prev.map((e) => (e.id === entryId ? { ...e, ql: answer } : e));
      persist("sessions-index", next, "history");
      return next;
    });
    if (answer === "dismissed") return;
    const s = await loadSession(entryId);
    if (s) {
      const ns = { ...s, qlCheck: answer };
      sessionCache.current.set(entryId, ns);
      persist(`session:${entryId}`, ns, "QL answer");
    }
  }, [loadSession, persist]);

  /* --- start workout --- */
  // pickedIds: makeup only — the exercises checked in the picker.
  const startWorkout = useCallback(async (dayType, mode, hold, pickedIds) => {
    if (!config || starting) return;
    const { lifts: plan, core: corePlan } = sessionPlan(config, dayType, mode, pickedIds);
    if (dayType === "makeup" && plan.length + corePlan.length === 0) return;
    setStarting(true);
    try {
      // Per-exercise history across any dayType (Upper <-> Push/Pull);
      // sessions load newest first and are cached after the first load.
      const sessionsByEx = new Map();
      for (const ex of plan) {
        const homeDay = dayType === "upper" || dayType === "makeup" ? homeDayOf(config, mode, ex.id) || dayType : dayType;
        const list = [];
        for (const e of recentEntriesFor(index, ex.id, homeDay, mode, 6)) {
          const s = await loadSession(e.id);
          if (s) list.push(s);
        }
        sessionsByEx.set(ex.id, list);
      }
      const now = new Date();
      const exercises = plan.map((ex) =>
        buildDraftExercise(ex, sessionsByEx.get(ex.id) || [], mode, {
          now,
          rules: config.rules,
          gateOpen: ex.gated ? gateOpenFor(ex, index, now) : undefined,
          deloadWeek: inDeloadWeek(config.rules, now),
          hold: !!hold,
        })
      );
      applyGateSlots(exercises, index, now);
      // After-lifts core (own section, own history): the active ladder rung +
      // day extras, or on a makeup only what was picked.
      for (const rung of corePlan) {
        if (exercises.some((e) => e.exerciseId === rung.id)) continue;
        const coreSessions = [];
        for (const e of recentEntriesFor(index, rung.id, null, mode, 6)) {
          const s = await loadSession(e.id);
          if (s) coreSessions.push(s);
        }
        const de = buildDraftExercise(rung, coreSessions, mode, { now, rules: config.rules, deloadWeek: inDeloadWeek(config.rules, now), hold: !!hold });
        de.coreSlot = true;
        exercises.push(de);
      }
      // De-dupe the minute-resolution id so two same-minute sessions can't overwrite each other.
      let id = makeSessionId(now);
      for (let bump = 2; index.some((e) => e.id === id); bump += 1) id = `${makeSessionId(now)}-${bump}`;
      const d = { id, date: now.toISOString(), dayType, mode, exercises, warmupDone: {}, coreDone: {}, hold: mode === "gym" ? !!hold : false };
      setJustSent(null);
      setRests([]);
      setDraft(d, "now");
      setTab("workout");
    } finally {
      setStarting(false);
    }
  }, [config, index, loadSession, setDraft, starting]);

  const discardDraft = useCallback(() => {
    setDraft(null);
    setRests([]);
    store.remove("draft");
    pushToast("Workout discarded");
  }, [pushToast, setDraft]);

  /* --- accept a gated-lift swap (offer-tap: confirm once, automatic after) --- */
  const acceptGateSwap = useCallback((exerciseId) => {
    setConfig((prevCfg) => {
      const days = {};
      DAY_KEYS.forEach((k) => {
        days[k] = (prevCfg.days[k] || []).map((ex) => (ex.id === exerciseId ? { ...ex, gateAccepted: true } : ex));
      });
      const nc = { ...prevCfg, days };
      persist("config", nc, "gate swap");
      return nc;
    });
    mutateDraft((d) => {
      const gated = d.exercises.find((e) => e.exerciseId === exerciseId);
      if (!gated) return d;
      // The whole fallback chain swaps out (squat -> goblet -> legpress).
      const chain = new Set();
      for (let id = gated.replaces; id && id !== exerciseId && !chain.has(id); id = (d.exercises.find((e) => e.exerciseId === id) || {}).replaces) {
        chain.add(id);
      }
      const exercises = d.exercises.map((e) => {
        if (e.exerciseId === exerciseId) return { ...e, skipped: false, gateHeld: false, gateAccepted: true };
        if (chain.has(e.exerciseId) && e.sets.length === 0) {
          return { ...e, skipped: true, gateHeld: true, gateReason: `swapped out for ${gated.name}` };
        }
        return e;
      });
      return { ...d, exercises };
    }, "now");
    pushToast("Swapped in — automatic from now on while the gate holds", { tone: "success", ttl: 5000 });
  }, [mutateDraft, persist, pushToast]);

  /* --- graduate a core ladder rung (offer-tap after two cleared sessions) --- */
  const advanceCoreRung = useCallback((exerciseId) => {
    const cur = (config && config.core ? config.core : []).find((ex) => ex.id === exerciseId);
    const next = cur && cur.progressesTo ? config.core.find((ex) => ex.id === cur.progressesTo) : null;
    setConfig((prev) => {
      const nc = { ...prev, core: (prev.core || []).map((ex) => (ex.id === exerciseId ? { ...ex, graduated: true } : ex)) };
      persist("config", nc, "core ladder");
      return nc;
    });
    const d = draftRef.current;
    const drafted = d && d.exercises.find((e) => e.exerciseId === exerciseId);
    if (next && drafted && drafted.sets.length === 0) {
      // Nothing logged on it yet: the new rung takes over this session too.
      mutateDraft((dd) => ({
        ...dd,
        exercises: dd.exercises.map((e) => {
          if (e.exerciseId !== exerciseId) return e;
          const de = buildDraftExercise(next, [], "gym", {});
          de.coreSlot = true;
          return de;
        }),
      }), "now");
      pushToast(`Rung cleared — ${next.name} from today`, { tone: "success", ttl: 6000 });
    } else {
      pushToast(next ? `Rung cleared — ${next.name} starts next session` : "Ladder complete", { tone: "success", ttl: 6000 });
    }
  }, [config, mutateDraft, persist, pushToast]);

  /* --- finish workout --- */
  const finishWorkout = useCallback(async (opts = {}) => {
    const d = draftRef.current;
    if (!d) return;
    const kept = d.exercises
      .filter((e) => e.sets.length > 0)
      .map((e) => ({
        exerciseId: e.exerciseId, name: e.name,
        unilateral: e.unilateral || undefined, timed: e.timed || undefined,
        core: e.coreSlot || undefined, // after-lifts core: tracked, but outside day counts
        sets: e.sets, note: e.note || "",
      }));
    if (kept.length === 0) {
      pushToast("No sets logged yet — log a set or discard", { tone: "error" });
      return;
    }
    // PR detection against all-time records (gym only). First-ever entries seed silently.
    const prNames = [];
    if (d.mode === "gym") {
      const recs = { ...recordsRef.current };
      let recsChanged = false;
      for (const ex of kept) {
        let topW = 0, bestE1 = 0;
        for (const s of ex.sets) {
          const w = Number(s.weight) || 0;
          if (w > topW) topW = w;
          const e1 = setE1rm(s, ex);
          if (e1 > bestE1) bestE1 = e1;
        }
        if (topW <= 0) continue;
        const rec = recs[ex.exerciseId];
        if (rec && (topW > rec.weight + 0.01 || bestE1 > rec.e1rm + 0.01)) {
          ex.pr = true;
          prNames.push(ex.name);
        }
        if (!rec || topW > rec.weight || bestE1 > rec.e1rm) {
          recs[ex.exerciseId] = { weight: Math.max(topW, rec ? rec.weight : 0), e1rm: Math.max(bestE1, rec ? rec.e1rm : 0), date: d.date };
          recsChanged = true;
        }
      }
      if (recsChanged) {
        recordsRef.current = recs;
        persist("records", recs, "records");
      }
    }
    // Compliance snapshots: per-item warm-up yes/no + core rounds done, so
    // history answers "did the warm-up and core actually happen?"
    let warmup, core;
    if (config && config.mobility) {
      const wu = warmupItemsFor(config.mobility, d.dayType, d.mode, d.dayType === "makeup" ? makeupWarmup(config, d.exercises, d.warmupDone) : []);
      const wd = d.warmupDone || {};
      const wuItems = [...wu.general, ...wu.day];
      if (wuItems.length > 0) warmup = wuItems.map((it) => ({ id: it.id, name: it.name, done: !!wd[it.id] }));
      const cd = d.coreDone || {};
      const coItems = coreItemsFor(config.mobility, d.dayType, d.mode);
      if (coItems.length > 0) {
        core = coItems.map((it) => {
          const target = doseRounds(it.dose);
          return { id: it.id, name: it.name, dose: it.dose, target, done: Math.max(0, Math.min(target, Math.round(Number(cd[it.id]) || 0))) };
        });
      }
    }
    const qlNeeded = needsQlCheck(config, d.dayType, d.mode, d.exercises);
    const session = {
      id: d.id, date: d.date, endDate: new Date(opts.endAt || Date.now()).toISOString(),
      liftStart: d.liftStart || undefined,
      dayType: d.dayType, mode: d.mode,
      exercises: kept, qlCheck: qlNeeded ? null : undefined,
      warmup, core,
      hold: d.hold || undefined,
    };
    // Finish also sends the workout to Health. The copy has to start here, inside
    // the tap: iOS refuses it later. Not for an auto-finish (no tap), or a
    // reopened workout Health already has (it would be logged twice).
    // The iPhone app has none of those limits, and saves it further down.
    const autoSend = !native() && onIPhone() && !opts.endAt && !d.inHealth && !(config && config.ui && config.ui.healthOnFinish === false);
    const copying = autoSend
      ? copyToClipboard(buildHealthPayload(session, withStartWeight(weights, index, config && config.healthStartWeight)))
      : Promise.resolve(false);
    const okSession = await store.set(`session:${d.id}`, session);
    if (!okSession) {
      pushToast("Save failed — workout kept open", {
        tone: "error",
        action: { label: "Retry", fn: finishWorkout },
      });
      return;
    }
    sessionCache.current.set(d.id, session);
    // What the day planned, so history can tell a bailed session from a short
    // plan. Gate-held rows that stayed skipped weren't planned that day, and
    // the after-lifts core stays out of the day's counts entirely — except on
    // a makeup, where core is there because it was picked (and may be all there is).
    const countCore = d.dayType === "makeup";
    const plannedSets = d.exercises.reduce(
      (n, e) => n + ((e.coreSlot && !countCore) || (e.gateHeld && e.skipped) ? 0 : Number(e.targetSets) || 0),
      0
    );
    const liftKept = kept.filter((e) => !e.core);
    const entry = {
      id: d.id, date: d.date, dayType: d.dayType, mode: d.mode,
      headline: headlineFor(liftKept.length > 0 ? liftKept : kept), setCount: countSets(countCore ? kept : liftKept),
      plannedSets: plannedSets > 0 ? plannedSets : undefined,
      exerciseIds: kept.map((e) => e.exerciseId), // history lookups match across dayTypes via this
      ql: qlNeeded ? null : undefined,
      pr: prNames.length > 0 || undefined,
      hold: d.hold || undefined,
    };
    setIndex((prev) => {
      const next = [entry, ...prev.filter((e) => e.id !== d.id)].sort(byDateDesc);
      persist("sessions-index", next, "history");
      return next;
    });
    // Update working weights: an accepted suggestion (or any uniform weight
    // change) becomes the new `current` once it was actually lifted. Each
    // exercise writes through to wherever its config entry lives, so an Upper
    // session updates days.push / days.pull (there is no days.upper).
    // Critical deload guard: sessions dated inside the stamped deload week
    // never write — otherwise the 90% loads overwrite real working weights
    // and wreck progression on resume. Hold sessions get the same guard —
    // the whole point is a CNS-limited day can't move working weight either
    // direction, so a hold session's reduced loads never become `current`.
    if (d.mode === "gym" && !d.hold && !inDeloadWeek(config && config.rules, new Date(d.date))) {
      setConfig((prevCfg) => {
        let changed = false;
        const bumpEx = (cfgEx) => {
          const de = d.exercises.find((e) => e.exerciseId === cfgEx.id && e.sets.length > 0);
          if (!de) return cfgEx;
          const weights = [...new Set(de.sets.map((s) => s.weight))];
          let next = cfgEx.current;
          if (weights.length === 1 && weights[0] != null && weights[0] > 0) next = weights[0];
          else if (de.acceptedTarget != null && de.sets.some((s) => s.weight === de.acceptedTarget)) next = de.acceptedTarget;
          if (next !== cfgEx.current) { changed = true; return { ...cfgEx, current: next }; }
          return cfgEx;
        };
        const days = {};
        DAY_KEYS.forEach((k) => { days[k] = (prevCfg.days[k] || []).map(bumpEx); });
        const coreList = (prevCfg.core || []).map(bumpEx); // ladder rungs update like any lift
        if (!changed) return prevCfg;
        const nc = { ...prevCfg, days, core: coreList };
        persist("config", nc, "working weights");
        return nc;
      });
    }
    setDraft(null);
    setRests([]);
    store.remove("draft");
    pushToast(`${dayPhrase(d.dayType)} saved${d.hold ? " — hold, working weights unchanged" : ""} — ${entry.setCount} sets`, { tone: "success" });
    if (prNames.length > 0) {
      pushToast(`🎉 PR: ${prNames.slice(0, 2).join(", ")}${prNames.length > 2 ? ` +${prNames.length - 2}` : ""}`, { tone: "success", ttl: 6500 });
    }
    if (native()) {
      updateHealth((h) => withQueued(h, [d.id], true));
      if (!config || !config.ui || config.ui.healthOnFinish !== false) {
        await saveToHealth([session], withStartWeight(weights, index, config && config.healthStartWeight));
      }
    } else if (!d.inHealth) {
      updateHealth((h) => withQueued(h, [d.id], true));
      if (await copying) {
        updateHealth((h) => withQueued(h, [d.id], false));
        setJustSent([d.id]);
        runShortcut("Log Lift"); // last: this leaves the app
      }
    }
  }, [config, index, persist, pushToast, saveToHealth, setDraft, updateHealth, weights]);

  /* --- auto-finish workouts left open too long --- */
  const maybeAutoFinish = useCallback(() => {
    const d = draftRef.current;
    if (!d) return;
    if (config && config.ui && config.ui.autoFinish === false) return;
    const touched = d.touchedAt || new Date(d.date).getTime() || 0;
    if (!(Date.now() - touched >= AUTO_FINISH_MS)) return;
    const hasSets = d.exercises.some((e) => e.sets && e.sets.length > 0);
    if (hasSets) {
      pushToast("Workout was idle 3+ hours — auto-finished");
      finishWorkout({ endAt: touched });
    } else {
      setDraft(null);
      setRests([]);
      store.remove("draft");
      pushToast("Discarded an empty workout left open for 3+ hours");
    }
  }, [config, finishWorkout, pushToast, setDraft]);
  useEffect(() => {
    if (phase !== "ready") return undefined;
    maybeAutoFinish(); // catch a stale draft right after boot resume
    const t = setInterval(maybeAutoFinish, 60000);
    const onVis = () => { if (document.visibilityState === "visible") maybeAutoFinish(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [phase, maybeAutoFinish]);

  /* --- reopen a finished session as the active draft (keeps its id + date) --- */
  const reopenSession = useCallback(async (session) => {
    if (!config) return;
    // Remove the stored session first so last-time cards and suggestions exclude it.
    store.remove(`session:${session.id}`);
    sessionCache.current.delete(session.id);
    setIndex((prev) => {
      const next = prev.filter((e) => e.id !== session.id);
      persist("sessions-index", next, "history");
      return next;
    });
    setViewer(null);
    const { dayType, mode } = session;
    const idxSans = index.filter((e) => e.id !== session.id);
    // A makeup's plan is whatever it logged; other days come from config.
    const { lifts, core: corePlan } = sessionPlan(config, dayType, mode, (session.exercises || []).map((e) => e.exerciseId));
    const plan = dayType === "makeup" ? [...lifts, ...corePlan] : lifts;
    const sessionsByEx = new Map();
    for (const ex of plan) {
      const homeDay = dayType === "upper" || dayType === "makeup" ? homeDayOf(config, mode, ex.id) || dayType : dayType;
      const list = [];
      for (const e of recentEntriesFor(idxSans, ex.id, homeDay, mode, 6)) {
        const s = await loadSession(e.id);
        if (s) list.push(s);
      }
      sessionsByEx.set(ex.id, list);
    }
    const exercises = plan.map((ex) => {
      const de = buildDraftExercise(ex, sessionsByEx.get(ex.id) || [], mode, {
        now: new Date(),
        rules: config.rules,
        deloadWeek: inDeloadWeek(config.rules, new Date(session.date)), // the session's own week
        hold: !!session.hold,
      });
      const logged = (session.exercises || []).find((se) => se.exerciseId === ex.id);
      if (logged && logged.sets && logged.sets.length) {
        de.sets = logged.sets;
        de.note = logged.note || "";
        if (logged.core) de.coreSlot = true;
        const last = logged.sets[logged.sets.length - 1];
        if (mode === "gym" && last.weight != null) de.pending.weight = last.weight;
        if (de.unilateral) { de.pending.repsL = Number(last.repsL) || de.pending.repsL; de.pending.repsR = Number(last.repsR) || de.pending.repsR; }
        else if (last.reps != null) de.pending.reps = Number(last.reps) || de.pending.reps;
      }
      return de;
    });
    // Keep any logged exercises that are no longer in the day's plan.
    for (const se of session.exercises || []) {
      if (!exercises.some((de) => de.exerciseId === se.exerciseId)) {
        exercises.push({
          exerciseId: se.exerciseId, name: se.name,
          unilateral: !!se.unilateral, timed: !!se.timed, amrap: false, needsBar: false,
          loadType: null, repMin: null, repMax: null, increment: 5,
          targetSets: se.sets.length || 3, current: null, restSec: mode === "gym" ? 120 : 90,
          warmupRamp: false, coreSlot: !!se.core, exNote: "", fallback: "",
          lastPerf: null, suggestion: null, acceptedTarget: null,
          sets: se.sets, note: se.note || "", skipped: false,
          pending: se.unilateral
            ? { weight: se.sets[0] && se.sets[0].weight, repsL: 10, repsR: 10 }
            : { weight: se.sets[0] && se.sets[0].weight, reps: 10 },
        });
      }
    }
    applyGateSlots(exercises, index, new Date()); // rows with restored sets are left alone
    // After-lifts core rung + day extras (skip any the reopened session already carries).
    for (const rung of corePlan) {
      if (exercises.some((e) => e.exerciseId === rung.id)) continue;
      const coreSessions = [];
      for (const e of recentEntriesFor(idxSans, rung.id, null, mode, 6)) {
        const s = await loadSession(e.id);
        if (s) coreSessions.push(s);
      }
      const de = buildDraftExercise(rung, coreSessions, mode, {
        now: new Date(),
        rules: config.rules,
        deloadWeek: inDeloadWeek(config.rules, new Date(session.date)),
        hold: !!session.hold,
      });
      de.coreSlot = true;
      exercises.push(de);
    }
    const warmupDone = {};
    for (const w of session.warmup || []) if (w.done) warmupDone[w.id] = true;
    const coreDone = {};
    for (const c of session.core || []) if (c.done) coreDone[c.id] = c.done;
    const d = { id: session.id, date: session.date, liftStart: session.liftStart, dayType, mode, exercises, warmupDone, coreDone, hold: !!session.hold, inHealth: !healthRef.current.queue.includes(session.id) };
    setJustSent(null);
    setRests([]);
    setDraft(d, "now");
    setTab("workout");
    pushToast(`Reopened ${DAY_LABEL[dayType] || dayType} · ${shortDate(session.date)} — finish again when done`);
  }, [config, index, loadSession, persist, pushToast, setDraft]);

  /* --- save edited session (from viewer) --- */
  const saveEditedSession = useCallback(async (session) => {
    const ok = await store.set(`session:${session.id}`, session);
    if (!ok) {
      pushToast("Couldn't save changes", {
        tone: "error",
        action: { label: "Retry", fn: () => saveEditedSession(session) },
      });
      return false;
    }
    sessionCache.current.set(session.id, session);
    setIndex((prev) => {
      const next = prev.map((e) =>
        e.id === session.id
          ? { ...e, headline: session.run ? runHeadline(session.run) : headlineFor(session.exercises), setCount: countSets(session.exercises), ql: session.qlCheck !== undefined ? (session.qlCheck ?? null) : e.ql, ...(session.run ? { runKind: runKindOf(session.run) } : {}),
            // Keep the id list in step with the edit, or the makeup checklist flags a lift just added here as missed.
            ...(Array.isArray(e.exerciseIds) ? { exerciseIds: session.exercises.map((x) => x.exerciseId) } : {}) }
          : e
      );
      persist("sessions-index", next, "history");
      return next;
    });
    // Keep all-time records truthful after edits (upward-only, no PR fanfare).
    if (session.mode === "gym") {
      const recs = { ...recordsRef.current };
      let changed = false;
      for (const ex of session.exercises) {
        let topW = 0, bestE1 = 0;
        for (const st of ex.sets || []) {
          const w = Number(st.weight) || 0;
          if (w > topW) topW = w;
          const e1 = setE1rm(st, ex);
          if (e1 > bestE1) bestE1 = e1;
        }
        if (topW <= 0) continue;
        const rec = recs[ex.exerciseId];
        if (!rec || topW > rec.weight || bestE1 > rec.e1rm) {
          recs[ex.exerciseId] = { weight: Math.max(topW, rec ? rec.weight : 0), e1rm: Math.max(bestE1, rec ? rec.e1rm : 0), date: session.date };
          changed = true;
        }
      }
      if (changed) { recordsRef.current = recs; persist("records", recs, "records"); }
    }
    pushToast("Session updated", { tone: "success" });
    return true;
  }, [persist, pushToast]);

  const deleteSession = useCallback(async (id) => {
    const entry = index.find((e) => e.id === id) || null;
    const session = sessionCache.current.get(id) || (await store.get(`session:${id}`));
    store.remove(`session:${id}`);
    sessionCache.current.delete(id);
    setIndex((prev) => {
      const next = prev.filter((e) => e.id !== id);
      persist("sessions-index", next, "history");
      return next;
    });
    setViewer(null);
    pushToast("Session deleted", {
      ttl: 7000,
      action: !session || !entry ? undefined : {
        label: "Undo",
        fn: () => {
          sessionCache.current.set(id, session);
          persist(`session:${id}`, session, "workout");
          setIndex((prev) => {
            const next = [entry, ...prev.filter((e) => e.id !== id)].sort(byDateDesc);
            persist("sessions-index", next, "history");
            return next;
          });
          pushToast("Session restored", { tone: "success" });
        },
      },
    });
  }, [index, persist, pushToast]);

  const saveConfig = useCallback((next) => {
    setConfig(next);
    persist("config", next, "settings");
  }, [persist]);

  /* --- running --- */
  // Runs are ordinary sessions (dayType "run") so history, sync, and backup
  // all just work; only the summary is stored — never the GPS trail.
  const saveRun = useCallback(async ({ startIso, endIso, miles, seconds, splits, source, warmupDone, kind, sport }) => {
    const startDate = new Date(startIso);
    let id = makeSessionId(startDate);
    for (let bump = 2; index.some((e) => e.id === id); bump += 1) id = `${makeSessionId(startDate)}-${bump}`;
    const warmup = runWarmupSnapshot(config && config.mobility, warmupDone, kind);
    const run = makeRunRecord({ miles, seconds, splits, source, kind, sport, phase: sportPhase(index, startIso) });
    const session = {
      id, date: startIso, endDate: endIso, dayType: "run", mode: "run", exercises: [],
      qlCheck: null, // runs load the QL too — next-day check applies
      run,
      warmup: warmup || undefined,
    };
    const ok = await store.set(`session:${id}`, session);
    if (!ok) {
      pushToast("Couldn't save the run", {
        tone: "error",
        action: { label: "Retry", fn: () => saveRun({ startIso, endIso, miles, seconds, splits, source, warmupDone, kind, sport }) },
      });
      return;
    }
    sessionCache.current.set(id, session);
    const entry = {
      id, date: startIso, dayType: "run", mode: "run",
      headline: runHeadline(run),
      setCount: 0,
      ql: null,
      runKind: run.kind,
    };
    setIndex((prev) => {
      const next = [entry, ...prev.filter((e) => e.id !== id)].sort(byDateDesc);
      persist("sessions-index", next, "history");
      return next;
    });
    setRunOverlay(null);
    pushToast(run.kind === "sport" ? `Sport session saved — ${fmtDur(seconds)}` : `Run saved — ${fmtW(miles)} mi in ${fmtDur(seconds)}`, { tone: "success" });
  }, [config, index, persist, pushToast]);

  /* --- scheduled deload week --- */
  const startDeloadWeek = useCallback(() => {
    setConfig((prev) => {
      const ws = weekStartOf(new Date());
      const stamp = `${ws.getFullYear()}-${pad2(ws.getMonth() + 1)}-${pad2(ws.getDate())}`;
      const nc = { ...prev, rules: { ...(prev.rules || {}), deloadWeekOf: stamp } };
      persist("config", nc, "deload week");
      return nc;
    });
    pushToast("Deload week on — gym drafts pre-set to 2×@90% through Sunday", { tone: "success", ttl: 6000 });
  }, [persist, pushToast]);

  /* --- one-tap events (golf, bowling, softball) --- */
  // Minimal sessions whose only job is carrying the next-day QL check. They
  // never advance the clocks or count toward week status (mode "event").
  const logEvent = useCallback(async (eventType) => {
    const now = new Date();
    let id = makeSessionId(now);
    for (let bump = 2; index.some((e) => e.id === id); bump += 1) id = `${makeSessionId(now)}-${bump}`;
    const label = EVENT_LABEL[eventType] || "Golf";
    const session = {
      id, date: now.toISOString(), endDate: now.toISOString(),
      dayType: "event", mode: "event", eventType, exercises: [], qlCheck: null,
    };
    const ok = await store.set(`session:${id}`, session);
    if (!ok) {
      pushToast("Couldn't save the event", {
        tone: "error",
        action: { label: "Retry", fn: () => logEvent(eventType) },
      });
      return;
    }
    sessionCache.current.set(id, session);
    const entry = { id, date: session.date, dayType: "event", mode: "event", headline: label, setCount: 0, ql: null };
    setIndex((prev) => {
      const next = [entry, ...prev.filter((e) => e.id !== id)].sort(byDateDesc);
      persist("sessions-index", next, "history");
      return next;
    });
    pushToast(`${label} logged — QL check tomorrow`, {
      tone: "success",
      ttl: 6000,
      action: { label: "Undo", fn: () => deleteSession(id) },
    });
  }, [deleteSession, index, persist, pushToast]);

  /* --- body-weight log --- */
  // One entry per calendar day (the id IS the local day), so re-logging a day updates it.
  const logWeight = useCallback((dayStr, value) => {
    const w = round2(Number(value) || 0);
    if (!(w > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(dayStr)) return;
    const id = weightIdForDay(dayStr);
    const existed = weights.some((e) => e.id === id);
    const entry = { id, date: weighInIso(dayStr), weight: w };
    const next = [entry, ...weights.filter((e) => e.id !== id)].sort(byDateDesc);
    setWeights(next);
    persist("weights", next, "weigh-in");
    pushToast(existed ? `Updated ${shortDate(entry.date)} — ${fmtW(w)} lb` : `Logged ${fmtW(w)} lb`, { tone: "success" });
  }, [persist, pushToast, weights]);

  const deleteWeight = useCallback((id) => {
    const entry = weights.find((e) => e.id === id);
    if (!entry) return;
    const next = weights.filter((e) => e.id !== id);
    setWeights(next);
    persist("weights", next, "weigh-ins");
    pushToast("Weigh-in deleted", {
      ttl: 7000,
      action: {
        label: "Undo",
        fn: () => {
          setWeights((prev) => {
            const restored = [entry, ...prev.filter((e) => e.id !== id)].sort(byDateDesc);
            persist("weights", restored, "weigh-ins");
            return restored;
          });
        },
      },
    });
  }, [persist, pushToast, weights]);

  /* --- theme --- */
  const themeKey = config && config.ui && config.ui.theme === "dark" ? "dark" : "paper";
  const activeTheme = THEMES[themeKey];
  const css = useMemo(() => themeCss(THEMES[themeKey]), [themeKey]);
  // iPhone app only: list the lifts Health doesn't have. If Health shows nothing
  // at all, that may just be a refused permission, so ask instead of guessing.
  const findMissing = async () => {
    try {
      const lifts = healthLifts((await Promise.all(index.filter(isLiftEntry).map((e) => loadSession(e.id)))).filter(Boolean), healthWeights);
      const { found, readable } = await native().healthFind(lifts);
      if (!readable) { setHealthSetup(true); return; }
      const missing = lifts.map((l) => l.id).filter((id) => !found.includes(id));
      updateHealth(() => ({ queue: missing, asked: true }));
      pushToast(missing.length === 0 ? "All your workouts are in Apple Health" : `${missing.length} not in Apple Health. See the Workout tab`, { tone: "success" });
    } catch (e) {
      pushToast(`Couldn't check Apple Health: ${(e && e.message) || e}`, { tone: "error", ttl: 8000 });
    }
  };
  const sendToHealth = async (sessions) => {
    if (native()) {
      await saveToHealth(sessions, healthWeights);
      return true; // a failure says why itself; there's no text to copy instead
    }
    const { shortcut, payload } = healthHandoff(sessions, healthWeights);
    if (!(await copyToClipboard(payload))) {
      pushToast("Couldn't reach the clipboard", { tone: "error" });
      return false;
    }
    const ids = sessions.map((x) => x.id);
    updateHealth((h) => withQueued(h, ids, false));
    setJustSent(ids);
    if (!onIPhone()) pushToast(`Copied — run your “${shortcut}” shortcut to add it to Health`, { tone: "success", ttl: 6000 });
    runShortcut(shortcut);
    return true;
  };
  const hc = {
    unsent: unsentLifts(health, index),
    justSent,
    needsSetup: !health.asked && index.some(isLiftEntry),
    send: sendToHealth,
    sentAlready: (id) => health.asked && !health.queue.includes(id),
    putBack: () => { updateHealth((h) => withQueued(h, justSent, true)); setJustSent(null); },
    dismissSent: () => setJustSent(null),
    markAllSent: () => updateHealth((h) => ({ ...h, queue: [] })),
    openSetup: () => (native() ? findMissing() : setHealthSetup(true)),
    closeSetup: () => setHealthSetup(false),
    finishSetup: (sessions) => {
      setHealthSetup(false);
      updateHealth((h) => ({ ...h, asked: true }));
      if (sessions.length > 0) sendToHealth(sessions);
    },
  };

  // Weigh-ins plus the optional first-workout weight — Health calorie math only.
  const healthWeights = useMemo(
    () => withStartWeight(weights, index, config && config.healthStartWeight),
    [weights, index, config]
  );
  useEffect(() => {
    try {
      document.documentElement.style.background = activeTheme.page;
      document.body.style.background = activeTheme.page;
      const m = document.querySelector('meta[name="theme-color"]');
      if (m) m.setAttribute("content", activeTheme.page);
      if (native()) native().theme(themeKey === "dark");
    } catch (e) { /* non-browser */ }
  }, [activeTheme]);

  /* --- render --- */
  if (phase === "loading" || !config) {
    return (
      <div className="min-h-screen bg-black text-zinc-100">
        <style>{css}</style>
        <div className="mx-auto max-w-md px-4 pt-24"><Spinner label="Loading your training data…" /></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-zinc-100">
      <style>{css}</style>
      {/* Covers the iOS status-bar zone so content never scrolls under the clock. */}
      <div className="fixed inset-x-0 top-0 z-40 pointer-events-none" style={{ height: "env(safe-area-inset-top)", background: activeTheme.page }} />
      <div className="mx-auto max-w-md px-4 pb-32 pt-4">
        {tab === "workout" && (
          draft ? (
            <LoggingScreen
              key={draft.id}
              draft={draft}
              index={index}
              mutateDraft={mutateDraft}
              onFinish={finishWorkout}
              onDiscard={discardDraft}
              onAcceptGate={acceptGateSwap}
              onAdvanceRung={advanceCoreRung}
              config={config}
              pushToast={pushToast}
              onSetLogged={onSetLogged}
              restCount={rests.length}
              jumpTo={jumpTo}
              onJumped={() => setJumpTo(null)}
            />
          ) : (
            <HomeScreen
              config={config}
              saveConfig={saveConfig}
              index={index}
              mode={homeMode}
              setMode={setHomeMode}
              onStart={startWorkout}
              starting={starting}
              qlPrompt={qlPrompt}
              answerQl={answerQl}
              hc={hc}
              loadSession={loadSession}
              onRun={setRunOverlay}
              onLogEvent={logEvent}
              onStartDeload={startDeloadWeek}
            />
          )
        )}
        {tab === "history" && (
          <HistoryScreen index={index} onOpen={(id) => setViewer({ id })} hc={hc} loadSession={loadSession} />
        )}
        {tab === "progress" && (
          <ProgressScreen config={config} index={index} weights={weights} loadSession={loadSession} onOpen={(id) => setViewer({ id })} />
        )}
        {tab === "weight" && (
          <WeightScreen config={config} weights={weights} onLog={logWeight} onDelete={deleteWeight} />
        )}
        {tab === "settings" && (
          <SettingsScreen config={config} saveConfig={saveConfig} themeKey={themeKey} index={index} weights={healthWeights} onStartDeload={startDeloadWeek} loadSession={loadSession} pushToast={pushToast} onFindMissing={findMissing} onHealthSentAll={() => updateHealth(() => ({ queue: [], asked: true }))} rests={rests} />
        )}
      </div>

      {viewer && (
        <SessionViewer
          id={viewer.id}
          config={config}
          weights={healthWeights}
          loadSession={loadSession}
          onClose={() => setViewer(null)}
          onSave={saveEditedSession}
          onDelete={deleteSession}
          onReopen={reopenSession}
          hasDraft={!!draft}
          pushToast={pushToast}
          index={index}
          hc={hc}
        />
      )}

      {healthSetup && <HealthSetup index={index} hc={hc} loadSession={loadSession} />}

      {runOverlay && (
        <RunOverlay mode={runOverlay} mobility={config && config.mobility} index={index} onSave={saveRun} onClose={() => setRunOverlay(null)} pushToast={pushToast} />
      )}

      <TabBar tab={tab} setTab={setTab} hasDraft={!!draft} />

      {resting && draft && (
        <div className="fixed inset-x-0 z-30" style={{ bottom: "calc(4rem + env(safe-area-inset-bottom))" }}>
          <div className="mx-auto max-w-md px-4 pb-2">
            <div className="flex flex-col divide-y divide-zinc-800 overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900 shadow-lg">
              {[...rests].sort((a, b) => a.until - b.until).map((r) => {
                const left = Math.ceil((r.until - Date.now()) / 1000);
                return (
                  <div key={r.id} className={`flex items-center gap-2 px-3 py-1.5 ${TRANS} ${left <= 0 ? "bg-lime-400" : ""}`}>
                    <button aria-label={`open ${r.label}`} onClick={() => { setTab("workout"); setJumpTo(r.id); }} className="h-11 min-w-0 flex-1 pl-1 text-left">
                      {left <= 0 ? (
                        <div className="truncate text-sm font-bold text-black">Rest done · {r.label}</div>
                      ) : (
                        <>
                          <div className="truncate text-xs text-zinc-500">Rest · {r.label}</div>
                          <div className="text-2xl font-bold leading-none tabular-nums text-zinc-50">{fmtClock(left)}</div>
                        </>
                      )}
                    </button>
                    {left > 0 && (
                      <>
                        <button onClick={() => adjustRest(r.id, -15)} className="h-11 w-11 shrink-0 rounded-xl bg-zinc-800 text-xs font-bold text-zinc-200 active:bg-zinc-700">−15</button>
                        <button onClick={() => adjustRest(r.id, 15)} className="h-11 w-11 shrink-0 rounded-xl bg-zinc-800 text-xs font-bold text-zinc-200 active:bg-zinc-700">+15</button>
                      </>
                    )}
                    <button
                      onClick={() => endRest(r.id)}
                      className={`h-11 shrink-0 rounded-xl px-3 text-xs font-bold ${left <= 0 ? "bg-zinc-900 text-lime-300" : "bg-zinc-800 text-zinc-200 active:bg-zinc-700"}`}
                    >
                      {left <= 0 ? "Dismiss" : "Skip"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <Toasts toasts={toasts} />
    </div>
  );
}

/* Sheet-backup status from the PWA shell ({ text, problem }), kept current.
   Null where there is no shell (the artifact preview). */
function useBackupStatus() {
  const read = () => (typeof window !== "undefined" && window.__pplShell ? window.__pplShell.status() : null);
  const [status, setStatus] = useState(read);
  useEffect(() => {
    const update = () => setStatus(read());
    update();
    window.addEventListener("ppl-sync", update);
    return () => window.removeEventListener("ppl-sync", update);
  }, []);
  return status;
}

/* Settings, iPhone app: nothing to set up, so this only speaks up if alerts are blocked. */
function NativeAlerts() {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const check = () => native().alertsBlocked().then(setBlocked);
    check();
    document.addEventListener("visibilitychange", check); // back from the phone's own settings
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  if (!blocked) return null;
  return <div className="rounded-2xl border border-amber-400 bg-zinc-900 p-4 text-sm text-zinc-200">Timer alerts are blocked. Allow them in the iPhone's Settings → Apps → PPL → Notifications.</div>;
}

/* Settings: rest-timer alerts on a locked phone. Absent in the artifact preview. */
function TimerAlerts({ pushToast, rests }) {
  const push = typeof window !== "undefined" ? window.__pplPush : null;
  const [state, setState] = useState(() => (push ? push.state() : null));
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!push) return undefined;
    const update = () => setState(push.state());
    window.addEventListener("ppl-push", update);
    document.addEventListener("visibilitychange", update); // back from the phone's own settings
    return () => {
      window.removeEventListener("ppl-push", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  if (!push) return null;
  const turnOn = async () => {
    setBusy(true);
    const problem = await push.enable(url);
    setBusy(false);
    pushToast(problem || "Timer alerts on", { tone: problem ? "error" : "success" });
  };
  const sendTest = async () => {
    setBusy(true);
    pushToast("Lock your phone now. Alert in 5 seconds", { ttl: 5000 });
    const problem = await push.test(restAlerts(rests, false));
    setBusy(false);
    pushToast(problem || "Test alert sent", { tone: problem ? "error" : "success" });
  };
  const btn = `h-11 rounded-xl bg-zinc-800 px-4 text-sm font-semibold active:bg-zinc-700 ${TRANS} ${busy ? "opacity-40" : ""}`;
  return (
    <div className="flex flex-col gap-2">
      <div className="px-1 text-xs font-semibold uppercase tracking-widest text-zinc-500">Timer alerts</div>
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        {state === "on" && (
          <>
            <div className="text-sm text-zinc-200">On. Your phone gets a notification when a rest ends and PPL isn't on screen.</div>
            <div className="flex gap-2">
              <button disabled={busy} onClick={sendTest} className={`flex-1 text-lime-300 ${btn}`}>Send a test</button>
              <button disabled={busy} onClick={() => push.disable()} className={`text-zinc-300 ${btn}`}>Turn off</button>
            </div>
          </>
        )}
        {state === "off" && (
          <>
            <div className="text-sm text-zinc-200">
              Get a notification when a rest ends, even with the phone locked. Needs a free Cloudflare account:{" "}
              <a href="https://github.com/awright22/ppl-tracker/blob/main/timer-push/README.md" target="_blank" rel="noreferrer" className="font-semibold text-lime-300">setup steps</a>.
            </div>
            <input
              aria-label="Cloudflare address"
              type="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="ppl-timer.….workers.dev"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="h-11 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-base text-zinc-100 outline-none"
            />
            <button disabled={busy || !url.trim()} onClick={turnOn} className={`text-lime-300 ${btn} ${url.trim() ? "" : "opacity-40"}`}>{busy ? "Turning on…" : "Turn on"}</button>
          </>
        )}
        {state === "blocked" && <div className="text-sm text-zinc-200">Notifications are blocked. Allow them in the iPhone's Settings → Notifications → PPL.</div>}
        {state === "unsupported" && <div className="text-sm text-zinc-200">To get a notification when a rest ends, open PPL from its Home Screen icon.</div>}
      </div>
    </div>
  );
}

/* ---------- tab bar ---------- */

function TabBar({ tab, setTab, hasDraft }) {
  const backup = useBackupStatus();
  const items = [
    { key: "workout", label: "Workout", icon: Dumbbell },
    { key: "history", label: "History", icon: HistoryIcon },
    { key: "progress", label: "Progress", icon: TrendingUp },
    { key: "weight", label: "Weight", icon: Scale },
    { key: "settings", label: "Settings", icon: SettingsIcon },
  ];
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-800 bg-zinc-950/90 backdrop-blur" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="mx-auto flex max-w-md">
        {items.map((it) => {
          const Icon = it.icon;
          const active = tab === it.key;
          return (
            <button
              key={it.key}
              onClick={() => setTab(it.key)}
              className={`relative flex h-16 flex-1 flex-col items-center justify-center gap-1 pb-2 ${TRANS} ${
                active ? "text-lime-400" : "text-zinc-500 active:text-zinc-300"
              }`}
            >
              <Icon size={22} />
              <span className="text-xs font-medium">{it.label}</span>
              {it.key === "workout" && hasDraft ? (
                <span className="absolute right-6 top-2 h-2 w-2 rounded-full bg-lime-400" />
              ) : null}
              {it.key === "settings" && backup && backup.problem ? (
                <span role="img" aria-label="backup needs attention" className="absolute right-6 top-2 h-2 w-2 rounded-full bg-red-500" />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- home ---------- */

/* "Run okay" chip (exported for tests). Suggest a run today only when ALL hold:
   1. legs isn't up next (a run today shouldn't land within a day of legs;
      nextDay already ignores run entries),
   2. fewer than RUN_WEEKLY_TARGET runs in the trailing 7 days,
   3. no run yesterday or today (never two days in a row).
   Staleness escalates the go-chip: >4 days since any run means skipping today
   likely misses the weekly target (2 runs a day apart need the first by ~day 4);
   7+ days (or never) flags the broken week outright. Staleness never overrides
   the legs gate — the hold chip just notes that a run opens up after legs.
   Precedence: legs-up-next > target hit > ran-recently (silent) > go.
   go/urgent chips also carry runKind (suggestRunKind) and name it in the label. */
const RUN_WEEKLY_TARGET = 2;
/* Which kind of run to do. One sport session a week: none in the trailing 7
   days → sport, unless legs was trained in the last 24 h (sprints and cuts on
   fried legs) → easy, with a note. A sport run already this week → easy.
   A makeup counts as legs when it was saved as needing a QL check: `ql` is
   only present on a makeup entry when needsQlCheck said yes. */
export function suggestRunKind(index, now = new Date()) {
  const sevenAgoIso = new Date(now.getTime() - 7 * 86400000).toISOString();
  const sport7 = index.some((e) => e.dayType === "run" && runKindOf(e) === "sport" && e.date >= sevenAgoIso);
  if (sport7) return { runKind: "easy", note: null };
  const dayAgoIso = new Date(now.getTime() - 86400000).toISOString();
  const legs24 = index.some((e) => (e.dayType === "legs" || (e.dayType === "makeup" && e.ql !== undefined)) && e.date >= dayAgoIso && e.date <= now.toISOString());
  if (legs24) return { runKind: "easy", note: "Sport session after legs recovery — easy today" };
  return { runKind: "sport", note: null };
}
export function runSuggestion(index, nextDay, now = new Date()) {
  const runs = index.filter((e) => e.dayType === "run");
  const lastRun = runs[0] || null; // index is newest-first
  const daysSinceRun = lastRun ? (now.getTime() - new Date(lastRun.date).getTime()) / 86400000 : Infinity;
  const stale = daysSinceRun > 4;
  if (nextDay === "legs") {
    return {
      kind: "hold",
      label: "No run — legs up next",
      note: stale && lastRun ? `Been ${Math.floor(daysSinceRun)} days — a run opens up right after legs` : null,
    };
  }
  const sevenAgoIso = new Date(now.getTime() - 7 * 86400000).toISOString();
  const runs7 = runs.filter((e) => e.date >= sevenAgoIso).length;
  if (runs7 >= RUN_WEEKLY_TARGET) return { kind: "done", label: "Runs done ✓" };
  const today = dateInputVal(now);
  const yesterday = dateInputVal(new Date(now.getTime() - 86400000));
  const ranRecently = runs.some((e) => {
    const k = dateInputVal(new Date(e.date));
    return k === today || k === yesterday;
  });
  if (ranRecently) return null;
  const { runKind, note } = suggestRunKind(index, now);
  if (daysSinceRun >= 7) return { kind: "urgent", label: `No runs this week — run today · ${runKind}`, runKind, note };
  if (stale) return { kind: "urgent", label: `Run today — ${runKind} · been ${Math.floor(daysSinceRun)} days`, runKind, note };
  return { kind: "go", label: `Run today — ${runKind} · ${runs7 + 1} of ${RUN_WEEKLY_TARGET} this week`, runKind, note };
}

function HomeScreen({ config, saveConfig, index, mode, setMode, onStart, starting, qlPrompt, answerQl, hc, loadSession, onRun, onLogEvent, onStartDeload }) {
  // Off by default, per session — a CNS-limited day, not a standing setting.
  const [hold, setHold] = useState(false);
  const startDay = (day) => onStart(day, mode, hold);
  const [makeupOpen, setMakeupOpen] = useState(false);
  const missed = missedExercises(config, index, new Date());
  // Clock-based scheduling: suggest whichever bucket is stalest (any lifting
  // mode — a travel day resets its clock just like a gym day). Runs and
  // events sit outside the clocks.
  const pick = pickNextDay(index, new Date(), config && config.rules);
  const nextDay = pick.day;
  const [runOpen, setRunOpen] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const now = new Date();
  const ws = weekStatus(index, now);
  const dl = deloadDue(index, config.rules, now);
  const ui = config.ui || {};
  const dismiss = (key) => saveConfig({ ...config, ui: { ...ui, [key]: Date.now() } });
  const showSplit = ws.weeksUnder3 >= 2 && Date.now() - (ui.splitCheckDismissedAt || 0) > 7 * 86400000;
  const showDeload = dl.due && (ui.deloadDismissedAt || 0) < weekStartOf(now).getTime();
  const agoLabel = (n) => (n === Infinity ? "Never logged" : n === 0 ? "Today" : n === 1 ? "1 day ago" : `${n} days ago`);
  // Only the lifts the QL gates would run today, not both halves of a gated slot.
  const upNextLifts = applyGateSlots(
    sessionPlan(config, nextDay, mode).lifts.map((ex) => ({ ...ex, exerciseId: ex.id, sets: [] })), index, now
  ).filter((ex) => !ex.skipped).map((ex) => ex.name);
  const sinceUpNext = pick.age[nextDay]; // undefined for upper, which is only ever suggested as stale
  const upNextWhy = pick.reason === "stale"
    ? nextDayReason(pick)
    : sinceUpNext === Infinity ? "never logged" : sinceUpNext === 0 ? "done today" : `${sinceUpNext} day${sinceUpNext === 1 ? "" : "s"} since your last`;
  const runChip = runSuggestion(index, nextDay);
  const lastRun = index.find((e) => e.dayType === "run");
  const rowBtn = `flex min-h-13 w-full items-center gap-2.5 py-2 pl-4 pr-3 text-left active:bg-zinc-800 ${TRANS} ${starting ? "opacity-60" : ""}`;
  const homeRow = (name, note, tone, onClick, open) => (
    <button key={name} disabled={starting} onClick={onClick} aria-expanded={open} className={rowBtn}>
      <span className="w-18 shrink-0 text-base font-bold">{name}</span>
      <span className={`min-w-0 flex-1 text-sm ${tone}`}>{note}</span>
      {open === undefined
        ? <ChevronRight size={18} className="shrink-0 text-zinc-500" />
        : <ChevronDown size={18} className={`shrink-0 text-zinc-500 ${open ? "rotate-180" : ""}`} />}
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <header className="pt-2">
        <h1 className="text-2xl font-bold">{now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</h1>
        <div className="text-xs tabular-nums text-zinc-500">
          <span className={`font-semibold ${ws.state === "ok" ? "text-lime-300" : ws.state === "floor" ? "text-amber-300" : "text-red-300"}`}>
            {ws.thisWeek} lift{ws.thisWeek === 1 ? "" : "s"} this week
          </span>
          {" "}· last 4: {ws.last4.join("/")} · QL streak {qlStreak(index)}
        </div>
      </header>

      {qlPrompt && (
        <div className="rounded-2xl border border-amber-400/40 bg-zinc-900 pb-3 pl-4 pr-3 pt-1">
          <div className="flex items-center gap-2">
            <div className="flex-1 text-sm font-semibold text-zinc-100">{qlPromptText(qlPrompt)}</div>
            <button aria-label="dismiss" onClick={() => answerQl(qlPrompt.id, "dismissed")} className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-zinc-500">
              <X size={18} />
            </button>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => answerQl(qlPrompt.id, "same-or-better")}
              className={`h-11 flex-1 rounded-xl bg-zinc-800 text-sm font-semibold text-lime-300 active:bg-zinc-700 ${TRANS}`}
            >
              Same or better
            </button>
            <button
              onClick={() => answerQl(qlPrompt.id, "worse")}
              className={`h-11 flex-1 rounded-xl bg-zinc-800 text-sm font-semibold text-red-300 active:bg-zinc-700 ${TRANS}`}
            >
              Worse
            </button>
          </div>
        </div>
      )}

      <HealthCard hc={hc} loadSession={loadSession} />

      {(showSplit || showDeload || dl.active) && (
        <div className="flex flex-col divide-y divide-zinc-800 rounded-2xl border border-amber-400/40 bg-zinc-900">
          {dl.active && <div className="px-4 py-3 text-sm text-zinc-200">Deload week: gym sessions start at 2×@90%</div>}
          {showDeload && (
            <div className="flex items-center gap-2 pl-4 pr-1">
              <div className="min-w-0 flex-1 py-2 text-sm text-zinc-200">Deload due, {dl.weeks} weeks in</div>
              <button onClick={onStartDeload} className={`h-11 shrink-0 rounded-xl px-3 text-sm font-bold text-lime-300 active:bg-zinc-800 ${TRANS}`}>Start</button>
              <button aria-label="dismiss deload offer" onClick={() => dismiss("deloadDismissedAt")} className="flex h-11 w-11 shrink-0 items-center justify-center text-zinc-500">
                <X size={18} />
              </button>
            </div>
          )}
          {showSplit && (
            <div className="flex items-center gap-2 pl-4 pr-1">
              <div className="min-w-0 flex-1 py-2 text-sm text-zinc-200">{ws.weeksUnder3} weeks under 3 lifts. Try Upper/Lower?</div>
              <button aria-label="dismiss split check" onClick={() => dismiss("splitCheckDismissedAt")} className="flex h-11 w-11 shrink-0 items-center justify-center text-zinc-500">
                <X size={18} />
              </button>
            </div>
          )}
        </div>
      )}

      <section className="flex flex-col gap-3 rounded-2xl border-2 border-lime-400 bg-zinc-900 p-4">
        <div>
          <div className={`text-xs font-semibold ${pick.reason === "stale" ? "text-amber-300" : "text-lime-400"}`}>Up next · {upNextWhy}</div>
          <h2 className="text-3xl font-bold">{DAY_LABEL[nextDay]}</h2>
          <div className="text-xs text-zinc-500">{upNextLifts.join(", ")}</div>
        </div>
        <button
          disabled={starting}
          onClick={() => startDay(nextDay)}
          className={`flex h-14 items-center justify-center gap-2 rounded-xl bg-lime-400 text-base font-bold text-black active:bg-lime-300 ${TRANS} ${starting ? "opacity-60" : ""}`}
        >
          {starting && <Loader2 size={20} className="animate-spin motion-reduce:animate-none" />}
          Start {DAY_LABEL[nextDay]}{mode !== "gym" ? ", bodyweight" : hold ? ", loads held" : ""}
        </button>
      </section>

      <div className="flex gap-2">
        <div className="flex h-12 flex-1 rounded-xl bg-zinc-900 p-0.5">
          {[["gym", "Gym"], ["calisthenics", "Bodyweight"]].map(([value, label]) => (
            <button
              key={value}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={`flex-1 rounded-lg px-1 text-sm font-semibold ${TRANS} ${mode === value ? "bg-lime-400 text-black" : "text-zinc-400 active:bg-zinc-800"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === "gym" && (
          <button
            aria-pressed={hold}
            onClick={() => setHold(!hold)}
            className={`h-12 shrink-0 whitespace-nowrap rounded-xl border bg-zinc-900 px-3 text-sm font-semibold ${TRANS} ${hold ? "border-amber-400 text-amber-300" : "border-zinc-700 text-zinc-300"}`}
          >
            {hold ? "Holding loads" : "Hold loads"}
          </button>
        )}
      </div>
      {mode === "gym" && hold && (
        <div className="-mt-1 px-1 text-xs text-zinc-500">CNS-limited day: lighter loads, and progression doesn't move either way.</div>
      )}
      {mode === "calisthenics" && (
        <div className="-mt-1 px-1 text-xs text-zinc-500">Travel mode: logs reps only, gym weights stay untouched.</div>
      )}

      <div className="flex flex-col divide-y divide-zinc-800 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
        {DAY_KEYS.filter((day) => day !== nextDay).map((day) => homeRow(DAY_LABEL[day], agoLabel(pick.age[day]), "text-zinc-500", () => startDay(day)))}
        {mode === "gym" && homeRow(
          "Makeup",
          missed.length > 0 ? `${missed.length} missed lift${missed.length === 1 ? "" : "s"}` : "Nothing missed",
          missed.length > 0 ? "font-semibold text-amber-300" : "text-zinc-500",
          () => setMakeupOpen(true)
        )}
        <div>
          {homeRow(
            "Run",
            runChip ? runChip.label : lastRun ? `${daysAgo(lastRun.date)} · ${lastRun.headline}` : "None yet",
            !runChip || runChip.kind === "hold" || runChip.kind === "done" ? "text-zinc-500" : runChip.kind === "urgent" ? "font-semibold text-amber-300" : "font-semibold text-lime-300",
            () => setRunOpen(!runOpen),
            runOpen
          )}
          {runOpen && (
            <div className="flex flex-col gap-2 px-4 pb-4">
              {runChip && runChip.note && <div className="text-xs text-zinc-500">{runChip.note}</div>}
              <div className="flex gap-2">
                <button
                  onClick={() => onRun("live")}
                  className={`h-11 flex-1 rounded-xl bg-zinc-800 text-sm font-semibold text-lime-300 active:bg-zinc-700 ${TRANS}`}
                >
                  Start GPS run
                </button>
                <button
                  onClick={() => onRun("manual")}
                  className={`h-11 flex-1 rounded-xl bg-zinc-800 text-sm font-semibold text-zinc-200 active:bg-zinc-700 ${TRANS}`}
                >
                  Log manually
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* The buttons drop to their own line on a screen too narrow for one row. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="grow pl-1 text-sm font-semibold text-zinc-400">Log event</div>
        <div className="flex gap-2">
          {Object.entries(EVENT_LABEL).map(([key, label]) => (
            <button
              key={key}
              onClick={() => onLogEvent(key)}
              className={`h-11 rounded-xl bg-zinc-800 px-3.5 text-sm font-semibold text-zinc-200 active:bg-zinc-700 ${TRANS}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {index.length === 0 && (
        <div className="text-center text-xs text-zinc-600">
          First run — tap a day to start logging. Your seed weights are already loaded.
        </div>
      )}

      {makeupOpen && (
        <MakeupPicker
          config={config}
          index={index}
          missed={missed}
          hold={hold}
          setHold={setHold}
          starting={starting}
          onStart={(ids) => onStart("makeup", "gym", hold, ids)}
          onClose={() => setMakeupOpen(false)}
        />
      )}
    </div>
  );
}

// Full-screen checklist that builds a makeup session. Opens with the missed
// lifts checked; anything can be added or dropped before Start.
function MakeupPicker({ config, index, missed, hold, setHold, starting, onStart, onClose }) {
  const [picked, setPicked] = useState(() => new Set(missed));
  const toggle = (id) => setPicked((prev) => {
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const groups = [
    ...DAY_KEYS.map((k) => ({ title: DAY_LABEL[k], items: config.days[k] || [] })),
    { title: "Core", items: makeupCoreChoices(config.core) },
  ].filter((g) => g.items.length > 0);
  // Session order is list order, whatever order the boxes were tapped in.
  const ids = groups.flatMap((g) => g.items.map((ex) => ex.id)).filter((id) => picked.has(id));
  // A gated lift that isn't live starts the session skipped, as on its own day — say so before it's picked.
  const gateNote = (ex) => {
    if (!ex.gated) return null;
    const now = new Date();
    if (!gateOpenFor(ex, index, now)) return `Held — ${gateReason(ex, index, now)}`;
    return ex.gateAccepted ? null : "Gate open — swap in after Start";
  };
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black">
      <div className="mx-auto max-w-md px-4 pt-4">
        <header className="sticky top-0 z-10 -mx-4 border-b border-zinc-800 bg-black/90 px-4 py-3 backdrop-blur" style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-400 active:bg-zinc-800" aria-label="back">
              <ChevronLeft size={22} />
            </button>
            <div>
              <div className="text-base font-bold">Makeup session</div>
              <div className="text-xs text-zinc-500">
                {missed.length > 0 ? "Missed lifts are checked — change anything" : "Nothing missed — pick any exercises"}
              </div>
            </div>
          </div>
        </header>

        <div className="flex flex-col gap-4 pt-4">
          {groups.map((g) => (
            <section key={g.title}>
              <div className="px-1 pb-2 text-xs font-semibold uppercase tracking-widest text-zinc-500">{g.title}</div>
              <div className="flex flex-col divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-900">
                {g.items.map((ex) => {
                  const checked = picked.has(ex.id);
                  const note = gateNote(ex);
                  return (
                    <button key={ex.id} role="checkbox" aria-checked={checked} onClick={() => toggle(ex.id)} className="flex min-h-12 items-center gap-3 px-4 py-3 text-left">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${TRANS} ${
                          checked ? "border-lime-400 bg-lime-400 text-black" : "border-zinc-600"
                        }`}
                      >
                        {checked ? <Check size={14} /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-zinc-100">{ex.name}</span>
                        {note ? <span className="mt-0.5 block text-xs text-zinc-500">{note}</span> : null}
                      </span>
                      {missed.includes(ex.id) && <span className="shrink-0 text-xs font-semibold text-amber-300">missed</span>}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
          <div className="flex items-center justify-between gap-3 px-1">
            <div className={`text-sm font-semibold ${hold ? "text-amber-300" : "text-zinc-100"}`}>Hold loads today</div>
            <ToggleBtn value={hold} onChange={setHold} />
          </div>
        </div>

        <div className="sticky bottom-0 -mx-4 mt-4 border-t border-zinc-800 bg-black/90 px-4 pt-3 backdrop-blur" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}>
          <button
            onClick={() => onStart(ids)}
            disabled={ids.length === 0 || starting}
            className={`h-14 w-full rounded-2xl bg-lime-400 text-base font-bold text-black active:bg-lime-300 ${TRANS} ${ids.length === 0 || starting ? "opacity-40" : ""}`}
          >
            {ids.length === 0 ? "Pick at least one exercise" : `Start · ${ids.length} exercise${ids.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- logging ---------- */

function LoggingScreen({ draft, index, mutateDraft, onFinish, onDiscard, onAcceptGate, onAdvanceRung, config, pushToast, onSetLogged, restCount, jumpTo, onJumped }) {
  const mobility = config.mobility;
  const isMakeup = draft.dayType === "makeup";
  const [armedDiscard, setArmedDiscard] = useArmed();
  const [armedFinish, setArmedFinish] = useArmed(3600);
  const [finishing, setFinishing] = useState(false);
  const [showMobility, setShowMobility] = useState(false);
  const totalSets = countSets(draft.exercises.filter((e) => isMakeup || !e.coreSlot)); // core is tracked separately, except on a makeup
  // One exercise open at a time. If the open one gets skipped or swapped out, fall to the next.
  const [openPick, setOpenPick] = useState(() => nextOpenExercise(draft.exercises));
  const openId = !openPick || draft.exercises.some((e) => e.exerciseId === openPick && !e.skipped)
    ? openPick
    : nextOpenExercise(draft.exercises, openPick);
  const openSets = ((draft.exercises.find((e) => e.exerciseId === openId) || {}).sets || []).length; // logging grows the card under the rest timer
  useEffect(() => {
    if (!jumpTo) return;
    setOpenPick(jumpTo);
    onJumped();
  }, [jumpTo]);
  useEffect(() => { window.scrollTo(0, 0); }, []); // don't inherit the last screen's scroll position
  useEffect(() => {
    const el = openId && document.getElementById(`ex-${openId}`);
    if (el) el.scrollIntoView({ block: "nearest" });
  }, [openId, openSets, restCount]);
  const active = draft.exercises.filter((e) => !e.skipped);
  const plannedSets = active.reduce((n, e) => n + (isMakeup || !e.coreSlot ? Number(e.targetSets) || 0 : 0), 0);
  const allLogged = active.length > 0 && active.every((e) => e.sets.length >= e.targetSets);
  const dayName = DAY_LABEL[draft.dayType] || draft.dayType;
  const cold = isMakeup && draft.mode === "gym" ? coldLifts(draft.exercises) : {};
  let warmSections = null;
  if (mobility) {
    const wu = warmupItemsFor(mobility, draft.dayType, draft.mode, isMakeup ? makeupWarmup(config, draft.exercises, draft.warmupDone) : []);
    warmSections = [
      {
        title: "Daily reset",
        sub: "~10 min · floor · no equipment",
        foot: "Daily for 2 weeks before evaluating. Markers: butterfly knee symmetry + right figure-4 range vs left.",
        items: wu.general,
      },
      isMakeup
        ? { title: "For today's lifts", sub: "built from what you picked", items: wu.day, empty: "No drills needed. The light set on each exercise is the warm-up." }
        : { title: `${dayName}-day warm-up`, items: wu.day },
    ];
  }
  const coreItems = coreItemsFor(mobility, draft.dayType, draft.mode);

  // Compliance state lives on the draft so it survives reloads and is saved at Finish.
  const warmupDone = draft.warmupDone || {};
  const coreDone = draft.coreDone || {};
  const wuAll = warmSections ? warmSections.flatMap((s) => s.items) : [];
  const wuDoneCount = wuAll.filter((it) => warmupDone[it.id]).length;
  const toggleWarmup = (id) =>
    mutateDraft((d) => ({ ...d, warmupDone: { ...(d.warmupDone || {}), [id]: !(d.warmupDone || {})[id] } }));
  const coreRounds = (id, dose) => Math.min(doseRounds(dose), Number(coreDone[id]) || 0);
  const setCoreRounds = (item, n) => {
    const complete = (probe) => coreItems.every((it) => (it.id === item.id ? probe : coreRounds(it.id, it.dose)) >= doseRounds(it.dose));
    if (!complete(coreRounds(item.id, item.dose)) && complete(n)) pushToast("Core done — atta boy 💪", { tone: "success" });
    mutateDraft((d) => ({ ...d, coreDone: { ...(d.coreDone || {}), [item.id]: n } }));
  };

  const exerciseList = (include) => (
    <div className="flex flex-col divide-y divide-zinc-800 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
      {draft.exercises.map((ex, i) => include(ex) && (
        <ExerciseCard
          key={ex.exerciseId}
          ex={ex}
          idx={i}
          count={draft.exercises.length}
          mode={draft.mode}
          open={ex.exerciseId === openId}
          cold={cold[ex.exerciseId]}
          restCount={restCount}
          onOpen={setOpenPick}
          onAllSets={(id) => setOpenPick(nextOpenExercise(draft.exercises, id))}
          mutateDraft={mutateDraft}
          onSetLogged={onSetLogged}
          onAcceptGate={onAcceptGate}
          onAdvanceRung={(id) => {
            onAdvanceRung(id);
            // With nothing logged, the next rung takes this one's place: keep that row open.
            const rung = (config.core || []).find((c) => c.id === id);
            if (rung && rung.progressesTo && ex.sets.length === 0) setOpenPick(rung.progressesTo);
          }}
          pushToast={pushToast}
        />
      ))}
    </div>
  );
  // Log set is the main button until there's nothing left to log; then Finish is.
  const finishStyle = armedFinish
    ? "border border-amber-400/60 bg-zinc-900 text-amber-300"
    : allLogged ? "bg-lime-400 text-black active:bg-lime-300" : "border border-zinc-700 text-zinc-300 active:bg-zinc-800";
  const unloggedCount = draft.exercises.filter((e) => !e.skipped && e.sets.length === 0).length;
  const doFinish = async () => {
    if (finishing) return;
    if (!armedFinish) { setArmedFinish(true); return; } // double-confirm: an early Finish is expensive
    setArmedFinish(false);
    setFinishing(true);
    try { await onFinish(); } finally { setFinishing(false); }
  };

  return (
    <div className="flex flex-col gap-3">
      <header className="sticky z-20 -mx-4 border-b border-zinc-800 bg-black/90 px-4 py-3 backdrop-blur" style={{ top: "var(--strip-h, env(safe-area-inset-top))" }}>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-lg font-bold">
              {DAY_LABEL[draft.dayType]}
              {draft.mode === "calisthenics" && <span className="ml-2 rounded bg-zinc-800 px-2 py-1 text-xs font-semibold text-zinc-300">BODYWEIGHT</span>}
              {draft.hold && <span className="ml-2 rounded border border-amber-400/60 px-2 py-1 text-xs font-semibold text-amber-300">HOLD</span>}
            </div>
            <div className="text-xs text-zinc-500">{fullDate(draft.date)} · {totalSets} of {plannedSets} sets</div>
          </div>
          <button
            onClick={doFinish}
            disabled={finishing}
            className={`h-11 rounded-xl px-4 text-sm font-bold ${TRANS} ${finishing ? "opacity-60" : ""} ${
              finishStyle
            }`}
          >
            {armedFinish ? "Sure?" : "Finish"}
          </button>
        </div>
      </header>

      {mobility && (
        <button
          onClick={() => setShowMobility(true)}
          className={`flex h-12 shrink-0 items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 text-left active:border-zinc-600 ${TRANS}`}
        >
          <Flame size={18} className="shrink-0 text-lime-400" />
          <div className="min-w-0 flex-1 text-sm font-semibold text-zinc-100">Warm-up & mobility</div>
          <span className={`shrink-0 text-xs font-semibold tabular-nums ${wuDoneCount >= wuAll.length && wuAll.length > 0 ? "text-lime-400" : "text-zinc-500"}`}>
            {wuDoneCount}/{wuAll.length}
          </span>
          <ChevronRight size={16} className="shrink-0 text-zinc-600" />
        </button>
      )}

      {draft.mode === "gym" && (() => {
        // Gate status strip: one line per gated slot on this day + the shared streak.
        const slots = draft.exercises.filter((e) => e.gated);
        if (slots.length === 0) return null;
        const streak = qlStreak(index || []);
        return (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3">
            {slots.map((s) => {
              const active = !s.skipped;
              const offer = s.skipped && s.gateOpen && !s.gateAccepted;
              return (
                <div key={s.exerciseId} className="flex items-center justify-between gap-2 py-0.5 text-xs">
                  <span className="font-semibold text-zinc-200">{s.name}</span>
                  <span className={active ? "text-lime-300" : offer ? "text-lime-300" : "text-amber-300"}>
                    {active ? "in — QL gate passed" : offer ? "gate open — swap in below" : `held — ${s.gateReason || "QL gate"}`}
                  </span>
                </div>
              );
            })}
            <div className="pt-1 text-xs text-zinc-500">QL streak: {streak}</div>
          </div>
        );
      })()}

      {draft.exercises.some((e) => !e.coreSlot) && exerciseList((e) => !e.coreSlot)}

      {draft.exercises.some((e) => e.coreSlot) && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-2 px-1 pt-1">
            <Shield size={16} className="text-lime-400" />
            <span className="text-sm font-semibold text-zinc-100">{isMakeup ? "Core" : "Core — after lifts"}</span>
            {!isMakeup && <span className="text-xs text-zinc-500">tracked separately</span>}
          </div>
          {exerciseList((e) => e.coreSlot)}
        </section>
      )}

      {coreItems.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1 pt-1">
            <div className="flex items-center gap-2">
              <Shield size={16} className="text-lime-400" />
              <span className="text-sm font-semibold text-zinc-100">Core — after lifts</span>
            </div>
            <span className={`text-xs font-semibold tabular-nums ${coreItems.every((it) => coreRounds(it.id, it.dose) >= doseRounds(it.dose)) ? "text-lime-400" : "text-zinc-500"}`}>
              {coreItems.reduce((n, it) => n + coreRounds(it.id, it.dose), 0)}/{coreItems.reduce((n, it) => n + doseRounds(it.dose), 0)} sets
            </span>
          </div>
          {coreItems.map((it) => {
            const target = doseRounds(it.dose);
            const done = coreRounds(it.id, it.dose);
            return (
              <div key={it.id} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className={`text-sm font-semibold ${done >= target ? "text-zinc-500 line-through" : "text-zinc-100"}`}>
                      {it.name}
                      {it.badge ? (
                        <span className="ml-2 inline-block rounded-full border border-amber-400/60 px-2 text-xs font-bold uppercase tracking-wide text-amber-300">
                          {it.badge}
                        </span>
                      ) : null}
                    </div>
                    {it.note ? <div className="mt-1 text-xs leading-relaxed text-zinc-500">{it.note}</div> : null}
                  </div>
                  <div className="shrink-0 text-right text-xs font-semibold tabular-nums text-zinc-400">{it.dose}</div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  {Array.from({ length: target }, (_, i) => {
                    const filled = i < done;
                    return (
                      <button
                        key={i}
                        aria-label={`${it.name} set ${i + 1}`}
                        onClick={() => setCoreRounds(it, i + 1 === done ? i : i + 1)}
                        className={`flex h-11 w-11 items-center justify-center rounded-full border ${TRANS} ${
                          filled ? "border-lime-400 bg-lime-400 text-black" : "border-zinc-600 text-transparent"
                        }`}
                      >
                        <Check size={16} />
                      </button>
                    );
                  })}
                  <span className="pl-1 text-xs tabular-nums text-zinc-500">{done}/{target}</span>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {showMobility && warmSections && (
        <MobilityScreen
          title="Warm-up & mobility"
          subtitle={`${dayPhrase(draft.dayType)} · check them off as you go`}
          sections={warmSections}
          doneLabel="Done — start lifting"
          done={warmupDone}
          onToggle={toggleWarmup}
          onClose={() => setShowMobility(false)}
        />
      )}

      <button
        onClick={doFinish}
        disabled={finishing}
        className={`h-14 rounded-2xl text-base font-bold ${TRANS} ${finishing ? "opacity-60" : ""} ${
          finishStyle
        }`}
      >
        {finishing
          ? "Saving…"
          : armedFinish
            ? `Tap again to finish · ${totalSets} sets${unloggedCount > 0 ? ` · ${unloggedCount} exercise${unloggedCount === 1 ? "" : "s"} unlogged` : ""}`
            : `Finish workout · ${totalSets} sets`}
      </button>
      <button
        onClick={() => { if (armedDiscard) onDiscard(); else setArmedDiscard(true); }}
        className={`h-12 rounded-2xl border text-sm font-semibold ${TRANS} ${
          armedDiscard ? "border-red-500 text-red-400" : "border-zinc-800 text-zinc-500 active:text-zinc-300"
        }`}
      >
        {armedDiscard ? "Tap again to discard workout" : "Discard workout"}
      </button>
      {restCount > 0 && <div style={{ height: `${restCount * 4}rem` }} />}
    </div>
  );
}

// Controlled: `done` is a {itemId: true} map owned by the workout draft, so
// checks survive reloads and get saved onto the session at Finish.
// One checkbox row of a warm-up list — shared by the lift-day sheet and the pre-run card.
function WarmupRow({ item, checked, onToggle }) {
  return (
    <button onClick={onToggle} className="flex items-start gap-3 px-4 py-3 text-left">
      <span
        className={`mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${TRANS} ${
          checked ? "border-lime-400 bg-lime-400 text-black" : "border-zinc-600"
        }`}
      >
        {checked ? <Check size={14} /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm font-semibold ${checked ? "text-zinc-500 line-through" : "text-zinc-100"}`}>
          {item.name}
          {item.badge ? (
            <span className="ml-2 inline-block rounded-full border border-amber-400/60 px-2 text-xs font-bold uppercase tracking-wide text-amber-300">
              {item.badge}
            </span>
          ) : null}
        </span>
        {item.forLifts && item.forLifts.length > 0 ? <span className="mt-0.5 block text-xs font-semibold text-lime-300">For {item.forLifts.join(", ")}</span> : null}
        {item.note ? <span className="mt-1 block text-xs leading-relaxed text-zinc-500">{item.note}</span> : null}
      </span>
      <span className="shrink-0 pl-1 text-right text-xs font-semibold tabular-nums text-zinc-400">{item.dose}</span>
    </button>
  );
}

function MobilityScreen({ title, subtitle, sections, doneLabel, done, onToggle, onClose }) {
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black">
      <div className="mx-auto max-w-md px-4 pb-16 pt-4" style={{ paddingBottom: "calc(4rem + env(safe-area-inset-bottom))" }}>
        <header className="sticky top-0 z-10 -mx-4 border-b border-zinc-800 bg-black/90 px-4 py-3 backdrop-blur" style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-400 active:bg-zinc-800" aria-label="back">
              <ChevronLeft size={22} />
            </button>
            <div>
              <div className="text-base font-bold">{title}</div>
              <div className="text-xs text-zinc-500">{subtitle}</div>
            </div>
          </div>
        </header>

        <div className="flex flex-col gap-4 pt-4">
          {sections.map((sec) => (
            <section key={sec.title}>
              <div className="flex items-baseline gap-2 px-1 pb-2">
                <div className="text-xs font-semibold uppercase tracking-widest text-zinc-500">{sec.title}</div>
                {sec.sub ? <div className="text-xs text-zinc-600">{sec.sub}</div> : null}
              </div>
              <div className="flex flex-col divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-900">
                {sec.items.length === 0 && (
                  <div className="px-4 py-4 text-sm text-zinc-600">{sec.empty || "Nothing here yet."}</div>
                )}
                {sec.items.map((it) => (
                  <WarmupRow key={it.id} item={it} checked={!!done[it.id]} onToggle={() => onToggle(it.id)} />
                ))}
              </div>
              {sec.foot ? <div className="px-1 pt-2 text-xs text-zinc-600">{sec.foot}</div> : null}
            </section>
          ))}
          <button onClick={onClose} className={`h-12 rounded-2xl bg-lime-400 text-sm font-bold text-black active:bg-lime-300 ${TRANS}`}>
            {doneLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// Build one draft exercise from a config exercise + recent sessions (newest first).
// opts flows to computeSuggestion: { now, rules, gateOpen }. opts.deloadWeek
// puts gym drafts in deload mode: 2 sets pre-filled at 90%, no bump/build.
// opts.hold puts it in hold mode: pre-filled at rules.holdPct (85/90%,
// warmupRamp-dependent), no suggestion. Perfs are passed through unfiltered —
// computeSuggestion/coreRungSuggestion do their own hold-vs-real split
// internally (a hold day still counts as recent exposure for the break
// clock, just not for bump/build/deload progression).
function buildDraftExercise(ex, sessions, mode, opts = {}) {
  const perfs = findRecentPerfs(sessions, ex.id, 4);
  const lastPerf = perfs[0] || null;
  const deload = !!opts.deloadWeek && mode === "gym";
  const hold = !!opts.hold && mode === "gym";
  const suggestion = deload
    ? { kind: "deload-week", label: "Deload — 2×@90%" }
    : hold
      ? { kind: "hold-session", label: "Hold — loads not tracked" }
      : mode === "gym" ? coreRungSuggestion(ex, perfs, opts) : null; // falls through to computeSuggestion off-ladder
  const firstSet = lastPerf && lastPerf.sets[0];
  const defR = (side) => {
    if (firstSet) {
      const v = ex.unilateral ? firstSet[side] : firstSet.reps;
      if (v != null) return Number(v) || 0;
    }
    if (ex.amrap) return 10;
    return ex.repMax || 10;
  };
  const pending = {};
  if (mode === "gym") {
    pending.weight = deload && Number(ex.current) > 0
      ? roundToIncrement(ex.current * 0.9, ex.increment, ex.current)
      : hold && Number(ex.current) > 0
        ? holdTarget(ex, opts.rules)
        : ex.current;
  }
  if (ex.unilateral) { pending.repsL = defR("repsL"); pending.repsR = defR("repsR"); }
  else pending.reps = defR();
  return {
    exerciseId: ex.id, name: ex.name,
    unilateral: !!ex.unilateral, timed: !!ex.timed, amrap: !!ex.amrap, needsBar: !!ex.needsBar,
    loadType: ex.loadType || null, barWeight: ex.barWeight || 0, repMin: ex.repMin ?? null, repMax: ex.repMax ?? null,
    increment: ex.increment || 0, targetSets: deload ? 2 : ex.sets || 3, current: ex.current ?? null,
    restSec: ex.restSec || (mode === "gym" ? 120 : 90),
    warmupRamp: !!ex.warmupRamp,
    gated: !!ex.gated, gateStreak: ex.gateStreak || 0, replaces: ex.replaces || null,
    gateAccepted: !!ex.gateAccepted, gateHeld: false,
    exNote: ex.note || "", fallback: ex.fallback || "",
    lastPerf, suggestion, acceptedTarget: null,
    sets: [], note: "", skipped: false, pending,
  };
}

/* ---------- rest-timer audio (iOS PWAs have no vibration API — sound + visuals carry feedback) ---------- */

// iOS pauses your music for an app whose audio is on, even when it's silent and
// you only switched back to it. So it's on just while a rest runs on screen.
function ensureAudio(ref) {
  try {
    if (navigator.audioSession) navigator.audioSession.type = "ambient"; // play over music
    if (!ref.current) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ref.current = new AC(); // a browser only lets it play if this starts from a tap
    }
    // "suspended" until it starts, or "interrupted" by iOS (a call, another app)
    if (ref.current && ref.current.state !== "running") return ref.current.resume().catch(() => {});
  } catch (e) { /* no audio available */ }
  return Promise.resolve();
}

function releaseAudio(ref) {
  const ctx = ref.current;
  ref.current = null;
  try { if (ctx) ctx.close().catch(() => {}); } catch (e) { /* ignore */ }
}

async function playChime(ref) {
  const app = native(); // the app may start audio without a tap, so it does so only for the chime
  const asked = Date.now();
  if (app) await ensureAudio(ref);
  const ctx = ref.current;
  if (!ctx || ctx.state !== "running" || Date.now() - asked > 2000) return;
  try {
    [0, 0.22].forEach((t0) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.connect(g);
      g.connect(ctx.destination);
      o.frequency.value = 880;
      const t = ctx.currentTime + t0;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.start(t);
      o.stop(t + 0.2);
    });
    if (app) setTimeout(() => { if (ref.current === ctx) releaseAudio(ref); }, 1000);
  } catch (e) { /* ignore */ }
}

function patchExercise(draft, idx, patch) {
  const exercises = draft.exercises.map((e, i) => (i === idx ? { ...e, ...patch } : e));
  return { ...draft, exercises };
}

// One row of the workout: a summary line when closed, the logging controls when
// open. Stays mounted either way, so ramp-set ticks survive closing it.
// `cold` (makeup only): warm-up sets this lift doesn't normally need — see coldLifts.
function ExerciseCard({ ex, idx, count, mode, open, cold, restCount, onOpen, onAllSets, mutateDraft, onSetLogged, onAcceptGate, onAdvanceRung, pushToast }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(!!ex.note);
  const [warmupDone, setWarmupDone] = useState({});
  useEffect(() => { setWarmupDone({}); }, [ex.exerciseId]); // fresh checklist per exercise

  const repTarget = ex.amrap
    ? "AMRAP"
    : ex.repMin === ex.repMax ? `${ex.repMax}${ex.timed ? "s" : ""}` : `${ex.repMin}–${ex.repMax}${ex.timed ? "s" : ""}`;

  const setPending = (patch) => mutateDraft((d) => patchExercise(d, idx, { pending: { ...d.exercises[idx].pending, ...patch } }));

  const logSet = () => {
    const timer = { id: ex.exerciseId, until: Date.now() + (ex.restSec || 90) * 1000, total: ex.restSec || 90, label: ex.name };
    mutateDraft((d) => {
      const cur = d.exercises[idx];
      const p = cur.pending;
      const set = {};
      if (mode === "gym") set.weight = Number(p.weight) || 0;
      if (cur.unilateral) { set.repsL = Number(p.repsL) || 0; set.repsR = Number(p.repsR) || 0; }
      else set.reps = Number(p.reps) || 0;
      // First set of the session marks where warm-up ends (Health calorie split).
      const next = patchExercise(d, idx, { sets: [...cur.sets, set] });
      return { ...next, rests: startRest(savedRests(d), timer, next.exercises), rest: undefined, liftStart: d.liftStart || new Date().toISOString() };
    }, "now"); // checkpoint the draft (sets + running rest timers) on every logged set
    if (onSetLogged) onSetLogged(timer);
    if (ex.sets.length + 1 === ex.targetSets) onAllSets(ex.exerciseId); // last planned set: open the next exercise
  };

  // Checking off a warm-up set starts a short rest countdown (reuses the
  // same rest bar as working sets) so warm-up sets get real breaks too.
  // Warm-up rests run shorter than the working-set rest — half of it,
  // clamped to a sane 20-60s band.
  const toggleWarmup = (key) => {
    setWarmupDone((w) => {
      const checked = !w[key];
      if (checked && onSetLogged) {
        const warmupRestSec = Math.max(20, Math.min(60, Math.round((ex.restSec || 90) / 2)));
        onSetLogged({ id: ex.exerciseId, until: Date.now() + warmupRestSec * 1000, total: warmupRestSec, label: `${ex.name} warm-up` });
      }
      return { ...w, [key]: checked };
    });
  };

  const removeSet = (si) => {
    const removed = ex.sets[si];
    mutateDraft((d) => {
      const cur = d.exercises[idx];
      return patchExercise(d, idx, { sets: cur.sets.filter((_, j) => j !== si) });
    }, "now");
    if (pushToast && removed) {
      pushToast("Set removed", {
        action: {
          label: "Undo",
          fn: () => mutateDraft((d) => {
            const cur = d.exercises[idx];
            const sets = [...cur.sets];
            sets.splice(Math.min(si, sets.length), 0, removed);
            return patchExercise(d, idx, { sets });
          }, "now"),
        },
      });
    }
  };

  const move = (dir) => {
    mutateDraft((d) => {
      const j = idx + dir;
      if (j < 0 || j >= d.exercises.length) return d;
      const exercises = [...d.exercises];
      const [item] = exercises.splice(idx, 1);
      exercises.splice(j, 0, item);
      return { ...d, exercises };
    }, "now");
    setMenuOpen(false);
  };

  const toggleSkip = () => {
    mutateDraft((d) => patchExercise(d, idx, { skipped: !d.exercises[idx].skipped }), "now");
    setMenuOpen(false);
  };

  const acceptSuggestion = () => {
    mutateDraft((d) => {
      const cur = d.exercises[idx];
      const s = cur.suggestion;
      if (!s || (s.kind !== "bump" && s.kind !== "deload" && s.kind !== "return")) return d;
      const accepted = cur.acceptedTarget == null;
      return patchExercise(d, idx, {
        acceptedTarget: accepted ? s.target : null,
        pending: { ...cur.pending, weight: accepted ? s.target : cur.current },
      });
    });
  };

  if (ex.skipped) {
    const offer = ex.gated && ex.gateOpen && !ex.gateAccepted;
    return (
      <div className="flex items-center justify-between gap-2 bg-zinc-950 py-1 pl-4 pr-2">
        <div className="min-w-0">
          <div className={`text-sm ${offer ? "font-semibold text-zinc-200" : "text-zinc-600 line-through"}`}>{ex.name}</div>
          {ex.gateHeld && ex.gateReason ? (
            <div className={`mt-0.5 text-xs ${offer ? "text-lime-300" : "text-zinc-500"}`}>
              {offer ? `QL gate open — ${ex.gateReason}` : `Held — ${ex.gateReason}`}
            </div>
          ) : null}
        </div>
        {offer ? (
          <button
            onClick={() => { if (onAcceptGate) onAcceptGate(ex.exerciseId); onOpen(ex.exerciseId); }}
            className={`h-11 shrink-0 rounded-xl bg-lime-400 px-4 text-xs font-bold text-black active:bg-lime-300 ${TRANS}`}
          >
            Swap in
          </button>
        ) : (
          <button onClick={() => { toggleSkip(); onOpen(ex.exerciseId); }} className="flex h-11 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-semibold text-zinc-400 active:text-zinc-200">
            <RotateCcw size={14} /> Undo skip
          </button>
        )}
      </div>
    );
  }

  const sug = ex.suggestion;

  if (!open) {
    const n = ex.sets.length;
    const complete = n > 0 && n >= ex.targetSets;
    const goUp = n === 0 && mode === "gym" && sug && (sug.kind === "bump" || sug.kind === "rung");
    const note = complete
      ? fmtPerfLine({ sets: Number(ex.sets[0].weight) > 0 ? ex.sets : ex.sets.map((st) => ({ ...st, weight: null })) }, ex)
      : n > 0 ? `${n} of ${ex.targetSets} sets`
        : goUp ? (sug.kind === "bump" ? `Up to ${fmtW(sug.target)}` : "Rung cleared")
          : mode === "gym" && Number(ex.pending.weight) > 0 ? fmtW(ex.pending.weight)
            : `${ex.targetSets} × ${repTarget}`;
    return (
      <button id={`ex-${ex.exerciseId}`} aria-expanded={false} onClick={() => onOpen(ex.exerciseId)} className={`flex min-h-12 items-center gap-2.5 px-4 py-2 text-left active:bg-zinc-800 ${TRANS}`}>
        <span className={`min-w-0 flex-1 text-sm font-semibold ${complete ? "text-zinc-500" : "text-zinc-100"}`}>{ex.name}</span>
        <span className={`max-w-[50%] shrink-0 truncate text-xs tabular-nums ${goUp ? "font-bold text-lime-300" : "text-zinc-500"}`}>{note}</span>
        {complete && <Check size={16} strokeWidth={3} className="shrink-0 text-lime-400" />}
      </button>
    );
  }

  const chipBase = "inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-bold";

  return (
    <section id={`ex-${ex.exerciseId}`} className="p-4" style={{ scrollMarginTop: "7rem", scrollMarginBottom: `${6 + 4 * Math.max(1, restCount)}rem` }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-tight text-zinc-100">{ex.name}</h2>
          <div className="mt-1 text-xs text-zinc-500">
            {ex.targetSets} × {repTarget}
            {ex.unilateral ? " per side" : ""}
            {mode === "gym" && ex.increment ? ` · +${fmtW(ex.increment)}` : ""}
            {mode === "gym" && ex.loadType ? ` · ${LOAD_LABEL[ex.loadType] || ex.loadType}` : ""}
            {ex.needsBar ? " · needs bar" : ""}
          </div>
        </div>
        <button aria-label="exercise menu" onClick={() => setMenuOpen(!menuOpen)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-500 active:bg-zinc-800">
          <MoreVertical size={20} />
        </button>
      </div>

      {menuOpen && (
        <div className="mt-2 flex gap-2">
          <button onClick={() => move(-1)} disabled={idx === 0} className={`flex h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-zinc-800 text-xs font-semibold text-zinc-300 active:bg-zinc-700 ${idx === 0 ? "opacity-40" : ""}`}>
            <ArrowUp size={14} /> Up
          </button>
          <button onClick={() => move(1)} disabled={idx === count - 1} className={`flex h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-zinc-800 text-xs font-semibold text-zinc-300 active:bg-zinc-700 ${idx === count - 1 ? "opacity-40" : ""}`}>
            <ArrowDown size={14} /> Down
          </button>
          <button onClick={toggleSkip} className="flex h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-zinc-800 text-xs font-semibold text-zinc-300 active:bg-zinc-700">
            <Ban size={14} /> Skip
          </button>
          <button onClick={() => { setNoteOpen(!noteOpen); setMenuOpen(false); }} className="flex h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-zinc-800 text-xs font-semibold text-zinc-300 active:bg-zinc-700">
            <Pencil size={14} /> Note
          </button>
        </div>
      )}

      {(ex.exNote || ex.fallback) && (
        <div className="mt-2 text-xs text-zinc-500">
          {ex.exNote}{ex.exNote && ex.fallback ? " · " : ""}{ex.fallback}
        </div>
      )}

      {/* last time + suggestion */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {ex.lastPerf ? (
          <div className="text-sm text-zinc-400">
            Last ({shortDate(ex.lastPerf.date)}): <span className="font-semibold tabular-nums text-zinc-200">{fmtPerfLine(ex.lastPerf, ex)}</span>
          </div>
        ) : (
          <div className="text-sm text-zinc-500">First time — no history yet</div>
        )}
        {mode === "gym" && sug && (
          sug.kind === "rung" ? (
            <button
              onClick={() => onAdvanceRung && onAdvanceRung(ex.exerciseId)}
              className={`${chipBase} bg-lime-400 text-black active:bg-lime-300 ${TRANS}`}
            >
              <ChevronUp size={14} /> {sug.label}
            </button>
          ) : sug.kind === "bump" || sug.kind === "deload" || sug.kind === "return" ? (
            <button
              onClick={acceptSuggestion}
              className={`${chipBase} ${TRANS} ${
                ex.acceptedTarget != null
                  ? "border border-lime-400 bg-zinc-900 text-lime-300"
                  : sug.kind === "bump"
                    ? "bg-lime-400 text-black active:bg-lime-300"
                    : "border border-amber-400/60 text-amber-300 active:bg-zinc-800"
              }`}
            >
              {ex.acceptedTarget != null
                ? <><Check size={14} /> {sug.kind === "deload" ? "Dropping" : sug.kind === "return" ? "Restarting" : "Going"} {sug.kind === "return" ? "at" : "to"} {fmtW(sug.target)}</>
                : sug.kind === "bump"
                  ? <><ChevronUp size={14} /> {sug.label}</>
                  : sug.kind === "return"
                    ? <><RotateCcw size={14} /> {sug.label}</>
                    : <><ChevronDown size={14} /> {sug.label}</>}
            </button>
          ) : (
            <span className={`${chipBase} border ${
              sug.kind === "deload-week"
                ? "border-lime-400/50 text-lime-300"
                : sug.kind === "hold-session" || sug.kind === "build" || sug.stale
                  ? "border-amber-400/60 text-amber-300"
                  : "border-zinc-700 text-zinc-400"
            }`}>
              {sug.label}
            </span>
          )
        )}
      </div>
      {ex.lastPerf && ex.lastPerf.note ? (
        <div className="mt-1 text-xs text-zinc-500">Last note: “{ex.lastPerf.note}”</div>
      ) : null}

      {mode === "gym" && (ex.warmupRamp || cold) && ex.sets.length === 0 && rampWeights(Number(ex.pending.weight) || 0, ex.increment) ? (
        (() => {
          const ramp = rampWeights(Number(ex.pending.weight) || 0, ex.increment);
          const stages = !ex.warmupRamp && cold === "light" ? [{ key: "half", label: fmtW(ramp.half), weight: ramp.half, reps: 10 }] : [
            { key: "light", label: "light", weight: null, reps: 10 },
            { key: "half", label: fmtW(ramp.half), weight: ramp.half, reps: 8 },
            { key: "threeQ", label: fmtW(ramp.threeQ), weight: ramp.threeQ, reps: 4 },
          ];
          const plateSide = (w) => {
            if (ex.loadType !== "plate-loaded" || w == null) return null;
            if (ex.barWeight > 0 && w < ex.barWeight) return `below the ${fmtW(ex.barWeight)} bar`;
            return `${ex.barWeight > 0 ? `${fmtW(ex.barWeight)} bar + ` : ""}per side ${plateBreakdown(w, ex.barWeight) || "—"}`;
          };
          return (
            <div className="mt-2 flex flex-col gap-1.5 rounded-xl bg-zinc-950 px-3 py-2 text-xs tabular-nums text-zinc-500">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-600">Warm-up · check off between sets to time your rest</div>
              {stages.map((s) => {
                const done = !!warmupDone[s.key];
                const side = plateSide(s.weight);
                return (
                  <button
                    key={s.key}
                    type="button"
                    aria-label={`warm-up set ${s.label} × ${s.reps} ${done ? "done" : "not done"}`}
                    onClick={() => toggleWarmup(s.key)}
                    className="flex items-center gap-2 py-0.5 text-left active:opacity-70"
                  >
                    <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 ${TRANS} ${
                      done ? "border-lime-400 bg-lime-400" : "border-zinc-600"
                    }`}>
                      {done ? <Check size={10} strokeWidth={3} className="text-black" /> : null}
                    </span>
                    <span className={done ? "text-zinc-600 line-through" : "text-zinc-300"}>
                      <span className="font-semibold">{s.label}</span> ×{s.reps}
                      {side && <span className="ml-1 text-zinc-600">({side})</span>}
                    </span>
                  </button>
                );
              })}
              <div className="pl-6 text-zinc-600">then working sets</div>
            </div>
          );
        })()
      ) : null}

      {/* logged sets */}
      {ex.sets.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {ex.sets.map((s, si) => (
            <div key={si} className="flex h-11 items-center rounded-xl bg-zinc-950 pl-2.5 text-sm font-semibold tabular-nums text-zinc-100">
              {mode === "gym" && Number(s.weight) > 0 ? `${fmtW(s.weight)} × ` : "× "}{fmtSetShort(s, ex)}
              <button aria-label={`delete set ${si + 1}`} onClick={() => removeSet(si)} className="flex h-11 w-8 items-center justify-center text-zinc-500 active:text-red-400">
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* pending set inputs: side by side, stacking on very narrow screens */}
      <div className="mt-3 flex flex-col gap-3">
        <div className="flex flex-wrap gap-3">
          {mode === "gym" && (
            <div className="flex-1 basis-36">
              <div className="pb-1 text-center text-xs text-zinc-500">Weight{ex.loadType ? ` · ${LOAD_LABEL[ex.loadType] || ex.loadType}` : ""}</div>
              <Stepper wide value={ex.pending.weight} onChange={(v) => setPending({ weight: v })} step={ex.increment || 5} min={0} />
            </div>
          )}
          <div className="flex-1 basis-36">
            <div className="pb-1 text-center text-xs text-zinc-500">
              {ex.timed ? "Seconds" : "Reps"}{ex.unilateral ? " · per side" : ex.amrap && !ex.timed ? " · AMRAP" : ""}
            </div>
            {ex.unilateral
              ? <Stepper wide value={ex.pending.repsL} onChange={(v) => setPending({ repsL: v, repsR: v })} step={ex.timed ? 5 : 1} min={0} />
              : <Stepper wide value={ex.pending.reps} onChange={(v) => setPending({ reps: v })} step={ex.timed ? 5 : 1} min={0} />}
          </div>
        </div>
        {mode === "gym" && ex.loadType === "plate-loaded" && Number(ex.pending.weight) > 0 && (
          <div className="-mt-1 text-xs tabular-nums text-zinc-500">
            {ex.barWeight > 0 && Number(ex.pending.weight) < ex.barWeight
              ? `below the ${fmtW(ex.barWeight)} bar`
              : <>{ex.barWeight > 0 ? `${fmtW(ex.barWeight)} bar + ` : ""}per side: {plateBreakdown(ex.pending.weight, ex.barWeight) || "—"}</>}
          </div>
        )}
        <button
          onClick={logSet}
          className={`h-14 rounded-xl bg-lime-400 text-base font-bold text-black active:bg-lime-300 ${TRANS}`}
        >
          {ex.sets.length < ex.targetSets ? `Log set ${ex.sets.length + 1} of ${ex.targetSets}` : "Log an extra set"}
        </button>
      </div>

      {noteOpen && (
        <textarea
          rows={2}
          placeholder="Notes for this exercise…"
          value={ex.note}
          onChange={(e) => mutateDraft((d) => patchExercise(d, idx, { note: e.target.value }))}
          className="mt-3 w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-base text-zinc-200 outline-none"
        />
      )}
    </section>
  );
}

/* ---------- history ---------- */

function HistoryScreen({ index, onOpen, hc, loadSession }) {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="flex flex-col gap-4">
      <header className="pt-2">
        <h1 className="text-2xl font-bold">History</h1>
        <div className="text-xs text-zinc-500">{index.length} workout{index.length === 1 ? "" : "s"} logged</div>
      </header>
      <HealthCard hc={hc} loadSession={loadSession} />
      {index.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon size={32} />}
          title="No workouts yet"
          hint="Finish your first workout from the Workout tab and it'll show up here."
        />
      ) : (
        historyWeeks(index).map((w) => (
          <section key={w.key} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between px-1">
              <h2 className="text-sm font-bold text-zinc-100">{w.title}</h2>
              <span className="text-xs text-zinc-500">{w.count}</span>
            </div>
            <div className="flex flex-col divide-y divide-zinc-800 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900">
              {w.entries.map((e) => (
                <button
                  key={e.id}
                  onClick={() => onOpen(e.id)}
                  className={`flex min-h-14 items-center gap-3 px-4 py-2 text-left active:bg-zinc-800 ${TRANS}`}
                >
                  <div className="w-12 shrink-0 text-xs text-zinc-500">
                    <div>{shortDate(e.date)}</div>
                    <div>{new Date(e.date).toLocaleDateString("en-US", { weekday: "short" })}</div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-zinc-200">{DAY_LABEL[e.dayType] || e.dayType}</span>
                      {e.mode === "calisthenics" && <span className="rounded bg-zinc-800 px-1 py-0.5 text-xs font-semibold text-zinc-400">BW</span>}
                      {e.hold && <span className="rounded border border-amber-400/60 px-1 text-xs font-semibold text-amber-300">HOLD</span>}
                      {e.pr && <span className="rounded bg-lime-400 px-1 text-xs font-bold text-black">PR</span>}
                      {e.plannedSets > 0 && e.setCount < 0.6 * e.plannedSets && (
                        <span className="rounded bg-zinc-800 px-1 py-0.5 text-xs font-semibold text-amber-300">partial</span>
                      )}
                      {e.ql === "same-or-better" && <span title="QL same or better" className="h-2 w-2 rounded-full bg-green-500" />}
                      {e.ql === "worse" && <span title="QL worse" className="h-2 w-2 rounded-full bg-red-500" />}
                    </div>
                    <div className="truncate text-xs text-zinc-500">{e.headline || "—"}</div>
                  </div>
                  {isLiftEntry(e) && (
                    <span className="shrink-0 text-xs tabular-nums text-zinc-500">{e.setCount}{e.plannedSets > 0 ? `/${e.plannedSets}` : ""} sets</span>
                  )}
                </button>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

/* ---------- session viewer / editor (full-screen overlay) ---------- */

function findConfigEx(config, exerciseId) {
  for (const day of DAY_KEYS) {
    const g = (config.days[day] || []).find((e) => e.id === exerciseId);
    if (g) return g;
    const c = (config.calisthenics[day] || []).find((e) => e.id === exerciseId);
    if (c) return c;
  }
  return (config.core || []).find((e) => e.id === exerciseId) || null;
}

function SessionViewer({ id, config, weights, loadSession, onClose, onSave, onDelete, onReopen, hasDraft, pushToast, index, hc }) {
  const [session, setSession] = useState(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
  const [armedDelete, setArmedDelete] = useArmed();
  const [armedReopen, setArmedReopen] = useArmed();

  useEffect(() => {
    let alive = true;
    (async () => {
      const s = await loadSession(id);
      if (!alive) return;
      if (s) setSession(s); else setMissing(true);
    })();
    return () => { alive = false; };
  }, [id, loadSession]);

  const startEdit = () => {
    setEdit(JSON.parse(JSON.stringify(session)));
    setEditing(true);
  };
  const doSave = async () => {
    if (saving) return;
    let cleaned;
    if (edit.run) {
      const miles = round2(Number(edit.run.miles) || 0);
      const seconds = Math.round(Number(edit.run.seconds) || 0);
      const kind = runKindOf(edit.run);
      if (!runInputValid(kind, miles, seconds)) {
        pushToast(kind === "sport" ? "Time must be above zero" : "Distance and time must be above zero", { tone: "error" });
        return;
      }
      // Mile splits described the original GPS recording — drop them once the
      // numbers they summed to are hand-corrected.
      const orig = session.run || {};
      const changed = miles !== orig.miles || seconds !== orig.seconds;
      // Phase stays as prescribed at save time; a run switched to sport here
      // gets the phase its date would have had.
      const phase = (edit.run.sport && edit.run.sport.phase) || sportPhase(index, session.date);
      const { kind: _k, sport: _s, ...base } = edit.run;
      cleaned = { ...edit, run: { ...base, ...makeRunRecord({ ...base, miles, seconds, kind, sport: edit.run.sport, phase }), splits: changed ? undefined : edit.run.splits } };
    } else {
      cleaned = { ...edit, exercises: edit.exercises.filter((e) => e.sets.length > 0) };
    }
    setSaving(true);
    try {
      const ok = await onSave(cleaned);
      if (ok) { setSession(cleaned); setEditing(false); }
    } finally {
      setSaving(false);
    }
  };

  const patchEditSet = (ei, si, patch) => {
    setEdit((prev) => {
      const exercises = prev.exercises.map((e, i) =>
        i === ei ? { ...e, sets: e.sets.map((s, j) => (j === si ? { ...s, ...patch } : s)) } : e
      );
      return { ...prev, exercises };
    });
  };
  const removeEditSet = (ei, si) => {
    setEdit((prev) => {
      const exercises = prev.exercises.map((e, i) => (i === ei ? { ...e, sets: e.sets.filter((_, j) => j !== si) } : e));
      return { ...prev, exercises };
    });
  };
  const addExerciseToEdit = (p) => {
    setEdit((prev) => {
      const isGym = prev.mode === "gym";
      const firstSet = {};
      if (isGym) firstSet.weight = p.current ?? 0;
      if (p.unilateral) { firstSet.repsL = p.repMax || 10; firstSet.repsR = p.repMax || 10; }
      else firstSet.reps = p.timed ? (p.repMax || 45) : (p.repMax || 10);
      return {
        ...prev,
        exercises: [...prev.exercises, {
          exerciseId: p.id, name: p.name,
          unilateral: p.unilateral || undefined, timed: p.timed || undefined, core: p.isCore || undefined,
          sets: [firstSet], note: "",
        }],
      };
    });
  };

  const addEditSet = (ei) => {
    setEdit((prev) => {
      const exercises = prev.exercises.map((e, i) => {
        if (i !== ei) return e;
        const lastSet = e.sets[e.sets.length - 1] || (e.unilateral ? { weight: 0, repsL: 0, repsR: 0 } : { weight: 0, reps: 0 });
        return { ...e, sets: [...e.sets, { ...lastSet }] };
      });
      return { ...prev, exercises };
    });
  };

  const s = editing ? edit : session;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black">
      <div className="mx-auto max-w-md px-4 pb-32 pt-4" style={{ paddingBottom: "calc(8rem + env(safe-area-inset-bottom))" }}>
        <header className="sticky top-0 z-10 -mx-4 border-b border-zinc-800 bg-black/90 px-4 py-3 backdrop-blur" style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}>
          <div className="flex items-center justify-between gap-2">
            <button onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-zinc-400 active:bg-zinc-800" aria-label="back">
              <ChevronLeft size={22} />
            </button>
            <div className="min-w-0 flex-1">
              {s && (
                <>
                  <div className="truncate text-base font-bold">
                    {s.mode === "event" ? (EVENT_LABEL[s.eventType] || "Golf") : DAY_LABEL[s.dayType] || s.dayType}
                    {s.mode === "calisthenics" && <span className="ml-2 rounded bg-zinc-800 px-2 py-1 text-xs font-semibold text-zinc-300">BW</span>}
                  </div>
                  <div className="text-xs text-zinc-500">{fullDate(s.date)}</div>
                </>
              )}
            </div>
            {s && !editing && s.mode !== "event" && (
              <button onClick={startEdit} className="flex h-11 items-center gap-1 rounded-xl bg-zinc-800 px-3 text-sm font-semibold text-zinc-200 active:bg-zinc-700">
                <Pencil size={14} /> Edit
              </button>
            )}
            {editing && (
              <div className="flex gap-2">
                <button onClick={() => setEditing(false)} className="h-11 rounded-xl px-3 text-sm font-semibold text-zinc-400 active:text-zinc-200">Cancel</button>
                <button onClick={doSave} disabled={saving} className={`h-11 rounded-xl bg-lime-400 px-4 text-sm font-bold text-black active:bg-lime-300 ${saving ? "opacity-60" : ""}`}>
                  Save
                </button>
              </div>
            )}
          </div>
        </header>

        {missing && (
          <div className="pt-6">
            <EmptyState icon={<AlertTriangle size={32} />} title="Session not found" hint="This workout's data couldn't be loaded from storage." />
          </div>
        )}
        {!s && !missing && <Spinner label="Loading session…" />}

        {s && (
          <div className="flex flex-col gap-3 pt-4">
            {!editing && !s.run && s.mode !== "event" && <HealthLogButton session={s} weights={weights} sent={hc.sentAlready(s.id)} onSend={hc.send} />}
            {s.qlCheck !== undefined && s.qlCheck !== null && (
              <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${s.qlCheck === "worse" ? "border-red-900 text-red-300" : "border-zinc-800 text-green-400"}`}>
                <span className={`h-2 w-2 rounded-full ${s.qlCheck === "worse" ? "bg-red-500" : "bg-green-500"}`} />
                Next-day QL check: {s.qlCheck === "worse" ? "worse" : "same or better"}
              </div>
            )}
            {!editing && s.warmup && s.warmup.length > 0 && (() => {
              const n = s.warmup.filter((w) => w.done).length;
              return (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-sm font-semibold text-zinc-100">Warm-up</h2>
                    <span className={`text-xs font-semibold tabular-nums ${n === s.warmup.length ? "text-lime-400" : "text-zinc-500"}`}>{n}/{s.warmup.length}</span>
                  </div>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {s.warmup.map((w) => (
                      <div key={w.id} className="flex items-center gap-2 text-sm">
                        {w.done
                          ? <Check size={14} className="shrink-0 text-lime-400" />
                          : <X size={14} className="shrink-0 text-zinc-600" />}
                        <span className={w.done ? "text-zinc-300" : "text-zinc-600"}>{w.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
            {s.run && editing && (
              <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="text-sm font-semibold text-zinc-100">Edit run</div>
                <RunKindToggle value={runKindOf(edit.run)} onChange={(k) => setEdit((p) => ({ ...p, run: { ...p.run, kind: k } }))} />
                <Field label={runKindOf(edit.run) === "sport" ? "Distance (optional)" : "Distance"}>
                  <Stepper
                    small
                    value={edit.run.miles}
                    onChange={(v) => setEdit((p) => ({ ...p, run: { ...p.run, miles: v } }))}
                    step={0.1} min={runKindOf(edit.run) === "sport" ? 0 : 0.05} max={200} unit="mi"
                  />
                </Field>
                <Field label="Minutes">
                  <Stepper
                    small
                    value={Math.floor((edit.run.seconds || 0) / 60)}
                    onChange={(v) => setEdit((p) => ({ ...p, run: { ...p.run, seconds: Math.max(0, Math.round(v)) * 60 + ((p.run.seconds || 0) % 60) } }))}
                    step={1} min={0} max={600}
                  />
                </Field>
                <Field label="Seconds">
                  <Stepper
                    small
                    value={(edit.run.seconds || 0) % 60}
                    onChange={(v) => setEdit((p) => ({ ...p, run: { ...p.run, seconds: Math.floor((p.run.seconds || 0) / 60) * 60 + Math.min(59, Math.max(0, Math.round(v))) } }))}
                    step={5} min={0} max={59}
                  />
                </Field>
                <div className="text-right text-xs tabular-nums text-zinc-500">
                  Pace {fmtPace(edit.run.seconds, edit.run.miles)}
                </div>
                <div className="text-xs text-zinc-600">
                  Handy for correcting a GPS reading against another tracker. Editing clears stored mile splits — they described the original recording.
                </div>
                {runKindOf(edit.run) === "sport" && (
                  <SportBlocks
                    phase={(edit.run.sport && edit.run.sport.phase) || sportPhase(index, s.date)}
                    counts={edit.run.sport || {}}
                    onChange={(c) => setEdit((p) => ({ ...p, run: { ...p.run, sport: { ...(p.run.sport || {}), ...c } } }))}
                  />
                )}
              </div>
            )}
            {s.run && !editing && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {[["Distance", `${fmtW(s.run.miles)} mi`], ["Time", fmtDur(s.run.seconds)], ["Pace", fmtPace(s.run.seconds, s.run.miles)]].map(([label, valTxt]) => (
                    <div key={label} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
                      <div className="text-xs text-zinc-500">{label}</div>
                      <div className="mt-1 text-lg font-bold tabular-nums text-zinc-50">{valTxt}</div>
                    </div>
                  ))}
                </div>
                {s.run.splits && s.run.splits.length > 0 && (
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                    <div className="text-sm font-semibold text-zinc-100">Mile splits</div>
                    <div className="mt-2 flex flex-col divide-y divide-zinc-800 rounded-xl bg-zinc-950">
                      {s.run.splits.map((sp, i) => (
                        <div key={sp.mile} className="flex items-center gap-3 px-3 py-2">
                          <div className="w-10 text-xs font-bold text-zinc-600">MI {sp.mile}</div>
                          <div className="flex-1 text-base font-semibold tabular-nums text-zinc-100">
                            {fmtDur(sp.seconds - (i > 0 ? s.run.splits[i - 1].seconds : 0))}
                          </div>
                          <div className="text-xs tabular-nums text-zinc-500">{fmtDur(sp.seconds)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {runKindOf(s.run) === "sport" && (
                  <div className="px-1 text-sm font-semibold text-zinc-300">
                    {runHeadline(s.run)}{s.run.sport && s.run.sport.phase ? ` · phase ${s.run.sport.phase}` : ""}
                  </div>
                )}
                <div className="px-1 text-xs text-zinc-600">
                  {s.run.source === "gps" ? "GPS-tracked — only distance and time were stored, never the route" : "Logged manually"}
                </div>
              </>
            )}
            {!s.run && (s.exercises || []).map((ex, ei) => {
              const cfg = findConfigEx(config, ex.exerciseId);
              const inc = (cfg && cfg.increment) || 5;
              return (
                <section key={ex.exerciseId + ei} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                  <h2 className="font-semibold text-zinc-100">
                    {ex.name}
                    {ex.core ? <span className="ml-2 rounded bg-zinc-800 px-1 py-0.5 text-xs font-semibold text-zinc-400">core</span> : null}
                    {ex.pr ? <span className="ml-2 rounded bg-lime-400 px-1 text-xs font-bold text-black">PR</span> : null}
                  </h2>
                  {!editing ? (
                    <>
                      <div className="mt-2 flex flex-col divide-y divide-zinc-800 rounded-xl bg-zinc-950">
                        {ex.sets.map((set, si) => (
                          <div key={si} className="flex items-center gap-3 px-3 py-2">
                            <div className="w-5 text-xs font-bold text-zinc-600">{si + 1}</div>
                            <div className="flex-1 text-base font-semibold tabular-nums text-zinc-100">
                              {set.weight != null ? <>{fmtW(set.weight)} <span className="text-xs font-normal text-zinc-500">×</span> </> : null}
                              {fmtSetShort(set, ex)}
                            </div>
                          </div>
                        ))}
                      </div>
                      {ex.note ? <div className="mt-2 text-sm text-zinc-400">“{ex.note}”</div> : null}
                    </>
                  ) : (
                    <div className="mt-2 flex flex-col gap-3">
                      {ex.sets.map((set, si) => (
                        <div key={si} className="rounded-xl bg-zinc-950 p-3">
                          <div className="flex items-center justify-between">
                            <div className="text-xs font-bold text-zinc-600">SET {si + 1}</div>
                            <button aria-label="delete set" onClick={() => removeEditSet(ei, si)} className="flex h-11 w-11 items-center justify-center text-zinc-600 active:text-red-400">
                              <Trash2 size={16} />
                            </button>
                          </div>
                          {set.weight != null && (
                            <div className="mt-1 flex items-center justify-between">
                              <span className="text-xs uppercase text-zinc-500">Weight</span>
                              <Stepper small value={set.weight} onChange={(v) => patchEditSet(ei, si, { weight: v })} step={inc} min={0} />
                            </div>
                          )}
                          {ex.unilateral ? (
                            <div className="mt-1 flex items-center justify-between">
                              <span className="text-xs uppercase text-zinc-500">{ex.timed ? "Seconds" : "Reps"} / side</span>
                              <Stepper small value={set.repsL} onChange={(v) => patchEditSet(ei, si, { repsL: v, repsR: v })} step={ex.timed ? 5 : 1} min={0} />
                            </div>
                          ) : (
                            <div className="mt-1 flex items-center justify-between">
                              <span className="text-xs uppercase text-zinc-500">{ex.timed ? "Seconds" : "Reps"}</span>
                              <Stepper small value={set.reps} onChange={(v) => patchEditSet(ei, si, { reps: v })} step={ex.timed ? 5 : 1} min={0} />
                            </div>
                          )}
                        </div>
                      ))}
                      <button onClick={() => addEditSet(ei)} className="flex h-11 items-center justify-center gap-1 rounded-xl border border-zinc-700 text-sm font-semibold text-zinc-300 active:bg-zinc-800">
                        <Plus size={16} /> Add set
                      </button>
                      <textarea
                        rows={2}
                        placeholder="Notes…"
                        value={ex.note || ""}
                        onChange={(e) =>
                          setEdit((prev) => ({
                            ...prev,
                            exercises: prev.exercises.map((x, i) => (i === ei ? { ...x, note: e.target.value } : x)),
                          }))
                        }
                        className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-base text-zinc-200 outline-none"
                      />
                    </div>
                  )}
                </section>
              );
            })}

            {!editing && s.core && s.core.length > 0 && (() => {
              const doneSets = s.core.reduce((n, c) => n + (c.done || 0), 0);
              const totalSets = s.core.reduce((n, c) => n + (c.target || 1), 0);
              return (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-sm font-semibold text-zinc-100">Core — after lifts</h2>
                    <span className={`text-xs font-semibold tabular-nums ${doneSets >= totalSets ? "text-lime-400" : "text-zinc-500"}`}>{doneSets}/{totalSets} sets</span>
                  </div>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {s.core.map((c) => (
                      <div key={c.id} className="flex items-center gap-2 text-sm">
                        {c.done >= (c.target || 1)
                          ? <Check size={14} className="shrink-0 text-lime-400" />
                          : c.done > 0
                            ? <Minus size={14} className="shrink-0 text-amber-400" />
                            : <X size={14} className="shrink-0 text-zinc-600" />}
                        <span className={`min-w-0 flex-1 truncate ${c.done > 0 ? "text-zinc-300" : "text-zinc-600"}`}>{c.name}</span>
                        <span className="shrink-0 text-xs tabular-nums text-zinc-500">{c.done || 0}/{c.target || 1} · {c.dose}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {editing && (() => {
              const plan = s.dayType === "makeup"
                ? [...DAY_KEYS.flatMap((k) => config.days[k] || []), ...makeupCoreChoices(config.core).map((ex) => ({ ...ex, isCore: true }))]
                : (s.mode === "gym" ? config.days[s.dayType] : config.calisthenics[s.dayType]) || [];
              const missingPlan = plan.filter((p) => !edit.exercises.some((e) => e.exerciseId === p.id));
              if (missingPlan.length === 0) return null;
              return (
                <div className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                  <div className="text-sm font-semibold text-zinc-100">Add exercise</div>
                  <div className="flex flex-wrap gap-2">
                    {missingPlan.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => addExerciseToEdit(p)}
                        className={`h-11 rounded-xl border border-zinc-700 px-3 text-sm font-semibold text-zinc-200 active:bg-zinc-800 ${TRANS}`}
                      >
                        + {p.name}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            {!editing && !s.run && s.mode !== "event" && (
              <button
                onClick={() => { if (!hasDraft || armedReopen) onReopen(s); else setArmedReopen(true); }}
                className={`flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-semibold ${TRANS} ${
                  armedReopen ? "border-amber-400/60 text-amber-300" : "border-zinc-700 text-zinc-200 active:bg-zinc-800"
                }`}
              >
                <RotateCcw size={16} />
                {hasDraft && armedReopen ? "Tap again — replaces your current workout" : "Reopen as active workout"}
              </button>
            )}

            {!editing && (
              <button
                onClick={() => { if (armedDelete) onDelete(s.id); else setArmedDelete(true); }}
                className={`mt-2 flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-semibold ${TRANS} ${
                  armedDelete ? "border-red-500 text-red-400" : "border-zinc-800 text-zinc-500"
                }`}
              >
                <Trash2 size={16} /> {armedDelete ? "Tap again to delete this session" : "Delete session"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- progress ---------- */

const PROGRESS_RANGES = [["3m", "3M"], ["6m", "6M"], ["all", "All"]];
const PROGRESS_RANGE_DAYS = { "3m": 91, "6m": 183, all: null };
const BODYWEIGHT_ID = "__bodyweight"; // pseudo-exercise: charts the Weight tab's log

function ProgressScreen({ config, index, weights, loadSession, onOpen }) {
  const T = THEMES[config && config.ui && config.ui.theme === "dark" ? "dark" : "paper"];
  const chartTokens = { grid: T.chartGrid, tick: T.chartTick, surface: T.card, cursor: T.line2 };
  const gymEntries = index.filter((e) => e.mode === "gym");
  const firstWithData = () => {
    for (const day of DAY_KEYS) {
      for (const ex of config.days[day] || []) {
        if (gymEntries.some((e) => e.dayType === day)) return ex.id;
      }
    }
    return (config.days.push && config.days.push[0] && config.days.push[0].id) || "";
  };
  const [exId, setExId] = useState(firstWithData);
  const [points, setPoints] = useState(null); // null = loading
  const [metric, setMetric] = useState("e1rm"); // second chart: "e1rm" | "volume"
  const [range, setRange] = useState("all"); // "3m" | "6m" | "all"
  const isBw = exId === BODYWEIGHT_ID;
  const exCfg = findConfigEx(config, exId);

  useEffect(() => {
    let alive = true;
    (async () => {
      setPoints(null);
      const days = PROGRESS_RANGE_DAYS[range];
      const cutoff = days ? new Date(Date.now() - days * 86400000).toISOString() : null;
      if (exId === BODYWEIGHT_ID) {
        const pts = [...weights]
          .sort(byDateAsc)
          .filter((e) => !cutoff || e.date >= cutoff)
          .map((e) => ({ label: shortDate(e.date), weight: e.weight }));
        if (alive) setPoints(pts.slice(-240));
        return;
      }
      // Scan every in-range session; the safety cap applies to THIS exercise's
      // points, so busy other-day history can't shorten a lift's timeline.
      const entries = gymEntries.filter((e) => !cutoff || e.date >= cutoff).sort(byDateAsc);
      const pts = [];
      for (const e of entries) {
        const s = await loadSession(e.id);
        if (!s) continue;
        const ex = (s.exercises || []).find((x) => x.exerciseId === exId && x.sets && x.sets.length > 0);
        if (!ex) continue;
        const weight = Math.max(...ex.sets.map((st) => Number(st.weight) || 0));
        const volume = Math.max(...ex.sets.map((st) => setVolume(st, ex.unilateral)));
        const e1rm = Math.max(...ex.sets.map((st) => setE1rm(st, ex)));
        pts.push({ id: s.id, label: shortDate(s.date), weight, volume, e1rm });
      }
      if (alive) setPoints(pts.slice(-240));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exId, index.length, range, weights]);

  const openFromChart = (state) => {
    if (state && state.activePayload && state.activePayload[0]) {
      const p = state.activePayload[0].payload;
      if (p && p.id) onOpen(p.id);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <header className="pt-2">
        <h1 className="text-2xl font-bold">Progress</h1>
        <div className="text-xs text-zinc-500">
          {isBw ? "Body weight, logged from the Weight tab" : "Gym sessions only — bodyweight work doesn't move these lines"}
        </div>
      </header>

      <select
        value={exId}
        onChange={(e) => setExId(e.target.value)}
        className="h-12 w-full appearance-none rounded-xl border border-zinc-800 bg-zinc-900 px-4 text-base font-semibold text-zinc-100 outline-none"
      >
        {DAY_KEYS.map((day) => (
          <optgroup key={day} label={DAY_LABEL[day]}>
            {(config.days[day] || []).map((ex) => (
              <option key={ex.id} value={ex.id}>{ex.name}</option>
            ))}
          </optgroup>
        ))}
        {(config.core || []).length > 0 && (
          <optgroup label="Core">
            {config.core.map((ex) => (
              <option key={ex.id} value={ex.id}>{ex.name}</option>
            ))}
          </optgroup>
        )}
        <optgroup label="Body">
          <option value={BODYWEIGHT_ID}>Bodyweight</option>
        </optgroup>
      </select>

      {(isBw ? weights.length > 0 : gymEntries.length > 0) && (
        <div className="flex rounded-xl bg-zinc-950 p-1">
          {PROGRESS_RANGES.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setRange(key)}
              className={`h-9 flex-1 rounded-lg text-xs font-semibold ${TRANS} ${range === key ? "bg-zinc-700 text-zinc-100" : "text-zinc-500"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {isBw ? (
        weights.length === 0 ? (
          <EmptyState
            icon={<Scale size={32} />}
            title="No weigh-ins yet"
            hint="Log your weight in the Weight tab and the trend charts here."
          />
        ) : points === null ? (
          <Spinner label="Crunching weigh-ins…" />
        ) : points.length < 2 ? (
          <EmptyState
            icon={<Scale size={32} />}
            title={points.length === 0 ? "Nothing in this range" : "One weigh-in logged"}
            hint={points.length === 0 ? "Widen the range to see older weigh-ins." : "Log it once more and the trend line appears."}
          />
        ) : (
          <ChartCard
            title="Bodyweight (lb)"
            data={points}
            dataKey="weight"
            color={T.chartLine}
            chart={chartTokens}
            unit="lb"
            height={224}
          />
        )
      ) : gymEntries.length === 0 ? (
        <EmptyState
          icon={<TrendingUp size={32} />}
          title="No gym sessions yet"
          hint="Finish a gym workout and your working weight will start charting here."
        />
      ) : points === null ? (
        <Spinner label="Crunching sessions…" />
      ) : points.length < 2 ? (
        <EmptyState
          icon={<TrendingUp size={32} />}
          title={points.length === 0 ? (range === "all" ? "No data for this exercise" : "Nothing in this range") : "One session logged"}
          hint={points.length === 0 ? (range === "all" ? "Log this exercise in a workout to start its chart." : "Widen the range to see older sessions.") : "Log it once more and the trend line appears."}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <ChartCard
            title={`Working weight (${(exCfg && exCfg.unit) || "lb"})`}
            sub={exCfg && exCfg.loadType ? LOAD_LABEL[exCfg.loadType] : null}
            data={points}
            dataKey="weight"
            color={T.chartLine}
            chart={chartTokens}
            height={224}
            onClick={openFromChart}
          />
          <ChartCard
            title={metric === "e1rm" ? "Est. 1RM (Epley)" : "Best-set volume (weight × reps)"}
            sub={exCfg && exCfg.unilateral ? "per side" : null}
            headerRight={
              <div className="flex rounded-lg bg-zinc-950 p-1">
                {[["e1rm", "e1RM"], ["volume", "Volume"]].map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => setMetric(key)}
                    className={`h-8 rounded px-3 text-xs font-semibold ${TRANS} ${metric === key ? "bg-zinc-700 text-zinc-100" : "text-zinc-500"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
            data={points}
            dataKey={metric}
            color={metric === "e1rm" ? T.chartLine : T.chartVol}
            chart={chartTokens}
            height={144}
            onClick={openFromChart}
          />
          <div className="text-center text-xs text-zinc-600">Tap a point to open that session</div>
        </div>
      )}
    </div>
  );
}

function ChartTip({ active, payload, label, unit }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs shadow-lg">
      <div className="font-semibold text-zinc-200">{label}</div>
      <div className="tabular-nums text-zinc-400">{fmtW(payload[0].value)}{unit ? ` ${unit}` : ""}</div>
    </div>
  );
}

function ChartCard({ title, sub, headerRight, data, dataKey, color, height, onClick, chart, unit }) {
  const C = {
    grid: (chart && chart.grid) || CHART.grid,
    tick: (chart && chart.tick) || CHART.tick,
    surface: (chart && chart.surface) || CHART.surface,
    cursor: (chart && chart.cursor) || CHART.cursor,
  };
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
      <div className="flex items-center gap-2 px-1 pb-2">
        <div className="min-w-0 flex-1">
          <span className="text-sm font-semibold text-zinc-200">{title}</span>
          {sub ? <span className="ml-2 text-xs text-zinc-500">{sub}</span> : null}
        </div>
        {headerRight || null}
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} onClick={onClick}>
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis
            dataKey="label"
            tick={{ fill: C.tick, fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: C.grid }}
            minTickGap={28}
            padding={{ left: 8, right: 8 }}
          />
          <YAxis
            width={40}
            domain={["auto", "auto"]}
            tick={{ fill: C.tick, fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickCount={5}
          />
          <Tooltip content={<ChartTip unit={unit} />} cursor={{ stroke: C.cursor, strokeWidth: 1 }} />
          <Line
            type="monotone"
            dataKey={dataKey}
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            dot={{ r: 4, fill: color, stroke: C.surface, strokeWidth: 2 }}
            activeDot={{ r: 9, fill: color, stroke: C.surface, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------- running (GPS tracker + manual log) ---------- */

const METERS_PER_MILE = 1609.344;

export function haversineMeters(a, b) {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* Easy / Sport switch — run tracker start screen and the run edit form. */
function RunKindToggle({ value, onChange }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-950 p-1" role="radiogroup" aria-label="run kind">
      {[["easy", "Easy"], ["sport", "Sport"]].map(([k, label]) => (
        <button
          key={k}
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={`h-10 rounded-lg text-sm font-semibold ${TRANS} ${value === k ? "bg-lime-400 text-black" : "text-zinc-400 active:bg-zinc-800"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/* Structured sport session: blocks in order, a tap counter on each countable
   block, no timers (GPS/elapsed keeps running as on any run). */
function SportBlocks({ phase, counts, onChange }) {
  const P = SPORT_PHASES[phase] || SPORT_PHASES[1];
  const row = (key, title, dose, target) => (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold text-zinc-100">{title}</div>
        <div className="text-xs text-zinc-500">{dose}</div>
      </div>
      {key && (
        <div className="flex shrink-0 items-center gap-2">
          <Stepper small value={counts[key] || 0} onChange={(v) => onChange({ ...counts, [key]: v })} step={1} min={0} max={SPORT_TARGETS[key]} />
          <span className="w-6 text-xs tabular-nums text-zinc-500">/{target}</span>
        </div>
      )}
    </div>
  );
  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900">
      <div className="px-4 py-3">
        <div className="text-sm font-semibold text-zinc-100">Sport session · Phase {phase}</div>
        <div className="text-xs text-zinc-500">After the warm-up, in order</div>
      </div>
      <div className="flex flex-col divide-y divide-zinc-800 border-t border-zinc-800">
        {row(null, "Easy jog", "10 min · conversational", null)}
        {row("strides", "Strides", `6 × 15 s · walk-back recovery · ${P.strides}`, SPORT_TARGETS.strides)}
        {row("shuttles", "5-10-5 shuttles", `4 reps · ~60 s rest · ${P.shuttles}`, SPORT_TARGETS.shuttles)}
        {P.bounds && row("bounds", "Lateral bounds", "3 × 5/side · stick each landing", SPORT_TARGETS.bounds)}
      </div>
    </section>
  );
}

/* Full-screen run tracker. GPS distance is anchor-based: a fix only counts
   once you've moved past the jitter floor from the last credited point, so
   standing at a stoplight doesn't accrue phantom distance, while slow
   movement still accumulates correctly. Implausible jumps (>12 m/s) re-anchor
   without credit. Timing is wall-clock, so it survives brief backgrounding —
   distance across a gap is bridged as the straight line between fixes. */
function RunOverlay({ mode, mobility, index, onSave, onClose, pushToast }) {
  const [entryMode, setEntryMode] = useState(mode); // "live" | "manual" — denied GPS can fall back
  // Easy vs sport: defaults to what the home chip recommends; locked once a GPS run starts.
  const [kind, setKind] = useState(() => suggestRunKind(index || []).runKind);
  const [sportCounts, setSportCounts] = useState({ strides: 0, shuttles: 0, bounds: 0 });
  const curPhase = sportPhase(index || []);
  const sportCard = kind === "sport" ? <SportBlocks phase={curPhase} counts={sportCounts} onChange={setSportCounts} /> : null;
  const kindToggle = <RunKindToggle value={kind} onChange={setKind} />;
  // Pre-run checklist, live and manual alike. Overlay-local on purpose: a run
  // in progress doesn't survive a reload either.
  const runWarmup = runWarmupItems(mobility, kind);
  const [warmupDone, setWarmupDone] = useState({});
  const [warmupOpen, setWarmupOpen] = useState(true);
  const toggleWarmup = (id) => setWarmupDone((d) => ({ ...d, [id]: !d[id] }));
  const warmupDoneCount = runWarmup.filter((it) => warmupDone[it.id]).length;
  const warmupCard = runWarmup.length > 0 ? (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900">
      <button
        onClick={() => setWarmupOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
        aria-expanded={warmupOpen}
      >
        <Flame size={18} className="shrink-0 text-lime-400" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-zinc-100">Pre-run warm-up</div>
          <div className="text-xs text-zinc-500">Standing, no equipment · check them off as you go</div>
        </div>
        <span className={`shrink-0 text-xs font-semibold tabular-nums ${warmupDoneCount >= runWarmup.length ? "text-lime-400" : "text-zinc-500"}`}>
          {warmupDoneCount}/{runWarmup.length}
        </span>
        <ChevronRight size={16} className={`shrink-0 text-zinc-600 ${TRANS} ${warmupOpen ? "rotate-90" : ""}`} />
      </button>
      {warmupOpen && (
        <div className="flex flex-col divide-y divide-zinc-800 border-t border-zinc-800">
          {runWarmup.map((it) => (
            <WarmupRow key={it.id} item={it} checked={!!warmupDone[it.id]} onToggle={() => toggleWarmup(it.id)} />
          ))}
        </div>
      )}
    </section>
  ) : null;
  const todayStr = dateInputVal(new Date());
  const [dayStr, setDayStr] = useState(todayStr);
  const [manMiles, setManMiles] = useState(3);
  const [manMins, setManMins] = useState(30);
  const [phase, setPhase] = useState("idle"); // idle | tracking | paused | denied
  const [gpsNote, setGpsNote] = useState("");
  const [acc, setAcc] = useState(null);
  const [armedFinish, setArmedFinish] = useArmed(3600);
  const [armedClose, setArmedClose] = useArmed();
  const [saving, setSaving] = useState(false);
  const t = useRef({ meters: 0, anchor: null, startedAt: 0, segStart: 0, accumMs: 0, splits: [] });
  const watchId = useRef(null);
  const phaseRef = useRef("idle");
  phaseRef.current = phase;
  const [, tick] = useState(0);

  const elapsedMs = () => t.current.accumMs + (phaseRef.current === "tracking" ? Date.now() - t.current.segStart : 0);

  useEffect(() => {
    if (phase !== "tracking") return undefined;
    const iv = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(iv);
  }, [phase]);

  // Screen must stay on: iOS suspends browser GPS the moment the display sleeps.
  const runningNow = phase === "tracking" || phase === "paused";
  useEffect(() => {
    if (!runningNow) return undefined;
    return holdAwake();
  }, [runningNow]);

  useEffect(() => () => {
    if (watchId.current != null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
    }
  }, []);

  const onPos = (pos) => {
    const c = pos.coords;
    setAcc(Math.round(c.accuracy));
    if (phaseRef.current !== "tracking") return;
    if (c.accuracy > 40) { setGpsNote("GPS is fuzzy — distance pauses until the signal sharpens"); return; }
    setGpsNote("");
    const s = t.current;
    const here = { lat: c.latitude, lon: c.longitude, t: pos.timestamp || Date.now() };
    if (!s.anchor) { s.anchor = here; return; }
    const d = haversineMeters(s.anchor, here);
    const dt = Math.max(0.3, (here.t - s.anchor.t) / 1000);
    if (d / dt > 12) { s.anchor = here; return; } // implausible jump — re-anchor, no credit
    if (d < Math.max(3, c.accuracy / 2)) return; // jitter floor — hold the anchor
    s.meters += d;
    s.anchor = here;
    while (Math.floor(s.meters / METERS_PER_MILE) > s.splits.length) {
      s.splits.push({ mile: s.splits.length + 1, seconds: Math.round(elapsedMs() / 1000) });
    }
    tick((n) => n + 1);
  };

  const onGpsErr = (err) => {
    if (err && err.code === 1) {
      setPhase("denied");
      if (watchId.current != null && navigator.geolocation) { navigator.geolocation.clearWatch(watchId.current); watchId.current = null; }
    } else {
      setGpsNote("Waiting for GPS… the timer keeps running");
    }
  };

  const start = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) { setPhase("denied"); return; }
    t.current.startedAt = Date.now();
    t.current.segStart = Date.now();
    setPhase("tracking");
    watchId.current = navigator.geolocation.watchPosition(onPos, onGpsErr, {
      enableHighAccuracy: true, maximumAge: 0, timeout: 20000,
    });
  };

  const pauseRun = () => {
    t.current.accumMs += Date.now() - t.current.segStart;
    t.current.anchor = null; // movement while paused shouldn't count; re-acquire on resume
    setPhase("paused");
  };
  const resumeRun = () => { t.current.segStart = Date.now(); setPhase("tracking"); };

  const finishLive = async () => {
    if (saving) return;
    if (!armedFinish) { setArmedFinish(true); return; }
    setArmedFinish(false);
    setSaving(true);
    try {
      if (watchId.current != null && navigator.geolocation) { navigator.geolocation.clearWatch(watchId.current); watchId.current = null; }
      if (phaseRef.current === "tracking") t.current.accumMs += Date.now() - t.current.segStart;
      t.current.segStart = Date.now(); // keeps elapsed honest if the save fails and tracking continues
      await onSave({
        startIso: new Date(t.current.startedAt).toISOString(),
        endIso: new Date().toISOString(),
        miles: round2(t.current.meters / METERS_PER_MILE),
        seconds: Math.round(t.current.accumMs / 1000),
        splits: t.current.splits,
        source: "gps",
        warmupDone,
        kind,
        sport: sportCounts,
      });
    } finally { setSaving(false); }
  };

  const saveManual = async () => {
    if (saving) return;
    const secs = Math.round(Number(manMins) * 60);
    if (!runInputValid(kind, Number(manMiles), secs)) { pushToast(kind === "sport" ? "Enter a time first" : "Enter a distance and a time first", { tone: "error" }); return; }
    setSaving(true);
    try {
      const isToday = dayStr === todayStr;
      const p = dayStr.split("-").map(Number);
      const end = isToday ? new Date() : new Date(p[0], p[1] - 1, p[2], 12, 0, 0);
      const startAt = new Date(end.getTime() - secs * 1000);
      await onSave({
        startIso: startAt.toISOString(), endIso: end.toISOString(),
        miles: round2(Number(manMiles)), seconds: secs, splits: [], source: "manual", warmupDone,
        kind, sport: sportCounts,
      });
    } finally { setSaving(false); }
  };

  const requestClose = () => {
    if (phase === "tracking" || phase === "paused") {
      if (!armedClose) { setArmedClose(true); return; }
      if (watchId.current != null && navigator.geolocation) { navigator.geolocation.clearWatch(watchId.current); watchId.current = null; }
      pushToast("Run discarded");
    }
    onClose();
  };

  const miles = t.current.meters / METERS_PER_MILE;
  const elapsedSec = elapsedMs() / 1000;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black">
      <div className="mx-auto max-w-md px-4 pb-16 pt-4">
        <header className="sticky top-0 z-10 -mx-4 border-b border-zinc-800 bg-black/90 px-4 py-3 backdrop-blur" style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.75rem)" }}>
          <div className="flex items-center justify-between gap-2">
            <button onClick={requestClose} className={`flex h-11 shrink-0 items-center justify-center rounded-xl px-2 ${armedClose ? "text-red-400" : "text-zinc-400"} active:bg-zinc-800`} aria-label="close run">
              {armedClose ? <span className="px-1 text-xs font-bold">Tap again to discard</span> : <ChevronLeft size={22} />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="text-base font-bold">{kind === "sport" ? "Sport run" : "Run"}</div>
              <div className="text-xs text-zinc-500">{entryMode === "live" ? "GPS-tracked" : "Manual entry"}</div>
            </div>
            {entryMode === "live" && acc != null && phase !== "denied" && (
              <span className="shrink-0 rounded bg-zinc-800 px-2 py-1 text-xs font-semibold tabular-nums text-zinc-400">GPS ±{acc}m</span>
            )}
          </div>
        </header>

        {entryMode === "live" && (
          <div className="flex flex-col gap-4 pt-4">
            {phase === "idle" && (
              <>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-300">
                  Distance and time record automatically from your phone's GPS.
                  <div className="mt-2 text-xs text-zinc-500">
                    Keep the screen on for the whole run — iPhones pause web-app GPS in the background (the screen stays awake on its own).
                    Your location never leaves the phone; only distance, time, and mile splits are saved.
                  </div>
                </div>
                {kindToggle}
                {warmupCard}
                <button onClick={start} className={`h-14 w-full rounded-2xl bg-lime-400 text-base font-bold text-black active:bg-lime-300 ${TRANS}`}>
                  Start run
                </button>
                <button onClick={() => setEntryMode("manual")} className="h-11 rounded-xl text-xs font-semibold text-zinc-500 active:text-zinc-300">
                  Log a past run manually instead
                </button>
              </>
            )}

            {phase === "denied" && (
              <>
                <div className="rounded-2xl border border-red-900 bg-zinc-900 p-4 text-sm text-red-300">
                  Location isn't available — permission was denied or this device has no GPS.
                  <div className="mt-2 text-xs text-zinc-500">
                    On iPhone: Settings → Privacy &amp; Security → Location Services → Safari Websites (or the installed app) → While Using.
                  </div>
                </div>
                <button onClick={() => setEntryMode("manual")} className={`h-12 w-full rounded-xl bg-lime-400 text-sm font-bold text-black active:bg-lime-300 ${TRANS}`}>
                  Log the run manually
                </button>
              </>
            )}

            {(phase === "tracking" || phase === "paused") && (
              <>
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center">
                  <div className="text-xs font-semibold uppercase tracking-widest text-zinc-500">{phase === "paused" ? "Paused" : "Time"}</div>
                  <div className="mt-1 text-6xl font-bold tabular-nums text-zinc-50">{fmtDur(elapsedSec)}</div>
                  <div className="mt-5 grid grid-cols-2 gap-2">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest text-zinc-500">Distance</div>
                      <div className="mt-1 text-3xl font-bold tabular-nums text-zinc-50">
                        {miles.toFixed(2)}<span className="ml-1 text-sm font-semibold text-zinc-500">mi</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest text-zinc-500">Pace</div>
                      <div className="mt-1 text-3xl font-bold tabular-nums text-zinc-50">{fmtPace(elapsedSec, miles)}</div>
                    </div>
                  </div>
                  {gpsNote ? <div className="mt-4 text-xs text-amber-300">{gpsNote}</div> : null}
                </div>

                {sportCard}

                {t.current.splits.length > 0 && (
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                    <div className="text-sm font-semibold text-zinc-100">Mile splits</div>
                    <div className="mt-2 flex flex-col divide-y divide-zinc-800 rounded-xl bg-zinc-950">
                      {t.current.splits.map((sp, i) => (
                        <div key={sp.mile} className="flex items-center gap-3 px-3 py-2">
                          <div className="w-10 text-xs font-bold text-zinc-600">MI {sp.mile}</div>
                          <div className="flex-1 text-base font-semibold tabular-nums text-zinc-100">
                            {fmtDur(sp.seconds - (i > 0 ? t.current.splits[i - 1].seconds : 0))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={phase === "paused" ? resumeRun : pauseRun}
                    className={`h-14 flex-1 rounded-2xl border border-zinc-700 text-base font-bold text-zinc-200 active:bg-zinc-800 ${TRANS}`}
                  >
                    {phase === "paused" ? "Resume" : "Pause"}
                  </button>
                  <button
                    onClick={finishLive}
                    disabled={saving}
                    className={`h-14 flex-1 rounded-2xl text-base font-bold ${TRANS} ${
                      armedFinish ? "bg-lime-400 text-black" : "border border-lime-400/50 text-lime-300 active:bg-zinc-900"
                    } ${saving ? "opacity-60" : ""}`}
                  >
                    {saving ? "Saving…" : armedFinish ? "Tap again to save" : "Finish"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {entryMode === "manual" && (
          <div className="flex flex-col gap-4 pt-4">
            {kindToggle}
            {warmupCard}
            {sportCard}
            <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-semibold text-zinc-100">Log a run</div>
                <input
                  type="date"
                  value={dayStr}
                  max={todayStr}
                  onChange={(e) => { if (e.target.value) setDayStr(e.target.value); }}
                  className="h-11 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-200 outline-none"
                />
              </div>
              <Field label={kind === "sport" ? "Distance (optional)" : "Distance"}>
                <Stepper small value={manMiles} onChange={setManMiles} step={0.1} min={kind === "sport" ? 0 : 0.1} max={200} unit="mi" />
              </Field>
              <Field label="Time">
                <Stepper small value={manMins} onChange={setManMins} step={1} min={1} max={1440} unit="min" />
              </Field>
              <div className="text-right text-xs tabular-nums text-zinc-500">Pace {fmtPace(Number(manMins) * 60, Number(manMiles))}</div>
              <button
                onClick={saveManual}
                disabled={saving}
                className={`h-12 w-full rounded-xl bg-lime-400 text-sm font-bold text-black active:bg-lime-300 ${TRANS} ${saving ? "opacity-60" : ""}`}
              >
                {saving ? "Saving…" : kind === "sport" ? `Save sport run — ${fmtDur(Number(manMins) * 60)}` : `Save run — ${fmtW(manMiles)} mi in ${fmtDur(Number(manMins) * 60)}`}
              </button>
            </div>
            {mode === "live" && (
              <button onClick={() => { setEntryMode("live"); }} className="h-11 rounded-xl text-xs font-semibold text-zinc-500 active:text-zinc-300">
                Back to GPS tracking
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- weight (body-weight tracking) ---------- */

// Local-date "YYYY-MM-DD" for <input type="date"> (toISOString would use the UTC day).
const dateInputVal = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const weightIdForDay = (dayStr) => `w-${dayStr.replace(/-/g, "")}`;

// Today logs at the current time; backfilled days at local noon, so the stored
// ISO date can't drift into a neighboring calendar day in any timezone.
function weighInIso(dayStr) {
  const now = new Date();
  if (dayStr === dateInputVal(now)) return now.toISOString();
  const p = dayStr.split("-").map(Number);
  return new Date(p[0], p[1] - 1, p[2], 12, 0, 0).toISOString();
}

/* Weight trend (exported for tests), in lb/week, over the TREND_DAYS
   calendar days ending on `end` (inclusive). A least-squares slope fitted
   within each weekday — Mondays against Mondays, Tuesdays against Tuesdays —
   so the weekly cycle (post-refeed Mon–Wed highs) cancels exactly instead of
   tilting the line by which weekday the window happens to end on. A skipped
   day drops out of its weekday's fit; a weekday seen only once adds nothing.
   At ~1.3 lb day-to-day scatter a full 21 days is good to about ±0.35 lb/wk,
   vs ±0.7 for the old Monday-vs-Monday 7-day means. Too little data (fewer
   than 6 weigh-ins, or less spread than ~two full weeks of dailies) → null. */
const TREND_DAYS = 21;
export function weightTrend(weights, end = new Date()) {
  const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const byDay = new Map();
  for (const w of weights || []) {
    const d = new Date(w.date);
    if (!Number.isNaN(d.getTime()) && Number(w.weight) > 0) byDay.set(dayKey(d), Number(w.weight));
  }
  const groups = Array.from({ length: 7 }, () => []); // by weekday: [x, y] pairs
  let n = 0;
  for (let k = 0; k < TREND_DAYS; k += 1) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - k);
    const v = byDay.get(dayKey(d));
    if (v != null) { groups[d.getDay()].push([-k, v]); n += 1; }
  }
  let sxy = 0;
  let sxx = 0;
  for (const g of groups) {
    if (g.length < 2) continue;
    const mx = g.reduce((acc, [x]) => acc + x, 0) / g.length;
    const my = g.reduce((acc, [, y]) => acc + y, 0) / g.length;
    for (const [x, y] of g) {
      sxy += (x - mx) * (y - my);
      sxx += (x - mx) ** 2;
    }
  }
  // 171.5 = seven weekdays each seen twice, a week apart (two weeks of dailies).
  if (n < 6 || sxx < 171.5) return null;
  return { perWeek: round2((sxy / sxx) * 7), n, days: TREND_DAYS };
}

/* Weight stall detector (exported for tests). The 21-day trend checked today
   and 7 days ago; stall = both slower than −0.3 lb/wk (losing almost nothing,
   or gaining). Two overlapping checks means roughly four flat weeks before
   the banner fires — one check alone false-alarms too often at this noise
   level, three waits ~5 weeks. A check without enough data is null and
   conservatively breaks the chain. */
export function weightStall(weights, now = new Date()) {
  const fits = [0, 1].map((k) => weightTrend(weights, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7 * k)));
  const trends = fits.map((t) => (t ? t.perWeek : null)); // newest first
  const stalled = trends.every((t) => t != null && t > -0.3);
  return { trends, stalled, latest: trends[0], n: fits[0] ? fits[0].n : 0 };
}

// list is newest-first. Baseline = newest weigh-in at least 30 days older than
// the latest; while history is shorter than that, the oldest entry stands in.
function weightDelta(list) {
  if (!Array.isArray(list) || list.length < 2) return null;
  const latest = list[0];
  const cutoff = new Date(new Date(latest.date).getTime() - 30 * 86400000).toISOString();
  const old = list.find((e) => e.date <= cutoff);
  const baseline = old || list[list.length - 1];
  return { diff: round2(latest.weight - baseline.weight), baseline, sinceStart: !old };
}

function WeightScreen({ config, weights, onLog, onDelete }) {
  const T = THEMES[config && config.ui && config.ui.theme === "dark" ? "dark" : "paper"];
  const chartTokens = { grid: T.chartGrid, tick: T.chartTick, surface: T.card, cursor: T.line2 };
  const todayStr = dateInputVal(new Date());
  const last = weights[0] || null;
  const [val, setVal] = useState(last ? last.weight : 180);
  const [dayStr, setDayStr] = useState(todayStr);
  const [range, setRange] = useState("3m");
  const [showAll, setShowAll] = useState(false);

  const editingExisting = weights.some((e) => e.id === weightIdForDay(dayStr));
  const submit = () => {
    if (!(Number(val) > 0)) return;
    onLog(dayStr, val);
    setDayStr(todayStr);
  };

  const days = PROGRESS_RANGE_DAYS[range];
  const cutoff = days ? new Date(Date.now() - days * 86400000).toISOString() : null;
  const points = [...weights]
    .sort(byDateAsc)
    .filter((e) => !cutoff || e.date >= cutoff)
    .map((e) => ({ label: shortDate(e.date), weight: e.weight }))
    .slice(-240);
  const delta = weightDelta(weights);
  const rows = showAll ? weights : weights.slice(0, 8);

  return (
    <div className="flex flex-col gap-4">
      <header className="pt-2">
        <h1 className="text-2xl font-bold">Weight</h1>
        <div className="text-xs text-zinc-500">Log it whenever you step on the scale — one entry per day</div>
      </header>

      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-semibold text-zinc-100">Log a weigh-in</div>
          <input
            type="date"
            value={dayStr}
            max={todayStr}
            onChange={(e) => { if (e.target.value) setDayStr(e.target.value); }}
            className="h-11 rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-sm text-zinc-200 outline-none"
          />
        </div>
        <div className="flex justify-center">
          <Stepper value={val} onChange={setVal} step={0.2} min={1} max={999} unit="lb" />
        </div>
        <button
          onClick={submit}
          className={`h-12 w-full rounded-xl bg-lime-400 text-sm font-bold text-black active:bg-lime-300 ${TRANS}`}
        >
          {editingExisting
            ? `Update ${dayStr === todayStr ? "today" : shortDate(weighInIso(dayStr))} — ${fmtW(val)} lb`
            : `Log ${fmtW(val)} lb`}
        </button>
      </div>

      {weights.length === 0 ? (
        <EmptyState
          icon={<Scale size={32} />}
          title="No weigh-ins yet"
          hint="Log your first one above and the chart starts right here."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
              <div className="text-xs text-zinc-500">Current</div>
              <div className="text-2xl font-bold tabular-nums text-zinc-50">
                {fmtW(last.weight)} <span className="text-xs font-semibold text-zinc-500">lb</span>
              </div>
              <div className="text-xs text-zinc-500">{daysAgo(last.date)}</div>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
              <div className="text-xs text-zinc-500">Change</div>
              <div className="text-2xl font-bold tabular-nums text-zinc-50">
                {delta ? `${delta.diff > 0 ? "+" : ""}${fmtW(delta.diff)}` : "—"}
                {delta ? <span className="text-xs font-semibold text-zinc-500"> lb</span> : null}
              </div>
              <div className="text-xs text-zinc-500">
                {delta ? (delta.sinceStart ? `since ${shortDate(delta.baseline.date)}` : "vs 30 days ago") : "needs two weigh-ins"}
              </div>
            </div>
          </div>

          {(() => {
            const st = weightStall(weights, new Date());
            if (st.stalled) {
              return (
                <div className="rounded-2xl border border-amber-400/40 bg-zinc-900 p-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-400" />
                    <div className="text-sm leading-relaxed text-zinc-200">
                      <span className="font-semibold text-amber-300">Stalled 3 weeks</span> — audit Fri/Sat intake before
                      cutting 100–150 kcal.
                    </div>
                  </div>
                </div>
              );
            }
            if (st.latest != null) {
              return (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-300">
                  Weekly trend:{" "}
                  <span className={`font-semibold tabular-nums ${st.latest <= -0.3 ? "text-lime-300" : "text-amber-300"}`}>
                    {st.latest > 0 ? "+" : ""}{fmtW(st.latest)} lb/wk
                  </span>{" "}
                  <span className="text-xs text-zinc-500">best-fit line, last {TREND_DAYS} days · {st.n} weigh-ins</span>
                </div>
              );
            }
            return (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-xs text-zinc-500">
                Weekly trend needs about two weeks of regular weigh-ins.
              </div>
            );
          })()}

          <div className="flex rounded-xl bg-zinc-950 p-1">
            {PROGRESS_RANGES.map(([key, label]) => (
              <button
                key={key}
                onClick={() => setRange(key)}
                className={`h-9 flex-1 rounded-lg text-xs font-semibold ${TRANS} ${range === key ? "bg-zinc-700 text-zinc-100" : "text-zinc-500"}`}
              >
                {label}
              </button>
            ))}
          </div>

          {points.length > 0 ? (
            <ChartCard
              title="Bodyweight (lb)"
              data={points}
              dataKey="weight"
              color={T.chartLine}
              chart={chartTokens}
              unit="lb"
              height={224}
            />
          ) : (
            <EmptyState
              icon={<Scale size={32} />}
              title="Nothing in this range"
              hint="Widen the range to see older weigh-ins."
            />
          )}

          <div className="flex flex-col divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-900 px-4">
            {rows.map((e) => (
              <div key={e.id} className="flex h-14 items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 text-sm text-zinc-300">
                  <span className="truncate">{fullDate(e.date)}</span>
                </div>
                <div className="flex items-center gap-1">
                  <div className="text-base font-semibold tabular-nums text-zinc-100">{fmtW(e.weight)} lb</div>
                  <button
                    aria-label={`delete weigh-in ${shortDate(e.date)}`}
                    onClick={() => onDelete(e.id)}
                    className={`flex h-11 w-11 items-center justify-center rounded-lg text-zinc-600 active:bg-zinc-800 active:text-red-400 ${TRANS}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          {weights.length > rows.length && (
            <button onClick={() => setShowAll(true)} className={`h-11 rounded-xl text-xs font-semibold text-zinc-500 active:text-zinc-300 ${TRANS}`}>
              Show all {weights.length} weigh-ins
            </button>
          )}
        </>
      )}
    </div>
  );
}

/* ---------- settings ---------- */

function SettingsScreen({ config, saveConfig, themeKey, index, weights, onStartDeload, loadSession, pushToast, onFindMissing, onHealthSentAll, rests }) {
  const [mode, setMode] = useState("gym");
  const [day, setDay] = useState("push");
  const [editingId, setEditingId] = useState(null);
  const [armedReset, setArmedReset] = useArmed();
  const backup = useBackupStatus();

  const list =
    mode === "gym"
      ? day === "core" ? config.core || [] : config.days[day] || []
      : config.calisthenics[day] || [];

  const writeList = (nextList) => {
    const next =
      mode === "gym"
        ? day === "core"
          ? { ...config, core: nextList }
          : { ...config, days: { ...config.days, [day]: nextList } }
        : { ...config, calisthenics: { ...config.calisthenics, [day]: nextList } };
    saveConfig(next);
  };

  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    const [item] = next.splice(i, 1);
    next.splice(j, 0, item);
    writeList(next);
  };

  const addExercise = () => {
    const id = `custom-${uid()}`;
    const ex =
      mode === "gym"
        ? { id, name: "New Exercise", sets: 3, repMin: 8, repMax: 12, increment: 5, unit: "lb", loadType: "machine", current: 50 }
        : { id, name: "New Movement", sets: 3, repMin: 8, repMax: 12 };
    writeList([...list, ex]);
    setEditingId(id);
  };

  const startWeight = (
    <div className="flex items-center justify-between gap-3">
      <div className="text-xs text-zinc-500">
        Weight at your first workout — calories for sessions before your first weigh-in use a straight line from this to that weigh-in. 0 = off.
      </div>
      <Stepper small value={Number(config.healthStartWeight) || 0} onChange={(v) => saveConfig({ ...config, healthStartWeight: Number(v) > 0 ? Number(v) : undefined })} step={1} min={0} max={600} unit="lb" />
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <header className="pt-2">
        <h1 className="text-2xl font-bold">Settings</h1>
        <div className="text-xs text-zinc-500">Edit your exercises — add Phase 2 movements here anytime</div>
      </header>

      {backup && (
        <button
          onClick={() => window.__pplShell.open()}
          className={`flex min-h-14 items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-2 text-left active:bg-zinc-800 ${TRANS}`}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-zinc-100">Google Sheet backup</span>
            <span className={`block text-xs ${backup.problem ? "font-semibold text-amber-300" : "text-zinc-500"}`}>{backup.text}</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-zinc-500" />
        </button>
      )}

      <div className="flex flex-col gap-2">
        <div className="px-1 text-xs font-semibold uppercase tracking-widest text-zinc-500">Appearance</div>
        <Seg
          value={themeKey || "paper"}
          onChange={(v) => saveConfig({ ...config, ui: { ...(config.ui || {}), theme: v } })}
          options={[{ value: "paper", label: "Light" }, { value: "dark", label: "Dark" }]}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="px-1 text-xs font-semibold uppercase tracking-widest text-zinc-500">During workouts</div>
        <div className="flex flex-col divide-y divide-zinc-800 rounded-2xl border border-zinc-800 bg-zinc-900 px-4">
          <div className="flex h-14 items-center justify-between">
            <div className="text-sm font-semibold text-zinc-100">Keep screen awake</div>
            <ToggleBtn
              value={!config.ui || config.ui.keepAwake !== false}
              onChange={(v) => saveConfig({ ...config, ui: { ...(config.ui || {}), keepAwake: v } })}
            />
          </div>
          <div className="flex h-14 items-center justify-between">
            <div className="text-sm font-semibold text-zinc-100">Timer chime</div>
            <ToggleBtn
              value={!config.ui || config.ui.sound !== false}
              onChange={(v) => saveConfig({ ...config, ui: { ...(config.ui || {}), sound: v } })}
            />
          </div>
          <div className="flex h-14 items-center justify-between">
            <div className="text-sm font-semibold text-zinc-100">Send to Apple Health on Finish</div>
            <ToggleBtn
              value={!config.ui || config.ui.healthOnFinish !== false}
              onChange={(v) => saveConfig({ ...config, ui: { ...(config.ui || {}), healthOnFinish: v } })}
            />
          </div>
          <div className="flex h-14 items-center justify-between">
            <div className="text-sm font-semibold text-zinc-100">Auto-finish idle workouts</div>
            <ToggleBtn
              value={!config.ui || config.ui.autoFinish !== false}
              onChange={(v) => saveConfig({ ...config, ui: { ...(config.ui || {}), autoFinish: v } })}
            />
          </div>
        </div>
        <div className="px-1 text-xs text-zinc-600">
          Screen stays on while a workout is active so the rest timer is always visible. Chime off = timer end is visual only.
          A workout with no activity for 3 hours finishes itself (or is discarded if nothing was logged).
        </div>
      </div>

      {native() ? <NativeAlerts /> : <TimerAlerts pushToast={pushToast} rests={rests} />}

      {(() => {
        const dl = deloadDue(index || [], config.rules, new Date());
        return (
          <div className="flex flex-col gap-2">
            <div className="px-1 text-xs font-semibold uppercase tracking-widest text-zinc-500">Deload</div>
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-100">Deload week</div>
                <div className="text-xs text-zinc-500">
                  {dl.active
                    ? "Active through Sunday — gym drafts at 2×@90%"
                    : `${dl.weeks} training week${dl.weeks === 1 ? "" : "s"} since the last one`}
                </div>
              </div>
              <button
                disabled={dl.active}
                onClick={onStartDeload}
                className={`h-11 shrink-0 rounded-xl px-4 text-sm font-bold ${TRANS} ${
                  dl.active ? "bg-zinc-800 text-zinc-500" : "bg-lime-400 text-black active:bg-lime-300"
                }`}
              >
                {dl.active ? "Active" : "Start now"}
              </button>
            </div>
            <div className="px-1 text-xs text-zinc-600">
              Feeling cooked before the {(config.rules && config.rules.deloadEveryWeeks) || 6}-week card shows? Start it
              here — same week, same rules. Working weights are never overwritten by deload sessions.
            </div>
          </div>
        );
      })()}

      <Seg value={mode} onChange={(v) => { setMode(v); setEditingId(null); if (v !== "gym" && day === "core") setDay("push"); }} options={[{ value: "gym", label: "Gym" }, { value: "calisthenics", label: "Bodyweight" }]} />
      <Seg
        value={day}
        onChange={(v) => { setDay(v); setEditingId(null); }}
        options={[
          ...DAY_KEYS.map((d) => ({ value: d, label: DAY_LABEL[d] })),
          ...(mode === "gym" ? [{ value: "core", label: "Core" }] : []),
        ]}
      />

      <div className="flex flex-col gap-2">
        {list.map((ex, i) =>
          editingId === ex.id ? (
            <ExerciseEditor
              key={ex.id}
              ex={ex}
              mode={mode}
              onSave={(patched) => { writeList(list.map((x) => (x.id === ex.id ? patched : x))); setEditingId(null); }}
              onDelete={() => { writeList(list.filter((x) => x.id !== ex.id)); setEditingId(null); }}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <div key={ex.id} className="flex items-center gap-1 rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
              <div className="min-w-0 flex-1 pl-1">
                <div className="truncate text-sm font-semibold text-zinc-100">{ex.name}</div>
                <div className="text-xs tabular-nums text-zinc-500">
                  {ex.sets}×{ex.amrap ? "AMRAP" : ex.repMin === ex.repMax ? ex.repMax : `${ex.repMin}–${ex.repMax}`}
                  {ex.timed ? "s" : ""}
                  {ex.unilateral ? " /side" : ""}
                  {mode === "gym" ? ` · ${fmtW(ex.current)} ${LOAD_LABEL[ex.loadType] || ""} · +${fmtW(ex.increment)}` : ""}
                  {ex.needsBar ? " · bar" : ""}
                </div>
              </div>
              <button aria-label="move up" onClick={() => move(i, -1)} disabled={i === 0} className={`flex h-11 w-9 items-center justify-center rounded-lg text-zinc-500 active:bg-zinc-800 ${i === 0 ? "opacity-30" : ""}`}>
                <ArrowUp size={16} />
              </button>
              <button aria-label="move down" onClick={() => move(i, 1)} disabled={i === list.length - 1} className={`flex h-11 w-9 items-center justify-center rounded-lg text-zinc-500 active:bg-zinc-800 ${i === list.length - 1 ? "opacity-30" : ""}`}>
                <ArrowDown size={16} />
              </button>
              <button aria-label="edit" onClick={() => setEditingId(ex.id)} className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-300 active:bg-zinc-800">
                <Pencil size={16} />
              </button>
            </div>
          )
        )}
      </div>

      <button onClick={addExercise} className={`flex h-12 items-center justify-center gap-2 rounded-2xl border border-lime-400/50 text-sm font-bold text-lime-300 active:bg-zinc-900 ${TRANS}`}>
        <Plus size={18} /> Add exercise to {day === "core" ? "Core" : DAY_LABEL[day]}{mode === "calisthenics" ? " (bodyweight)" : ""}
      </button>

      {native() ? (
        <div className="mt-2 flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Heart size={16} className="text-lime-400" /> Apple Health
          </div>
          {startWeight}
          <button onClick={onFindMissing} className={`h-11 rounded-xl border border-zinc-700 px-4 text-sm font-semibold text-zinc-200 active:bg-zinc-800 ${TRANS}`}>
            Check for missing workouts
          </button>
        </div>
      ) : (
        <>
          <div className="mt-2 flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Heart size={16} className="text-lime-400" /> Apple Health (one-time setup)
            </div>
            <ol className="flex list-decimal flex-col gap-1 pl-4 text-xs text-zinc-500">
              <li>In the Shortcuts app, create a shortcut named <span className="font-semibold text-zinc-300">Log Lift</span>.</li>
              <li>Add <span className="font-semibold text-zinc-300">Get Clipboard</span>.</li>
              <li>Add three <span className="font-semibold text-zinc-300">Get Dictionary Value</span> steps — keys <span className="font-semibold text-zinc-300">startDate</span>, <span className="font-semibold text-zinc-300">minutes</span>, <span className="font-semibold text-zinc-300">calories</span> — each reading from the Clipboard (solid bubble, not pale).</li>
              <li>Add <span className="font-semibold text-zinc-300">Log Workout</span> — <span className="font-semibold text-zinc-300">Traditional Strength Training</span>, Date = startDate value, Duration = minutes value (unit: minutes), Calories = calories value, Distance = 0. Calories and Distance are required.</li>
              <li>Use the separate lookup steps — a dictionary bubble with a key typed into it reads values wrong.</li>
              <li>Tapping <span className="font-semibold text-zinc-300">Finish</span> then runs Log Lift for you. Anything missed shows on the Workout and History tabs.</li>
            </ol>
            <div className="text-xs text-zinc-600">
              Artifacts can't talk to HealthKit directly, so the shortcut is the bridge. Logged workouts count toward your Exercise ring. Sets and reps stay here — Health only stores the session.
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Heart size={16} className="text-lime-400" /> Backfill past lifts to Health
            </div>
            <ol className="flex list-decimal flex-col gap-1 pl-4 text-xs text-zinc-500">
              <li>Duplicate Log Lift and name the copy <span className="font-semibold text-zinc-300">Backfill Lifts</span>.</li>
              <li>After Get Clipboard, add <span className="font-semibold text-zinc-300">Get Dictionary Value</span> for key <span className="font-semibold text-zinc-300">workouts</span>.</li>
              <li>Add <span className="font-semibold text-zinc-300">Repeat with Each</span> on that value, and drag everything below it (the three lookups and Log Workout) inside the loop.</li>
              <li>Point all three lookups at <span className="font-semibold text-zinc-300">Repeat Item</span> instead of the Clipboard, and delete any Stop and Output step — it ends the loop after one workout.</li>
              <li>Tap Prepare, then Send. Run it once — sending again logs every workout twice.</li>
            </ol>
            {startWeight}
            <HealthBackfill index={index} weights={weights} loadSession={loadSession} pushToast={pushToast} onSentAll={onHealthSentAll} />
          </div>
        </>
      )}

      <div className="mt-4 flex flex-col gap-2 border-t border-zinc-800 pt-4">
        <button
          onClick={() => { if (armedReset) { saveConfig(config.retired ? { ...SEED_CONFIG, retired: config.retired } : SEED_CONFIG); setArmedReset(false); } else setArmedReset(true); }}
          className={`flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-semibold ${TRANS} ${
            armedReset ? "border-red-500 text-red-400" : "border-zinc-800 text-zinc-500"
          }`}
        >
          <RotateCcw size={16} /> {armedReset ? "Tap again — replaces ALL exercises with seed" : "Restore seed exercises"}
        </button>
        <div className="text-center text-xs text-zinc-600">
          {store.isNative() ? "Data persists on this device via app storage" : "Preview mode — storage is in-memory only"}
          <br />
          {typeof window !== "undefined" && window.__PPL_BUILD__
            ? `Build ${String(window.__PPL_BUILD__.hash).slice(0, 7)} · ${new Date(window.__PPL_BUILD__.builtAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
            : "Claude artifact build"}
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{label}</div>
      {children}
    </div>
  );
}

function ToggleBtn({ value, onChange }) {
  return (
    <button
      role="switch"
      aria-checked={!!value}
      onClick={() => onChange(!value)}
      className={`h-8 w-14 rounded-full p-1 ${TRANS} ${value ? "bg-lime-400" : "bg-zinc-700"}`}
    >
      <span className={`block h-6 w-6 rounded-full bg-black ${TRANS} ${value ? "ml-6" : "ml-0"}`} />
    </button>
  );
}

function ExerciseEditor({ ex, mode, onSave, onDelete, onCancel }) {
  const [form, setForm] = useState({ ...ex });
  const [armedDelete, setArmedDelete] = useArmed();
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const gym = mode === "gym";

  const commit = () => {
    const cleaned = { ...form, name: (form.name || "").trim() || ex.name };
    if (cleaned.repMin > cleaned.repMax) cleaned.repMax = cleaned.repMin;
    onSave(cleaned);
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-lime-400/40 bg-zinc-900 p-4">
      <input
        value={form.name}
        onChange={(e) => set({ name: e.target.value })}
        placeholder="Exercise name"
        className="h-12 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-base font-semibold text-zinc-100 outline-none"
      />
      <Field label="Sets"><Stepper small value={form.sets} onChange={(v) => set({ sets: Math.max(1, Math.round(v)) })} step={1} min={1} max={10} /></Field>
      <Field label="Rest (sec)"><Stepper small value={form.restSec ?? 90} onChange={(v) => set({ restSec: Math.min(600, Math.max(15, Math.round(v))) })} step={15} min={15} max={600} /></Field>
      {!form.amrap && (
        <>
          <Field label={form.timed ? "Min seconds" : "Rep min"}><Stepper small value={form.repMin} onChange={(v) => set({ repMin: Math.max(1, Math.round(v)) })} step={form.timed ? 5 : 1} min={1} /></Field>
          <Field label={form.timed ? "Max seconds" : "Rep max"}><Stepper small value={form.repMax} onChange={(v) => set({ repMax: Math.max(1, Math.round(v)) })} step={form.timed ? 5 : 1} min={1} /></Field>
        </>
      )}
      {gym && (
        <>
          <Field label="Current weight"><Stepper small value={form.current} onChange={(v) => set({ current: v })} step={form.increment || 5} min={0} /></Field>
          <Field label="Increment"><Stepper small value={form.increment} onChange={(v) => set({ increment: v })} step={2.5} min={0.5} /></Field>
          <Field label="Warm-up ramp"><ToggleBtn value={!!form.warmupRamp} onChange={(v) => set({ warmupRamp: v })} /></Field>
          <Field label="Load type">
            <select
              value={form.loadType || "machine"}
              onChange={(e) => set({ loadType: e.target.value })}
              className="h-11 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-100 outline-none"
            >
              {LOAD_TYPES.map((lt) => <option key={lt} value={lt}>{lt}</option>)}
            </select>
          </Field>
          {form.loadType === "plate-loaded" && (
            <Field label="Bar weight">
              <Stepper small value={form.barWeight ?? 0} onChange={(v) => set({ barWeight: Math.max(0, v) })} step={5} min={0} max={100} />
            </Field>
          )}
        </>
      )}
      <Field label="Unilateral (L/R)"><ToggleBtn value={!!form.unilateral} onChange={(v) => set({ unilateral: v })} /></Field>
      {!gym && (
        <>
          <Field label="AMRAP"><ToggleBtn value={!!form.amrap} onChange={(v) => set({ amrap: v })} /></Field>
          <Field label="Timed (seconds)"><ToggleBtn value={!!form.timed} onChange={(v) => set({ timed: v })} /></Field>
          <Field label="Needs pull-up bar"><ToggleBtn value={!!form.needsBar} onChange={(v) => set({ needsBar: v })} /></Field>
        </>
      )}
      <input
        value={form.note || ""}
        onChange={(e) => set({ note: e.target.value })}
        placeholder="Note shown during logging (optional)"
        className="h-12 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 text-base text-zinc-300 outline-none"
      />
      <div className="flex gap-2">
        <button onClick={onCancel} className="h-12 flex-1 rounded-xl border border-zinc-700 text-sm font-semibold text-zinc-400 active:text-zinc-200">Cancel</button>
        <button onClick={commit} className="h-12 flex-1 rounded-xl bg-lime-400 text-sm font-bold text-black active:bg-lime-300">Save</button>
      </div>
      <button
        onClick={() => { if (armedDelete) onDelete(); else setArmedDelete(true); }}
        className={`flex h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold ${TRANS} ${armedDelete ? "text-red-400" : "text-zinc-600"}`}
      >
        <Trash2 size={14} /> {armedDelete ? "Tap again to remove this exercise" : "Remove exercise"}
      </button>
    </div>
  );
}
