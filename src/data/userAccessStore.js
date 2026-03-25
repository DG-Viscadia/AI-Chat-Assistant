// src/data/userAccessStore.js
// Single source of truth for users + per-user Asset|Indication access.
// - Persists edits in localStorage (like cycleStore).
// - Pub/sub so both pages live-update.
// - New users default to "No" for every Asset|Indication.

const LS_USERS = "uaUsers:v1";
const LS_PAIRS = "uaPairs:v1"; // Map<userKey, Record<"Asset|Indication", boolean>>

/* ---------- universe (shared) ---------- */
export const ASSET_INDI_MAP = {
  Enhertu: [
    "HER2+ eBC",
    "HER2+ mBC",
    "HER2+ mEC",
    "HER2+ mGC",
    "HER2Low HR- TNBC",
    "HER2Low HR+ mBC",
    "HER2mut NSCLC",
    "HER2+ TAL",
  ],
  Datroway: ["TL-05", "TB-01", "TB-02"],
  "I-DXd": ["ES-SCLC"],
};

export const USERS_SEED = [
  { id:1, name:"Kshitiz Shekhawat", email:"kshitiz.shekhawat@daiichisankyo.com", org:"Daiichi-Sankyo", title:"Director, Forecasting & Business Analytics", bu:"Forecasting", access:"Admin User", geography:"United States" },
  { id:2, name:"Rob Hernandez",     email:"rob.hernandez@daiichisankyo.com",     org:"Daiichi-Sankyo", title:"Associate Director Forecasting & Business Analytics", bu:"ForecastING", access:"Forecaster", geography:"United States" },
  { id:3, name:"Bill Bayona",        email:"bill.bayona@daiichisankyo.com",      org:"Daiichi-Sankyo", title:"Associate Director, Forecasting & Financial Planning", bu:"Forecasting", access:"Forecaster", geography:"United States" },
  { id:4, name:"Om Prakash Jangid",  email:"om.jangid@viscadia.com",             org:"Viscadia",        title:"Consultant", bu:"External", access:"Forecaster", geography:"India" },
  { id:5, name:"Rahul Mittal",       email:"rahul.mittal@viscadia.com",          org:"Viscadia",        title:"Manager",    bu:"External", access:"Admin User", geography:"India" },
];

/* ---------- helpers ---------- */
const keyOf = (u) => (u.email || u.name || "").toLowerCase().trim();

const allPairsFalse = () => {
  const m = {};
  for (const asset of Object.keys(ASSET_INDI_MAP)) {
    for (const ind of ASSET_INDI_MAP[asset]) m[`${asset}|${ind}`] = false;
  }
  return m;
};

/** Optional demo access like your earlier examples */
function demoPairs() {
  const map = new Map();
  // 1) Kshitiz → all true
  {
    const m = allPairsFalse();
    for (const a of Object.keys(ASSET_INDI_MAP))
      for (const i of ASSET_INDI_MAP[a]) m[`${a}|${i}`] = true;
    map.set(keyOf(USERS_SEED[0]), m);
  }
  // 2) Rob → ALL models
  {
    const m = allPairsFalse();
    for (const a of Object.keys(ASSET_INDI_MAP))
      for (const i of ASSET_INDI_MAP[a]) m[`${a}|${i}`] = true;
    map.set(keyOf(USERS_SEED[1]), m);
  }
  // 3) Bill → Datroway TL-05, TB-01, TB-02
  {
    const m = allPairsFalse();
    ["TL-05","TB-01","TB-02"].forEach(i => (m[`Datroway|${i}`] = true));
    map.set(keyOf(USERS_SEED[2]), m);
  }
  // 4) Om & Rahul → all true
  for (const u of [USERS_SEED[3], USERS_SEED[4]]) {
    const m = allPairsFalse();
    for (const a of Object.keys(ASSET_INDI_MAP))
      for (const i of ASSET_INDI_MAP[a]) m[`${a}|${i}`] = true;
    map.set(keyOf(u), m);
  }
  return map;
}

/* ---------- persistence ---------- */
function loadUsers() {
  try { return JSON.parse(localStorage.getItem(LS_USERS) || "null"); } catch { return null; }
}
function saveUsers(arr) {
  localStorage.setItem(LS_USERS, JSON.stringify(arr));
}
function loadPairs() {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_PAIRS) || "null");
    if (!raw || typeof raw !== "object") return null;
    // raw is { userKey: {...} }
    const m = new Map();
    for (const k of Object.keys(raw)) m.set(k, raw[k]);
    return m;
  } catch {
    return null;
  }
}
function savePairs(map) {
  const obj = {};
  for (const [k, v] of map.entries()) obj[k] = v;
  localStorage.setItem(LS_PAIRS, JSON.stringify(obj));
}

/* ---------- state ---------- */
let users = loadUsers() || USERS_SEED.slice();
let pairsByUser = loadPairs() || demoPairs();

/* ---------- pub/sub ---------- */
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

/* ---------- API ---------- */
const userAccessStore = {
  /** array of user objects (copy) */
  getUsers() { return users.slice(); },

  /** lookup current pairs map for a userKey (email|name). Falls back to all-false. */
  getPairs(userKey) {
    const k = String(userKey || "").toLowerCase();
    return { ...(pairsByUser.get(k) || allPairsFalse()) };
  },

  /** upsert pairs for userKey (replaces the whole map for that user) */
  setPairs(userKey, map) {
    const k = String(userKey || "").toLowerCase();
    const next = new Map(pairsByUser);
    next.set(k, { ...allPairsFalse(), ...(map || {}) });
    pairsByUser = next;
    savePairs(pairsByUser);
    emit();
  },

  /** add a user; ensures they start with all "No" access */
  addUser(u) {
    const id = u.id ?? (users.length ? Math.max(...users.map(x => +x.id || 0)) + 1 : 1);
    const user = { ...u, id };
    users = [...users, user];
    saveUsers(users);
    const k = keyOf(user);
    if (!pairsByUser.has(k)) {
      const next = new Map(pairsByUser);
      next.set(k, allPairsFalse());
      pairsByUser = next;
      savePairs(pairsByUser);
    }
    emit();
    return id;
  },

  /** update user (moves pairs if email/name changed) */
  updateUser(upd) {
    users = users.map(u => (u.id === upd.id ? { ...u, ...upd } : u));
    saveUsers(users);

    const before = users.find(u => u.id === upd.id) || upd; // best effort
    const oldKey = (upd.prevEmail || upd._oldKey || keyOf(before)).toLowerCase();
    const newKey = keyOf(upd).toLowerCase();

    if (oldKey && newKey && oldKey !== newKey) {
      const existing = pairsByUser.get(oldKey) || allPairsFalse();
      const next = new Map(pairsByUser);
      next.delete(oldKey);
      next.set(newKey, existing);
      pairsByUser = next;
      savePairs(pairsByUser);
    }
    emit();
  },

  /** delete user + their pairs */
  deleteUser(id) {
    const victim = users.find(u => u.id === id);
    users = users.filter(u => u.id !== id);
    saveUsers(users);
    if (victim) {
      const k = keyOf(victim);
      if (pairsByUser.has(k)) {
        const next = new Map(pairsByUser);
        next.delete(k);
        pairsByUser = next;
        savePairs(pairsByUser);
      }
    }
    emit();
  },

  /** subscribe for changes */
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  /** reset everything back to seeds (use on hard reload if you want ephemeral behavior) */
  resetAll() {
    users = USERS_SEED.slice();
    pairsByUser = demoPairs();
    saveUsers(users);
    savePairs(pairsByUser);
    emit();
  },

  /** optional: clear storage completely (empty users / empty pairs) */
  clearStorage() {
    localStorage.removeItem(LS_USERS);
    localStorage.removeItem(LS_PAIRS);
  },
};

export default userAccessStore;
