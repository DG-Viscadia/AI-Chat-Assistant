// src/pages/KnowledgeHubDetailed.jsx
import React, { useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { Filter as FilterIcon, Maximize2, Minimize2, Info as InfoIcon } from "lucide-react";
import { LuMaximize, LuMinimize } from "react-icons/lu";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useLocation } from "react-router-dom";
import LoggedInParent from "../../components/LoggedInParent";
import LoadingOverlay from "../../components/LoadingOverlay";
import "../../styles/UserManagement.css";
import "../../styles/KnowledgeHub.css"; // reuse LHS styles/behaviors
import "../../styles/KnowledgeHubDetailed.css";

import { KH_ACTIONS } from "./KnowledgeHubShell";
import {
  ViewToggle,
  StatusMultiSelect,
  CycleMultiSelect,
  SingleSelect,
  cleanCycleName,
  fmtMDY,
  statusTone,
  cleanForecastId,
  getUserIdFromCache,
  getAuthContext,
  getSortedCycleNames
} from "./KnowledgeHubShared";
import {
  fetchAndCacheSubmissionTracking,
  fetchAndCacheForecasterNotes,
  fetchAndCacheUsers,
  fetchAndCacheUserAccess,
  getCachedData,
  CACHE_KEYS
} from "../../services/homeCacheService";
import { getAccessToken, getUserAttributes } from "../../api/auth";
import { fetchAndProcessKHData } from "../../api/apiService";
import { saveKHData, getKHData } from '../../utils/khDataStorage';
import { processForecastData } from "../../utils/forecastProcessor";
import AppCompression from '../../lib/AppCompression';
import AppLogger from '../../lib/AppLogger';
import { isNotesOnlyIndication } from '../../config/knowledgeHubConfig';

// --- utils ---
// Utilities moved to KnowledgeHubShared.jsx

// Default notes copy (match Knowledge Hub Timeline backside text)
const DEFAULT_NOTES = "-";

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

// (Removed unused cycle-level dummy notes)

// --- Dummy comparison data for the summary table (matches reference look) ---
// Structure: { [Category]: { [MetricID]: { sel: string, cmp: string } } }
const DUMMY_SUMMARY = {
  "Epidemiology": {
    "Incident Patient": { sel: "-", cmp: "-" },
    "Testing Rate": { sel: "-", cmp: "-" },
    "Positivity Rate": { sel: "-", cmp: "-" },
    "Treatment Rate": { sel: "-", cmp: "-" },
  },
  "Share Assumptions": {
    "Launch Date": { sel: "-", cmp: "-" },
    "Naïve Share": { sel: "-", cmp: "-" },
    "Total Share": { sel: "-", cmp: "-" },
  },
  "Patient Conversion": {
    "New Patient Starts": { sel: "-", cmp: "-" },
    "Active Patients": { sel: "-", cmp: "-" },
  },
  "Demand Conversion": {
    "Compliance Rate": { sel: "-", cmp: "-" },
    "Access Calibration": { sel: "-", cmp: "-" },
    "PAP%": { sel: "-", cmp: "-" },
  },
  "Revenue Conversion": {
    "WAC Price": { sel: "-", cmp: "-" },
    "GTN%": { sel: "-", cmp: "-" },
    "Demand Vials": { sel: "-", cmp: "-" },
  },
};

// Category-level notes (shown in the table's notes column)
// Structure: { [Category]: { sel: string, cmp: string } }
const DUMMY_CATEGORY_NOTES = {
  "Epidemiology": {
    sel: "~3% annual growth driven by broader HER2+ testing adoption; positivity and treatment stable.",
    cmp: "Population stability (+1–2% YoY) with testing trends consistent with prior wave.",
  },
  "Share Assumptions": {
    sel: "Share profile reflects conservative guidance; later 1L entry for one segment.",
    cmp: "Uptake projected to ~42% by 2026; assumptions aligned to updated analog benchmarks.",
  },
  "Patient Conversion": {
    sel: "DOT ~6.5 months on better tolerability and adherence in early-line use.",
    cmp: "DOT ~5.8 months reflecting real-world adherence drop vs. trial.",
  },
  "Demand Conversion": {
    sel: "Compliance ~92%; PAP ~4% as access expands; access calibration aligned to FY payer mix.",
    cmp: "Comparator assumes ~85% compliance and slightly higher PAP burden.",
  },
  "Revenue Conversion": {
    sel: "WAC stable with limited incremental rebates; GTN unchanged vs. guidance.",
    cmp: "Slight net price erosion with increased PAP mix; lower GTN in comparator.",
  },
};


// --- Helper Functions ---
// Moved to KnowledgeHubShared.jsx


export default function KnowledgeHubDetailed() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  // Canonicalize path (strip trailing slash on non-root)
  useEffect(() => {
    try {
      const p = location.pathname;
      if (p.length > 1 && /\/+$/.test(p)) {
        const clean = p.replace(/\/+$/, '');
        if (clean !== p) navigate(clean + location.search + location.hash, { replace: true });
      }
    } catch { }
  }, [location, navigate]);
  // LHS collapse state is shared with Timeline via KH store
  const leftCollapsed = useSelector(s => s.kh.leftCollapsed);
  const leftWidth = useSelector(s => s.kh.detailedLeftWidth);
  const view = useSelector(s => s.kh.view);
  const timelineType = useSelector(s => s.kh.timelineType);
  const selectedYearGlobal = useSelector(s => s.kh.selectedYear);
  // API data state - load from submission tracking cache
  // API data state - load from submission tracking cache
  const [apiData, setApiData] = useState(null);
  const [loadingAPIData, setLoadingAPIData] = useState(false);
  const CACHE_KEY = 'api_cache:submission_tracking_raw';
  const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

  // Load data from cache on mount, or fetch from API if not available
  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      try {
        // First, try to load from cache
        const rawFull = localStorage.getItem(CACHE_KEY);

        if (rawFull) {
          AppLogger.log('[KH Detailed] Checking cache:', { rawFull });
          const obj = safeDecompressAndParse(rawFull);
          if (!obj) {
            AppLogger.warn('[KH Detailed] Cache exists but failed to decompress/parse');
          } else {
            const ts = Number(obj?.timestamp || 0);
            const fresh = ts && (Date.now() - ts) < CACHE_TTL_MS;
            const rawData = obj?.data || null;
            const payload = (rawData && typeof rawData === 'object' && 'value' in rawData)
              ? rawData.value
              : rawData;

            if (payload && (Array.isArray(payload.cycle_metadata) ||
              Array.isArray(payload.submission_metadata) ||
              Array.isArray(payload.submissions))) {
              setApiData(payload);
              AppLogger.log('[KH Detailed] Loaded API data from cache:', payload);
              return; // Cache exists and is valid, no need to fetch
            }
          }
        }

        // Cache doesn't exist or is invalid, fetch from API
        AppLogger.log('[KH Detailed] Cache not found or invalid, fetching from API...');
        setLoadingAPIData(true);

        const authCtx = await getAuthContext();

        if (authCtx && !cancelled) {
          const payload = await fetchAndCacheSubmissionTracking(authCtx.token, authCtx.email);

          if (!cancelled) {
            setApiData(payload);
            AppLogger.log('[KH Detailed] Fetched and cached API data:', payload);
            AppLogger.log('[KH Detailed] Submissions count:', payload?.submissions?.length);
            AppLogger.log('[KH Detailed] Cycle metadata count:', payload?.cycle_metadata?.length);
            AppLogger.log('[KH Detailed] Submission metadata count:', payload?.submission_metadata?.length);
            AppLogger.log('[KH Detailed] First submission sample:', payload?.submissions?.[0]);
          }
        }
      } catch (e) {
        if (!cancelled) {
          AppLogger.error('[KH Detailed] Failed to load data:', e);
        }
      } finally {
        if (!cancelled) {
          setLoadingAPIData(false);
        }
      }
    };

    loadData();

    return () => {
      cancelled = true;
    };
  }, []);

  // Get cycles from API data
  const allCycles = useMemo(() => {
    return getSortedCycleNames(apiData?.cycle_metadata);
  }, [apiData]);
  // Applied filters (rendered)
  const selectedCycles = useSelector(s => s.kh.selectedCycles);
  const assetSelected = useSelector(s => s.kh.assetSelected);
  const indSelected = useSelector(s => s.kh.indSelected);

  // Flag: true when the selected indication should only show overall notes (no detailed metrics)
  const isNotesOnly = isNotesOnlyIndication(indSelected);
  const statusSelected = useSelector(s => s.kh.statusSelected);

  // Draft filters (edited before Confirm)
  const cyclesDraft = useSelector(s => s.kh.cyclesDraft);
  const assetDraft = useSelector(s => s.kh.assetDraft);
  const indDraft = useSelector(s => s.kh.indDraft);

  // Field errors
  const [errs, setErrs] = useState({ cycle: false, asset: false, indication: false });

  // Store the filtered scenarios to be rendered as cards
  // Store the filtered scenarios to be rendered as cards
  const filteredScenarios = useSelector(s => s.kh.filteredScenarios);

  // Keep reactive options from API data
  const { assetOptions, indicationOptions } = useMemo(() => {
    // Use only submission tracking "submissions" data from local cache.
    const submissions = Array.isArray(apiData?.submissions) ? apiData.submissions : [];
    if (submissions.length === 0) {
      return { assetOptions: [], indicationOptions: [] };
    }

    const poolBase = submissions.filter(r =>
      cyclesDraft.includes(cleanCycleName(r.cycle || r.cycle_name))
    );

    // Get unique assets
    const assets = Array.from(new Set(
      poolBase.map(r => r.asset || r.asset_name)
    ))
      .filter(a => a)
      .sort();

    // Get indications for selected asset
    const poolForInd = assetDraft
      ? poolBase.filter(r => (r.asset || r.asset_name) === assetDraft)
      : poolBase;

    const inds = Array.from(new Set(
      poolForInd
        .map(r => r.sub_indication || r.subIndication)
        .filter(v => v)
    )).sort();

    return { assetOptions: assets, indicationOptions: inds };
  }, [apiData, cyclesDraft, assetDraft]);

  useEffect(() => {
    if (!apiData) return;
    if (assetOptions.length > 0 && !assetOptions.includes(assetDraft)) dispatch(KH_ACTIONS.setAssetDraft(""));
  }, [assetOptions, apiData, assetDraft]);

  useEffect(() => {
    if (!apiData) return;
    if (indicationOptions.length > 0 && !indicationOptions.includes(indDraft)) dispatch(KH_ACTIONS.setIndDraft(""));
  }, [indicationOptions, apiData, indDraft]);



  // Configuration for metrics that need LoT splitting and their collapse behavior
  const { byLoTMetrics, metricConfig } = useMemo(() => {
    const list = [
      'Incident Patient', 'Testing Rate', 'Positivity Rate', 'Treatment Rate', 'Eligible Treated Patients',
      'Naïve Share', 'Total Share', 'New Patient Starts',
      'DoT', 'Active Patients', 'Retention Ratio', 'Vials per Patient Month',
      'Compliance Rate', 'Access Calibration', 'PAP%',
      'Demand Vials', 'WAC Price', 'GTN%', 'Gross Revenue', 'Net Revenue'
    ];
    const exemptions = ['Incident Patient', 'Testing Rate', 'Positivity Rate', 'Treatment Rate', 'Eligible Treated Patients'];
    const config = {};
    list.forEach(id => {
      config[id] = { smartCollapse: !exemptions.includes(id) };
    });
    return { byLoTMetrics: list, metricConfig: config };
  }, []);

  useEffect(() => {
    if (allCycles.length === 0) return;
    if (selectedCycles.some(c => !allCycles.includes(c))) {
      dispatch(KH_ACTIONS.setSelectedCycles(selectedCycles.filter(c => allCycles.includes(c))));
    }
    if (cyclesDraft.some(c => !allCycles.includes(c))) {
      dispatch(KH_ACTIONS.setCyclesDraft(cyclesDraft.filter(c => allCycles.includes(c))));
    }
  }, [allCycles, selectedCycles, cyclesDraft]);


  const [isLoading, setIsLoading] = useState(false);

  // Year options (descending) – keep generous bounds to match revenue data range
  const yearOptions = useMemo(() => {
    const min = 2020, max = 2035;
    const arr = [];
    // Build ascending order (earliest to latest)
    for (let y = min; y <= max; y++) arr.push(y);
    return arr;
  }, []);

  // UI-only placeholders for Timeline Type and Year until user chooses
  const [uiTimelineLabel, setUiTimelineLabel] = useState(
    timelineType === "CY" ? "Calendar Year" : (timelineType === "FY" ? "Fiscal Year" : "")
  );
  const [uiYearValue, setUiYearValue] = useState(selectedYearGlobal ? String(selectedYearGlobal) : "");

  // moved below selection state declarations

  // Cross-fade between Timeline and Detailed routes
  const [khFxEnter, setKhFxEnter] = useState(true);
  const [khFxExit, setKhFxExit] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setKhFxEnter(false), 320);
    return () => clearTimeout(t);
  }, []);

  const handleConfirm = async () => {
    const nextErrs = {
      cycle: cyclesDraft.length === 0,
      asset: !assetDraft,
      indication: !indDraft,
    };
    setErrs(nextErrs);
    if (nextErrs.cycle || nextErrs.asset || nextErrs.indication) return;

    // Clear detailed data cache to ensure fresh data is fetched with new filters
    localStorage.removeItem('api_cache:khdetailed');
    AppLogger.log('[KH Detailed] 🗑️ Cleared cache on Confirm to fetch fresh data');
    AppLogger.log('[KH Detailed] Filters applied:', { cyclesDraft, assetDraft, indDraft });

    // Get all scenarios from submissions data - USE SAME PRIORITY AS SUBMISSION TRACKING
    const submissions = Array.isArray(apiData?.submissions)
      ? apiData.submissions
      : (Array.isArray(apiData?.submission_metadata) ? apiData.submission_metadata : []);

    const matchingSubmissions = submissions.filter(r => {
      const cycle = cleanCycleName(r.cycle || r.cycle_name || '');
      const asset = r.asset || r.asset_name || '';
      const indication = r.sub_indication || r.subIndication || '';

      const cycleMatch = cyclesDraft.includes(cycle);
      const assetMatch = asset === assetDraft;
      const indicationMatch = indication === indDraft;

      return cycleMatch && assetMatch && indicationMatch;
    });
    AppLogger.log('[KH Detailed] Total submissions:', submissions.length);
    AppLogger.log('[KH Detailed] Matching submissions:', matchingSubmissions.length);
    AppLogger.log('[KH Detailed] First matching submission:', matchingSubmissions[0]);

    // Show loading immediately
    setIsLoading(true);

    // GROUP BY SCENARIO NAME - Keep only the latest submission for each unique scenario
    const scenarioMap = new Map();
    matchingSubmissions.forEach((r) => {
      const scenario = r.scenario_name || r.scenario || '';
      const updated = r.updated_at || r.saved_at || r.forecast_last_updated || r.updated;

      if (!scenarioMap.has(scenario)) {
        scenarioMap.set(scenario, r);
      } else {
        const existing = scenarioMap.get(scenario);
        const existingDate = existing.updated_at || existing.saved_at || existing.forecast_last_updated || existing.updated;
        if (new Date(updated) > new Date(existingDate)) {
          scenarioMap.set(scenario, r);
        }
      }
    });

    const matchingScenarios = Array.from(scenarioMap.values()).map(r => ({
      id: r.id || `${r.cycle || r.cycle_name}|${r.asset || r.asset_name}|${r.sub_indication || r.subIndication}|${r.updated_at || r.saved_at || r.forecast_last_updated || r.updated}|${r.scenario_name || r.scenario}`,
      forecast_id: r.forecast_id || '',
      cycle: cleanCycleName(r.cycle || r.cycle_name || ''),
      asset: r.asset || r.asset_name || '',
      indication: r.sub_indication || r.subIndication || '',
      scenario: r.scenario_name || r.scenario || '',
      status: r.status || '',
      updated: r.updated_at || r.saved_at || r.forecast_last_updated || r.updated || '',
      owner: r.saved_by || r.owner || r.created_by || ''
    }));
    AppLogger.log('[KH Detailed] Unique scenarios after grouping:', matchingScenarios.length);
    AppLogger.log('[KH Detailed] Scenario list:', matchingScenarios);

    // Trigger API for notes and detailed data (blocking UI with overlay until done)
    const apiPromises = [];

    try {
      const ids = matchingScenarios.map(s => s.forecast_id ? String(s.forecast_id).replace(/^forecast_/, '') : '').filter(Boolean);
      AppLogger.log('[KH Detailed] Forecast IDs to fetch:', ids);
      if (ids.length > 0) {
        const authCtx = await getAuthContext();
        AppLogger.log('[KH Detailed] Auth context obtained:', !!authCtx);

        if (authCtx) {
          // Prepare name map for caching
          const nameMap = {};
          matchingScenarios.forEach(s => {
            if (s.forecast_id) {
              const cid = String(s.forecast_id).replace(/^forecast_/, '');
              nameMap[cid] = {
                scenario: s.scenario,
                cycle: s.cycle
              };
            }
          });
          AppLogger.log('[KH Detailed] Name map prepared:', nameMap);

          // 1. Fetch Forecaster Notes
          AppLogger.log('[KH Detailed] Fetching forecaster notes for IDs:', ids);
          apiPromises.push(
            fetchAndCacheForecasterNotes(authCtx.token, authCtx.userId, ids, nameMap)
              .then(notesGlobal => {
                AppLogger.log('[KH Detailed] Forecaster notes received:', notesGlobal);
                setForecasterNotes(notesGlobal);
              })
              .catch(err => { AppLogger.error('[KH Detailed] Failed to fetch notes:', err); })
          );


        }
      }
    } catch (e) {
      // Silently fail or log for debug
      // console.error("Error preparing API calls", e);
    }

    dispatch(KH_ACTIONS.setFilteredScenarios(matchingScenarios));

    dispatch(KH_ACTIONS.applyFilters());
    // Collapse the left pane after applying filters
    dispatch(KH_ACTIONS.setLeftCollapsed(true));

    // Wait for all API calls to complete before hiding the overlay
    Promise.all(apiPromises).finally(() => {
      setIsLoading(false);
      // Show helper card on confirm
      setShowMinTip(true);
      setTimeout(() => setShowMinTip(false), 1500);
    });
  };

  const filtered = useMemo(() => {
    if (filteredScenarios.length === 0) return [];

    let pool = filteredScenarios;

    if (statusSelected?.length && !statusSelected.includes("all")) {
      pool = pool.filter(r => statusSelected.includes(statusTone(r.status)));
    }

    // Already sorted by updated date descending in handleConfirm map, but re-sort to be safe
    return [...pool].sort((a, b) => {
      const dateA = new Date(a.updated || 0);
      const dateB = new Date(b.updated || 0);
      return dateB - dateA;
    });
  }, [filteredScenarios, statusSelected]);

  // Compute available status options based on filteredScenarios
  const availableStatusOptions = useMemo(() => {
    if (filteredScenarios.length === 0) {
      return [{ key: "all", label: "All" }];
    }

    // Get unique status tones from filtered scenarios
    const uniqueTones = new Set(
      filteredScenarios.map(s => statusTone(s.status))
    );

    const options = [{ key: "all", label: "All" }];

    if (uniqueTones.has("locked")) {
      options.push({ key: "locked", label: "Locked" });
    }
    if (uniqueTones.has("interimBI")) {
      options.push({ key: "interimBI", label: "Interim + BI" });
    }
    if (uniqueTones.has("interim")) {
      options.push({ key: "interim", label: "Interim" });
    }
    if (uniqueTones.has("other")) {
      options.push({ key: "other", label: "Other" });
    }

    return options;
  }, [filteredScenarios]);

  // If only one status type exists (excluding "all"), show it in placeholder
  const statusPlaceholder = useMemo(() => {
    const nonAllOptions = availableStatusOptions.filter(opt => opt.key !== "all");
    if (nonAllOptions.length === 1) {
      return nonAllOptions[0].label;
    }
    return null;
  }, [availableStatusOptions]);

  // Comparator selections (Persisted in Redux)
  const selScenarioId = useSelector(s => s.kh.selScenarioId);
  const cmpScenarioId = useSelector(s => s.kh.cmpScenarioId);
  // Comparator-specific filters (cycle -> scenarios in that cycle)
  const cmpCycle = useSelector(s => s.kh.cmpCycle);

  // Track previous state to avoid re-fetching on unselection
  const prevRef = useRef({ sel: null, cmp: null, year: null });

  // Trigger API refresh when Year or Selection changes (for selected cards only)
  useEffect(() => {
    // Update ref logic (always keep track of last processed state)
    const prev = prevRef.current;
    const curr = {
      sel: selScenarioId,
      cmp: cmpScenarioId,
      year: selectedYearGlobal
    };

    // Commit current to ref for next run
    prevRef.current = curr;

    // 1. Basic Guard: If everything is unselected or year is missing, stop.
    if ((!selScenarioId && !cmpScenarioId) || !selectedYearGlobal) return;

    // 2. Unselection Optimization:
    // If year matches AND the change was only deselecting a scenario (A->null), do NOT fetch.
    const yearSame = curr.year === prev.year;

    // Check if selections are "safe" (either same as before, or transitioning from Something->Null)
    const selSafe = (curr.sel === prev.sel) || (prev.sel && !curr.sel);
    const cmpSafe = (curr.cmp === prev.cmp) || (prev.cmp && !curr.cmp);

    if (yearSame && selSafe && cmpSafe) {
      // Logic: User just unselected a card. The remaining card (if any) is already loaded. No op.
      return;
    }

    // Explicit change detection for Year (ignoring initial mount/null)
    const yearChanged = prev.year !== null && curr.year !== prev.year;

    const triggerRefresh = async () => {
      // 1. Identify what we NEED to fetch
      const scenariosToFetch = [];
      const nameMap = {};

      const addScenario = (id) => {
        const s = filteredScenarios.find(r => r.id === id);
        if (s && s.forecast_id) {
          const fid = String(s.forecast_id).replace(/^forecast_/, '');
          scenariosToFetch.push(fid);
          nameMap[fid] = { scenario: s.scenario, cycle: s.cycle };
        }
      };

      if (selScenarioId) addScenario(selScenarioId);
      if (cmpScenarioId) addScenario(cmpScenarioId);

      if (scenariosToFetch.length === 0) {
        return; // Nothing selected, nothing to do
      }

      // Unique IDs only
      const allIds = [...new Set(scenariosToFetch)];

      // 2. Check Cache Status (before showing loading state)
      // Note: If Year changed, we MUST invalidate cache, so we treat everything as missing
      let missingIds = [];

      if (yearChanged) {
        // If year changed, clear cache and treat everything as missing
        localStorage.removeItem('api_cache:khdetailed');
        // console.log('[KH Detailed] 🗑️ Year changed: Cleared api_cache:khdetailed');
        missingIds = allIds;
      } else {
        missingIds = allIds.filter(id => {
          const info = nameMap[id];
          if (!info) return true;
          // Check cache for this specific scenario
          const cached = getKHData({ scenarioName: info.scenario });
          return !cached;
        });
      }

      if (missingIds.length === 0) {
        // Everything is already cached regarding these scenarios!
        // We can just update our lastCacheUpdate trigger and exit.
        // NO loading spinner needed.
        setLastCacheUpdate(Date.now());
        return;
      }

      // 3. If we are here, we MUST fetch data. Now we show loading state.
      setIsLoading(true);

      const authCtx = await getAuthContext();
      if (!authCtx) {
        setIsLoading(false);
        return;
      }

      // console.log(`[KH Detailed] ⚡ Optimization: Fetching ${missingIds.length} scenarios (skipped ${allIds.length - missingIds.length} cached)`);

      const khFilters = {
        cycle: "", // Mega cache mode doesn't strictly need this for retrieval but pipeline uses it
        asset: assetSelected || assetDraft,
        indication: indSelected || indDraft,
        year: selectedYearGlobal,
        yearType: timelineType || 'FY',
        byLoTMetrics,
        metricConfig
      };

      AppLogger.log('[KH Detailed] Calling fetchAndProcessKHData with:', { missingIds, khFilters, nameMap });

      // Wait for completion to hide overlay
      fetchAndProcessKHData(authCtx.token, authCtx.userId, missingIds, khFilters, nameMap)
        .then((result) => {
          AppLogger.log('[KH Detailed] fetchAndProcessKHData completed:', result);
          setLastCacheUpdate(Date.now());
        })
        .catch(err => { AppLogger.error('[KH Detailed] Auto-refresh failed:', err); })
        .finally(() => {
          setIsLoading(false);
        });
    };

    triggerRefresh();

  }, [selectedYearGlobal, selScenarioId, cmpScenarioId]);

  // Loading state for API calls when scenario is selected
  const [isLoadingScenario, setIsLoadingScenario] = useState(false);


  // When a card is selected for the first time, default Timeline Type to FY and Year to current year
  useEffect(() => {
    if (selScenarioId) {
      if (!uiTimelineLabel) {
        setUiTimelineLabel("Fiscal Year");
        dispatch(KH_ACTIONS.setTimelineType("FY"));
      }
      if (!uiYearValue) {
        const y = new Date().getFullYear();
        setUiYearValue(String(y));
        dispatch(KH_ACTIONS.setSelectedYear(y));
      }
    }
  }, [selScenarioId]);

  // Track window width to force re-render on resize (for grid calculation)
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1200);

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Ensure default Timeline/Year are set even before any selection so the title shows (FYyy)
  useEffect(() => {
    // Default to Fiscal Year if not set
    if (timelineType !== "FY" && timelineType !== "CY") {
      dispatch(KH_ACTIONS.setTimelineType("FY"));
    }
  }, [timelineType]);

  useEffect(() => {
    // Default to current year if store has no year
    if (!selectedYearGlobal || Number.isNaN(Number(selectedYearGlobal))) {
      const y = new Date().getFullYear();
      dispatch(KH_ACTIONS.setSelectedYear(y));
    }
  }, [selectedYearGlobal]);

  // Keep local UI placeholders in sync with store defaults so dropdowns reflect values
  useEffect(() => {
    if (!uiTimelineLabel && (timelineType === "FY" || timelineType === "CY")) {
      setUiTimelineLabel(timelineType === "CY" ? "Calendar Year" : "Fiscal Year");
    }
  }, [timelineType]);

  useEffect(() => {
    if (!uiYearValue && selectedYearGlobal) {
      setUiYearValue(String(selectedYearGlobal));
    }
  }, [selectedYearGlobal]);
  useEffect(() => {
    // When list changes, clear selections that no longer exist; don't auto-select
    if (filtered.length === 0) {
      dispatch(KH_ACTIONS.setSelScenarioId(null));
      dispatch(KH_ACTIONS.setCmpScenarioId(null));
      dispatch(KH_ACTIONS.setCmpCycle(""));
      return;
    }
    // Check validity of current selections against new filtered list
    const newSel = (selScenarioId && filtered.some(r => r.id === selScenarioId)) ? selScenarioId : null;
    if (newSel !== selScenarioId) dispatch(KH_ACTIONS.setSelScenarioId(newSel));

    const newCmp = (cmpScenarioId && filtered.some(r => r.id === cmpScenarioId)) ? cmpScenarioId : null;
    if (newCmp !== cmpScenarioId) dispatch(KH_ACTIONS.setCmpScenarioId(newCmp));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered]);

  // Keep comparator cycle aligned to the chosen comparator scenario
  useEffect(() => {
    const cmp = filtered.find(r => r.id === cmpScenarioId);
    if (cmp?.cycle) dispatch(KH_ACTIONS.setCmpCycle(cmp.cycle));
  }, [cmpScenarioId, filtered]);

  const selectedScenario = useMemo(() => filtered.find(r => r.id === selScenarioId) || null, [filtered, selScenarioId]);
  const comparatorScenario = useMemo(() => filtered.find(r => r.id === cmpScenarioId) || null, [filtered, cmpScenarioId]);

  // Knowledge Hub Data State (Fetched from localStorage)
  const [selData, setSelData] = useState(null);
  const [cmpData, setCmpData] = useState(null);
  const [lastCacheUpdate, setLastCacheUpdate] = useState(Date.now());

  // Fetch local data for selected scenario
  useEffect(() => {
    if (selectedScenario) {
      const forecastId = selectedScenario.forecast_id ? String(selectedScenario.forecast_id).replace(/^forecast_/, '') : null;
      const filters = {
        forecastId: forecastId
      };
      const cached = getKHData(filters);
      AppLogger.log(`[KH Detailed] Loading local data for selected scenario:`, selectedScenario.scenario);
      AppLogger.log(`[KH Detailed] Using forecastId:`, forecastId);
      AppLogger.log(`[KH Detailed] Cached data found:`, !!cached);
      if (cached) {
        AppLogger.log(`[KH Detailed] Cached data structure:`, cached);
        AppLogger.log(`[KH Detailed] Aggregated results:`, cached.aggregatedResults);
      }
      setSelData(cached);
    } else {
      setSelData(null);
    }
  }, [selectedScenario, lastCacheUpdate]);

  // Fetch local data for comparator scenario
  useEffect(() => {
    if (comparatorScenario) {
      const forecastId = comparatorScenario.forecast_id ? String(comparatorScenario.forecast_id).replace(/^forecast_/, '') : null;
      const filters = {
        forecastId: forecastId
      };
      const cached = getKHData(filters);
      AppLogger.log(`[KH Detailed] Loading local data for comparator scenario:`, comparatorScenario.scenario);
      AppLogger.log(`[KH Detailed] Using forecastId:`, forecastId);
      AppLogger.log(`[KH Detailed] Comparator cached data found:`, !!cached);
      if (cached) {
        AppLogger.log(`[KH Detailed] Comparator data structure:`, cached);
        AppLogger.log(`[KH Detailed] Comparator aggregated results:`, cached.aggregatedResults);
      }
      setCmpData(cached);
    } else {
      setCmpData(null);
    }
  }, [comparatorScenario, lastCacheUpdate]);

  // Forecaster Notes State
  const [forecasterNotes, setForecasterNotes] = useState({});

  const notesRefs = useRef(new Map());
  const [notesOverflow, setNotesOverflow] = useState({});
  const [expandedCardIds, setExpandedCardIds] = useState([]);

  useLayoutEffect(() => {
    const next = {};
    notesRefs.current.forEach((el, id) => {
      if (!el) return;
      next[id] = el.scrollHeight > el.clientHeight + 1;
    });
    setNotesOverflow(next);
  }, [filteredScenarios, forecasterNotes, leftCollapsed, leftWidth, expandedCardIds]);

  // Load forecaster notes and auto-fetch if missing or expired for persisted scenarios
  useEffect(() => {
    let active = true;
    const fetchNotes = async () => {
      // 1. Load from cache first
      let cached = null;
      try {
        cached = getCachedData(CACHE_KEYS.FORECASTER_NOTES);
        if (cached && active) setForecasterNotes(cached);
      } catch (e) { }

      // 2. Fetch fresh notes for active scenarios if not fully provided by cache
      if (!filteredScenarios || filteredScenarios.length === 0) return;
      const ids = filteredScenarios.map(s => s.forecast_id ? String(s.forecast_id).replace(/^forecast_/, '') : '').filter(Boolean);
      if (ids.length === 0) return;

      try {
        const authCtx = await getAuthContext();
        if (authCtx && active) {
          const nameMap = {};
          filteredScenarios.forEach(s => {
            if (s.forecast_id) {
              const cid = String(s.forecast_id).replace(/^forecast_/, '');
              nameMap[cid] = { scenario: s.scenario, cycle: s.cycle };
            }
          });

          fetchAndCacheForecasterNotes(authCtx.token, authCtx.userId, ids, nameMap)
            .then(notesGlobal => {
              if (active && notesGlobal) setForecasterNotes(notesGlobal);
            })
            .catch(() => { });
        }
      } catch (e) { }
    };

    fetchNotes();
    return () => { active = false; };
  }, [filteredScenarios]);

  /**
   * ON-THE-FLY AGGREGATION
   * Recalculates metrics in real-time based on timelineType (CY/FY) and selectedYearGlobal
   */
  const selAggregated = useMemo(() => {
    if (!selData?.transformedData || !selectedScenario) return null;
    return processForecastData(selData.transformedData, {
      asset: assetSelected || selectedScenario.asset,
      indication: indSelected || selectedScenario.indication,
      year: selectedYearGlobal,
      yearType: timelineType,
      byLoTMetrics,
      metricConfig
    });
  }, [selData, selectedScenario, assetSelected, indSelected, selectedYearGlobal, timelineType, byLoTMetrics, metricConfig]);

  const cmpAggregated = useMemo(() => {
    if (!cmpData?.transformedData || !comparatorScenario) return null;
    return processForecastData(cmpData.transformedData, {
      asset: assetSelected || comparatorScenario.asset,
      indication: indSelected || comparatorScenario.indication,
      year: selectedYearGlobal,
      yearType: timelineType,
      byLoTMetrics,
      metricConfig
    });
  }, [cmpData, comparatorScenario, assetSelected, indSelected, selectedYearGlobal, timelineType, byLoTMetrics, metricConfig]);

  // Extract unique Lines of Therapy (LoT) from active data for dynamic title display
  const activeLoTs = useMemo(() => {
    const lotSet = new Set();
    [selData?.transformedData, cmpData?.transformedData].forEach(arr => {
      if (Array.isArray(arr)) {
        arr.forEach(row => {
          if (row.lot && row.lot !== 'ALL') lotSet.add(row.lot);
        });
      }
    });
    // Sort logic to match natural LoT order (1L, 2L, 3L...)
    return Array.from(lotSet).sort((a, b) => {
      const getNum = s => parseInt(String(s)) || 999;
      return getNum(a) - getNum(b) || String(a).localeCompare(String(b));
    });
  }, [selData, cmpData]);

  const dynamicLoTLabel = activeLoTs.length > 0 ? ` (${activeLoTs.join(", ")})` : "";

  // Block notice when attempting a third selection
  const [blockedRowKey, setBlockedRowKey] = useState(null);
  const blockTimerRef = useRef(null);
  const lastBlockedRef = useRef(null);

  const showBlocked = (rowKey) => {
    // prevent duplicate set in same tick from overlapping handlers
    if (lastBlockedRef.current === rowKey) return;
    lastBlockedRef.current = rowKey;

    setBlockedRowKey(rowKey);
    if (blockTimerRef.current) clearTimeout(blockTimerRef.current);
    blockTimerRef.current = setTimeout(() => {
      setBlockedRowKey(null);
      lastBlockedRef.current = null;
    }, 1500);
  };

  useEffect(() => {
    return () => { if (blockTimerRef.current) clearTimeout(blockTimerRef.current); };
  }, []);


  // Update comparator scenario list when cycle changes; show ALL scenarios in that cycle
  // for the selected Asset + Indication combination, sorted by date desc and NOT filtered by status.
  const cmpScenarioItems = useMemo(() => {
    if (!cmpCycle || !apiData) return [];

    // USE SAME PRIORITY AS SUBMISSION TRACKING
    const submissions = Array.isArray(apiData?.submissions)
      ? apiData.submissions
      : (Array.isArray(apiData?.submission_metadata) ? apiData.submission_metadata : []);

    let list = submissions.filter(r =>
      (r.cycle || r.cycle_name) === cmpCycle
    );

    if (assetSelected) {
      list = list.filter(r => (r.asset || r.asset_name) === assetSelected);
    }
    if (indSelected) {
      list = list.filter(r => (r.sub_indication || r.subIndication) === indSelected);
    }

    // GROUP BY SCENARIO NAME for comparator items as well
    const scenarioMap = new Map();
    list.forEach((r) => {
      const scenario = r.scenario_name || r.scenario || '';
      const updated = r.updated_at || r.saved_at || r.forecast_last_updated || r.updated;

      if (!scenarioMap.has(scenario)) {
        scenarioMap.set(scenario, r);
      } else {
        const existing = scenarioMap.get(scenario);
        const existingDate = existing.updated_at || existing.saved_at || existing.forecast_last_updated || existing.updated;
        if (new Date(updated) > new Date(existingDate)) {
          scenarioMap.set(scenario, r);
        }
      }
    });

    const uniqueList = Array.from(scenarioMap.values()).map(r => ({
      id: r.id || `${r.cycle || r.cycle_name}|${r.asset || r.asset_name}|${r.sub_indication || r.subIndication}|${r.updated_at || r.saved_at || r.forecast_last_updated || r.updated}|${r.scenario_name || r.scenario}`,
      cycle: r.cycle || r.cycle_name || '',
      asset: r.asset || r.asset_name || '',
      indication: r.sub_indication || r.subIndication || '',
      scenario: r.scenario_name || r.scenario || '',
      status: r.status || '',
      updated: r.updated_at || r.saved_at || r.forecast_last_updated || r.updated || '',
      owner: r.saved_by || r.owner || r.created_by || ''
    }));

    // Sort by most recent first
    return uniqueList.sort((a, b) => {
      const dateA = new Date(a.updated || 0);
      const dateB = new Date(b.updated || 0);
      return dateB - dateA;
    });
  }, [apiData, cmpCycle, assetSelected, indSelected]);


  // Timeline controls removed

  // Collapsed rail label (mirrors KnowledgeHub style)
  const collapsedLabel = useMemo(() => (
    assetSelected && indSelected ? `${assetSelected} | ${indSelected}` : "Section Filters"
  ), [assetSelected, indSelected]);

  const firstCardRef = useRef(null);
  // Ref to measure current pixel width of the left cards column when initiating resize
  const cardsColRef = useRef(null);
  // Ref to the main grid container to compute available width during resize
  const gridRef = useRef(null);
  // Ref to the right comparator panel to detect vertical scroll presence
  const rightPanelRef = useRef(null);
  const [isGridFullscreen, setIsGridFullscreen] = useState(false);
  // Tip to nudge users to minimize for full view on first enter
  const [showMinTip, setShowMinTip] = useState(false);
  const [tipHeight, setTipHeight] = useState(null);

  // Ensure toggle reflects this route by default
  useEffect(() => { dispatch(KH_ACTIONS.setView("detailed")); }, []);

  // Collapse the left side by default on Detailed view (before first paint)
  useLayoutEffect(() => {
    dispatch(KH_ACTIONS.setLeftCollapsed(true));
  }, []);

  // Show helper tip briefly on landing, then fade away
  useEffect(() => {
    let timer;
    // Only show the minimize hint when the pane starts expanded
    if (!leftCollapsed) {
      setShowMinTip(true);
      timer = setTimeout(() => setShowMinTip(false), 1500);
    }
    return () => { if (timer) clearTimeout(timer); };
    // run only on mount to avoid re-showing repeatedly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Also show the helper card whenever the left pane is expanded
  useEffect(() => {
    if (!leftCollapsed) {
      const t = setTimeout(() => setShowMinTip(false), 1500);
      setShowMinTip(true);
      return () => clearTimeout(t);
    }
  }, [leftCollapsed]);

  // Keep the tip box height equal to the first card's height
  useEffect(() => {
    const measure = () => {
      const h = firstCardRef.current ? firstCardRef.current.getBoundingClientRect().height : null;
      if (h && h !== tipHeight) setTipHeight(h);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [filtered, firstCardRef, tipHeight]);

  // Keep leftWidth clamped on window resize so the right column never dips below its min width
  useEffect(() => {
    const clampLeftToBounds = () => {
      const root = document.documentElement;
      const css = getComputedStyle(root);
      const rightMin = parseInt(css.getPropertyValue('--khd-right-min-w') || '600', 10) || 600;
      const leftMin = parseInt(css.getPropertyValue('--khd-left-min-w') || '420', 10) || 420;
      const gridEl = gridRef.current;
      if (!gridEl) return;
      const gap = parseFloat(getComputedStyle(gridEl).columnGap || '16');
      const gridW = gridEl.clientWidth;
      const dividerW = 1;
      const maxLeft = Math.max(leftMin, gridW - rightMin - dividerW - 2 * gap);
      if (leftWidth > maxLeft) dispatch(KH_ACTIONS.setDetailedLeftWidth(maxLeft));
    };
    window.addEventListener('resize', clampLeftToBounds);
    clampLeftToBounds();
    return () => window.removeEventListener('resize', clampLeftToBounds);
  }, [leftWidth]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsGridFullscreen(document.fullscreenElement === gridRef.current);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const toggleGridFullscreen = () => {
    const gridEl = gridRef.current;
    if (!gridEl) return;
    if (!document.fullscreenElement) {
      gridEl.requestFullscreen?.().catch(() => { });
    } else {
      document.exitFullscreen?.();
    }
  };

  // Keyboard shortcut for fullscreen
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignore if user is typing in an input/textarea
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable) {
        return;
      }
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleGridFullscreen();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Toggle a 'has-scroll' class when the cards column actually has a vertical scrollbar.
  // This drives CSS that adds 12px right padding only when scroll is present (breathing room next to gutter).
  useEffect(() => {
    const el = cardsColRef.current;
    if (!el) return;

    const check = () => {
      if (!el) return;
      // Tolerance for rounding; presence means content taller than box.
      const hasScroll = el.scrollHeight > el.clientHeight + 1;
      el.classList.toggle("has-scroll", hasScroll);
    };

    // Retry a few times after triggers (layout may settle after filters render)
    const runSettledChecks = () => {
      check();
      let frame = 0;
      const rafLoop = () => {
        frame += 1;
        check();
        if (frame < 8) requestAnimationFrame(rafLoop); // ~ first 130ms
      };
      requestAnimationFrame(rafLoop);
      // Final micro-queue fallback after async overlay unmounts
      setTimeout(check, 160);
    };
    runSettledChecks();

    // Observe both the column and the inner list for content/size mutations
    const listEl = el.querySelector('.khd-list');
    let roCol, roList, moList;
    if (typeof ResizeObserver !== "undefined") {
      roCol = new ResizeObserver(runSettledChecks);
      roCol.observe(el);
      if (listEl) {
        roList = new ResizeObserver(runSettledChecks);
        roList.observe(listEl);
      }
    }
    if (typeof MutationObserver !== "undefined" && listEl) {
      moList = new MutationObserver(runSettledChecks);
      moList.observe(listEl, { childList: true, subtree: true });
    }

    // Re-check on window resize & scroll (cheap)
    window.addEventListener("resize", runSettledChecks);
    el.addEventListener("scroll", check, { passive: true });

    return () => {
      window.removeEventListener("resize", runSettledChecks);
      el.removeEventListener("scroll", check);
      if (roCol) roCol.disconnect();
      if (roList) roList.disconnect();
      if (moList) moList.disconnect();
    };
  }, [filtered, leftCollapsed, isLoading]);

  // Toggle a 'has-scroll' class when the right comparator panel has a vertical scrollbar.
  // This lets CSS reduce right padding so content doesn't hug the gutter.
  useEffect(() => {
    const el = rightPanelRef.current;
    if (!el) return;

    const check = () => {
      if (!el) return;
      const hasScroll = el.scrollHeight > el.clientHeight + 1;
      el.classList.toggle("has-scroll", hasScroll);
    };

    const runSettledChecks = () => {
      check();
      let frame = 0;
      const rafLoop = () => {
        frame += 1;
        check();
        if (frame < 8) requestAnimationFrame(rafLoop);
      };
      requestAnimationFrame(rafLoop);
      setTimeout(check, 160);
    };
    runSettledChecks();

    let ro;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(runSettledChecks);
      ro.observe(el);
    }
    window.addEventListener("resize", runSettledChecks);
    el.addEventListener("scroll", check, { passive: true });

    return () => {
      window.removeEventListener("resize", runSettledChecks);
      el.removeEventListener("scroll", check);
      if (ro) ro.disconnect();
    };
  }, [selectedScenario, comparatorScenario, selectedYearGlobal, timelineType, leftCollapsed]);

  return (
    <LoggedInParent active="knowledge">
      {/* <div className="watermark">Feature under development</div> */}
      <div className={`um-shell kh-page khd-page ${leftCollapsed ? "is-collapsed" : ""}`}>
        {isLoading && !isGridFullscreen && createPortal(<LoadingOverlay message="Loading scenario data" />, document.body)}
        <aside className="um-left kh-left">
          <div className="kh-rail-label" aria-hidden={!leftCollapsed}>{collapsedLabel}</div>
          <div className="um-left__hdr um-left__hdr--center">
            <FilterIcon className="um-left__glyph" aria-hidden="true" />
            <span className="um-left__title">Section Filters</span>
          </div>
          {/* Absolute top-right minimize/expand button (same as Timeline) */}
          <button
            type="button"
            className="kh-toggle"
            aria-label={leftCollapsed ? "Expand filters" : "Minimize to see the complete view"}
            onClick={() => { setShowMinTip(false); dispatch(KH_ACTIONS.setLeftCollapsed(!leftCollapsed)); }}
            title={leftCollapsed ? "Expand filters" : "Minimize to see the complete view"}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M4 7h16v2H4zM4 11h16v2H4zM4 15h16v2H4z" />
            </svg>
          </button>
          {!apiData ? (
            <div className="kh-loading-box">
              <div className="kh-loading-content">
                Loading cycle data...
              </div>
            </div>
          ) : (
            <>
              <CycleMultiSelect
                placeholder="Cycle"
                options={allCycles}
                values={cyclesDraft}
                onChange={(v) => { dispatch(KH_ACTIONS.setCyclesDraft(v)); if (errs.cycle && v.length) setErrs(e => ({ ...e, cycle: false })); }}
                isInvalid={errs.cycle}
              />
              <SingleSelect
                placeholder="Asset"
                options={assetOptions}
                value={assetDraft}
                onChange={(v) => { dispatch(KH_ACTIONS.setAssetDraft(v)); if (errs.asset && v) setErrs(e => ({ ...e, asset: false })); }}
                isInvalid={errs.asset}
              />
              <SingleSelect
                placeholder="Indication"
                options={indicationOptions}
                value={indDraft}
                onChange={(v) => { dispatch(KH_ACTIONS.setIndDraft(v)); if (errs.indication && v) setErrs(e => ({ ...e, indication: false })); }}
                isInvalid={errs.indication}
              />
              <div className="um-cta-row">
                <button className="um-confirm" type="button" onClick={handleConfirm}>Confirm</button>
              </div>
            </>
          )}
        </aside>

        {/* When the left pane is expanded (overlay mode), place a transparent backdrop over the rest of the page.
            Clicking anywhere on the backdrop collapses the left pane. */}
        {!leftCollapsed && (
          <button
            type="button"
            className="khd-backdrop"
            aria-label="Collapse filters"
            onClick={() => { setShowMinTip(false); dispatch(KH_ACTIONS.setLeftCollapsed(true)); }}
          />
        )}

        <div className="um-divider" aria-hidden="true" />

        <section className={`um-right khd-right ${khFxEnter ? "kh-fx-enter" : ""} ${khFxExit ? "kh-fx-exit" : ""}`}>
          <div className="khd-toolbar">
            <div className="khd-toolbar__left" style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "nowrap", justifyContent: "space-between", width: "100%" }}>
              <ViewToggle
                value={view}
                onChange={(mode) => {
                  if ((mode === "detailed" && view !== "detailed") || (mode === "timeline" && view !== "timeline")) {
                    setKhFxExit(true);
                  }
                  dispatch(KH_ACTIONS.setView(mode));
                  setTimeout(() => navigate(mode === "detailed" ? "/knowledge-hub/detailed" : "/knowledge-hub"), 220);
                }}
              />
              <div className="khd-inline" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div className="khd-field__label">Status</div>
                <StatusMultiSelect
                  headWidth="132px"
                  values={statusSelected}
                  onChange={(v) => dispatch(KH_ACTIONS.setStatusSelected(v))}
                  options={availableStatusOptions}
                  placeholder={statusPlaceholder}
                />
              </div>
            </div>

            <div className="khd-toolbar__right" style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "nowrap", marginLeft: "auto" }}>
              {/* Selected Asset & Indication context - New refined UI */}
              {(() => {
                const ctxAsset = assetSelected || (filteredScenarios[0]?.asset ?? "");
                const ctxInd = indSelected || (filteredScenarios[0]?.indication ?? "");
                if (!ctxAsset || !ctxInd) return null;
                return (
                  <>
                    <div className="kh-context-badge">
                      <div className="kh-context-item">
                        <div className="kh-context-item__content">
                          <span className="kh-context-item__label">Asset:</span>
                          <span className="kh-context-item__value" title={ctxAsset}>{ctxAsset}</span>
                        </div>
                      </div>
                      <div className="kh-context-divider" />
                      <div className="kh-context-item">
                        <div className="kh-context-item__content">
                          <span className="kh-context-item__label">Indication:</span>
                          <span className="kh-context-item__value" title={ctxInd}>{ctxInd}</span>
                        </div>
                      </div>
                    </div>
                    <div className="kh-toolbar-divider" aria-hidden="true" />
                  </>
                );
              })()}

              <div className="khd-tl-title">Timeline</div>
              <div className="khd-tl-type">
                <SingleSelect
                  placeholder="Timeline Type"
                  options={["Fiscal Year", "Calendar Year"]}
                  value={uiTimelineLabel}
                  onChange={(label) => { setUiTimelineLabel(label); dispatch(KH_ACTIONS.setTimelineType(label === "Calendar Year" ? "CY" : "FY")); }}
                />
              </div>
              <div className="khd-tl-year">
                <SingleSelect
                  placeholder="Select Year"
                  options={yearOptions.map(String)}
                  value={uiYearValue}
                  onChange={(v) => {
                    setUiYearValue(v);
                    const y = parseInt(v, 10);
                    if (!Number.isNaN(y)) dispatch(KH_ACTIONS.setSelectedYear(y));
                  }}
                />
              </div>
              <div className="kh-legend" aria-label="Scenario legend">
                <div className="kh-legend__item">
                  <span className="kh-legend__dot" style={{ backgroundColor: "var(--badge-blue-bg)", border: "none" }} aria-hidden="true" />
                  <span className="kh-legend__lbl">Selected Scenario</span>
                </div>
                <div className="kh-legend__item">
                  <span className="kh-legend__dot" style={{ backgroundColor: "var(--badge-green-bg)", border: "none" }} aria-hidden="true" />
                  <span className="kh-legend__lbl">Comparator Scenario</span>
                </div>
              </div>
              <button
                type="button"
                className="khd-fullscreen-btn"
                aria-label={isGridFullscreen ? "Exit full screen" : "Full screen"}
                title={isGridFullscreen ? "Exit full screen" : "Full screen"}
                onClick={toggleGridFullscreen}
              >
                {isGridFullscreen ? <LuMinimize size={16} aria-hidden="true" /> : <LuMaximize size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {!apiData && (
            <div className="kh-empty">Loading cycle data...</div>
          )}

          {apiData && selectedCycles.length === 0 && (
            <div className="kh-empty">Select one or more cycles to view scenarios.</div>
          )}

          {apiData && selectedCycles.length > 0 && filtered.length === 0 && (
            <div className="kh-empty">No scenarios found for the selected filters.</div>
          )}

          {selectedCycles.length > 0 && (
            <div
              className={`khd-grid ${isGridFullscreen ? "is-fullscreen" : ""}`}
              ref={gridRef}
              style={(() => {
                // On smaller screens, let CSS media/container queries control layout (no inline grid columns)
                // Use the state-based windowWidth to ensure this updates on resize
                const isNarrow = windowWidth <= 928;
                if (isNarrow) return undefined;
                return {
                  gridTemplateColumns: leftWidth > 0
                    ? `${leftWidth}px 1px minmax(var(--khd-right-min-w, 600px), 1fr)`
                    : 'minmax(var(--khd-left-min-w, 420px), 2fr) 1px minmax(var(--khd-right-min-w, 600px), 4fr)'
                };
              })()}
            >
              {isGridFullscreen && (
                <button
                  type="button"
                  className="khd-fullscreen-exit"
                  aria-label="Exit full screen"
                  title="Exit full screen"
                  onClick={toggleGridFullscreen}
                >
                  <LuMinimize size={16} aria-hidden="true" />
                </button>
              )}
              {isLoading && isGridFullscreen && (
                <LoadingOverlay message="Loading scenario data" />
              )}
              <div className="khd-cards-col" ref={cardsColRef}>
                <div className="khd-list">
                  {filtered.map((r, idx) => {
                    // Make each rendered row unique even if ids collide in the seed
                    const rowKey = `${r.id}||${r.cycle}||${r.asset}||${r.subIndication || ""}`;
                    const isSel = selScenarioId === r.id;
                    const isCmp = cmpScenarioId === r.id;

                    const handleCardClick = async () => {
                      const id = r.id;
                      if (isSel) { dispatch(KH_ACTIONS.setSelScenarioId(null)); return; }
                      if (isCmp) { dispatch(KH_ACTIONS.setCmpScenarioId(null)); return; }

                      // Select as Primary
                      if (!selScenarioId) {
                        dispatch(KH_ACTIONS.setSelScenarioId(id));
                        return;
                      }

                      // Select as Comparator
                      if (!cmpScenarioId && selScenarioId !== id) {
                        dispatch(KH_ACTIONS.setCmpScenarioId(id));
                        return;
                      }

                      // Third pick attempted – show tip only on this row
                      if (selScenarioId !== id && cmpScenarioId !== id) { showBlocked(rowKey); return; }
                    };



                    const handleDotClick = async (e) => {
                      e.stopPropagation();
                      const id = r.id;
                      if (isSel) { dispatch(KH_ACTIONS.setSelScenarioId(null)); return; }
                      if (isCmp) { dispatch(KH_ACTIONS.setCmpScenarioId(null)); return; }

                      if (!selScenarioId) {
                        dispatch(KH_ACTIONS.setSelScenarioId(id));
                        return;
                      }

                      if (!cmpScenarioId && selScenarioId !== id) {
                        dispatch(KH_ACTIONS.setCmpScenarioId(id));
                        return;
                      }

                      // Third pick attempted from the dot – show tip only on this row
                      if (selScenarioId !== id && cmpScenarioId !== id) { showBlocked(rowKey); return; }
                    };


                    return (
                      <article
                        key={rowKey}
                        ref={idx === 0 ? firstCardRef : null}
                        className={`khd-card ${statusTone(r.status)} ${isSel ? "is-selected" : ""} ${isCmp ? "is-comparator" : ""} ${expandedCardIds.includes(rowKey) ? "is-expanded" : ""}`}
                        onClick={handleCardClick}
                        style={{
                          borderColor: isSel
                            ? "var(--badge-blue-bg)"
                            : isCmp
                              ? "var(--badge-green-bg)"
                              : "#e5e7eb",
                          borderWidth: (isSel || isCmp) ? 2 : 1
                        }}
                      >
                        <button
                          type="button"
                          className="khd-dot"
                          aria-label={
                            isSel
                              ? "Selected scenario (click to clear)"
                              : isCmp
                                ? "Comparator scenario (click to clear)"
                                : "Select scenario"
                          }
                          aria-pressed={isSel || isCmp}
                          style={{
                            backgroundColor: isSel
                              ? "var(--badge-blue-bg)"
                              : isCmp
                                ? "var(--badge-green-bg)"
                                : "#f8f9fa",
                            borderColor: isSel
                              ? "var(--badge-blue-bg)"
                              : isCmp
                                ? "var(--badge-green-bg)"
                                : "#9ca3af"
                          }}
                          onClick={handleDotClick}
                          title={isSel ? "Selected scenario" : isCmp ? "Comparator scenario" : "Select scenario"}
                        />

                        {/* Show the blocked tooltip ONLY for this exact rendered row */}
                        {blockedRowKey === rowKey && (
                          <div className="khd-card-tip" role="alert">
                            <span>Please unselect a previously chosen scenario first.</span>
                          </div>
                        )}

                        <div className="khd-col khd-col--meta">
                          <h3 className="khd-title">{r.scenario || "Unnamed Scenario"}</h3>
                          <div className="khd-meta-row"><span className="k">Cycle:</span> <span className="v">{r.cycle}</span></div>
                          <div className="khd-meta-row"><span className="k">Asset:</span> <span className="v">{r.asset}</span></div>
                          <div className="khd-meta-row"><span className="k">Indication:</span> <span className="v">{r.indication}</span></div>
                          <div className="khd-meta-row"><span className="k">Status:</span> <span className="v">{r.status}</span></div>
                          <div className="khd-meta-row"><span className="k">Saved By:</span> <span className="v">{r.owner || "-"}</span></div>
                          <div className="khd-meta-row"><span className="k">Saved At:</span> <span className="v">{fmtMDY(r.updated)}</span></div>
                        </div>

                        <div className="khd-col khd-col--divider" aria-hidden="true" />

                        <div
                          className="khd-col khd-col--notes"
                          ref={(el) => {
                            if (el) notesRefs.current.set(rowKey, el);
                            else notesRefs.current.delete(rowKey);
                          }}
                        >
                          <div className="khd-notes-h">Forecaster Notes</div>
                          <div className="khd-notes-b">
                            <span className="khd-notes-text">
                              {(() => {
                                const cleanId = r.forecast_id ? String(r.forecast_id).replace(/^forecast_/, '') : '';
                                const notes = cleanId ? forecasterNotes[cleanId] : null;
                                const categoryNotes = notes?.categoryNotes || {};
                                // Service puts forecaster_notes on the root object
                                return notes?.forecaster_notes || categoryNotes.forecaster_notes || DEFAULT_NOTES;
                              })()}
                            </span>
                          </div>
                        </div>

                        {(notesOverflow[rowKey] && !expandedCardIds.includes(rowKey)) && (
                          <button
                            type="button"
                            className="khd-notes-expand"
                            aria-label="Expand notes"
                            title="Expand notes"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedCardIds((prev) => (prev.includes(rowKey) ? prev : [...prev, rowKey]));
                            }}
                          >
                            <Maximize2 size={12} aria-hidden="true" />
                          </button>
                        )}
                        {expandedCardIds.includes(rowKey) && (
                          <button
                            type="button"
                            className="khd-notes-expand"
                            aria-label="Collapse notes"
                            title="Collapse notes"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedCardIds((prev) => prev.filter((id) => id !== rowKey));
                            }}
                          >
                            <Minimize2 size={12} aria-hidden="true" />
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>

              {/* Tip card sits in the 2nd grid column (right of khd-list) when filters are expanded */}
              {!leftCollapsed && showMinTip && (
                <div className="khd-tip-col" role="note" aria-live="polite">
                  <div className="khd-min-tip khd-min-tip--in-grid" style={{ height: tipHeight || undefined }}>
                    {leftCollapsed ? "Expand filters to adjust selections" : "Minimize to see the complete view"}
                  </div>
                </div>
              )}

              {/* Mid divider between cards and comparison panel */}
              <div
                className="khd-mid-divider"
                aria-hidden="true"
                role="separator"
                aria-orientation="vertical"
                tabIndex={0}
                onKeyDown={(e) => {
                  const root = document.documentElement;
                  const css = getComputedStyle(root);
                  const rightMin = parseInt(css.getPropertyValue('--khd-right-min-w') || '600', 10) || 600;
                  const leftMin = parseInt(css.getPropertyValue('--khd-left-min-w') || '420', 10) || 420;
                  const gridEl = gridRef.current;
                  const gap = gridEl ? parseFloat(getComputedStyle(gridEl).columnGap || '16') : 16;
                  const gridW = gridEl ? gridEl.clientWidth : 0;
                  const dividerW = 1; // grid track width for the divider column
                  const maxLeft = Math.max(leftMin, gridW ? gridW - rightMin - dividerW - 2 * gap : startLeft);
                  const clamp = (v) => Math.max(leftMin, Math.min(v, maxLeft));
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    dispatch(KH_ACTIONS.setDetailedLeftWidth(clamp(leftWidth - 10)));
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    dispatch(KH_ACTIONS.setDetailedLeftWidth(clamp(leftWidth + 10)));
                  }
                }}
                onMouseDown={(e) => {
                  const startX = e.clientX;
                  // If still using fractional default, capture current pixel width first
                  let startLeft = leftWidth;
                  if (startLeft <= 0 && cardsColRef.current) {
                    startLeft = cardsColRef.current.getBoundingClientRect().width;
                    dispatch(KH_ACTIONS.setDetailedLeftWidth(startLeft));
                  }
                  // Compute dynamic bounds to ensure right panel never shrinks below its min width
                  const root = document.documentElement;
                  const css = getComputedStyle(root);
                  const rightMin = parseInt(css.getPropertyValue('--khd-right-min-w') || '600', 10) || 600;
                  const leftMin = parseInt(css.getPropertyValue('--khd-left-min-w') || '420', 10) || 420;
                  const gridEl = gridRef.current;
                  const gap = gridEl ? parseFloat(getComputedStyle(gridEl).columnGap || '16') : 16;
                  const gridW = gridEl ? gridEl.clientWidth : 0;
                  const dividerW = 1; // grid track width for the divider
                  const maxLeft = Math.max(leftMin, gridW ? gridW - rightMin - dividerW - 2 * gap : startLeft);
                  const move = (ev) => {
                    const dx = ev.clientX - startX;
                    const next = Math.max(leftMin, Math.min(startLeft + dx, maxLeft));
                    dispatch(KH_ACTIONS.setDetailedLeftWidth(next));
                  };
                  const up = () => {
                    window.removeEventListener('mousemove', move);
                    window.removeEventListener('mouseup', up);
                  };
                  window.addEventListener('mousemove', move);
                  window.addEventListener('mouseup', up);
                }}
                style={{ cursor: 'col-resize' }}
              />

              <aside className="khd-rightpanel" ref={rightPanelRef}>
                {isNotesOnly ? (
                  <div className="khd-notes-only-banner">
                    <InfoIcon size={28} strokeWidth={1.5} />
                    <h4>Only overall notes are available here</h4>
                    <p>Detailed metrics are not available for the <strong>&ldquo;{indSelected}&rdquo;</strong> indication.<br />Please refer to the forecaster notes on the scenario cards.</p>
                  </div>
                ) : (
                  <div className="khd-compare-summary">
                    <h4 className="khd-summary-title"><span className="khd-summary-title__label">{
                      (() => {
                        // Always show the suffix (FY/CY + YY); fall back to FY + current year if not chosen yet
                        const prefix = timelineType === "CY" ? "CY" : "FY";
                        const year = selectedYearGlobal || new Date().getFullYear();
                        const yy = String(year).slice(-2);
                        return `Comparison Summary (${prefix}${yy})`;
                      })()
                    }</span></h4>
                    <div className="khd-summary-table">
                      {/* {isLoadingScenario && (
                      <div className="khd-loading-overlay">
                        <div className="spinner" />
                        <span style={{ marginTop: 8 }}>Loading scenario data...</span>
                      </div>
                    )} */}
                      {(!selectedScenario && !comparatorScenario && !isLoadingScenario) ? (
                        <div className="khd-empty-state">
                          Select at least one scenario to view assumptions
                        </div>
                      ) : (
                        <div style={{ opacity: isLoadingScenario ? 0.3 : 1, pointerEvents: isLoadingScenario ? 'none' : 'auto' }}>
                          <div className="row head">
                            <div className="cell cat">Category</div>
                            <div className="cell met">Metric</div>
                            <div className="cell sel">
                              <div className="th">Selected Scenario</div>
                              {selectedScenario && (
                                <div className="sub"><span style={{ color: "var(--badge-blue-bg)" }}>({selectedScenario.cycle} | {selectedScenario.scenario})</span></div>
                              )}
                            </div>
                            <div className="cell cmp">
                              <div className="th">Comparator Scenario</div>
                              {comparatorScenario && (
                                <div className="sub"><span style={{ color: "var(--badge-green-bg)" }}>({comparatorScenario.cycle} | {comparatorScenario.scenario})</span></div>
                              )}
                            </div>
                            <div className="cell notes">Forecaster Notes</div>
                          </div>
                          {/* Category-grouped grid: each category renders as one grid block with the category cell spanning all its metric rows */}
                          {[
                            {
                              id: "Epidemiology",
                              title: "Epidemiology",
                              hasLoT: true,
                              items: [
                                { id: "Incident Patient", label: "Incident Patients", Formatter: true, smartCollapse: false },
                                { id: "Testing Rate", label: "Testing Rate", Formatter: true, smartCollapse: false },
                                { id: "Positivity Rate", label: "Positivity Rate", Formatter: true, smartCollapse: false },
                                { id: "Treatment Rate", label: "Treatment Rate", Formatter: true, smartCollapse: false },
                                { id: "Eligible Treated Patients", label: "Eligible Treated Patients", Formatter: true, smartCollapse: false },
                              ]
                            },
                            {
                              id: "Share Assumptions",
                              title: "Market Shares and NPS",
                              hasLoT: true,
                              items: [
                                { id: "Naïve Share", label: "Naïve Share (Exit)", Formatter: true, smartCollapse: true },
                                { id: "Total Share", label: "Total Share (Exit)", Formatter: true, smartCollapse: true },
                                { id: "New Patient Starts", label: "New Patient Starts", Formatter: true, smartCollapse: true },
                              ]
                            },
                            {
                              id: "Patient Conversion",
                              title: "Persistency & Dosing",
                              hasLoT: true,
                              items: [
                                { id: "DoT", label: "DoT", Formatter: true, smartCollapse: true },
                                { id: "Active Patients", label: "Patient Months", Formatter: true, smartCollapse: true },
                                // { id: "Retention Ratio", label: "Retention Ratio", Formatter: true, smartCollapse: true },
                                { id: "Vials per Patient Month", label: "Vials per Patient Month", Formatter: true, smartCollapse: true },
                              ]
                            },
                            {
                              id: "Demand Conversion",
                              title: "Compliance & Access",
                              hasLoT: true,
                              items: [
                                { id: "Compliance Rate", label: "Compliance Rate", Formatter: true, smartCollapse: true },
                                { id: "Access Calibration", label: "Access Calibration", Formatter: true, smartCollapse: true },
                                { id: "PAP%", label: "PAP%", Formatter: true, smartCollapse: true },
                              ]
                            },
                            {
                              id: "Revenue Conversion",
                              title: "Financials Assumption",
                              hasLoT: true,
                              items: [
                                { id: "Demand Vials", label: "Demand Vials", Formatter: true, smartCollapse: true },
                                { id: "WAC Price", label: "WAC Price", Formatter: true, smartCollapse: true },
                                { id: "GTN%", label: "GTN%", Formatter: true, smartCollapse: true },
                                { id: "Gross Revenue", label: "Gross Revenue (Demand)", Formatter: true, byLot: false, smartCollapse: true },
                                { id: "Net Revenue", label: "Net Revenue (Demand)", Formatter: true, byLot: false, smartCollapse: true },
                              ]
                            },
                          ].map((group) => {
                            const rows = group.items.length;
                            // const catNotes = DUMMY_CATEGORY_NOTES[group.title] || null;

                            // Resolve notes for selected and comparator
                            const selId = selectedScenario ? cleanForecastId(selectedScenario.forecast_id) : null;
                            const cmpId = comparatorScenario ? cleanForecastId(comparatorScenario.forecast_id) : null;

                            const selNotesData = selId ? forecasterNotes[selId] : null;
                            const cmpNotesData = cmpId ? forecasterNotes[cmpId] : null;

                            // Helper to pluck note for this category name
                            const getNote = (data, catName) => {
                              if (!data) return DEFAULT_NOTES;

                              // Map display names to API field names
                              const fieldMap = {
                                "Epidemiology": "epidemiology",
                                "Share Assumptions": "market_share_assumptions",
                                "Patient Conversion": "patient_conversion",
                                "Demand Conversion": "demand_conversion",
                                "Revenue Conversion": "revenue_conversion"
                              };

                              const apiFieldName = fieldMap[catName] || catName;

                              // Check categoryNotes object (where API stores the data)
                              const categoryNotes = data.categoryNotes || {};
                              if (categoryNotes[apiFieldName]) return categoryNotes[apiFieldName];

                              // Fallback: check direct key (legacy)
                              if (data[apiFieldName]) return data[apiFieldName];
                              if (data[catName]) return data[catName];

                              // If data exists (meaning notes were fetched) but this specific category entry is missing, show default
                              return DEFAULT_NOTES;
                            };

                            const selVal = selectedScenario ? getNote(selNotesData, group.id) : "-";
                            const cmpVal = comparatorScenario ? getNote(cmpNotesData, group.id) : "-";

                            return (
                              <div className="khd-cat-group" key={group.title} style={{ gridTemplateRows: `repeat(${rows}, auto)` }}>
                                {/* Category cell spans all rows and is vertically centered for the block */}
                                <div className="cell cat cat-span" style={{ gridColumn: 1, gridRow: `1 / span ${rows}` }}>
                                  <div className="cat-title">{group.title}</div>
                                  {group.hasLoT && dynamicLoTLabel && <div className="cat-lot">{dynamicLoTLabel}</div>}
                                  {group.sub && <div className="cat-sub">{group.sub}</div>}
                                </div>
                                {/* Notes cell spans all rows for the category to align with the category cell */}
                                <div className="cell notes cat-span" style={{ gridColumn: 5, gridRow: `1 / span ${rows}` }}>
                                  <div style={{ color: "var(--badge-blue-bg)" }}>{selVal}</div>
                                  <div style={{ color: "var(--badge-green-bg)" }}>{cmpVal}</div>
                                </div>

                                {group.items.map((row, i) => {
                                  const liveSel = selAggregated?.[row.id] || selData?.aggregatedResults?.[row.id];
                                  const liveCmp = cmpAggregated?.[row.id] || cmpData?.aggregatedResults?.[row.id];

                                  // Helper to identify if we have split data and get the unique biomarkers
                                  const getBiomarkerUnion = () => {
                                    const bios = new Set();
                                    [liveSel, liveCmp].forEach(v => {
                                      if (Array.isArray(v)) {
                                        v.forEach(item => {
                                          if (item.biomarker && item.biomarker !== 'ALL' && item.biomarker !== 'Unspecified') {
                                            bios.add(item.biomarker);
                                          }
                                        });
                                      }
                                    });
                                    return Array.from(bios).sort();
                                  };

                                  const union = getBiomarkerUnion();
                                  const isSplit = union.length > 0;

                                  // Helper to format values/labels into stacks if split, else single values
                                  const renderMetricLabel = () => {
                                    if (!isSplit) return row.label;
                                    return (
                                      <div className="khd-split-stack">
                                        {union.map(b => (
                                          <div key={b} className="khd-split-line">{row.label} | {b}</div>
                                        ))}
                                      </div>
                                    );
                                  };

                                  const renderValue = (val, isCmp) => {
                                    if (val === undefined || val === null) return "-";

                                    // Helper to extract the desired display string based on Formatter setting
                                    const getDisplay = (v) => {
                                      if (v === null || v === undefined) return "-";

                                      // Handle 'byLot' toggle (default to true)
                                      // If byLot is explicitly false, use the global aggregated value
                                      if (row.byLot === false && v.global) {
                                        return row.Formatter ? v.global.formatted : v.global.normal;
                                      }

                                      // If v is our new structured object { formatted, normal, ... }
                                      if (typeof v === 'object' && 'formatted' in v && 'normal' in v) {
                                        return row.Formatter ? v.formatted : v.normal;
                                      }
                                      // Fallback for legacy strings (e.g. Launch Date) or raw numbers
                                      return v;
                                    };

                                    if (!isSplit) {
                                      // Single value formatting (handle array with 1 item or primitive)
                                      if (Array.isArray(val)) {
                                        const item = val.length > 0 ? val[0].value : null;
                                        return getDisplay(item);
                                      }
                                      return getDisplay(val);
                                    }
                                    // Split value stack
                                    return (
                                      <div className="khd-split-stack">
                                        {union.map(b => {
                                          const entry = Array.isArray(val) ? val.find(item => item.biomarker === b) : null;
                                          // entry.value is likely the structured object now
                                          const displayVal = entry ? getDisplay(entry.value) : "-";
                                          return (
                                            <div key={b} className={`khd-split-line ${isCmp ? 'is-cmp' : 'is-sel'}`}>
                                              {displayVal}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    );
                                  };

                                  const dv = (DUMMY_SUMMARY[group.id] || {})[row.id] || null;

                                  const displaySel = liveSel !== undefined ? renderValue(liveSel, false) : (dv ? dv.sel : "-");
                                  const displayCmp = liveCmp !== undefined ? renderValue(liveCmp, true) : (dv ? dv.cmp : "-");

                                  return (
                                    <React.Fragment key={`${group.id}-${row.id}`}>
                                      <div className="cell met" style={{ gridColumn: 2, gridRow: i + 1 }}>{renderMetricLabel()}</div>
                                      <div className="cell sel" style={{ gridColumn: 3, gridRow: i + 1 }}>{selectedScenario ? displaySel : "-"}</div>
                                      <div className="cell cmp" style={{ gridColumn: 4, gridRow: i + 1 }}>{comparatorScenario ? displayCmp : "-"}</div>
                                    </React.Fragment>
                                  );
                                })}
                              </div>
                            );
                          })
                          }
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </aside>
            </div>
          )}
        </section>
      </div>

      {/* Loading overlay when selecting a scenario */}
      {isLoadingScenario && <LoadingOverlay message="Loading scenario data..." />}
    </LoggedInParent>
  );
}

// --- UI bits reused from KnowledgeHub ---
// CycleMultiSelect and SingleSelect are reused from KnowledgeHub.jsx
