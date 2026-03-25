// src/pages/KnowledgeHub.jsx
import React, { useEffect, useMemo, useState, useRef, useLayoutEffect } from "react";
import { powerBIData_202601202121 } from "../../PowerBIData_202601202121";
import { processForecastData } from "../../utils/forecastProcessor";
import { createPortal } from "react-dom";
import { ChevronDown, Filter as FilterIcon } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useLocation } from "react-router-dom";
import LoggedInParent from "../../components/LoggedInParent";
import LoadingOverlay from "../../components/LoadingOverlay";
import AppCompression from '../../lib/AppCompression';
import "../../styles/UserManagement.css";
import "../../styles/KnowledgeHub.css";

import { KH_ACTIONS } from "./../knowledge-hub/KnowledgeHubShell";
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

import {
  cleanCycleName,
  norm,
  fmtMDY,
  statusTone,
  cleanForecastId,
  getUserIdFromCache,
  getAuthContext,
  WarningModal,
  ViewToggle,
  StatusMultiSelect,
  CycleMultiSelect,
  SingleSelect,
  ZigzagBoard,
  getSortedCycleNames
} from "./KnowledgeHubShared";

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

// Removed local definitions of helpers and popup components in favor of shared import

export default function KnowledgeHub() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  // Canonicalize path (strip trailing slash on non-root)
  useEffect(() => {
    try {
      const p = location.pathname;
      if (p.length > 1 && /\/+$/.test(p)) {
        const clean = p.replace(/\/+$/, "");
        if (clean !== p)
          navigate(clean + location.search + location.hash, { replace: true });
      }
    } catch {
      /* noop */
    }
  }, [location, navigate]);

  const leftCollapsed = useSelector((s) => s.kh.leftCollapsed);
  const leftWidth = useSelector((s) => s.kh.timelineLeftWidth);
  const view = useSelector((s) => s.kh.view);
  const timelineType = useSelector((s) => s.kh.timelineType);
  const selectedYearGlobal = useSelector((s) => s.kh.selectedYear);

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
          const obj = safeDecompressAndParse(rawFull);
          if (!obj) {
            // Cache exists but can't be parsed - fetch fresh
            setLoadingAPIData(true);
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
              // console.log('[KnowledgeHub Timeline] Loaded API data from cache:', payload);
              return; // Cache exists and is valid, no need to fetch
            }
          }
        }

        // Cache doesn't exist or is invalid, fetch from API
        // console.log('[KnowledgeHub Timeline] Cache not found, fetching from API...');
        setLoadingAPIData(true);

        const authCtx = await getAuthContext();

        if (authCtx && !cancelled) {
          const payload = await fetchAndCacheSubmissionTracking(authCtx.token, authCtx.email);

          if (!cancelled) {
            setApiData(payload);
            // console.log('[KnowledgeHub Timeline] Fetched and cached API data:', payload);
          }
        }
      } catch (e) {
        if (!cancelled) {
          // console.error('[KnowledgeHub Timeline] Failed to load data:', e);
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

  // Applied filters
  const selectedCycles = useSelector((s) => s.kh.selectedCycles);
  const assetSelected = useSelector((s) => s.kh.assetSelected);
  const indSelected = useSelector((s) => s.kh.indSelected);
  const statusSelected = useSelector((s) => s.kh.statusSelected);

  // Draft filters
  const cyclesDraft = useSelector((s) => s.kh.cyclesDraft);
  const assetDraft = useSelector((s) => s.kh.assetDraft);
  const indDraft = useSelector((s) => s.kh.indDraft);

  const [errs, setErrs] = useState({
    cycle: false,
    asset: false,
    indication: false
  });

  // Store the filtered scenarios to be rendered as cards (synced via Redux)
  const filteredScenarios = useSelector((s) => s.kh.filteredScenarios);

  const collapsedLabel = useMemo(
    () =>
      assetSelected && indSelected
        ? `${assetSelected} | ${indSelected}`
        : "Section Filters",
    [assetSelected, indSelected]
  );

  // Remove dynamic cycleStore subscription: Knowledge Hub shows static data only
  useEffect(() => {
    dispatch(KH_ACTIONS.setView("timeline"));
  }, []);

  const { assetOptions, indicationOptions } = useMemo(() => {
    // Use only submission tracking "submissions" data from local cache.
    const submissions = Array.isArray(apiData?.submissions) ? apiData.submissions : [];
    if (submissions.length === 0) {
      return { assetOptions: [], indicationOptions: [] };
    }

    const poolBase = submissions.filter(r =>
      cyclesDraft.includes(cleanCycleName(r.cycle || r.cycle_name))
    );

    const assets = Array.from(new Set(
      poolBase.map(r => r.asset || r.asset_name)
    ))
      .filter(a => a)
      .sort();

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
    if (assetOptions.length > 0 && !assetOptions.includes(assetDraft))
      dispatch(KH_ACTIONS.setAssetDraft(""));
  }, [assetOptions, apiData, assetDraft]);

  useEffect(() => {
    if (!apiData) return;
    if (indicationOptions.length > 0 && !indicationOptions.includes(indDraft))
      dispatch(KH_ACTIONS.setIndDraft(""));
  }, [indicationOptions, apiData, indDraft]);





  // Keep applied/draft cycles valid
  useEffect(() => {
    if (allCycles.length === 0) return;
    if (selectedCycles.some((c) => !allCycles.includes(c))) {
      dispatch(
        KH_ACTIONS.setSelectedCycles(
          selectedCycles.filter((c) => allCycles.includes(c))
        )
      );
    }
    if (cyclesDraft.some((c) => !allCycles.includes(c))) {
      dispatch(
        KH_ACTIONS.setCyclesDraft(
          cyclesDraft.filter((c) => allCycles.includes(c))
        )
      );
    }
  }, [allCycles, selectedCycles, cyclesDraft]);

  // Validate applied asset/indication when applied cycles or asset change
  useEffect(() => {
    if (!apiData?.submission_metadata && !apiData?.submissions) return;

    const submissions = apiData.submission_metadata || apiData.submissions || [];
    const poolCycles = submissions.filter(r =>
      selectedCycles.includes(cleanCycleName(r.cycle || r.cycle_name))
    );

    const assets = Array.from(new Set(
      poolCycles.map(r => r.asset || r.asset_name)
    )).sort();

    const poolForInd = assetSelected
      ? poolCycles.filter(r => (r.asset || r.asset_name) === assetSelected)
      : poolCycles;

    const inds = Array.from(new Set(
      poolForInd
        .map(r => r.sub_indication || r.subIndication)
        .filter(v => v)
    )).sort();

    if (!assets.includes(assetSelected))
      dispatch(KH_ACTIONS.setAssetSelected(""));
    // Note: Do NOT clear indSelected here — it is owned by the Detailed view
    // and must persist across view switches.
  }, [apiData, selectedCycles, assetSelected]);

  const [isLoading, setIsLoading] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [warnMsg, setWarnMsg] = useState("");

  const [khFxEnter, setKhFxEnter] = useState(true);
  const [khFxExit, setKhFxExit] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setKhFxEnter(false), 320);
    return () => clearTimeout(t);
  }, []);



  // Forecaster Notes State
  const [forecasterNotes, setForecasterNotes] = useState({});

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

  const handleConfirm = async () => {
    const nextErrs = {
      cycle: cyclesDraft.length === 0,
      asset: !assetDraft,
      indication: !indDraft
    };
    setErrs(nextErrs);
    if (nextErrs.cycle || nextErrs.asset || nextErrs.indication) {
      const missing = [];
      if (nextErrs.cycle) missing.push("Cycle");
      if (nextErrs.asset) missing.push("Asset");
      if (nextErrs.indication) missing.push("Indication");
      setWarnMsg(`Please fill: ${missing.join(", ")}.`);
      return;
    }

    // Clear detailed data cache to ensure fresh data is fetched with new filters
    localStorage.removeItem('api_cache:khdetailed');
    // console.log('[KH Timeline] 🗑️ Cleared cache on Confirm to fetch fresh data');



    // Get all scenarios from submissions data - USE SAME PRIORITY AS SUBMISSION TRACKING
    // Priority: submissions array first, then submission_metadata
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



    // GROUP BY SCENARIO NAME - Keep only the latest submission for each unique scenario
    const scenarioMap = new Map();

    matchingSubmissions.forEach((r) => {
      const scenario = r.scenario_name || r.scenario || '';
      const updated = r.updated_at || r.saved_at || r.forecast_last_updated || r.updated;

      // If we haven't seen this scenario, or this submission is newer, keep it
      if (!scenarioMap.has(scenario)) {
        scenarioMap.set(scenario, r);
      } else {
        const existing = scenarioMap.get(scenario);
        const existingDate = existing.updated_at || existing.saved_at || existing.forecast_last_updated || existing.updated;

        // Keep the newer submission
        if (new Date(updated) > new Date(existingDate)) {
          scenarioMap.set(scenario, r);
        }
      }
    });

    // Convert to array and map to display format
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



    // Store the scenarios to be rendered as cards
    dispatch(KH_ACTIONS.setFilteredScenarios(matchingScenarios));

    setIsLoading(true);

    // Trigger API for notes
    try {
      const ids = matchingScenarios.map(s => s.forecast_id ? String(s.forecast_id).replace(/^forecast_/, '') : '').filter(Boolean);
      if (ids.length > 0) {
        const authCtx = await getAuthContext();

        if (authCtx) {
          // Prepare name map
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


          // 1. Fetch Forecaster Notes
          fetchAndCacheForecasterNotes(authCtx.token, authCtx.userId, ids, nameMap)
            .then(notesGlobal => {
              setForecasterNotes(notesGlobal);
            })
            .catch(err => { });


        }
      }
    } catch (e) {
      // console.error("Failed to fetch forecaster notes or data pipeline", e);
    }

    dispatch(KH_ACTIONS.applyFilters());
    dispatch(KH_ACTIONS.setLeftCollapsed(true));
    setTimeout(() => setIsLoading(false), 700);
  };

  const dataByCycle = useMemo(() => {
    if (filteredScenarios.length === 0) return new Map();

    const res = new Map();

    // Group scenarios by cycle
    for (const cyc of selectedCycles) {
      const cycleScenarios = filteredScenarios.filter(s => s.cycle === cyc);

      // Apply status filter if needed
      let filtered = cycleScenarios;
      if (statusSelected.length && !statusSelected.includes("all")) {
        const includeStatus = (tone) => {
          if (
            statusSelected.includes("interimBI") &&
            (tone === "interim" || tone === "interimBI")
          )
            return true;
          return statusSelected.includes(tone);
        };
        filtered = cycleScenarios.filter((s) => includeStatus(statusTone(s.status)));
      }

      const cards = filtered
        .map((s) => ({
          id: `${s.cycle}|${s.asset}|${s.indication}|${s.updated}|${s.scenario}`,
          cycle: s.cycle,
          date: s.updated,
          status: s.status,
          asset: s.asset,
          indication: s.indication,
          scenario: s.scenario,
          title: norm(s.scenario) || `${s.asset} ${s.indication}`,
          owner: s.owner,
          tone: statusTone(s.status),
          forecastId: s.forecast_id
        }))
        .sort(
          (a, b) =>
            new Date(b.date) - new Date(a.date) ||
            a.asset.localeCompare(b.asset)
        );

      res.set(cyc, cards);
    }

    return res;
  }, [filteredScenarios, selectedCycles, statusSelected]);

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



  const [flipped, setFlipped] = useState(() => new Set());
  const toggleFlip = (id) =>
    setFlipped((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  const boardRef = useRef(null);
  const leftPanelRef = useRef(null);
  const shellRef = useRef(null);
  const isOverlayOpen = !!warnMsg;

  // Keep leftWidth clamped on window resize so the right column never dips below its min width
  useEffect(() => {
    const clampLeftToBounds = () => {
      if (leftWidth <= 0) return; // Don't clamp if using default percentage layout
      const shellEl = shellRef.current;
      if (!shellEl) return;
      const gap = parseFloat(getComputedStyle(shellEl).columnGap || '16');
      const shellW = shellEl.clientWidth;
      const dividerW = 1;
      // Calculate minimum using same formula as CSS: max(var(--left-pct), 250px)
      // where --left-pct is 20%
      const leftMin = Math.max(shellW * 0.2, 250);
      const rightMin = 420; // Minimum right panel width
      const maxLeft = Math.max(leftMin, shellW - rightMin - dividerW - 2 * gap);
      if (leftWidth > maxLeft) dispatch(KH_ACTIONS.setLeftWidth(maxLeft));
    };
    window.addEventListener('resize', clampLeftToBounds);
    clampLeftToBounds();
    return () => window.removeEventListener('resize', clampLeftToBounds);
  }, [leftWidth, dispatch]);

  // --- DEBUG: Log Forecast Calculations ---
  // useEffect(() => {
  //   console.log('[KnowledgeHub] --- Starting Verification Calculation ---');

  //   // Using filters from user's verification script (Asset=Enhertu)
  //   const filters = {
  //     year: 2022,
  //     asset: 'Enhertu',
  //     indication: 'HER2+ mBC'
  //   };
  //   console.log('[KnowledgeHub] Verifying Filters:', filters);

  //   const results = processForecastData(powerBIData_202601202121, filters);

  //   console.log('[KnowledgeHub] --- Calculation Outputs ---');
  //   Object.keys(results).forEach(metric => {
  //     const value = results[metric];
  //     console.log(`[KnowledgeHub] Metric: ${metric}`);

  //     if (Array.isArray(value)) {
  //       if (value.length === 0) {
  //         console.log('  (No Data)');
  //       } else {
  //         value.forEach(item => {
  //           console.log(`  Biomarker: ${item.biomarker} -> ${item.value}`);
  //         });
  //       }
  //     } else {
  //       console.log(`  Value: ${value}`);
  //     }
  //   });
  //   console.log('[KnowledgeHub] ---------------------------------------');
  // }, []);

  return (
    <LoggedInParent active="knowledge">
      {/* <div className="watermark">Feature under development</div> */}
      <div
        className={`um-shell kh-page ${leftCollapsed ? "is-collapsed" : ""
          }`}
        ref={shellRef}
        style={
          (leftWidth > 0 && !leftCollapsed)
            ? {
              gridTemplateColumns: `${leftWidth}px 1px calc(100% - ${leftWidth}px - 1px)`
            }
            : undefined
        }
        aria-busy={isLoading}
        aria-hidden={isLoading}
      >
        {isLoading &&
          createPortal(
            <LoadingOverlay message="Applying filters…" />,
            document.body
          )}
        {!isLoading && (
          <>
            <aside
              className={`um-left kh-left ${isOverlayOpen ? "um-blur" : ""
                }`}
              ref={leftPanelRef}
            >
              <div
                className="kh-rail-label"
                aria-hidden={!leftCollapsed}
              >
                {collapsedLabel}
              </div>
              <div className="um-left__hdr um-left__hdr--center">
                <FilterIcon
                  className="um-left__glyph"
                  aria-hidden="true"
                />
                <span className="um-left__title">Section Filters</span>
              </div>
              <button
                type="button"
                className="kh-toggle"
                aria-label={leftCollapsed ? "Expand filters" : "Collapse filters"}
                onClick={() =>
                  dispatch(KH_ACTIONS.setLeftCollapsed(!leftCollapsed))
                }
                title={leftCollapsed ? "Expand filters" : "Collapse filters"}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="currentColor"
                    d="M4 7h16v2H4zM4 11h16v2H4zM4 15h16v2H4z"
                  />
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
                    onChange={(v) => {
                      dispatch(KH_ACTIONS.setCyclesDraft(v));
                      if (errs.cycle && v.length)
                        setErrs((p) => ({ ...p, cycle: false }));
                    }}
                    isInvalid={errs.cycle}
                  />
                  <SingleSelect
                    placeholder="Asset"
                    options={assetOptions}
                    value={assetDraft}
                    onChange={(v) => {
                      dispatch(KH_ACTIONS.setAssetDraft(v));
                      if (errs.asset && v)
                        setErrs((p) => ({ ...p, asset: false }));
                    }}
                    isInvalid={errs.asset}
                  />
                  <SingleSelect
                    placeholder="Indication"
                    options={indicationOptions}
                    value={indDraft}
                    onChange={(v) => {
                      dispatch(KH_ACTIONS.setIndDraft(v));
                      if (errs.indication && v)
                        setErrs((p) => ({ ...p, indication: false }));
                    }}
                    isInvalid={errs.indication}
                  />
                  <div className="um-cta-row">
                    <button
                      type="button"
                      className="um-confirm"
                      onClick={handleConfirm}
                    >
                      Confirm
                    </button>
                  </div>
                </>
              )}
            </aside>

            <div
              className={`um-divider kh-divider ${isResizing ? "is-resizing" : ""}`}
              aria-hidden="true"
              role="separator"
              aria-orientation="vertical"
              tabIndex={0}
              onKeyDown={(e) => {
                const shellEl = shellRef.current;
                if (!shellEl) return;
                const gap = parseFloat(getComputedStyle(shellEl).columnGap || '16');
                const shellW = shellEl.clientWidth;
                const dividerW = 1;
                // Calculate minimum using same formula as CSS: max(var(--left-pct), 250px)
                const leftMin = Math.max(shellW * 0.2, 250);
                const rightMin = 420; // Right panel minimum
                const maxLeft = Math.max(leftMin, shellW - rightMin - dividerW - 2 * gap);
                const clamp = (v) => Math.max(leftMin, Math.min(v, maxLeft));

                // If using default layout (leftWidth === 0), capture current width first
                const currentLeft = leftWidth > 0 ? leftWidth : (leftPanelRef.current ? leftPanelRef.current.getBoundingClientRect().width : 0);

                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  dispatch(KH_ACTIONS.setTimelineLeftWidth(clamp(currentLeft - 10)));
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  dispatch(KH_ACTIONS.setTimelineLeftWidth(clamp(currentLeft + 10)));
                }
              }}
              onMouseDown={(e) => {
                const startX = e.clientX;
                const shellEl = shellRef.current;
                if (!shellEl) return;
                setIsResizing(true);

                // If still using fractional default, capture current pixel width first
                let startLeft = leftWidth;
                if (startLeft <= 0 && leftPanelRef.current) {
                  startLeft = leftPanelRef.current.getBoundingClientRect().width;
                }

                // Compute dynamic bounds to ensure right panel never shrinks below its min width
                const gap = parseFloat(getComputedStyle(shellEl).columnGap || '16');
                const shellW = shellEl.clientWidth;
                const dividerW = 1;
                // Calculate minimum using same formula as CSS: max(var(--left-pct), 250px)
                const leftMin = Math.max(shellW * 0.2, 250);
                const rightMin = 420; // Right panel minimum
                const maxLeft = Math.max(leftMin, shellW - rightMin - dividerW - 2 * gap);

                const move = (ev) => {
                  const dx = ev.clientX - startX;
                  const next = Math.max(leftMin, Math.min(startLeft + dx, maxLeft));
                  dispatch(KH_ACTIONS.setTimelineLeftWidth(next));
                };
                const up = () => {
                  setIsResizing(false);
                  window.removeEventListener('mousemove', move);
                  window.removeEventListener('mouseup', up);
                };
                window.addEventListener('mousemove', move);
                window.addEventListener('mouseup', up);
              }}
              style={{ cursor: 'col-resize', pointerEvents: 'auto', zIndex: 200 }}
            />

            {/* When the left pane is expanded, place a transparent backdrop over the rest of the page.
                Clicking anywhere on the backdrop collapses the left pane. */}
            {!leftCollapsed && (
              <button
                type="button"
                className="khd-backdrop"
                aria-label="Collapse filters"
                onClick={() => dispatch(KH_ACTIONS.setLeftCollapsed(true))}
              />
            )}

            <section
              className={`um-right kh-right ${khFxEnter ? "kh-fx-enter" : ""} ${khFxExit ? "kh-fx-exit" : ""
                } ${isOverlayOpen ? "um-blur" : ""}`}
              ref={boardRef}
            >
              <div className="kh-toolbar">
                <div className="kh-toolbar-left">
                  <ViewToggle
                    value={view}
                    onChange={(mode) => {
                      if (
                        (mode === "detailed" && view !== "detailed") ||
                        (mode === "timeline" && view !== "timeline")
                      ) {
                        setKhFxExit(true);
                      }
                      dispatch(KH_ACTIONS.setView(mode));
                      setTimeout(
                        () =>
                          navigate(
                            mode === "detailed"
                              ? "/knowledge-hub/detailed"
                              : "/knowledge-hub"
                          ),
                        220
                      );
                    }}
                  />
                </div>

                <div className="kh-toolbar-center">
                  {/* Selected Asset & Indication context - Center Aligned */}
                  {(() => {
                    const ctxAsset = assetSelected || (filteredScenarios[0]?.asset ?? "");
                    const ctxInd = indSelected || (filteredScenarios[0]?.indication ?? "");
                    if (!ctxAsset || !ctxInd) return null;
                    return (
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
                    );
                  })()}
                </div>

                <div className="kh-toolbar-right">
                  <div
                    className="khd-field__label"
                    style={{
                      color: "#9ca3af",
                      margin: 0,
                      display: "flex",
                      alignItems: "center",
                      lineHeight: "36px"
                    }}
                  >
                    Status
                  </div>
                  <StatusMultiSelect
                    headWidth="132px"
                    values={statusSelected}
                    onChange={(v) =>
                      dispatch(KH_ACTIONS.setStatusSelected(v))
                    }
                    options={availableStatusOptions}
                    placeholder={statusPlaceholder}
                  />
                  <div className="kh-legend" aria-label="Status legend">
                    <div className="kh-legend__item">
                      <span
                        className="kh-legend__dot locked"
                        aria-hidden="true"
                      />
                      <span className="kh-legend__lbl">Locked</span>
                    </div>
                    <div className="kh-legend__item">
                      <span
                        className="kh-legend__dot interimBI"
                        aria-hidden="true"
                      />
                      <span className="kh-legend__lbl">
                        Interim + BI
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {!apiData && (
                <div className="kh-empty">Loading cycle data...</div>
              )}

              {apiData && selectedCycles.length === 0 && (
                <div className="kh-empty">
                  Select one or more cycles to view scenarios.
                </div>
              )}

              {!isLoading &&
                (() => {
                  // Get all cards from all selected cycles
                  const flatCards = [];
                  for (const cyc of selectedCycles) {
                    const list = dataByCycle.get(cyc) || [];
                    if (list.length) flatCards.push(...list);
                  }

                  // Assign colors consistently by cycle name
                  const distinctCycles = Array.from(new Set(flatCards.map(c => c.cycle))).sort();
                  const cycleColorByName = new Map(
                    distinctCycles.map((cyc, idx) => [
                      cyc,
                      idx % 2 === 0 ? "blue" : "green"
                    ])
                  );

                  if (!flatCards.length) return null;
                  return (
                    <div style={{ marginTop: "20px" }}>
                      <ZigzagBoard
                        boardRef={boardRef}
                        flatCards={flatCards}
                        cycleColorByName={cycleColorByName}
                        flipped={flipped}
                        toggleFlip={toggleFlip}
                        showBadges={true}
                        forecasterNotes={forecasterNotes}
                      />
                    </div>
                  );
                })()}
            </section>
          </>
        )}
      </div>
      <WarningModal
        message={warnMsg}
        onClose={() => setWarnMsg("")}
      />
    </LoggedInParent >
  );
}

// Components moved to KnowledgeHubShared.jsx

