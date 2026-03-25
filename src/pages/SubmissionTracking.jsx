// src/pages/SubmissionTracking.jsx
import React, { useEffect, useMemo, useState, useRef, useLayoutEffect, useCallback } from "react";
import { Search, RotateCcw, Route } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";

import LoggedInParent from "../components/LoggedInParent";
// import UserTable from "../components/UserTable";
import SubmissionsExpandableTable from "../components/SubmissionsExpandableTable";
import LoadingOverlay from "../components/LoadingOverlay";
import AppCompression from '../lib/AppCompression';

/**
 * Safe decompress and parse - handles both compressed and uncompressed data
 */
function safeDecompressAndParse(raw) {
  if (!raw) return null;
  try {
    const decompressed = AppCompression.decompress(raw);
    if (decompressed) {
      const trimmed = decompressed.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        return JSON.parse(decompressed);
      }
    }
  } catch (e) { }
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}
import "../styles/UserManagement.css";
import "../styles/MilestoneChart.css";
import "../styles/PageFX.css";

// Removed cycleStore: cycles and metadata now come from API only
// API imports
import { getAccessToken, getUserAttributes } from "../api/auth";
import { fetchAndCacheSubmissionTracking } from "../services/homeCacheService";
import useLocalStorageRefresh from "../hooks/useLocalStorageRefresh";
import { REFRESH_CONFIG } from "../config/refreshConfig";

/* ---------- Segmented tabs ---------- */
function SegTabs() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isSubmission = /\/submission-tracking$/.test(pathname);
  const isArchived = /\/archived-cycles$/.test(pathname);
  const [pos, setPos] = useState(isArchived ? 2 : (isSubmission ? 1 : 0));

  useEffect(() => {
    const isSub = /\/submission-tracking$/.test(pathname);
    const isArc = /\/archived-cycles$/.test(pathname);
    setPos(isArc ? 2 : (isSub ? 1 : 0));
  }, [pathname]);

  // Keep body from scrolling while on this page
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  const go = (path, index) => (e) => {
    e.preventDefault();
    if (pos === index) return;

    setPos(index);
    // Exit animation on right pane before navigation
    try {
      const shell = e.currentTarget.closest('.um-shell');
      const right = shell?.querySelector('.um-right');
      if (right) {
        right.classList.remove('page-fx-enter');
        right.classList.add('page-fx-exit');
      }
    } catch { }
    setTimeout(() => navigate(path), 200);
  };

  return (
    <div className="segpill segpill--3" style={{ "--pos": pos }} role="tablist" aria-label="Switch views">
      <a href="/cycle-management" onClick={go("/cycle-management", 0)} className={`segpill__tab ${pos === 0 ? "is-active" : ""}`} role="tab" aria-selected={pos === 0}>Cycle Management</a>
      <a href="/submission-tracking" onClick={go("/submission-tracking", 1)} className={`segpill__tab ${pos === 1 ? "is-active" : ""}`} role="tab" aria-selected={pos === 1}>Submission Tracking</a>
      <a href="/archived-cycles" onClick={go("/archived-cycles", 2)} className={`segpill__tab ${pos === 2 ? "is-active" : ""}`} role="tab" aria-selected={pos === 2}>Archived Cycles</a>
      <span className="segpill__thumb" aria-hidden="true" />
    </div>
  );
}

/* ---------- utils ---------- */
const pad2 = (n) => String(n).padStart(2, "0");

// Normalize incoming date strings that may be either YYYY-MM-DD or full ISO timestamps
const dateOnly = (val) => {
  if (!val) return null;
  const s = String(val);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
};

const fmtMDY = (isoish) => {
  const dOnly = dateOnly(isoish);
  if (!dOnly) return "-";
  const [y, m, d] = dOnly.split("-");
  return `${m}/${d}/${y}`;
};

const statusBadge = (s) => {
  const key = String(s || "").toLowerCase();
  const compact = key.replace(/\s+/g, "");
  // Chart colors to match child table: Interim + BI -> orange, Locked -> green
  if (compact.includes("interim+bi")) return "ut-badge ut-badge--orange";
  if (key.includes("locked")) return "ut-badge ut-badge--green";
  // Plain Interim (not + BI) stays gray
  if (key.includes("interim")) return "ut-badge ut-badge--gray";
  if (key.includes("final") || key.includes("submitted")) return "ut-badge ut-badge--green";
  return "ut-badge";
};

/* ===================================================== */
/*         Helpers copied from Cycle Management page     */
/* ===================================================== */

const getLoggedInName = () => {
  try {
    const pickJwt = () => {
      const direct = localStorage.getItem("id_token") || sessionStorage.getItem("id_token");
      if (direct) return direct;
      for (const k of Object.keys(localStorage)) {
        const v = localStorage.getItem(k);
        if (v && v.split(".").length === 3) return v;
      }
      return null;
    };
    const id = pickJwt();
    if (!id) return null;
    const payload = id.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(payload));
    return (
      claims.name ||
      [claims.given_name, claims.family_name].filter(Boolean).join(" ") ||
      claims.email ||
      claims["cognito:username"] ||
      null
    );
  } catch { return null; }
};

function useLoggedInName() {
  const [meName, setMeName] = useState("Vipul Vaid");
  useEffect(() => { setMeName(getLoggedInName() || "Vipul Vaid"); }, []);
  return meName;
}

// Submission math (Asset + SubIndication) — includes ALL
const norm = (v) => String(v ?? "").trim();
const pickCycle = (r) => norm(r.cycle || r.cycleName || r.Cycle);
const pickAsset = (r) => norm(r.asset ?? r.assetName ?? r.Asset ?? r.AssetName ?? r.drug ?? r.Drug);
const pickSubIndication = (r) => norm(r.subindication ?? r.subIndication ?? r.sub_indication ?? r.subInd ?? "");
const pickStatus = (r) => norm(r.status || r.Status).toLowerCase();
const isLocked = (s) => s === "locked";
const isInterimLike = (s) => { const t = s.replace(/\s+/g, ""); return t === "interim" || t === "interim+bi"; };

const useSubmissionStats = (data = []) =>
  useMemo(() => {
    const bag = Object.create(null);
    for (const r of data) {
      const cyc = pickCycle(r); if (!cyc) continue;
      const sub = pickSubIndication(r);
      const a = pickAsset(r); if (!a || !sub) continue;
      const key = `${a}||${sub}`;
      const s = pickStatus(r);
      bag[cyc] ||= { locked: new Set(), union: new Set() };
      if (isLocked(s)) { bag[cyc].locked.add(key); bag[cyc].union.add(key); }
      else if (isInterimLike(s)) { bag[cyc].union.add(key); }
    }
    const idx = Object.create(null);
    for (const [cyc, sets] of Object.entries(bag)) {
      const num = sets.locked.size; const den = sets.union.size;
      idx[cyc] = { num, den: Math.max(den, num) };
    }
    return idx;
  }, [data]);

const daysSince = (isoish) => {
  const dOnly = dateOnly(isoish);
  if (!dOnly) return 0;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = new Date(`${dOnly}T00:00:00`);
  return Math.floor((today - due) / 86400000);
};

// Status uses submitted_models as numerator and total_models as denominator when available.
// Falls back to statsIdx (derived from submission rows) if API counts are not present.
const computeCycleStatus = (row, statsIdx, archivedSet = null) => {
  // Manual Archive override
  if (archivedSet && archivedSet.has(row.name || row.cycle)) return "Archived";
  const apiNum = typeof row.num === 'number' ? row.num : (typeof row._submittedModels === 'number' ? row._submittedModels : undefined);
  const apiDen = typeof row.den === 'number' ? row.den : (typeof row._totalModels === 'number' ? row._totalModels : undefined);
  const fromStats = statsIdx[row.name] || statsIdx[row.cycle] || { num: 0, den: 0 };
  const num = (apiNum != null ? apiNum : fromStats.num) || 0;
  const den = (apiDen != null ? apiDen : fromStats.den) || 0;

  const today = new Date(); today.setHours(0, 0, 0, 0);

  const startIso = row.start || row._start || null;
  const start = startIso ? new Date(startIso + "T00:00:00") : null;

  const dueOnly = dateOnly(row.due || row._due);
  const due = dueOnly ? new Date(`${dueOnly}T23:59:59`) : null;

  // Not Started: if current date < start date
  if (start && today < start) return "Not Started";

  // Archived: if current date > 360 days of due date AND num equals den
  if (due && num === den && daysSince(row.due || row._due) > 360) return "Archived";

  // Completed: if num equals den
  if (num === den) return "Completed";

  // Delayed: if current date > due date AND num is not equal to den
  if (due && today > due && num < den) return "Delayed";

  // Ongoing: Default
  return "Ongoing";
};

/* --- popup helpers for cycle select --- */
function useAnchorRect(open, ref) {
  const [rect, setRect] = useState(null);
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const update = () => setRect(ref.current.getBoundingClientRect());
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, ref]);
  return rect;
}
function placePopup(anchorRect, optionCount) {
  if (!anchorRect) return { top: 0, left: 0, width: 0, maxH: 0 };
  const vw = window.innerWidth, vh = window.innerHeight;
  const margin = 8, gap = 6;
  const width = Math.min(anchorRect.width, vw - margin * 2);
  const estH = optionCount * 40 + 8;
  const maxCap = 320;
  const below = vh - margin - (anchorRect.bottom + gap);
  const above = anchorRect.top - margin;
  if (below >= Math.min(estH, maxCap)) {
    return { top: anchorRect.bottom + gap, left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin), width, maxH: Math.min(below, maxCap) };
  }
  if (above > below) {
    const maxH = Math.min(above, maxCap);
    const desired = Math.min(estH, maxH);
    return { top: Math.max(margin, anchorRect.top - gap - desired), left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin), width, maxH };
  }
  return { top: anchorRect.bottom + gap, left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin), width, maxH: Math.max(120, Math.min(below, maxCap)) };
}
// Generic select: supports string options or { value, label } objects
function CycleSelect({ value, options, onChange }) {
  const btnRef = useRef(null);
  const [open, setOpen] = useState(false);
  const rect = useAnchorRect(open, btnRef);
  const pos = placePopup(rect, options.length);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        ref={btnRef}
        className="um-advselect__head"
        onClick={() => setOpen(v => !v)}
      >
        <span>{(() => {
          const match = options.find(opt => {
            if (typeof opt === 'string') return opt === value;
            return opt?.value === value;
          });
          const label = typeof match === 'string' ? match : match?.label;
          return label || "Select Cycle";
        })()}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 10l5 5 5-5z" /></svg>
      </button>

      {open && rect && createPortal(
        <div className="popup-layer">
          <button className="popup-backdrop" aria-label="Close" onClick={() => setOpen(false)} />
          <div className="popup-menu" style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxH }}>
            {options.map(opt => {
              const label = typeof opt === 'string' ? opt : opt?.label;
              const val = typeof opt === 'string' ? opt : opt?.value;
              const selected = val === value;
              return (
                <button
                  key={String(val)}
                  className="popup-option"
                  aria-selected={selected}
                  onClick={() => { onChange(selected ? "" : val); setOpen(false); }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

/* -------- Submission Tracking -------- */
export default function SubmissionTracking() {
  // Canonicalize path (strip trailing slash on non-root paths)
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    try {
      const p = location.pathname;
      if (p.length > 1 && /\/+$/.test(p)) {
        const clean = p.replace(/\/+$/, '');
        if (clean !== p) navigate(clean + location.search + location.hash, { replace: true });
      }
    } catch { }
  }, [location, navigate]);
  const meName = useLoggedInName();
  const [userEmail, setUserEmail] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const attrs = await getUserAttributes();
        if (attrs?.email) setUserEmail(attrs.email);
      } catch (e) {
        console.warn("[SubmissionTracking] Failed to get email for cache refresh", e);
      }
    })();
  }, []);

  // Centralized LocalStorage refresher for Submission Tracking
  useLocalStorageRefresh({
    accessToken: undefined,
    email: userEmail,
    ...REFRESH_CONFIG.submissionTracking
  });
  // Enter animation for right pane
  useEffect(() => {
    const right = document.querySelector('.um-right');
    if (!right) return;
    right.classList.remove('page-fx-exit');
    right.classList.add('page-fx-enter');
    const t = setTimeout(() => right.classList.remove('page-fx-enter'), 320);
    return () => clearTimeout(t);
  }, []);


  // API data state
  // Initialize loading state synchronously based on cache existence to prevent flash
  const [loadingAPI, setLoadingAPI] = useState(() => {
    try {
      const rawFull = localStorage.getItem('api_cache:submission_tracking_raw');
      return !rawFull; // Only show loading if no cache exists at all
    } catch {
      return false;
    }
  });

  const [archivedCycles, setArchivedCycles] = useState(() => {
    try {
      const raw = localStorage.getItem('api_cache:archived_cycles');
      const obj = safeDecompressAndParse(raw);
      const arr = Array.isArray(obj?.data?.items) ? obj.data.items : (Array.isArray(obj?.data) ? obj.data : (Array.isArray(obj) ? obj : []));
      return new Set(arr.map(c => c.cycle_name || c.name).filter(Boolean));
    } catch { return new Set(); }
  });

  const [archivedScenarios, setArchivedScenarios] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('manuallyArchivedScenarios') || '[]');
      return new Set(saved);
    } catch { return new Set(); }
  });

  useEffect(() => {
    const handleBeforeUnload = () => {
      localStorage.removeItem('manuallyArchivedCycles');
      localStorage.removeItem('manuallyArchivedScenarios');
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);



  const [apiError, setApiError] = useState("");
  const [apiData, setApiData] = useState(null);
  const CACHE_TTL_MS = 5 * 60 * 1000; // keep consistent with Home/CycleManagement

  // Preload from Home cache to avoid refetch when navigating
  useEffect(() => {
    try {
      const rawFull = localStorage.getItem('api_cache:submission_tracking_raw');
      if (rawFull) {
        const obj = safeDecompressAndParse(rawFull);
        if (!obj) return;
        const ts = Number(obj?.timestamp || 0);
        const fresh = ts && (Date.now() - ts) < CACHE_TTL_MS;
        const rawData = obj?.data || null;
        const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
        if (payload && (Array.isArray(payload.cycle_metadata) || Array.isArray(payload.submission_metadata) || Array.isArray(payload.submissions))) {
          setApiData(payload);
          // Mark fresh to optionally skip immediate fetch below
          (useRefFresh => { useRefFresh.current = fresh; })(SubmissionTracking._freshRef || (SubmissionTracking._freshRef = { current: false }));
        }
      }
    } catch { /* ignore */ }
  }, []);

  // Build parent rows from API cycle_metadata for the parent table
  const apiParentRows = useMemo(() => {
    const src = apiData?.cycle_metadata;
    if (!Array.isArray(src)) return [];
    return src.map((r) => ({
      id: r.gcm_id ?? r.id,
      key: String(r.cycle_name ?? r.cycle ?? "").toLowerCase(),
      cycle: r.cycle_name ?? r.cycle ?? "",
      createdBy: r.created_by ?? r.owner ?? r.by ?? "",
      start: r.cycle_start_time ?? r.start ?? "",
      due: r.cycle_end_time ?? r.due ?? "",
      submitted_models: r.submitted_models ?? 0,
      total_models: r.total_models ?? 0,
      _status: r.status ?? "",
    }));
  }, [apiData]);

  // Build detail rows from API submissions/submission_metadata for child grid
  const apiDetailRows = useMemo(() => {
    const src = Array.isArray(apiData?.submission_metadata)
      ? apiData.submission_metadata
      : (Array.isArray(apiData?.submissions) ? apiData.submissions : []);
    return src.map((r, idx) => ({
      id: r.id ?? idx,
      cycle: r.cycle ?? r.cycle_name ?? "",
      geography: r.region ?? r.geography ?? "",
      asset: r.asset ?? r.asset_name ?? r.drug ?? "",
      subIndication: r.sub_indication ?? r.subIndication ?? r.subindication ?? "",
      status: r.status ?? "",
      scenario: r.scenario_name ?? r.scenario ?? "",
      owner: r.saved_by ?? r.owner ?? r.created_by ?? "",
      updated: r.updated_at ?? r.saved_at ?? r.forecast_last_updated ?? r.updated ?? "",
    }));
  }, [apiData]);

  // Clean console and print API data in JSON when received
  // Console logs removed - use browser DevTools Network tab to inspect API responses

  // Transform API data to match existing structure
  const transformAPIData = useCallback((rawData) => {
    if (!rawData || !rawData.submissions) return [];

    const transformed = [];
    let idCounter = 1;

    // Process each submission record (flat array with cycle info embedded)
    rawData.submissions.forEach(submission => {
      transformed.push({
        id: idCounter++,
        cycle: submission.cycle_name || "",
        geography: submission.region || "",
        asset: submission.asset || "",
        subIndication: (() => {
          const s = submission.sub_indication || "";
          const mt = (submission.model_type || "").toLowerCase();
          if (s.toUpperCase() === 'ALL') {
            if (mt === 'aggregator') return 'Aggregator';
            if (mt === 'actuals') return 'Actuals';
          }
          return s;
        })(),
        status: submission.status || "",
        scenario: submission.scenario_name || "",
        owner: submission.saved_by || submission.owner || submission.created_by || "",
        // Normalize Saved At to YYYY-MM-DD for consistent display & filters
        updated: dateOnly(submission.forecast_last_updated) || dateOnly(new Date().toISOString()),
        // Store cycle dates for reference (from embedded cycle data)
        _cycleStart: submission.start_date,
        _cycleDue: submission.due_date,
        _createdBy: submission.created_by,
      });
    });

    return transformed;
  }, []);

  // Fetch submission tracking data on mount
  useEffect(() => {
    let cancelled = false;

    // INSTANT FALLBACK: Check if cache exists at all
    const LS_CACHE_KEY = 'api_cache:submission_tracking_raw';
    const cacheExists = !!localStorage.getItem(LS_CACHE_KEY);

    if (!cacheExists) {
      console.warn('[SubmissionTracking] No cache found - triggering instant fallback');
      setLoadingAPI(true);

      (async () => {
        try {
          const token = await getAccessToken();
          const attrs = await getUserAttributes();
          const email = attrs?.email;

          if (token && email && !cancelled) {
            await fetchAndCacheSubmissionTracking(token, email);

            // Load from fresh cache
            const newRawFull = localStorage.getItem(LS_CACHE_KEY);
            if (newRawFull && !cancelled) {
              const obj = safeDecompressAndParse(newRawFull);
              if (obj) {
                const rawData = obj?.data || {};
                const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
                setApiData(payload);
              }
            }
          }
        } catch (e) {
          if (!cancelled) {
            console.error('[SubmissionTracking] Instant fallback failed:', e);
            setApiError(e.message || 'Failed to load submission tracking data');
          }
        } finally {
          if (!cancelled) {
            setLoadingAPI(false);
          }
        }
      })();

      return () => { cancelled = true; };
    }

    (async () => {
      // Synchronously check if we should show loading
      const navEntry = performance.getEntriesByType("navigation")[0];
      const isPageRefresh = navEntry?.type === 'reload';
      const isNavigation = !isPageRefresh;

      let hasValidCache = false;

      try {
        const rawFull = localStorage.getItem(LS_CACHE_KEY);
        if (rawFull) {
          const obj = safeDecompressAndParse(rawFull);
          if (obj) {
            const ts = Number(obj?.timestamp || 0);
            const cacheAge = Date.now() - ts;
            hasValidCache = cacheAge < CACHE_TTL_MS;
          }
        }
      } catch (e) {
        hasValidCache = false;
      }

      const hasAnyCache = !!localStorage.getItem(LS_CACHE_KEY);
      const willFetch = isPageRefresh || !hasValidCache;

      // Only block UI with overlay if we have absolutely no data to show
      if (!hasAnyCache) {
        setLoadingAPI(true);
      }
      if (willFetch) {
        setApiError("");
      }

      console.log('[SubmissionTracking] Navigation detected:', isPageRefresh ? 'PAGE REFRESH (F5)' : 'NAVIGATION (link click or back/forward)');

      try {
        const rawFull = localStorage.getItem(LS_CACHE_KEY);
        let cacheAge = Infinity;
        let hasCache = false;

        if (rawFull) {
          const obj = safeDecompressAndParse(rawFull);
          if (obj) {
            const ts = Number(obj?.timestamp || 0);
            cacheAge = Date.now() - ts;
            hasCache = true;
            console.log('[SubmissionTracking] Cache found, age:', Math.floor(cacheAge / 1000), 'seconds');
          } else {
            console.log('[SubmissionTracking] Cache exists but failed to decompress/parse');
          }
        } else {
          console.log('[SubmissionTracking] No cache found');
        }

        const isCacheStale = cacheAge > CACHE_TTL_MS;
        const shouldFetchFresh = isPageRefresh || !hasCache || isCacheStale;

        if (shouldFetchFresh) {
          const reason = isPageRefresh ? 'Page refresh' : (isCacheStale ? 'Cache stale' : 'No cache');
          console.log(`[SubmissionTracking] ${reason} - fetching fresh data...`);

          const token = await getAccessToken();
          const attrs = await getUserAttributes();
          const email = attrs?.email;

          if (token && email) {
            localStorage.removeItem(LS_CACHE_KEY);
            // Fetch and cache fresh data
            await fetchAndCacheSubmissionTracking(token, email);
            console.log('[SubmissionTracking] Fetched fresh data');

            // Load from fresh cache
            if (!cancelled) {
              const newRawFull = localStorage.getItem(LS_CACHE_KEY);
              if (newRawFull) {
                const obj = safeDecompressAndParse(newRawFull);
                if (obj) {
                  const rawData = obj?.data || {};
                  const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
                  setApiData(payload);
                }
              }
            }
          }
        } else {
          // Navigation - use cached data immediately (already preloaded but ensure)
          console.log(`[SubmissionTracking] Navigation with fresh cache - using cached data`);
          if (rawFull && !cancelled) {
            const obj = safeDecompressAndParse(rawFull);
            if (obj) {
              const rawData = obj?.data || {};
              const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
              setApiData(payload);
            }
          }
        }
      } catch (e) {
        if (!cancelled) {
          console.error('[SubmissionTracking] Failed to load data:', e);
          setApiError(e.message || "Failed to load submission tracking data");
        }
      } finally {
        if (!cancelled) {
          setLoadingAPI(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Helper to identify which cycles are archived (manually or automatically)
  // We use apiData?.cycle_metadata as the source of truth for automatic archiving
  const archivedCycleNamesFromMetadata = useMemo(() => {
    const manual = Array.from(archivedCycles);
    if (!apiData?.cycle_metadata) return new Set(manual);

    const set = new Set(manual);
    apiData.cycle_metadata.forEach(c => {
      const status = computeCycleStatus({
        name: c.cycle_name,
        start: c.cycle_start_time,
        due: c.cycle_end_time,
        num: c.submitted_models || 0,
        den: c.total_models || 0,
      }, {}, archivedCycles); // Empty statsIdx as we use API counts here
      if (status === "Archived") {
        set.add(c.cycle_name);
      }
    });
    return set;
  }, [apiData, archivedCycles]);


  // Filter out archived cycles from the main submission rows
  const rows = useMemo(() => {
    if (!apiData) return [];
    let arr = transformAPIData(apiData);

    // Filter out rows belonging to Archived cycles OR Archived scenarios
    return arr.filter(r => {
      const isCycleArchived = archivedCycleNamesFromMetadata.has(r.cycle);
      const isScenarioArchived = archivedScenarios.has(`${r.cycle}||${r.scenario}`);
      return !isCycleArchived && !isScenarioArchived;
    });
  }, [apiData, transformAPIData, archivedCycleNamesFromMetadata, archivedScenarios]);

  const statsIdx = useSubmissionStats(rows);

  const [query, setQuery] = useState("");

  // re-render on store updates so dates/labels refresh
  // Removed cycleStore subscription; no local seed/store dependencies

  // Select by cycle ID to avoid duplicate-name collisions
  const [selectedCycleId, setSelectedCycleId] = useState("");
  const [selectedAsset, setSelectedAsset] = useState("Show All Assets");

  // Build cycle-level rows from API cycle_metadata and aggregate submissions from submission_metadata
  const parentCycles = useMemo(() => {
    const cycleMetadata = apiData?.cycle_metadata || [];
    const submissionMetadata = apiData?.submission_metadata || [];
    const submissions = apiData?.submissions || [];

    const result = cycleMetadata.map((c) => {
      // Prefer cycle-level counts from cycle_metadata
      let totalModels = Number(c.total_models) || 0;
      let submittedModels = Number(c.submitted_models) || 0;

      // Fallback: aggregate from submission_metadata if cycle-level missing
      if ((!totalModels && !submittedModels) || totalModels < submittedModels) {
        const subMeta = submissionMetadata.find(sm => {
          const matchById = sm.gcm_id && c.gcm_id && sm.gcm_id === c.gcm_id;
          const matchByName = sm.cycle_name === c.cycle_name;
          return matchById || matchByName;
        });

        if (subMeta && Array.isArray(subMeta.assets)) {
          totalModels = 0;
          submittedModels = 0;
          subMeta.assets.forEach((asset) => {
            const total = Number(asset.total_models) || 0;
            const submitted = Number(asset.submitted_models) || 0;
            totalModels += total;
            submittedModels += submitted;
          });
        }
      }

      return {
        id: c.gcm_id, // Unique ID from API
        uid: c.uid,
        name: c.cycle_name || "",
        createdBy: c.created_by || meName || "",
        // Normalize to YYYY-MM-DD for display/sorting/status
        start: dateOnly(c.cycle_start_time) || null,
        due: dateOnly(c.cycle_end_time) || null,
        // Store submission counts for display in parent table (cycle-level preferred)
        _totalModels: totalModels,
        _submittedModels: submittedModels,
        // Format submissions as "submitted/total" for display
        submissions: String(c.cycle_name || '').toLowerCase().includes('actuals') ? '-' : `${submittedModels}/${totalModels}`,
      };
    });

    return result;
  }, [apiData, meName]);

  // Parent table sort state (used by both the grid and the dropdown ordering)
  const [sort, setSort] = useState({ key: "start", dir: "desc" });
  const handleSort = useCallback((k, d) => setSort({ key: k, dir: d }), []);

  // Reset all filters function
  const resetFilters = useCallback(() => {
    setQuery("");
    setSelectedCycleId("");
    setSelectedAsset("Show All Assets");
    setSort({ key: "start", dir: "desc" });
  }, []);

  // Build dropdown options in the SAME order as the Homepage logic (Start > Due > UID)
  // This decouples the dropdown sort from the table sort state
  const cycleOptions = useMemo(() => {
    // Prepare parent-like rows
    const rowsForSort = [...parentCycles];

    rowsForSort.sort((a, b) => {
      // 1. Start Date Descending
      const startA = a.start ? new Date(a.start).getTime() : 0;
      const startB = b.start ? new Date(b.start).getTime() : 0;
      if (startB !== startA) return startB - startA;

      // 2. Due Date Descending
      const dueA = a.due ? new Date(a.due).getTime() : 0;
      const dueB = b.due ? new Date(b.due).getTime() : 0;
      if (dueB !== dueA) return dueB - dueA;

      // 3. UID Descending
      const uidA = Number(a.uid) || 0;
      const uidB = Number(b.uid) || 0;
      return uidB - uidA;
    });

    return rowsForSort.map(r => ({ value: r.id, label: r.name }));
  }, [parentCycles]);

  // Ensure selected cycle remains valid against filtered options
  useEffect(() => {
    if (selectedCycleId === "") return;
    const ids = cycleOptions.map(o => (typeof o === 'string' ? o : o.value));
    if (!ids.includes(selectedCycleId)) setSelectedCycleId("");
  }, [selectedCycleId, cycleOptions]);

  // Build asset options from selected cycle data
  // Resolve selected cycle name from ID for display/filtering
  const selectedCycleName = useMemo(() => {
    if (!selectedCycleId) return "";
    const c = apiData?.cycle_metadata?.find(x => x.gcm_id === selectedCycleId || x.id === selectedCycleId);
    return c?.cycle_name || c?.cycle || "";
  }, [selectedCycleId, apiData]);

  const assetOptions = useMemo(() => {
    if (!selectedCycleName) return ["Show All Assets"];
    const sameCycle = rows.filter(r => r.cycle === selectedCycleName);
    const assets = [...new Set(sameCycle.map(r => r.asset))].sort();
    return ["Show All Assets", ...assets];
  }, [rows, selectedCycleName]);

  // Reset asset selection when cycle changes
  useEffect(() => {
    setSelectedAsset("Show All Assets");
  }, [selectedCycleId]);

  // Reflect dropdown selection into parent table filter and expand row
  useEffect(() => {
    try { tableRef.current?.applyCycleFilter?.(selectedCycleName); } catch { }
  }, [selectedCycleName]);

  // Apply asset filter to table when asset selection changes
  useEffect(() => {
    try {
      if (selectedAsset === "Show All Assets") {
        tableRef.current?.clearAssetFilter?.();
      } else {
        tableRef.current?.applyAssetFilter?.(selectedAsset);
      }
    } catch { }
  }, [selectedAsset]);

  /** Shared filter (timeline & table) */
  const filteredByCycle = useMemo(
    () => rows.filter(r => {
      if (selectedCycleName && r.cycle !== selectedCycleName) return false;
      if (selectedAsset && selectedAsset !== "Show All Assets" && selectedAsset.trim() !== "" && r.asset !== selectedAsset) return false;
      return true;
    }),
    [rows, selectedCycleName, selectedAsset]
  );

  /* ---------- TIMELINE SOURCE (priority: locked > latest, with counts) ---------- */
  const baseTimelineRows = useMemo(() => {
    if (!selectedCycleName) return [];
    const sameCycle = rows.filter(r => r.cycle === selectedCycleName);
    // Timeline EXCLUDES "ALL"
    const usable = sameCycle.filter(r => String(r.subIndication || "").toUpperCase() !== "ALL");

    try {
      // Group records by asset+subIndication key
      const recordsByKey = new Map();
      for (const r of usable) {
        const key = `${r.asset}||${r.subIndication}`;
        if (!recordsByKey.has(key)) recordsByKey.set(key, []);
        recordsByKey.get(key).push(r);
      }

      // Apply priority logic per Asset|Indication:
      // 1) Prefer latest Locked. Show "# more" only for versions AFTER the chosen locked.
      // 2) Else, if any Interim+BI exists, pick the latest Interim+BI. Do NOT show "# more".
      // 3) Else, pick the latest submission regardless of status. Do NOT show "# more".
      const priorityByKey = new Map();
      const isInterimBI = (st) => String(st || '').toLowerCase().replace(/\s+/g, '') === 'interim+bi';
      for (const [key, records] of recordsByKey.entries()) {
        // Sort records by full timestamp ascending for easier comparisons
        const sorted = [...records].sort((a, b) => new Date(a.updated) - new Date(b.updated));
        const lockedRecords = sorted.filter(r => String(r.status || '').toLowerCase() === 'locked');
        let chosen = null;
        let laterCount = 0;
        let isLockedChosen = false;

        if (lockedRecords.length > 0) {
          // choose the latest locked
          chosen = lockedRecords.reduce((p, c) => new Date(c.updated) > new Date(p.updated) ? c : p);
          // count only versions strictly AFTER chosen (by time)
          const chosenT = new Date(chosen.updated).getTime();
          laterCount = sorted.filter(r => new Date(r.updated).getTime() > chosenT).length;
          isLockedChosen = true;
        } else {
          const ibRecords = sorted.filter(r => isInterimBI(r.status));
          if (ibRecords.length > 0) {
            // latest Interim + BI
            chosen = ibRecords.reduce((p, c) => new Date(c.updated) > new Date(p.updated) ? c : p);
            laterCount = 0; // per requirement: no "# more" for this case
          } else {
            // fallback: latest overall
            chosen = sorted[sorted.length - 1];
            laterCount = 0; // latest means nothing comes after
          }
        }

        const enhancedRecord = {
          ...chosen,
          // laterCount: number of versions saved AFTER the chosen one
          laterCount,
          hasLater: laterCount > 0,
          isLocked: isLockedChosen,
        };

        priorityByKey.set(key, enhancedRecord);
      }

      const priorityRecords = Array.from(priorityByKey.values());
      priorityRecords.sort((a, b) =>
        new Date(a.updated) - new Date(b.updated)
        || a.asset.localeCompare(b.asset)
        || String(a.subIndication || "").localeCompare(String(b.subIndication || ""))
      );
      return priorityRecords;
    } catch (error) {
      return [];
    }
  }, [rows, selectedCycleName]);

  // Filter timeline by selected asset
  const assetFilteredRows = useMemo(() => {
    if (selectedAsset === "Show All Assets") return baseTimelineRows;
    return baseTimelineRows.filter(r => r.asset === selectedAsset);
  }, [baseTimelineRows, selectedAsset]);

  const hasItems = assetFilteredRows.length > 0;

  // Start/Due (store overrides) - use base timeline for date derivation, not filtered
  const derivedStart = baseTimelineRows.length > 0 ? baseTimelineRows[0].updated : null;
  const derivedDue = baseTimelineRows.length > 0 ? baseTimelineRows[baseTimelineRows.length - 1].updated : null;
  // Pull start/due from API cycle_metadata for the selected cycle; fallback to derived
  const apiCycleMeta = useMemo(() => {
    if (!selectedCycleId) return {};
    const c = apiData?.cycle_metadata?.find(x => x.gcm_id === selectedCycleId || x.id === selectedCycleId);
    return { start: c?.cycle_start_time || null, due: c?.cycle_end_time || null };
  }, [apiData, selectedCycleId]);
  const startISO = selectedCycleId ? (apiCycleMeta.start ?? derivedStart) : null;
  const dueISO = selectedCycleId ? (apiCycleMeta.due ?? derivedDue) : null;

  // Use full timestamp for due date/time (time-aware)
  const dueDate = dueISO ? new Date(dueISO) : null;

  // Partition submissions by due (using asset-filtered data)
  const preDueRows = useMemo(
    () => !dueDate ? assetFilteredRows : assetFilteredRows.filter(r => new Date(r.updated) <= dueDate),
    [assetFilteredRows, dueDate]
  );
  const postDueRows = useMemo(
    () => !dueDate ? [] : assetFilteredRows.filter(r => new Date(r.updated) > dueDate),
    [assetFilteredRows, dueDate]
  );

  /* ---------- TABLE (Expandable by Cycle) ---------- */

  const tableRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let arr = filteredByCycle.filter(r =>
    (!q ||
      r.cycle.toLowerCase().includes(q) ||
      r.geography.toLowerCase().includes(q) ||
      r.asset.toLowerCase().includes(q) ||
      String(r.subIndication || "").toLowerCase().includes(q) ||
      r.owner.toLowerCase().includes(q) ||
      r.scenario.toLowerCase().includes(q))
    );
    // Keep natural order; grouping + parent sort handled by grid
    return arr;
  }, [filteredByCycle, query]);

  const parentRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const source = selectedCycleId
      ? parentCycles.filter(r => r.id === selectedCycleId)
      : parentCycles;
    return source
      .map(r => {
        const status = computeCycleStatus({
          name: r.name,
          cycle: r.name,
          start: r.start,
          due: r.due,
          num: r._submittedModels || 0,
          den: r._totalModels || 0,
        }, statsIdx, archivedCycles);
        return {
          id: r.id, // Pass unique ID
          key: (r.name || "").toLowerCase(),
          cycle: r.name,
          createdBy: r.createdBy,
          start: r.start,
          due: r.due,
          submissions: (String(r.name || '').toLowerCase().includes('actuals')) ? '-' : (r.submissions || `${r._submittedModels || 0}/${r._totalModels || 0}`), // Display as "submitted/total"
          _status: status,
          // Use API submission counts instead of statsIdx
          num: r._submittedModels || 0,
          den: r._totalModels || 0,
        };
      })
      .filter(r => {
        const matchesQuery = !q || r.cycle.toLowerCase().includes(q) || r.createdBy.toLowerCase().includes(q) || r._status.toLowerCase().includes(q);
        const notArchived = r._status !== "Archived";
        return matchesQuery && notArchived;
      });
  }, [parentCycles, statsIdx, query, selectedCycleId, archivedCycles]);

  /* === Geometry + simple painters === */
  const timelineRef = useRef(null);
  const startCenterRef = useRef(null);
  const dueCenterRef = useRef(null);
  const tableRef = useRef(null);

  const [geom, setGeom] = useState({
    left: 0,
    arrowTop: 0,
    dotYs: [],  // y for each node (Start, preDue*, Due, postDue*)
  });

  // Build ordered node list matching DOM order
  const nodes = useMemo(() => {
    if (!selectedCycleId) return [];
    const list = [];
    list.push({ kind: "start", date: startISO ? new Date(startISO) : null });
    for (const r of preDueRows) list.push({ kind: "sub", row: r, date: new Date(r.updated), isLate: false });
    list.push({ kind: "due", date: dueDate });
    for (const r of postDueRows) list.push({ kind: "sub", row: r, date: new Date(r.updated), isLate: true });
    return list;
  }, [selectedCycleId, preDueRows, postDueRows, startISO, dueDate]);

  const measure = () => {
    const tl = timelineRef.current;
    if (!tl || nodes.length === 0) {
      setGeom({ left: 0, arrowTop: 0, dotYs: [] });
      return;
    }

    // all dots (one per row)
    const dots = tl.querySelectorAll(".mlc-row .mlc-dot");
    if (!dots.length) {
      setGeom(g => ({ ...g, dotYs: [] }));
      return;
    }

    // ----- Y: content-relative (stable while scrolling)
    const yOf = (el) => {
      const cell = el.parentElement; // .mlc-center (position:relative)
      return Math.round(cell.offsetTop + cell.offsetHeight / 2);
    };
    const dotYs = Array.from(dots).slice(0, nodes.length).map(yOf);

    // ----- X: center of the .mlc-center column (robust across offsetParents)
    const centerCell = dots[0].parentElement;
    const tlRect = tl.getBoundingClientRect();
    const centerRect = centerCell.getBoundingClientRect();
    const left = Math.round(
      (centerRect.left - tlRect.left) + tl.scrollLeft + (centerCell.clientWidth / 2)
    );

    // ----- Due bottom (content-relative)
    const dueIdx = nodes.findIndex(n => n.kind === "due");
    const dueEl = dueCenterRef.current;
    const dueBottom = dueEl
      ? Math.round(dueEl.offsetTop + dueEl.offsetHeight)
      : (dueIdx >= 0 ? dotYs[dueIdx] : dotYs[dotYs.length - 1] || 0);

    // spacing from CSS variables
    const cs = getComputedStyle(tl);
    const lift = parseFloat(cs.getPropertyValue('--mlc-arrow-lift')) || 4;
    const lateExtra = parseFloat(cs.getPropertyValue('--mlc-arrow-gap-late')) || 10;

    const hasLate = postDueRows.length > 0;
    const arrowTop = hasLate
      ? (dotYs[dotYs.length - 1] + lift + lateExtra)
      : (dueBottom + lift);

    setGeom({ left, arrowTop, dotYs });
  };

  const measureRAF = () => { requestAnimationFrame(() => measure()); };

  useLayoutEffect(measureRAF, [
    selectedCycleId,
    nodes.length,
    preDueRows.length,
    postDueRows.length,
    startISO,
    dueISO
  ]);

  useEffect(() => {
    const tl = timelineRef.current; if (!tl) return;
    const onScroll = () => measureRAF();
    const onResize = () => measureRAF();

    tl.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });

    const ro = new ResizeObserver(() => measureRAF());
    ro.observe(tl);
    if (startCenterRef.current) ro.observe(startCenterRef.current);
    if (dueCenterRef.current) ro.observe(dueCenterRef.current);

    return () => {
      tl.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      ro.disconnect();
    };
  }, [nodes.length]);

  /* ---------- Simple rule flags ---------- */
  // Time-aware comparisons: use current time and actual due timestamp
  const now = new Date();
  const dueDay = dueISO ? new Date(dueISO) : null;

  const isOngoingSimple = !!(dueDay && now < dueDay);
  const hasLate = !!(dueDay && postDueRows.length > 0);
  const isOnTimeComplete = !!(dueDay && now >= dueDay && !hasLate);

  const rowKey = (r, idx) => `${r.id}-${r.asset}-${r.subIndication}-${r.updated}-${idx}`;

  /* =======================  COUNTS (Total / Completed / Pending)  ======================= */
  // NEW LOGIC: Use submission_breakdown from API
  // For each unique asset-subindication combination in the selected cycle:
  // - Completed: submitted_models = 1
  // - Pending: submitted_models = 0

  const { totalSet, completedSet } = useMemo(() => {
    const tSet = new Set(); // All unique asset-subindication combinations
    const cSet = new Set(); // Combinations with submitted_models = 1

    if (!selectedCycleName) return { totalSet: tSet, completedSet: cSet };

    // Use submission_breakdown from API if available
    const submissionBreakdown = apiData?.submission_breakdown || [];

    for (const r of submissionBreakdown) {
      // Filter by selected cycle
      const cycleName = r.cycle_name || r.cycle || "";
      if (cycleName !== selectedCycleName) continue;

      // Filter by selected asset if specific asset is chosen
      const asset = String(r.asset || "").trim();
      if (selectedAsset && selectedAsset !== "Show All Assets" && selectedAsset.trim() !== "" && asset !== selectedAsset) continue;

      let subIndication = String(r.sub_indication || r.subIndication || "").trim();
      if ((asset.toLowerCase() === 'enhertu' || asset.toLowerCase() === 'datroway') && subIndication.toUpperCase() === 'ALL') {
        subIndication = 'ACTUALS';
      }

      // Skip if missing required fields
      if (!asset || !subIndication) continue;

      // Create unique key for asset-subindication combination
      const key = `${asset}||${subIndication}`;

      const submittedModels = Number(r.submitted_models || 0);
      const totalModels = Number(r.total_models || 0);

      // NEW REQUIREMENT: If submitted and total are BOTH 0, exclude this combination entirely.
      if (submittedModels === 0 && totalModels === 0) {
        continue;
      }

      // Add to total set (all combinations)
      tSet.add(key);

      // Add to completed set if submitted_models = 1
      if (submittedModels === 1) {
        cSet.add(key);
      }
    }

    return { totalSet: tSet, completedSet: cSet };
  }, [apiData, selectedCycleName, selectedAsset]);

  const totalCount = totalSet.size;
  const completedCount = completedSet.size;
  const pendingCount = Math.max(0, totalCount - completedCount);

  const totalList = useMemo(() => {
    const out = [];
    for (const key of totalSet) {
      const [asset, indication] = key.split("||");
      out.push({ asset, indication });
    }
    out.sort((a, b) => a.asset.localeCompare(b.asset) || a.indication.localeCompare(b.indication));
    return out;
  }, [totalSet]);

  const completedList = useMemo(() => {
    const out = [];
    for (const key of completedSet) {
      const [asset, indication] = key.split("||");
      out.push({ asset, indication });
    }
    out.sort((a, b) => a.asset.localeCompare(b.asset) || a.indication.localeCompare(b.indication));
    return out;
  }, [completedSet]);

  const pendingList = useMemo(() => {
    const out = [];
    for (const key of totalSet) {
      if (!completedSet.has(key)) {
        const [asset, indication] = key.split("||");
        out.push({ asset, indication });
      }
    }
    out.sort((a, b) => a.asset.localeCompare(b.asset) || a.indication.localeCompare(b.indication));
    return out;
  }, [totalSet, completedSet]);

  return (
    <LoggedInParent active="forecast">
      <div className="um-shell st-page">
        {/* ===== LEFT: Submission Journey ===== */}
        <aside className="um-left">
          <div className="mlc-wrap">
            <div className="um-left__hdr um-left__hdr--center">
              <Route className="um-left__glyph" size={20} aria-label="Submission Journey" />
              <div className="um-left__title">Submission Journey</div>
            </div>

            {/* Cycle dropdown */}
            <div className="mlc-top">
              <div className="mlc-select">
                <CycleSelect
                  value={selectedCycleId}
                  options={cycleOptions}
                  onChange={setSelectedCycleId}
                  aria-label="Select Cycle"
                />
              </div>

              {/* Asset dropdown */}
              {selectedCycleId && (
                <div className="mlc-select mlc-asset-select">
                  <CycleSelect
                    value={selectedAsset || "Show All Assets"}
                    options={assetOptions}
                    onChange={(v) => setSelectedAsset(v === "" ? "Show All Assets" : v)}
                    aria-label="Select Asset"
                  />
                </div>
              )}
            </div>

            {/* Timeline */}
            <div className="mlc-body">
              <div ref={timelineRef} className="mlc-timeline" role="list" aria-label="Submission milestones">

                {/* ===== Painters (final rules) ===== */}
                {selectedCycleId && nodes.length > 0 && geom.dotYs.length >= nodes.length && (() => {
                  const firstY = geom.dotYs[0]; // Start
                  const dueIdx = nodes.findIndex(n => n.kind === "due");
                  const dueY = dueIdx >= 0 ? geom.dotYs[dueIdx] : null;

                  const Seg = ({ top, height, cls }) =>
                    height > 0 ? (
                      <div className={`mlc-seg ${cls}`} style={{ left: geom.left, top, height }} />
                    ) : null;

                  // faint backbone to visually connect Start → Arrow
                  const Backbone = ({ top, height }) =>
                    height > 0 ? (
                      <div className="mlc-spine-base is-backbone" style={{ left: geom.left, top, height }} />
                    ) : null;

                  const fullH = Math.max(0, geom.arrowTop - firstY);

                  return (
                    <>
                      <Backbone top={firstY} height={fullH} />

                      {/* ONGOING */}
                      {isOngoingSimple && dueY != null && (() => {
                        const hasPreDueSubs = preDueRows.length > 0;
                        const lastPreDueIndex = hasPreDueSubs ? (1 + preDueRows.length - 1) : 0; // 0 = Start
                        const lastPreDueY = geom.dotYs[lastPreDueIndex];

                        const solidTop = Math.min(firstY, lastPreDueY);
                        const solidH = Math.max(0, Math.abs(lastPreDueY - firstY));

                        const dotTop = Math.min(lastPreDueY, dueY);
                        const dotH = Math.max(0, Math.abs(dueY - lastPreDueY));

                        // dotted tail Due → Arrow
                        const tailTop = Math.min(dueY, geom.arrowTop);
                        const tailH = Math.max(0, geom.arrowTop - dueY) + 2;

                        return (
                          <>
                            <Seg top={solidTop} height={solidH} cls="mlc-seg--blue" />
                            <Seg top={dotTop} height={dotH} cls="mlc-seg--dotted" />
                            <Seg top={tailTop} height={tailH} cls="mlc-seg--dotted" />
                            <div className="mlc-spine-arrow is-on" style={{ left: geom.left, top: geom.arrowTop }} />
                          </>
                        );
                      })()}

                      {/* ON-TIME COMPLETE */}
                      {isOnTimeComplete && dueY != null && (() => {
                        const h = Math.max(0, dueY - firstY);
                        return (
                          <>
                            <Seg top={firstY} height={h} cls="mlc-seg--blue" />
                            <div className="mlc-spine-arrow is-on" style={{ left: geom.left, top: geom.arrowTop }} />
                          </>
                        );
                      })()}

                      {/* LATE */}
                      {hasLate && dueY != null && (() => {
                        const lastLateY = geom.dotYs[geom.dotYs.length - 1];

                        const blueH = Math.max(0, dueY - firstY);         // Start → Due (blue)
                        const redH = Math.max(0, lastLateY - dueY);      // Due → last late (red)

                        // red tail last late → Arrow
                        const redTailTop = Math.min(lastLateY, geom.arrowTop);
                        const redTailH = Math.max(0, geom.arrowTop - lastLateY) + 2;

                        return (
                          <>
                            <Seg top={firstY} height={blueH} cls="mlc-seg--blue" />
                            <Seg top={dueY} height={redH} cls="mlc-seg--red" />
                            <Seg top={redTailTop} height={redTailH} cls="mlc-seg--red" />
                            <div className="mlc-spine-arrow is-late" style={{ left: geom.left, top: geom.arrowTop }} />
                          </>
                        );
                      })()}
                    </>
                  );
                })()}

                {/* Start row */}
                {selectedCycleId && (
                  <div className="mlc-row mlc-row--start" role="listitem">
                    <div className="mlc-left">{startISO ? fmtMDY(startISO) : "-"}</div>
                    <div className="mlc-center"><span className="mlc-dot" /></div>
                    <div className="mlc-right">
                      <span className="mlc-axis-chip" ref={startCenterRef}>Start</span>
                    </div>
                  </div>
                )}

                {/* Pre-due submissions */}
                {preDueRows.map((r, i) => (
                  <div className="mlc-row" role="listitem" key={rowKey(r, i)}>
                    <div className="mlc-left">{fmtMDY(r.updated)}</div>
                    <div className="mlc-center"><span className="mlc-dot" /></div>
                    <div className="mlc-right">
                      <div className="mlc-title">
                        <span className="mlc-asset">{r.asset}</span>
                        <span className="mlc-sep"> | </span>
                        <span className="mlc-ind">{r.subIndication}</span>
                      </div>
                      <div className="mlc-status-group">
                        <div className="mlc-status"><span className={statusBadge(r.status)}>{r.status}</span></div>
                        {r.hasLater && (
                          <div
                            className="mlc-subtext"
                            title={`${r.laterCount} additional scenario${r.laterCount === 1 ? '' : 's'} ${r.laterCount === 1 ? 'was' : 'were'} saved after this version and ${r.laterCount === 1 ? 'is' : 'are'} not locked.`}
                            aria-label={`${r.laterCount} additional scenario${r.laterCount === 1 ? '' : 's'} ${r.laterCount === 1 ? 'was' : 'were'} saved after this version and ${r.laterCount === 1 ? 'is' : 'are'} not locked.`}
                          >
                            {r.laterCount} more scenario{r.laterCount === 1 ? '' : 's'} available
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {/* Due row */}
                {selectedCycleId && (
                  <div className="mlc-row mlc-row--due" role="listitem">
                    <div className="mlc-left">{dueISO ? fmtMDY(dueISO) : "-"}</div>
                    <div className="mlc-center"><span className="mlc-dot" /></div>
                    <div className="mlc-right">
                      <span className="mlc-axis-chip mlc-axis-chip--due" ref={dueCenterRef}>Due</span>
                    </div>
                  </div>
                )}

                {/* Late submissions */}
                {postDueRows.map((r, i) => (
                  <div className="mlc-row mlc-row--late" role="listitem" key={rowKey(r, i + preDueRows.length)}>
                    <div className="mlc-left">{fmtMDY(r.updated)}</div>
                    <div className="mlc-center"><span className="mlc-dot" /></div>
                    <div className="mlc-right">
                      <div className="mlc-title">
                        <span className="mlc-asset">{r.asset}</span>
                        <span className="mlc-sep"> | </span>
                        <span className="mlc-ind">{r.subIndication}</span>
                      </div>
                      <div className="mlc-status-group">
                        <div className="mlc-status"><span className={statusBadge(r.status)}>{r.status}</span></div>
                        {r.hasLater && (
                          <div
                            className="mlc-subtext"
                            title={`${r.laterCount} additional scenario${r.laterCount === 1 ? '' : 's'} ${r.laterCount === 1 ? 'was' : 'were'} saved after the last Locked version and ${r.laterCount === 1 ? 'is' : 'are'} not locked.`}
                            aria-label={`${r.laterCount} additional scenario${r.laterCount === 1 ? '' : 's'} ${r.laterCount === 1 ? 'was' : 'were'} saved after the last Locked version and ${r.laterCount === 1 ? 'is' : 'are'} not locked.`}
                          >
                            {r.laterCount} more scenario{r.laterCount === 1 ? '' : 's'} available
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {!selectedCycleId && <div className="mlc-empty">Select a cycle to view milestones.</div>}
              </div>
            </div>

            {/* ===== Stats (Total / Completed / Pending) — Submission logic ===== */}
            {selectedCycleId && (
              <div className="mlc-stats mlc-stats--compact" aria-label="Submission counts">
                {/* COMPLETED */}
                <div className="mlc-pill mlc-pill--done" aria-label="Completed" tabIndex={0}>
                  <span className="mlc-pill__label">Completed</span>
                  <span className="mlc-pill__count">{completedCount}</span>

                  <div className="mlc-pill__popover" role="list">
                    {completedList.length === 0 ? (
                      <div className="mlc-pop-empty">No completed submission</div>
                    ) : (
                      <ul>
                        {completedList.map((p, idx) => (
                          <li key={`${p.asset}|${p.indication}|${idx}`} role="listitem">
                            <span className="mlc-pop-asset">{p.asset}</span>
                            <span className="mlc-pop-sep"> | </span>
                            <span className="mlc-pop-ind">{p.indication}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* PENDING */}
                <div className="mlc-pill mlc-pill--pending" tabIndex={0}>
                  <span className="mlc-pill__label">Pending</span>
                  <span className="mlc-pill__count">{pendingCount}</span>

                  <div className="mlc-pill__popover" role="list">
                    {pendingList.length === 0 ? (
                      <div className="mlc-pop-empty">No pending submission</div>
                    ) : (
                      <ul>
                        {pendingList.map((p, idx) => (
                          <li key={`${p.asset}|${p.indication}|${idx}`} role="listitem">
                            <span className="mlc-pop-asset">{p.asset}</span>
                            <span className="mlc-pop-sep"> | </span>
                            <span className="mlc-pop-ind">{p.indication}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            )}

          </div>
        </aside>

        <div className="um-divider" aria-hidden="true" />

        {/* ===== RIGHT: Table ===== */}
        <section className="um-right">
          <div className="um-toolbar">
            <SegTabs />
            <div className="um-tools">
              <div className="um-search">
                <Search size={16} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by Keyword"
                  aria-label="Search by Keyword"
                />
              </div>

              {/* >>> Moved Reset Filters to the right of the search box <<< */}
              <button
                type="button"
                className="um-reset-btn"
                onClick={() => {
                  try {
                    tableRef.current?.resetAllFilters?.();
                    resetFilters();
                  } catch { }
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Reset Filter</span>
              </button>
            </div>
          </div>

          <div className="um-table-wrap">
            <SubmissionsExpandableTable
              ref={tableRef}
              data={tableRows}
              parentRows={parentRows}
              sortBy={sort.key}
              sortDir={sort.dir}
              onSort={handleSort}
            />
          </div>
        </section>
      </div>

      {/* Loading overlay for API data fetch */}
      {loadingAPI && <LoadingOverlay message="Loading submission tracking data..." />}
    </LoggedInParent>
  );
}
