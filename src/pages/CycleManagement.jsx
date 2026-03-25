// CycleManagement.jsx
import React, { useMemo, useState, useEffect, useCallback, useRef } from "react";
// MUI Date Picker imports
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { PickersDay } from "@mui/x-date-pickers/PickersDay";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import dayjs from "dayjs";
import { Pencil, CalendarPlus, Calendar as CalendarIcon, ChevronLeft, Archive, RefreshCcw } from "lucide-react";
import { VscSettings } from "react-icons/vsc";
import { useNavigate, useLocation } from "react-router-dom";
import { createPortal } from "react-dom";
import LoggedInParent from "../components/LoggedInParent";
import UserTable from "../components/UserTable";
import LoadingOverlay from "../components/LoadingOverlay";
import "../styles/UserManagement.css";
import "../styles/PageFX.css";

import { safeDecompressAndParse } from '../lib/localstorage/cacheManager';
import {
  fmtDate,
  fmtPretty,
  daysSince,
  statusTone,
  computeCycleStatus,
  normalizeCyclesVal,
  pickCycle,
  pickAsset,
  pickSubIndication,
  pickStatus,
  toIso
} from "../utils/cycleUtils";

import cycleStore from "../data/cycleStore";
// Removed static submission seed; use API-only sources
// NEW: remote cycles API
import { getAccessToken, getUserAttributes } from "../api/auth";
import { getSubmissionTracking, createCycle, updateCycle, archiveCycle, unarchiveCycle } from "../api/apiService";
import { fetchAndCacheSubmissionTracking, fetchAndCacheArchivedCycles } from "../services/homeCacheService";
import useLocalStorageRefresh from "../hooks/useLocalStorageRefresh";
import { REFRESH_CONFIG } from "../config/refreshConfig";
import AppLogger from "../lib/AppLogger";
import { useGlobalFeatureAccess } from "../hooks/useGlobalFeatureAccess";
import { notify } from "../services/notificationService";

/* ---------- helpers ---------- */
// getLoggedInName and useLoggedInName removed as per request to use available data directly.

const isLocked = (s) => s === "locked";
const isInterimLike = (s) => {
  const t = s.replace(/\s+/g, "");
  return t === "interim" || t === "interim+bi";
};

/**
 * Per-cycle stats using unique (asset, subIndication) — NOW INCLUDING "ALL"
 * - numerator: unique pairs that appear with Locked
 * - denominator: union of unique pairs that appear with Locked OR Interim/Interim+BI
 * - no rows are skipped for subIndication === "All"
 */
// Compute submission stats from API payload instead of static seed
const useSubmissionStats = (submissionMetadata = []) =>
  useMemo(() => {
    const bag = Object.create(null);
    for (const r of submissionMetadata) {
      const cyc = pickCycle(r);
      if (!cyc) continue;
      const sub = pickSubIndication(r);
      const a = pickAsset(r);
      if (!a || !sub) continue;
      const key = `${a}||${sub}`;
      const s = pickStatus(r);
      bag[cyc] ||= { locked: new Set(), union: new Set() };
      if (isLocked(s)) { bag[cyc].locked.add(key); bag[cyc].union.add(key); }
      else if (isInterimLike(s)) { bag[cyc].union.add(key); }
    }
    const idx = Object.create(null);
    for (const [cyc, sets] of Object.entries(bag)) {
      const num = sets.locked.size;
      const den = Math.max(sets.union.size, num);
      idx[cyc] = { num, den };
    }
    return idx;
  }, [submissionMetadata]);


/* ===================================================== */
/*                      STATUS engine                     */
/* ===================================================== */

// Status engine logic moved to cycleUtils.js

/* ---------- Segmented pills ---------- */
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

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  const go = (path, index) => (e) => {
    e.preventDefault();
    if (pos === index) return;

    setPos(index);
    // Exit animation on the right pane prior to navigation
    try {
      const shell = e.currentTarget.closest('.um-shell');
      const right = shell?.querySelector('.um-right');
      if (right) {
        right.classList.remove('page-fx-enter');
        right.classList.add('page-fx-exit');
      }
    } catch { }
    setTimeout(() => navigate(path), 180);
  };

  return (
    <div className="segpill segpill--3" style={{ "--pos": pos }} role="tablist" aria-label="Switch views">
      <a href="/cycle-management" onClick={go("/cycle-management", 0)} className={`segpill__tab ${pos === 0 ? "is-active" : ""}`} role="tab" aria-selected={pos === 0}>
        Cycle Management
      </a>
      <a href="/submission-tracking" onClick={go("/submission-tracking", 1)} className={`segpill__tab ${pos === 1 ? "is-active" : ""}`} role="tab" aria-selected={pos === 1}>
        Submission Tracking
      </a>
      <a href="/archived-cycles" onClick={go("/archived-cycles", 2)} className={`segpill__tab ${pos === 2 ? "is-active" : ""}`} role="tab" aria-selected={pos === 2}>
        Archived Cycles
      </a>
      <span className="segpill__thumb" aria-hidden="true" />
    </div>
  );
}

/* ---------- Generic Confirm Modal (add/update/delete) ---------- */
function ConfirmModal({ type, name, onYes, onNo }) {
  if (!type) return null;

  let body;
  if (type === "update" && name) {
    body = `Are you sure you want to update data for ${name} ?`;
  } else if (type === "delete" && name) {
    body = `Are you sure you want to delete data for ${name} ?`;
  } else if (type === "archive") {
    body = `Are you sure you want to archive this cycle?`;
  } else if (type === "unarchive") {
    body = `Are you sure you want to unarchive this cycle?`;
  } else {
    const verb = type === "add" ? "add" : "update";
    body = `Are you sure you want to ${verb} this cycle?`;
  }

  return createPortal(
    <div className="um-modal">
      <div className="um-modal__backdrop" onClick={onNo} />
      <div className="um-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="um-modal-title">
        <div id="um-modal-title" className="um-modal__title">Please Confirm</div>
        <div className="um-modal__body">{body}</div>
        <div className="um-modal__actions">
          <button className="um-btn um-btn--primary" onClick={onYes}>Yes</button>
          <button className="um-btn" onClick={onNo}>No</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* Simple warning / error modal (severity highlights error titles in red) */
function WarningModal({ title = "Missing Required Fields", message, severity = 'validation', onClose }) {
  if (!message) return null;
  const isError = severity === 'error';
  return createPortal(
    <div className="um-modal">
      <div className="um-modal__backdrop" onClick={onClose} />
      <div className="um-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="warn-modal-title">
        <div id="warn-modal-title" className="um-modal__title" style={{ color: isError ? "var(--badge-red-bg)" : undefined }}>{title}</div>
        <div className="um-modal__body">{message}</div>
        <div className="um-modal__actions">
          <button className="um-btn um-btn--primary" onClick={onClose}>OK</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* Archive Scenario Modal */
function ArchiveScenarioModal({ cycleName, scenarios, onArchive, onCancel }) {
  const [selectedScenarios, setSelectedScenarios] = useState(new Set());

  const handleCheckboxChange = (scenario) => {
    setSelectedScenarios(prev => {
      const newSet = new Set(prev);
      if (newSet.has(scenario)) {
        newSet.delete(scenario);
      } else {
        newSet.add(scenario);
      }
      return newSet;
    });
  };

  const handleArchiveClick = () => {
    onArchive(cycleName, Array.from(selectedScenarios));
  };

  return createPortal(
    <div className="um-modal">
      <div className="um-modal__backdrop" onClick={onCancel} />
      <div className="um-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="archive-scenario-title">
        <div id="archive-scenario-title" className="um-modal__title">Archive Scenarios for "{cycleName}"</div>
        <div className="um-modal__body">
          <p>Select scenarios to archive:</p>
          <div className="scenario-list" style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid #ccc', padding: '10px', borderRadius: '4px' }}>
            {scenarios.length > 0 ? (
              scenarios.map(scenario => (
                <div key={scenario} style={{ marginBottom: '5px' }}>
                  <input
                    type="checkbox"
                    id={`scenario-${scenario}`}
                    checked={selectedScenarios.has(scenario)}
                    onChange={() => handleCheckboxChange(scenario)}
                    style={{ marginRight: '8px' }}
                  />
                  <label htmlFor={`scenario-${scenario}`}>{scenario}</label>
                </div>
              ))
            ) : (
              <p>No scenarios found for this cycle.</p>
            )}
          </div>
        </div>
        <div className="um-modal__actions">
          <button className="um-btn um-btn--primary" onClick={handleArchiveClick} disabled={selectedScenarios.size === 0}>Archive Selected</button>
          <button className="um-btn" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ===================================================== */

// Helper to normalize cycles (duplicated from component logic to allow sync init)
// Lifecycle helpers moved to cycleUtils.js (normalizeCyclesVal) and local inline initialization

export default function CycleManagement() {
  // Canonicalize path (strip trailing slash on non-root paths)
  const navigate = useNavigate();
  const location = useLocation();
  const [userEmail, setUserEmail] = useState(null);
  const { isAdmin: isCurrentUserAdmin } = useGlobalFeatureAccess();

  useEffect(() => {
    (async () => {
      try {
        const attrs = await getUserAttributes();
        if (attrs?.email) setUserEmail(attrs.email);
      } catch (e) {
        AppLogger.warn("[CycleManagement] Failed to get email for cache refresh", e);
      }
    })();
  }, []);

  // Centralized LocalStorage refresher for Cycle Management
  useLocalStorageRefresh({
    accessToken: undefined,
    email: userEmail,
    ...REFRESH_CONFIG.cycleManagement
  });

  useEffect(() => {
    try {
      const p = location.pathname;
      if (p.length > 1 && /\/+$/.test(p)) {
        const clean = p.replace(/\/+$/, '');
        if (clean !== p) navigate(clean + location.search + location.hash, { replace: true });
      }
    } catch { }
  }, [location, navigate]);
  // useLoggedInName removed as per request to use available data directly.
  // Enter animation for right pane
  useEffect(() => {
    const right = document.querySelector('.um-right');
    if (!right) return;
    right.classList.remove('page-fx-exit');
    right.classList.add('page-fx-enter');
    const t = setTimeout(() => right.classList.remove('page-fx-enter'), 320);
    return () => clearTimeout(t);
  }, []);

  // NEW: per-cycle submission stats (num/den) from API submission_metadata
  // Lazy init from cache
  const [submissionMetadata, setSubmissionMetadata] = useState(() => {
    try {
      const rawFull = localStorage.getItem('api_cache:submission_tracking_raw');
      if (!rawFull) return [];
      const obj = safeDecompressAndParse(rawFull);
      const rawData = obj?.data || {};
      const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
      return Array.isArray(payload?.submissions)
        ? payload.submissions
        : (Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : []);
    } catch { return []; }
  });

  const statsIdx = useSubmissionStats(submissionMetadata); // cycle -> { num, den }

  // Remote cycles endpoint (same pattern as users). Provide env var VITE_CYCLES_ENDPOINT.
  // Remote cycles endpoint is now handled in apiService.js
  const [archivedCycles, setArchivedCycles] = useState(() => {
    try {
      const raw = localStorage.getItem('api_cache:archived_cycles');
      const obj = safeDecompressAndParse(raw);
      const arr = Array.isArray(obj?.data?.items) ? obj.data.items : (Array.isArray(obj?.data) ? obj.data : (Array.isArray(obj) ? obj : []));
      return new Set(arr.map(c => c.cycle_name || c.name).filter(Boolean));
    } catch { return new Set(); }
  });

  const [archivedItemsRaw, setArchivedItemsRaw] = useState(() => {
    try {
      const raw = localStorage.getItem('api_cache:archived_cycles');
      const obj = safeDecompressAndParse(raw);
      return Array.isArray(obj?.data?.items) ? obj.data.items : (Array.isArray(obj?.data) ? obj.data : (Array.isArray(obj) ? obj : []));
    } catch { return []; }
  });

  const [archivedScenarios, setArchivedScenarios] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('manuallyArchivedScenarios') || '[]');
      return new Set(saved);
    } catch { return new Set(); }
  });

  useEffect(() => {
    localStorage.setItem('manuallyArchivedScenarios', JSON.stringify([...archivedScenarios]));
  }, [archivedScenarios]);

  // For Scenario Archiving (Actuals Cycles)
  const [targetActualsCycle, setTargetActualsCycle] = useState(null);
  const [showScenarioArchiveModal, setShowScenarioArchiveModal] = useState(false);
  // Local rows strictly from API; no seed/derived merges.
  const buildLocalRows = () =>
    cycleStore
      .getAllForTable({ createdByFallback: "" })
      .filter(r => String(r.name || "").toLowerCase() !== "actuals"); // hide "ACTUALS"

  const [rows, setRows] = useState(buildLocalRows());
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [overlayMsg, setOverlayMsg] = useState("");
  const [remoteError, setRemoteError] = useState("");
  const [remoteRows, setRemoteRows] = useState(() => {
    try {
      const rawFull = localStorage.getItem('api_cache:submission_tracking_raw');
      if (!rawFull) return [];
      const obj = safeDecompressAndParse(rawFull);
      const rawData = obj?.data || {};
      const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
      const cycleMetadata = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];
      return normalizeCyclesVal(cycleMetadata);
    } catch { return []; }
  }); // cycles from API cycle_metadata normalized for table

  const [initialLoadComplete, setInitialLoadComplete] = useState(() => !!localStorage.getItem('api_cache:submission_tracking_raw'));

  // const isArchiving = false; // For debugging UI
  // const isUnarchiving = false; // For debugging UI
  const isArchiving = useMemo(() => {
    const inActive = remoteRows.some(r => ["PENDING", "INPROGRESS"].includes(String(r.archiveStatus || "").toUpperCase()));
    const inArchived = archivedItemsRaw.some(r => ["PENDING", "INPROGRESS"].includes(String(r.archive_status || "").toUpperCase()));
    return inActive || inArchived;
  }, [remoteRows, archivedItemsRaw]);

  const isUnarchiving = useMemo(() => {
    const inActive = remoteRows.some(r => ["PENDING", "INPROGRESS"].includes(String(r.unarchiveStatus || "").toUpperCase()));
    const inArchived = archivedItemsRaw.some(r => ["PENDING", "INPROGRESS"].includes(String(r.unarchive_status || "").toUpperCase()));
    return inActive || inArchived;
  }, [remoteRows, archivedItemsRaw]);

  const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
  const LS_CACHE_KEY = 'api_cache:submission_tracking_raw';
  const [isFetchingFresh, setIsFetchingFresh] = useState(false);

  // Merge remote cycles: Preserve existing override dates if already present; add new cycles if they exist remotely.
  const mergeRemoteCycles = useCallback((cycleMetadata) => {
    AppLogger.log('[CycleManagement] mergeRemoteCycles called with:', cycleMetadata?.length || 0, 'cycles');
    if (!Array.isArray(cycleMetadata)) {
      AppLogger.log('[CycleManagement] cycleMetadata is not an array');
      return;
    }

    // Helper to convert ISO timestamp to YYYY-MM-DD
    const toYYYYMMDD = (isoString) => {
      if (!isoString) return null;
      try {
        const date = new Date(isoString);
        if (isNaN(date.getTime())) return null;
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
      } catch {
        return null;
      }
    };

    // Normalize remote shape. Support either array of cycles or array nested under raw.cycles already handled before call.
    const normRows = cycleMetadata.map((r, i) => {
      const name = r.cycle_name || r.name || "";
      const startRaw = r.cycle_start_time || r.start_date || r.start || null;
      const dueRaw = r.cycle_end_time || r.end_date || r.due_date || r.due || null;

      // Convert ISO timestamps to YYYY-MM-DD format
      const start = toYYYYMMDD(startRaw);
      const due = toYYYYMMDD(dueRaw);

      const createdBy = r.created_by || r.createdBy || "";
      const cycleId = r.cycle_id || r.gcm_id || r.id || null; // Prefer gcm_id

      const totalModels = Number(r.total_models) || 0;
      const submittedModels = Number(r.submitted_models) || 0;

      return { id: i + 1, cycleId, uid: r.uid, name, createdBy, start, due, _totalModels: totalModels, _submittedModels: submittedModels, backendStatus: r.status };
    }).filter(r => r.name);

    // Store remote rows for table display (per requirement: show fetched data in right side table)
    AppLogger.log('[CycleManagement] Setting remoteRows:', normRows.length, 'rows');
    setRemoteRows(normRows);
    // Also upsert into cycleStore so local edit / status logic still works.
    for (const r of normRows) {
      if (r.start || r.due) cycleStore.upsert(r.name, { start: r.start || undefined, due: r.due || undefined });
    }
  }, []);

  // Helper function to refetch data (used after CRUD operations)
  const refetchCycleData = useCallback(async () => {
    try {
      AppLogger.log('[CycleManagement] Refetching data after operation...');
      const token = await getAccessToken();
      const attrs = await getUserAttributes();
      const email = attrs?.email;

      if (token && email) {
        // Fetch and cache fresh data
        await Promise.all([
          fetchAndCacheSubmissionTracking(token, email),
          fetchAndCacheArchivedCycles(token)
        ]);
        AppLogger.log('[CycleManagement] Refetch complete');

        // Reload from cache
        const rawFull = localStorage.getItem(LS_CACHE_KEY);
        if (rawFull) {
          const obj = safeDecompressAndParse(rawFull);
          if (obj) {
            const rawData = obj?.data || {};
            const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
            const cycleMetadata = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];
            const submissionMeta = Array.isArray(payload?.submissions)
              ? payload.submissions
              : (Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : []);
            setSubmissionMetadata(prev => JSON.stringify(prev) === JSON.stringify(submissionMeta) ? prev : submissionMeta);
            mergeRemoteCycles(cycleMetadata);
          }
        }

        // Reload archived cycles state
        try {
          const rawArchived = localStorage.getItem('api_cache:archived_cycles');
          if (rawArchived) {
            const objArc = safeDecompressAndParse(rawArchived);
            const arrArc = Array.isArray(objArc?.data?.items) ? objArc.data.items : (Array.isArray(objArc?.data) ? objArc.data : (Array.isArray(objArc) ? objArc : []));
            setArchivedItemsRaw(prev => JSON.stringify(prev) === JSON.stringify(arrArc) ? prev : arrArc);
            setArchivedCycles(prev => {
              const prevArray = Array.from(prev).sort();
              const nextArray = Array.from(arrArc.map(c => c.cycle_name || c.name).filter(Boolean)).sort();
              return JSON.stringify(prevArray) === JSON.stringify(nextArray) ? prev : new Set(arrArc.map(c => c.cycle_name || c.name).filter(Boolean));
            });
          }
        } catch { }
      }
    } catch (e) {
      AppLogger.error('[CycleManagement] Failed to refetch data:', e);
    }
  }, [mergeRemoteCycles]);

  useEffect(() => {
    const interval = setInterval(async () => {
      // Polling now happens every 10 seconds ALWAYS to keep data fresh
      await refetchCycleData();
    }, 10000);
    return () => clearInterval(interval);
  }, [refetchCycleData]);



  // Subscribe to local cycleStore changes
  useEffect(() => cycleStore.subscribe(() => setRows(buildLocalRows())), []);



  // Smart cache loading: fetch only on page refresh or stale cache
  useEffect(() => {
    let cancelled = false;
    const LS_CACHE_KEY = 'api_cache:submission_tracking_raw';
    const rawFull = localStorage.getItem(LS_CACHE_KEY);

    // INSTANT FALLBACK: If cache doesn't exist at all, fetch immediately
    if (!rawFull) {
      AppLogger.warn('[CycleManagement] No cache found - triggering instant fallback');
      setLoadingRemote(true);
      setIsFetchingFresh(true);

      (async () => {
        try {
          const token = await getAccessToken();
          const attrs = await getUserAttributes();
          const email = attrs?.email;
          if (token && email && !cancelled) {
            const [data] = await Promise.all([
              fetchAndCacheSubmissionTracking(token, email),
              fetchAndCacheArchivedCycles(token)
            ]);
            
            if (!cancelled) {
              // Reload both states from cache
              const rawFull = localStorage.getItem(LS_CACHE_KEY);
              if (rawFull) {
                const obj = safeDecompressAndParse(rawFull);
                if (obj) {
                  const rawData = obj?.data || {};
                  const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
                  const cycleMetadata = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];
                  const submissionMeta = Array.isArray(payload?.submissions)
                    ? payload.submissions
                    : (Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : []);
                  setSubmissionMetadata(submissionMeta);
                  mergeRemoteCycles(cycleMetadata);
                }
              }

              const rawArchived = localStorage.getItem('api_cache:archived_cycles');
              if (rawArchived) {
                const objArc = safeDecompressAndParse(rawArchived);
                const arrArc = Array.isArray(objArc?.data?.items) ? objArc.data.items : (Array.isArray(objArc?.data) ? objArc.data : (Array.isArray(objArc) ? objArc : []));
                setArchivedItemsRaw(arrArc);
                setArchivedCycles(new Set(arrArc.map(c => c.cycle_name || c.name).filter(Boolean)));
              }

              setInitialLoadComplete(true);
            }
          }
        } catch (err) {
          AppLogger.error('[CycleManagement] Instant fallback failed:', err);
          if (!cancelled) setRemoteError('Failed to load cycles.');
        } finally {
          if (!cancelled) {
            setLoadingRemote(false);
            setIsFetchingFresh(false);
          }
        }
      })();

      return () => { cancelled = true; };
    }

    // Staleness check
    let needsFetch = true;
    let cacheAge = 0;
    if (rawFull) {
      try {
        const obj = safeDecompressAndParse(rawFull);
        if (obj) {
          const ts = Number(obj.timestamp || 0);
          cacheAge = Date.now() - ts;
          if (cacheAge < CACHE_TTL_MS) {
            needsFetch = false; // Valid cache, no need to fetch
          }
        }
      } catch { }
    }

    if (!needsFetch) {
      // Just merge into cycleStore (side effect) safely
      try {
        const obj = safeDecompressAndParse(rawFull);
        if (obj) {
          const rawData = obj?.data || {};
          const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
          const cycleMetadata = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];
          const submissionMeta = Array.isArray(payload?.submissions)
            ? payload.submissions
            : (Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : []);

          setSubmissionMetadata(submissionMeta);
          mergeRemoteCycles(cycleMetadata);
        }

        // Mark as complete and clear loading states
        setInitialLoadComplete(true);
        setLoadingRemote(false);
        setIsFetchingFresh(false);
      } catch { }
      return;
    }

    // Must fetch fresh data (but don't show loading overlay if we have cache to display)
    // Only show loading if we have absolutely no data
    if (!initialLoadComplete && !rawFull) setLoadingRemote(true);
    setIsFetchingFresh(true);

    const doFetch = async () => {
      try {
        const token = await getAccessToken();
        const attrs = await getUserAttributes();
        const email = attrs?.email;
        if (!token || !email) {
          if (!cancelled) {
            setLoadingRemote(false);
            setIsFetchingFresh(false);
          }
          return;
        }

        // Fetch & Cache via service
        await Promise.all([
          fetchAndCacheSubmissionTracking(token, email),
          fetchAndCacheArchivedCycles(token)
        ]);

        if (!cancelled) {
          // Reload both states from cache
          const rawFull = localStorage.getItem(LS_CACHE_KEY);
          if (rawFull) {
            const obj = safeDecompressAndParse(rawFull);
            if (obj) {
              const rawData = obj?.data || {};
              const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
              const cycleMetadata = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];
              const submissionMeta = Array.isArray(payload?.submissions)
                ? payload.submissions
                : (Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : []);
              setSubmissionMetadata(submissionMeta);
              mergeRemoteCycles(cycleMetadata);
            }
          }

          const rawArchived = localStorage.getItem('api_cache:archived_cycles');
          if (rawArchived) {
            const objArc = safeDecompressAndParse(rawArchived);
            const arrArc = Array.isArray(objArc?.data?.items) ? objArc.data.items : (Array.isArray(objArc?.data) ? objArc.data : (Array.isArray(objArc) ? objArc : []));
            setArchivedItemsRaw(arrArc);
            setArchivedCycles(new Set(arrArc.map(c => c.cycle_name || c.name).filter(Boolean)));
          }

          setInitialLoadComplete(true);
        }
      } catch (err) {
        AppLogger.error("Failed to fetch submission tracking", err);
        if (!cancelled) setRemoteError("Failed to load cycles.");
      } finally {
        if (!cancelled) {
          setLoadingRemote(false);
          setIsFetchingFresh(false);
        }
      }
    };

    doFetch();
    return () => { cancelled = true; };
  }, [initialLoadComplete, CACHE_TTL_MS, mergeRemoteCycles]);


  useEffect(() => {
    const handleBeforeUnload = () => {
      cycleStore.clearAllOverrides();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);


  // (Filters removed per request) — no search query state

  const scenariosForSelectedCycle = useMemo(() => {
    if (!targetActualsCycle) return [];
    const sameCycle = submissionMetadata.filter(r => pickCycle(r) === targetActualsCycle);
    const set = new Set(sameCycle.map(r => pickScenario(r)));
    return Array.from(set).filter(Boolean).sort();
  }, [submissionMetadata, targetActualsCycle]);


  // Left form state
  // Derived cycle naming: year input + template dropdown
  const [yearInput, setYearInput] = useState(""); // raw user entry ("25" or "2025")
  const [templateKey, setTemplateKey] = useState(""); // one of defined templates
  const [name, setName] = useState(""); // derived full cycle name
  const [start, setStart] = useState("");
  const [due, setDue] = useState("");
  const [editId, setEditId] = useState(null);
  const [originalName, setOriginalName] = useState("");

  const [confirmName, setConfirmName] = useState("");

  // Popup visibility states
  const [popupMode, setPopupMode] = useState(null); // 'year' | 'cycle' | 'type' | null
  const cycleInputRef = useRef(null);
  const nameInputRef = useRef(null);
  const [customNameLocal, setCustomNameLocal] = useState("");
  const [popupLeaving, setPopupLeaving] = useState(false);
  const [cycleType, setCycleType] = useState(""); // 'pre-selected' | 'selected'

  const openPopup = useCallback((mode) => {
    setPopupLeaving(false);
    setPopupMode(mode);
  }, []);

  const closePopup = useCallback(() => {
    setPopupLeaving(true);
    // Allow exit animation to play before unmounting
    setTimeout(() => {
      setPopupMode(null);
      setPopupLeaving(false);
    }, 200);
  }, []);

  // Smooth scene-to-scene transition within the popup (year <-> cycle <-> custom)
  const switchPopup = useCallback((mode) => {
    setPopupLeaving(true);
    setTimeout(() => {
      setPopupMode(mode);
      setPopupLeaving(false);
    }, 200);
  }, []);

  // Close popups on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (cycleInputRef.current && !cycleInputRef.current.contains(event.target)) {
        if (popupMode) closePopup();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [popupMode, closePopup]);

  // modal state
  const [confirmType, setConfirmType] = useState(null); // "add" | "update" | "delete" | null
  const [deleteId, setDeleteId] = useState(null);

  useEffect(() => {
    if (start && due && new Date(due) <= new Date(start)) {
      setDue(start);
    }
  }, [start, due]);

  const [errs, setErrs] = useState({ name: false, start: false, due: false, range: false });
  const [warnMsg, setWarnMsg] = useState("");
  const [warnTitle, setWarnTitle] = useState("Missing Required Fields");
  const [warnSeverity, setWarnSeverity] = useState('validation');

  // Friendly API error mapping
  const getFriendlyError = useCallback((e) => {
    const status = e?.status || e?.response?.status;
    const code = String(e?.code || '').toLowerCase();
    const rawMsg = String(e?.message || '').trim();
    // Duplicate checks from server
    if (status === 409 || /exist/.test(code) || /already exists/i.test(rawMsg)) {
      return { title: 'A cycle with this name already exists.', message: 'A cycle with this name already exists.', duplicate: true, severity: 'error' };
    }
    if (status === 401 || status === 403 || rawMsg.toLowerCase().includes('not authorized')) {
      return { title: 'Not Authorized', message: 'You are not authorized to perform this action.', severity: 'error' };
    }
    if (status === 400) {
      return { title: 'Invalid Request', message: rawMsg || 'Some inputs are invalid. Please review the form and try again.', severity: 'error' };
    }
    if (status === 429) {
      return { title: 'Too Many Requests', message: 'Please wait a moment and try again.', severity: 'warning' };
    }
    if (!status && /failed to fetch/i.test(rawMsg)) {
      return { title: 'Network Error', message: 'Failed to reach API.', severity: 'error' };
    }
    if (rawMsg) return { title: 'Error', message: rawMsg, severity: 'error' };
    return { title: 'Error', message: 'Something went wrong. Please try again later.', severity: 'error' };
  }, []);

  // sorting
  // Default sort by Start Date descending
  const [sort, setSort] = useState({ key: "start", dir: "desc" });
  const SORT_KEYS = { cycle: "name", by: "createdBy", start: "start", due: "due", status: "status", submitted: "submitted" };
  const handleSort = (k, d) => setSort({ key: k, dir: d });

  // ============================================================================
  // DATA SOURCE SELECTION
  // ============================================================================
  // Toggle this flag to switch between API data and static/local data
  const USE_API_DATA = true; // API-only; no static fallback

  // Choose data source based on flag
  const effectiveRows = USE_API_DATA ? remoteRows : rows;
  // ============================================================================

  const data = useMemo(() => {
    AppLogger.log('[CycleManagement] data memo - effectiveRows:', effectiveRows?.length || 0);
    // Derive start/due for table using same template logic as left form;
    // custom cycles keep stored dates.
    const parseCycleTemplate = (name) => {
      if (!name) return null;
      const m = /^(FY|CY)(\d{2})\s+(Plan|Jan LE|Jul LE|Oct LE|AF1|AF2)$/i.exec(name.trim());
      if (!m) return null;
      const era = m[1].toUpperCase();
      const yy = parseInt(m[2], 10);
      const keyMap = {
        'PLAN': 'plan', 'JAN LE': 'janLE', 'AF1': 'af1', 'JUL LE': 'julLE', 'AF2': 'af2', 'OCT LE': 'octLE'
      };
      const tpl = keyMap[m[3].toUpperCase()] || null;
      if (!tpl) return null;
      const fullY = (era === 'FY' ? 2000 + yy : 2000 + yy); // templates use full year; CY/FY share same base in compute
      return { tplKey: tpl, fullYear: fullY };
    };

    // Local copy of template date computation to avoid TDZ on module-level const
    const toIsoYMDLocal = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const computeTemplateDatesLocal = (tplKey, y) => {
      switch (tplKey) {
        case 'plan': return { start: toIsoYMDLocal(y, 2, 1), due: toIsoYMDLocal(y, 4, 30) };
        case 'af1': return { start: toIsoYMDLocal(y, 2, 1), due: toIsoYMDLocal(y, 4, 30) };
        case 'julLE': return { start: toIsoYMDLocal(y, 5, 1), due: toIsoYMDLocal(y, 7, 31) };
        case 'octLE': return { start: toIsoYMDLocal(y, 8, 1), due: toIsoYMDLocal(y, 10, 31) };
        case 'af2': return { start: toIsoYMDLocal(y, 8, 1), due: toIsoYMDLocal(y, 10, 31) };
        case 'janLE': return { start: toIsoYMDLocal(y, 11, 1), due: toIsoYMDLocal(y + 1, 1, 31) };
        default: return { start: '', due: '' };
      }
    };

    let arr = effectiveRows.map(r => {
      // Use API dates as primary source; only fall back to template dates if API dates are missing
      let resolvedStart = r.start || null;
      let resolvedDue = r.due || null;

      // Only use template dates as fallback if API didn't provide dates
      if (!resolvedStart || !resolvedDue) {
        const parsed = parseCycleTemplate(r.name);
        if (parsed) {
          const { start: s, due: d } = computeTemplateDatesLocal(parsed.tplKey, parsed.fullYear);
          // Only use template dates if API dates are missing
          resolvedStart = resolvedStart || s;
          resolvedDue = resolvedDue || d;
        }
      }

      const withDerived = { ...r, _start: resolvedStart, _due: resolvedDue };
      return { ...withDerived, _status: computeCycleStatus(withDerived, statsIdx, archivedCycles) };
    });

    // Filter out only fully Archived cycles
    // These cycles are moved to the Archived Cycles page
    arr = arr.filter(r => r._status !== "Archived");

    if (sort.key && sort.dir) {
      const field = SORT_KEYS[sort.key];
      arr = [...arr].sort((a, b) => {
        if (field === "submitted") {
          const aNum = Number(a._submittedModels || 0);
          const aDen = Number(a._totalModels || 0);
          const bNum = Number(b._submittedModels || 0);
          const bDen = Number(b._totalModels || 0);
          const ar = aDen ? aNum / aDen : -1;
          const br = bDen ? bNum / bDen : -1;
          if (ar !== br) return ar < br ? (sort.dir === "asc" ? -1 : 1) : (sort.dir === "asc" ? 1 : -1);
          if (aDen !== bDen) return aDen < bDen ? (sort.dir === "asc" ? -1 : 1) : (sort.dir === "asc" ? 1 : -1);
          const an = a.name.toLowerCase(), bn = b.name.toLowerCase();
          return an < bn ? (sort.dir === "asc" ? -1 : 1) : an > bn ? (sort.dir === "asc" ? 1 : -1) : 0;
        }
        const va = String(field === "status" ? a._status : a[field] ?? "").toLowerCase();
        const vb = String(field === "status" ? b._status : b[field] ?? "").toLowerCase();
        return va < vb ? (sort.dir === "asc" ? -1 : 1) : va > vb ? (sort.dir === "asc" ? 1 : -1) : 0;
      });
    } else {
      arr = [...arr].sort((a, b) => a.id - b.id);
    }
    return arr;
  }, [effectiveRows, sort, statsIdx, archivedCycles]);

  // Lookup for cycle sorting in filters (based on full row set for stability)
  const cycleSortInfo = useMemo(() => {
    const map = new Map();
    if (Array.isArray(effectiveRows)) {
      effectiveRows.forEach(r => {
        if (r.name) {
          map.set(r.name, {
            start: r.start,
            due: r.due,
            uid: r.id
          });
        }
      });
    }
    return map;
  }, [effectiveRows]);

  const cycleFilterParams = useMemo(() => ({
    comparator: (a, b) => {
      const infoA = cycleSortInfo.get(a);
      const infoB = cycleSortInfo.get(b);
      if (!infoA && !infoB) return String(a).localeCompare(String(b));
      if (!infoA) return 1;
      if (!infoB) return -1;

      // 1. Start Date Descending
      const startA = infoA.start ? new Date(infoA.start).getTime() : 0;
      const startB = infoB.start ? new Date(infoB.start).getTime() : 0;
      if (startB !== startA) return startB - startA;

      // 2. Due Date Descending
      const dueA = infoA.due ? new Date(infoA.due).getTime() : 0;
      const dueB = infoB.due ? new Date(infoB.due).getTime() : 0;
      if (dueB !== dueA) return dueB - dueA;

      // 3. UID Descending
      const uidA = Number(infoA.uid) || 0;
      const uidB = Number(infoB.uid) || 0;
      return uidB - uidA;
    }
  }), [cycleSortInfo]);

  // columns
  const columns = useMemo(() => ([
    { key: "cycle", header: "Cycle Name", sortable: true, field: "name", render: r => r.name, filterParams: cycleFilterParams },
    { key: "by", header: "Created By", sortable: true, field: "createdBy", render: r => r.createdBy },
    { key: "start", header: "Start Date", sortable: true, field: "_start", render: r => fmtDate(r._start) },
    { key: "due", header: "Due Date", sortable: true, field: "_due", render: r => fmtDate(r._due) },
    {
      key: "status",
      header: "Status",
      sortable: true,
      className: "ut-left",
      field: "_status",
      render: (r) => (
        <span className={`ut-txt ut-txt-${statusTone(r._status)}`}>
          {r._status}
        </span>
      )
    },
    {
      key: "submitted",
      header: "Submissions",
      sortable: true,
      filterValue: (r) => String(r.name || '').toLowerCase().includes('actuals') ? '-' : `${r._submittedModels || 0}/${r._totalModels || 0}`,
      render: (r) => String(r.name || '').toLowerCase().includes('actuals') ? '-' : `${r._submittedModels || 0}/${r._totalModels || 0}`,
    },
  ]), [cycleFilterParams]);

  /* ---------- actions ---------- */
  const resetForm = () => {
    setEditId(null);
    setOriginalName("");
    setYearInput("");
    setTemplateKey("");
    setCycleType("");
    setName(""); setStart(""); setDue("");
    setErrs({ name: false, start: false, due: false, range: false });
    setPopupMode(null);
  };

  // Normalize to 2-digit year used in cycle names
  const shortYear = useMemo(() => {
    const v = (yearInput || "").replace(/\D/g, "");
    if (!v) return "";
    if (v.length === 4) return v.slice(2);
    if (v.length === 2) return v;
    if (v.length === 3) return v.slice(1); // handle 3-digit typo
    return v.slice(-2);
  }, [yearInput]);

  const fullYear = useMemo(() => {
    const v = (yearInput || "").replace(/\D/g, "");
    if (!v) return "";
    if (v.length === 4) return parseInt(v, 10);
    if (v.length === 2) return 2000 + parseInt(v, 10);
    return 2000 + parseInt(v.slice(-2), 10);
  }, [yearInput]);

  // Desired order: Plan, AF1, July LE, Oct LE, AF2, Jan LE
  const CYCLE_TEMPLATES = useMemo(() => ([
    { key: "plan", label: (y) => `FY${y} Plan`, group: "FY" },
    { key: "af1", label: (y) => `CY${y} AF1`, group: "CY" },
    { key: "julLE", label: (y) => `FY${y} Jul LE`, group: "FY" },
    { key: "octLE", label: (y) => `FY${y} Oct LE`, group: "FY" },
    { key: "af2", label: (y) => `CY${y} AF2`, group: "CY" },
    { key: "janLE", label: (y) => `FY${y} Jan LE`, group: "FY" },
  ]), []);

  // Compute default start/due for a template + year
  const toIsoYMD = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const computeTemplateDates = useCallback((tplKey, y) => {
    if (!tplKey || !y) return { start: "", due: "" };
    switch (tplKey) {
      case "plan": return { start: toIsoYMD(y, 2, 1), due: toIsoYMD(y, 4, 30) };
      case "af1": return { start: toIsoYMD(y, 2, 1), due: toIsoYMD(y, 4, 30) };
      case "julLE": return { start: toIsoYMD(y, 5, 1), due: toIsoYMD(y, 7, 31) };
      case "octLE": return { start: toIsoYMD(y, 8, 1), due: toIsoYMD(y, 10, 31) };
      case "af2": return { start: toIsoYMD(y, 8, 1), due: toIsoYMD(y, 10, 31) };
      case "janLE": return { start: toIsoYMD(y, 11, 1), due: toIsoYMD(y + 1, 1, 31) };
      default: return { start: "", due: "" };
    }
  }, []);

  // Cycle name is free text; selecting a template populates it,
  // and selecting Custom uses the provided custom name.

  const validate = () => {
    const flags = {
      name: !name.trim(),
      start: !start,
      due: !due,
      range: !!start && !!due && new Date(start) > new Date(due),
    };
    setErrs(flags);
    return !Object.values(flags).some(Boolean);
  };

  const onConfirm = () => {
    // Build missing fields list for warning modal
    const missing = [];
    if (!name.trim()) missing.push("Cycle Name");
    if (!start) missing.push("Start Date");
    if (!due) missing.push("Due Date");

    if (!validate()) {
      if (missing.length) {
        setWarnTitle("Missing Required Fields");
        setWarnMsg(`Please fill: ${missing.join(", ")}.`);
        setWarnSeverity('validation');
      }
      return;
    }
    // Duplicate name check (case-insensitive, trimmed)
    const newName = name.trim();
    const exists = effectiveRows.some(r => String(r.name || "").trim().toLowerCase() === newName.toLowerCase());
    const isUpdate = editId != null;
    const nameChanged = isUpdate ? (String(originalName || "").trim().toLowerCase() !== newName.toLowerCase()) : true;
    if (exists && (!isUpdate || nameChanged)) {
      setWarnTitle("Validation Error");
      setWarnMsg("Cycle name already exists. Please choose a different name.");
      setWarnSeverity('error');
      return;
    }
    setConfirmType(isUpdate ? "update" : "add");
    setConfirmName(name.trim());
  };

  const onEdit = useCallback((id) => {
    const r = effectiveRows.find(x => x.id === id);
    if (!r) return;
    setEditId(id);
    setOriginalName(r.name);
    setName(r.name || "");
    // Parse existing cycle name pattern
    const m = /^(FY|CY)(\d{2})\s+(Plan|Jan LE|Jul LE|Oct LE|AF1|AF2)$/i.exec(r.name || "");
    if (m) {
      const yr = m[2];
      setYearInput(yr);
      const suffix = m[3].toLowerCase();
      const keyMap = {
        plan: "plan",
        "jan le": "janLE",
        af1: "af1",
        "jul le": "julLE",
        af2: "af2",
        "oct le": "octLE",
      };
      setTemplateKey(keyMap[suffix] || "");
    } else {
      // Free text
      setYearInput("");
      setTemplateKey("");
    }
    setStart(r.start || ""); setDue(r.due || "");
    setErrs({ name: false, start: false, due: false, range: false });
  }, [effectiveRows]);

  const onDelete = useCallback((id) => {
    const r = effectiveRows.find(x => x.id === id);
    setDeleteId(id);
    setConfirmName(r?.name || "");
    setConfirmType("delete");
  }, [effectiveRows]);

  const onArchive = useCallback((id) => {
    const r = effectiveRows.find(x => x.id === id);
    if (!r) return;

    if (String(r.name || "").toLowerCase().includes("actuals")) {
      setTargetActualsCycle(r.name);
      setShowScenarioArchiveModal(true);
    } else {
      setConfirmType("archive");
      setConfirmName(r.name);
      setDeleteId(id); // reuse deleteId to track target cycle
    }
  }, [effectiveRows]);

  const onUnarchive = useCallback((id) => {
    const r = effectiveRows.find(x => x.id === id);
    if (!r) return;
    setConfirmType("unarchive");
    setConfirmName(r.name);
    setDeleteId(id); // reuse deleteId to track target cycle
  }, [effectiveRows]);

  const closeModal = () => { setConfirmType(null); setDeleteId(null); setConfirmName(""); };

  const doModalYes = async () => {
    if (confirmType === "delete") {
      const r = effectiveRows.find(x => x.id === deleteId);
      if (r) cycleStore.reset(r.name);
      resetForm();
      closeModal();
      return;
    }

    if (confirmType === "add") {
      try {
        // Show loading overlay for create operation
        setLoadingRemote(true);
        setOverlayMsg("Creating Cycle");
        setRemoteError("");

        // Get access token
        const token = await getAccessToken();
        if (!token) throw new Error("No access token available");

        // Build payload for API
        const payload = {
          cycle_name: name.trim(),
          start_date: start,
          end_date: due,
        };

        // Call the create API
        await createCycle(token, payload);

        // Update local store
        cycleStore.upsert(name.trim(), { start, due });

        // Refetch cycles to get the latest data
        await refetchCycleData();

        resetForm();
        closeModal();
        setLoadingRemote(false);
        setOverlayMsg("");
      } catch (e) {
        AppLogger.error("Failed to create cycle:", e);
        setRemoteError(e?.message || "Failed to create cycle");
        setLoadingRemote(false);
        setOverlayMsg("");
        closeModal();

        const f = getFriendlyError(e);
        if (f) {
          setWarnTitle(f.title);
          setWarnMsg(f.message);
          setWarnSeverity(f.severity || 'error');
        }
      }
      return;
    }

    if (confirmType === "update") {
      try {
        // Find the cycle being edited to get its cycleId
        const r = effectiveRows.find(x => x.id === editId);
        if (!r || !r.cycleId) {
          AppLogger.error('Cycle not found in effectiveRows:', { editId, effectiveRows });
          throw new Error("Cycle ID not found. Cannot update cycle.");
        }

        // Show loading overlay for update operation
        setLoadingRemote(true);
        setOverlayMsg("Updating Cycle Details");
        setRemoteError("");

        // Get access token
        const token = await getAccessToken();
        if (!token) throw new Error("No access token available");

        // Build payload for API
        const payload = {
          cycle_name: name.trim(),
          start_date: start,
          end_date: due,
        };

        // Call the update API
        await updateCycle(token, r.cycleId, payload);

        // Update local store
        if (originalName && originalName !== name.trim()) {
          cycleStore.rename(originalName, name.trim());
        }
        cycleStore.upsert(name.trim(), { start, due });

        // Refetch cycles to get the latest data
        await refetchCycleData();

        resetForm();
        closeModal();
        setLoadingRemote(false);
        setOverlayMsg("");
      } catch (e) {
        AppLogger.error("Failed to update cycle:", e);
        setRemoteError(e?.message || "Failed to update cycle");
        setLoadingRemote(false);
        setOverlayMsg("");
        closeModal();

        const f = getFriendlyError(e);
        if (f) {
          setWarnTitle(f.title);
          setWarnMsg(f.message);
          setWarnSeverity(f.severity || 'error');
        }
      }
    }

    if (confirmType === "archive") {
      const r = effectiveRows.find(x => x.id === deleteId);
      if (r) {
        if (!r.cycleId) {
          AppLogger.error('Cycle not found in effectiveRows:', { deleteId, effectiveRows });
          setWarnTitle("Error");
          setWarnMsg("Cycle ID not found. Cannot archive cycle.");
          setWarnSeverity('error');
          closeModal();
          return;
        }
        try {
          setLoadingRemote(true);
          setOverlayMsg("Archiving Cycle");

          const token = await getAccessToken();
          if (!token) throw new Error("No access token available");

          const payload = {
            cycle_id: r.cycleId,
            start_date: r.start,
            end_date: r.due,
          };

          await archiveCycle(token, r.cycleId, payload);

          setArchivedCycles(prev => new Set([...prev, r.name]));
          notify(`Cycle archived: ${r.name}`, "success");
          await refetchCycleData();
        } catch (e) {
          AppLogger.error("Failed to archive cycle:", e);
          setRemoteError(e?.message || "Failed to archive cycle");

          const f = getFriendlyError(e);
          if (f) {
            setWarnTitle(f.title);
            setWarnMsg(f.message);
            setWarnSeverity(f.severity || 'error');
          }
        } finally {
          setLoadingRemote(false);
          setOverlayMsg("");
          closeModal();
        }
      } else {
        closeModal();
      }
    }

    if (confirmType === "unarchive") {
      const r = effectiveRows.find(x => x.id === deleteId);
      if (r) {
        if (!r.cycleId) {
          AppLogger.error('Cycle not found in effectiveRows:', { deleteId, effectiveRows });
          setWarnTitle("Error");
          setWarnMsg("Cycle ID not found. Cannot unarchive cycle.");
          setWarnSeverity('error');
          closeModal();
          return;
        }
        try {
          setLoadingRemote(true);
          setOverlayMsg("Unarchiving Cycle");

          const token = await getAccessToken();
          if (!token) throw new Error("No access token available");

          const payload = {
            cycle_id: r.cycleId,
            start_date: r.start,
            end_date: r.due,
          };

          await unarchiveCycle(token, r.cycleId, payload);

          setArchivedCycles(prev => {
            const next = new Set(prev);
            next.delete(r.name);
            return next;
          });
          notify(`Unarchiving started for: ${r.name}`, "info");
          await refetchCycleData();
        } catch (e) {
          AppLogger.error("Failed to unarchive cycle:", e);
          setRemoteError(e?.message || "Failed to unarchive cycle");

          const f = getFriendlyError(e);
          if (f) {
            setWarnTitle(f.title);
            setWarnMsg(f.message);
            setWarnSeverity(f.severity || 'error');
          }
        } finally {
          setLoadingRemote(false);
          setOverlayMsg("");
          closeModal();
        }
      } else {
        closeModal();
      }
    }
  };

  const isOverlayOpen = !!confirmType || !!warnMsg;

  // Generate Year Options (Current Year - 1 to + 10)
  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    const opts = [];
    for (let i = -1; i < 11; i++) {
      opts.push(current + i);
    }
    return opts;
  }, []);

  const tableActions = useCallback((r) => (
    <>
      <button className="ut-icon" title="Edit" onClick={() => onEdit(r.id)} disabled={!isCurrentUserAdmin}><Pencil size={18} /></button>
      {r._status === "Archived" ? (
        <button
          className="ut-icon"
          title="Unarchive"
          onClick={() => onUnarchive(r.id)}
          disabled={!isCurrentUserAdmin || isArchiving || isUnarchiving}
        >
          <RefreshCcw size={18} />
        </button>
      ) : (
        <button
          className="ut-icon"
          title="Archive"
          onClick={() => onArchive(r.id)}
          disabled={!isCurrentUserAdmin || r._status !== "Completed" || String(r.name || "").toLowerCase().includes("actuals") || isArchiving || isUnarchiving}
        >
          <Archive size={18} />
        </button>
      )}
    </>
  ), [onEdit, onArchive, onUnarchive, isCurrentUserAdmin, archivedCycles, isArchiving, isUnarchiving]);

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <LoggedInParent active="forecast">
        {!loadingRemote && (
          <div className="um-shell" aria-busy={loadingRemote} aria-hidden={loadingRemote}>
            {/* LEFT PANEL */}
            <aside className={`um-left ${isOverlayOpen ? "um-blur" : ""} ${!isCurrentUserAdmin ? "um-left--disabled" : ""}`}>
              <div className="um-left__hdr um-left__hdr--center">
                <CalendarPlus className="um-left__glyph" size={20} aria-label="Create New Cycle" />
                <span className="um-left__title">{editId ? "Edit Cycle" : "Create New Cycle"}</span>
              </div>

              <div className="um-form-stack um-form-stack--pad">

                {/* Cycle Name (free text) with picker icon to set dates */}
                <div className="um-field um-field-group" ref={cycleInputRef}>
                  <div className="um-input-group">
                    <input
                      type="text"
                      className={`um-input ${errs.name ? 'is-invalid' : ''}`}
                      placeholder="Cycle Name"
                      title="Cycle Name"
                      value={name}
                      onClick={() => {
                        if (!popupMode && isCurrentUserAdmin) {
                          openPopup('year');
                          try { setTimeout(() => nameInputRef.current && nameInputRef.current.blur(), 0); } catch { }
                        }
                      }}
                      readOnly
                      disabled={!isCurrentUserAdmin}
                      aria-haspopup="listbox"
                      aria-expanded={popupMode ? true : false}
                      ref={nameInputRef}
                    />
                    <div
                      className={`um-input-action ${!isCurrentUserAdmin ? 'disabled' : ''}`}
                      aria-label="Pick cycle to set dates"
                      title="Pick cycle to set dates"
                      onClick={(e) => {
                        if (!isCurrentUserAdmin) return;
                        e.stopPropagation();
                        if (popupMode) {
                          closePopup();
                        } else {
                          openPopup('year');
                        }
                      }}
                      style={!isCurrentUserAdmin ? { pointerEvents: 'none', opacity: 0.5 } : {}}
                    >
                      <VscSettings size={20} />
                    </div>
                  </div>

                  {/* POPUP: YEAR SELECTION */}
                  {popupMode === 'year' && (
                    <div className="um-popup-anchor">
                      <div className={`um-popup-grid um-popup-sheet ${popupLeaving ? 'is-leaving' : ''}`}>
                        {yearOptions.map(y => (
                          <div
                            key={y}
                            className={`um-popup-card ${yearInput === String(y) ? 'is-selected' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setYearInput(String(y));
                              switchPopup('cycle'); // animated advance to next step
                            }}
                          >
                            {y}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* POPUP: CYCLE SELECTION */}
                  {popupMode === 'cycle' && (
                    <div className="um-popup-anchor">
                      <div className={`um-popup-grid is-wide um-popup-sheet ${popupLeaving ? 'is-leaving' : ''}`}>
                        {/* Header-style nav cards (match Scene 3) */}
                        <div className="um-popup-header um-grid-span">
                          <div
                            className="um-popup-card um-popup-card--nav um-popup-card--muted"
                            onClick={(e) => { e.stopPropagation(); switchPopup('year'); }}
                          >
                            <ChevronLeft size={14} className="um-icon--mr4" /> Back
                          </div>
                          <div
                            className="um-popup-card um-popup-card--nav um-popup-card--muted"
                            onClick={(e) => { e.stopPropagation(); switchPopup('year'); }}
                            title="Change year"
                          >
                            Year {yearInput}
                          </div>
                        </div>

                        {CYCLE_TEMPLATES.map((t) => {
                          const { start: s, due: d } = computeTemplateDates(t.key, fullYear);
                          return (
                            <div
                              key={t.key}
                              className={`um-popup-card ${templateKey === t.key ? 'is-selected' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setTemplateKey(t.key);
                                // Populate date fields and reflect selection in Cycle Name
                                if (s && d) { setStart(s); setDue(d); }
                                setName(t.label(shortYear));
                                // Advance to Step 3: cycle type selection
                                switchPopup('type');
                              }}
                            >
                              {t.label(shortYear)}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* POPUP: STEP 3 — CYCLE TYPE SELECTION (Pre {name} / {name}) */}
                  {popupMode === 'type' && (() => {
                    const preLabel = `Pre ${name}`;
                    const normalLabel = name;
                    return (
                      <div className="um-popup-anchor">
                        <div className={`um-popup-grid is-wide um-popup-sheet ${popupLeaving ? 'is-leaving' : ''}`}>
                          {/* Breadcrumb nav */}
                          <div className="um-popup-header um-grid-span">
                            <div
                              className="um-popup-card um-popup-card--nav um-popup-card--muted"
                              onClick={(e) => { e.stopPropagation(); switchPopup('cycle'); }}
                            >
                              <ChevronLeft size={14} className="um-icon--mr4" /> Back
                            </div>
                            <div
                              className="um-popup-card um-popup-card--nav um-popup-card--muted"
                              onClick={(e) => { e.stopPropagation(); switchPopup('year'); }}
                              title="Change year"
                            >
                              Year {yearInput}
                            </div>
                          </div>

                          {/* Two option cards: Pre {name} and {name} */}
                          <div
                            className={`um-popup-card um-popup-type-card ${cycleType === 'pre-selected' ? 'is-selected' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setCycleType('pre-selected');
                              setName(preLabel);
                              closePopup();
                            }}
                          >
                            <span className="um-popup-type-label">{preLabel}</span>
                          </div>

                          <div
                            className={`um-popup-card um-popup-type-card ${cycleType === 'selected' ? 'is-selected' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setCycleType('selected');
                              setName(normalLabel);
                              closePopup();
                            }}
                          >
                            <span className="um-popup-type-label">{normalLabel}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Field 2: Start Date */}
                <div className="um-field um-date">
                  <DatePicker
                    value={start ? dayjs(start) : null}
                    onChange={(val) => setStart(toIso(val))}
                    format="MM/DD/YYYY"
                    disabled={!isCurrentUserAdmin}
                    slots={{ openPickerIcon: (props) => <CalendarIcon size={20} {...props} /> }}
                    slotProps={{
                      textField: {
                        size: "small",
                        variant: "standard",
                        placeholder: "Cycle Start Date",
                        inputProps: { title: "Cycle Start Date" },
                        error: errs.start,
                        InputProps: { disableUnderline: true, className: "um-input" },
                        className: "um-input"
                      }
                    }}
                  />
                </div>

                {/* Field 3: Due Date */}
                <div className="um-field um-date">
                  <DatePicker
                    value={due ? dayjs(due) : null}
                    onChange={(val) => setDue(toIso(val))}
                    minDate={start ? dayjs(start) : undefined}
                    format="MM/DD/YYYY"
                    disabled={!isCurrentUserAdmin}
                    slots={{ openPickerIcon: (props) => <CalendarIcon size={20} {...props} /> }}
                    slotProps={{
                      textField: {
                        size: "small",
                        variant: "standard",
                        placeholder: "Cycle Due Date",
                        inputProps: { title: "Cycle Due Date" },
                        error: errs.due || errs.range,
                        helperText: errs.range ? "Must be on/after start" : undefined,
                        InputProps: { disableUnderline: true, className: "um-input" },
                        className: "um-input"
                      }
                    }}
                  />
                </div>

                <div className="um-cta-row">
                  <button className="um-confirm" type="button" onClick={onConfirm} disabled={!isCurrentUserAdmin}>
                    {editId ? "Update" : "Confirm"}
                  </button>
                  {editId && <button className="um-cancel" type="button" onClick={resetForm} disabled={!isCurrentUserAdmin}>Cancel</button>}
                </div>

              </div>
            </aside>

            <div className="um-divider" aria-hidden="true" />

            {/* RIGHT SIDE */}
            <section className={`um-right ${editId ? "is-dimmed" : ""} ${isOverlayOpen ? "um-blur" : ""}`}>
              <div className="um-toolbar">
                <div className="um-toolbar__flex-start">
                  <SegTabs />
                </div>
                <div className="um-toolbar__flex-end">
                  {(isArchiving || isUnarchiving) && (
                    <span className="um-status-msg">
                      {isArchiving
                        ? "Archiving in progress, please wait for it to complete to archive another cycle"
                        : "Unarchiving in progress, please wait for it to complete to archive another cycle"
                      }
                    </span>
                  )}
                </div>
              </div>

              <div className="um-table-wrap">

                <UserTable
                  columns={columns}
                  data={data}
                  sortBy={sort.key}
                  sortDir={sort.dir}
                  onSort={handleSort}
                  actions={tableActions}
                />
              </div>
            </section>
          </div>
        )}

        {!loadingRemote && (
          <>
            <ConfirmModal type={confirmType} name={confirmName} onYes={doModalYes} onNo={closeModal} />
            <WarningModal message={warnMsg} title={warnTitle} severity={warnSeverity} onClose={() => { setWarnMsg(""); setWarnTitle("Missing Required Fields"); setWarnSeverity('validation'); }} />
            {showScenarioArchiveModal && (
              <div className="um-modal">
                <div className="um-modal__backdrop" onClick={() => setShowScenarioArchiveModal(false)} />
                <div className="um-modal__dialog um-modal__dialog--large" role="dialog" aria-modal="true" aria-labelledby="scenario-modal-title">
                  <div id="scenario-modal-title" className="um-modal__title">Archive Scenarios - {targetActualsCycle}</div>
                  <div className="um-modal__body um-modal__body--scenario">
                    <p className="um-modal__desc">
                      Select the scenarios you want to archive from this actuals cycle.
                    </p>
                    <div className="um-scenario-list">
                      {scenariosForSelectedCycle.length === 0 ? (
                        <div className="um-empty-state">No scenarios found for this cycle.</div>
                      ) : (
                        scenariosForSelectedCycle.map(sc => {
                          const isArchived = archivedScenarios.has(`${targetActualsCycle}||${sc}`);
                          // On Cycle Management page, only show/allow archiving scenarios that are NOT archived
                          if (isArchived) return null;

                          return (
                            <div key={sc} className="um-scenario-item">
                              <span className="um-scenario-name">{sc}</span>
                              <button
                                className="ut-icon"
                                title="Archive"
                                onClick={() => {
                                  const key = `${targetActualsCycle}||${sc}`;
                                  setArchivedScenarios(prev => {
                                    const next = new Set(prev);
                                    next.add(key);
                                    return next;
                                  });
                                  notify(`Scenario archived: ${sc}`, "success");
                                }}
                              >
                                <Archive size={18} />
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                  <div className="um-modal__actions um-modal__actions--spaced">
                    <button className="um-btn um-btn--primary" onClick={() => setShowScenarioArchiveModal(false)}>Close</button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
        {/* Full-page loading overlay with honest status text */}
        {loadingRemote && createPortal(<LoadingOverlay message={overlayMsg || "Loading cycle..."} />, document.body)}
      </LoggedInParent>
    </LocalizationProvider>
  );
}
