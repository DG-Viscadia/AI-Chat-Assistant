// src/data/cycleStore.js
// Single source of truth for cycle names + start/due dates.
// - Derives base {start,due} from submissionSeed (min/max "updated" per cycle).
// - Persists user edits in localStorage.
// - Tiny pub/sub so both pages live-update when dates change.

import SUBMISSION_SEED from "./submissionSeed";

const LS_KEY = "cycleMetaOverrides:v1";

/* ---------- explicit allowed cycles + desired dates (from spec) ---------- */
// Note: We'll only surface cycles that both (a) appear here and (b) exist in the
// submission data store. The dates below act as default metadata; user overrides
// (via the UI) will still take precedence.
const WANTED_CYCLE_META = {
  // Original
  // "FY25 Plan":   { start: "2025-02-01", due: "2025-04-30" },
  // "CY25 AF1":    { start: "2025-02-01", due: "2025-04-30" },
  // "FY25 July LE":{ start: "2025-05-01", due: "2025-07-31" },

  // Updated for delayed logic
  "FY25 Plan":   { start: "2025-02-01", due: "2025-05-30" },
  "CY25 AF1":    { start: "2025-02-01", due: "2025-05-30" },
  "FY25 July LE":{ start: "2025-05-01", due: "2025-08-31" },

  "FY25 Oct LE": { start: "2025-08-01", due: "2025-10-31" },
  "CY25 AF2":    { start: "2025-08-01", due: "2025-10-31" },
  "FY25 Jan LE": { start: "2025-11-01", due: "2026-01-31" }, // only shown if data exists
};

/* ---------- derive base meta from seed ---------- */
function deriveFromSeed() {
  const byCycle = new Map();
  for (const r of SUBMISSION_SEED) {
    if (!byCycle.has(r.cycle)) byCycle.set(r.cycle, []);
    byCycle.get(r.cycle).push(r);
  }
  const base = {};
  for (const [name, rows] of byCycle.entries()) {
    const dates = rows.map(r => r.updated).filter(Boolean).sort();
    base[name] = {
      start: dates.length ? dates[0] : null,
      due:   dates.length ? dates[dates.length - 1] : null
    };
  }
  return base;
}

/* ---------- persistence ---------- */
function loadOverrides() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || "{}"); } catch { return {}; }
}
function saveOverrides(obj) {
  localStorage.setItem(LS_KEY, JSON.stringify(obj));
}

/* ---------- state ---------- */
const baseMeta = deriveFromSeed();
let overrides = loadOverrides();

// Preserve original order of cycles as they first appear in the seed for stable UI ordering.
// Instead of restricting to WANTED_CYCLE_META (ACTIVE_CYCLES), we now expose ALL cycles
// discovered in the submission seed PLUS any user/remote override cycles PLUS any future
// desired cycles in WANTED_CYCLE_META (so planned future cycles still show if no seed rows yet).
const SEED_CYCLE_ORDER = [];
const seenSeed = new Set();
for (const r of SUBMISSION_SEED) {
  const c = r.cycle;
  if (!c) continue;
  if (!seenSeed.has(c)) {
    seenSeed.add(c);
    SEED_CYCLE_ORDER.push(c);
  }
}

/* ---------- pub/sub ---------- */
const listeners = new Set();
function emit(){ listeners.forEach(fn => fn()); }

/* ---------- API ---------- */
const cycleStore = {
  /**
   * All cycle names visible in the UI.
   * Base behavior previously restricted the list to ACTIVE_CYCLES (those in the
   * WANTED_CYCLE_META and present in the submission seed). This acted like a
   * hard filter so user‑created cycles (added via the Cycle Management page)
   * were never surfaced.
   *
   * Requirement: Newly added cycles must bypass this filter and appear in the
   * table immediately even if they are not part of WANTED_CYCLE_META / seed.
   *
   * Implementation: include any override keys that are NOT already part of
   * ACTIVE_CYCLES. These represent adhoc user‑created cycles. Preserve the
   * declaration order of ACTIVE_CYCLES, then append user cycles (alpha for
   * stability).
   */
  getCycleNames() {
    // Start with seed order.
    const outSet = new Set(SEED_CYCLE_ORDER);
    // Include any declared desired cycles not in seed yet (future cycles).
    for (const name of Object.keys(WANTED_CYCLE_META)) outSet.add(name);
    // Include all override cycles (user added or remote fetched / upserted).
    for (const name of Object.keys(overrides)) outSet.add(name);
    // Return in stable order: seed order first, then any extras (desired or overrides) not in seed sorted alpha.
    const extras = [...outSet].filter(n => !seenSeed.has(n)).sort((a,b)=>a.localeCompare(b));
    return [...SEED_CYCLE_ORDER, ...extras];
  },

  /** get {start,due} (user override wins over derived) */
  getMeta(name) {
    // Priority: user override > wanted mapping > seed-derived > nulls
    return {
      ...(baseMeta[name] || { start: null, due: null }),
      ...(WANTED_CYCLE_META[name] || {}),
      ...(overrides[name] || {}),
    };
  },

  /** upsert override for a cycle */
  upsert(name, { start, due }) {
    const prev = overrides[name] || {};
    overrides = {
      ...overrides,
      [name]: { ...prev, ...(start!=null?{start}:{ }), ...(due!=null?{due}:{ }) }
    };
    saveOverrides(overrides);
    emit();
  },

  /** rename cycle (moves overrides if any) */
  rename(oldName, newName) {
    if (!oldName || !newName || oldName === newName) return;
    if (overrides[oldName]) {
      const copy = { ...overrides };
      copy[newName] = { ...(copy[newName] || {}), ...copy[oldName] };
      delete copy[oldName];
      overrides = copy;
      saveOverrides(overrides);
      emit();
    }
  },

  /** remove override (revert to derived) */
  reset(name) {
    if (!overrides[name]) return;
    const copy = { ...overrides };
    delete copy[name];
    overrides = copy;
    saveOverrides(overrides);
    emit();
  },

  /** subscribe for changes */
  subscribe(fn){ listeners.add(fn); return () => listeners.delete(fn); },

  /** helper for CycleManagement table */
  getAllForTable({ createdByFallback = "System" } = {}) {
    // compute "done/total" from seed statuses
    const prog = {};
    for (const r of SUBMISSION_SEED) {
      const c = r.cycle;
      if (!prog[c]) prog[c] = { done:0, total:0 };
      prog[c].total += 1;
      const s = String(r.status || "").toLowerCase();
      if (s.includes("final") || s.includes("locked") || s.includes("submitted")) prog[c].done += 1;
    }

    return this.getCycleNames().map((name, i) => {
      const meta = this.getMeta(name);
      const p = prog[name] || { done:0, total:0 };
      return {
        id: i + 1,
        name,
        createdBy: createdByFallback,
        start: meta.start,
        due: meta.due,
        submitted: `${p.done}/${Math.max(p.total, p.done) || 0}`,
      };
    });
  },
  /** Clear all user overrides (back to seed-derived dates) */
  clearAllOverrides() {
    overrides = {};
    saveOverrides(overrides);
    emit();
  },
};

export default cycleStore;
