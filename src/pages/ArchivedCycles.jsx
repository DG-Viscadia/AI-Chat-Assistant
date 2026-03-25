// ArchivedCycles.jsx
import React, { useMemo, useState, useEffect, useCallback } from "react";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { RefreshCcw } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import LoggedInParent from "../components/LoggedInParent";
import UserTable from "../components/UserTable";
import LoadingOverlay from "../components/LoadingOverlay";
import "../styles/UserManagement.css";
import "../styles/PageFX.css";

import { safeDecompressAndParse } from '../lib/localstorage/cacheManager';
import {
    fmtDate,
    daysSince,
    statusTone,
    computeCycleStatus,
    normalizeCyclesVal,
    pickCycle,
    pickScenario,
    norm
} from "../utils/cycleUtils";

import { getAccessToken, getUserAttributes } from "../api/auth";
import { unarchiveCycle } from "../api/apiService";
import { fetchAndCacheSubmissionTracking, fetchAndCacheArchivedCycles } from "../services/homeCacheService";
import useLocalStorageRefresh from "../hooks/useLocalStorageRefresh";
import { REFRESH_CONFIG } from "../config/refreshConfig";
import AppLogger from "../lib/AppLogger";
import { useGlobalFeatureAccess } from "../hooks/useGlobalFeatureAccess";
import { notify } from "../services/notificationService";

/* ---------- helpers ---------- */
// Logic moved to cycleUtils.js

// useLoggedInName removed as per request to use available data directly.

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
        setTimeout(() => navigate(path), 180);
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

export default function ArchivedCycles() {
    const navigate = useNavigate();
    const location = useLocation();
    // useLoggedInName removed
    const [userEmail, setUserEmail] = useState(null);
    const { isAdmin: isCurrentUserAdmin } = useGlobalFeatureAccess();

    useEffect(() => {
        (async () => {
            try {
                const attrs = await getUserAttributes();
                if (attrs?.email) setUserEmail(attrs.email);
            } catch (e) {
                AppLogger.warn("[ArchivedCycles] Failed to get email for cache refresh", e);
            }
        })();
    }, []);

    useLocalStorageRefresh({
        accessToken: undefined,
        email: userEmail,
        ...REFRESH_CONFIG.archivedCycles
    });

    useEffect(() => {
        const right = document.querySelector('.um-right');
        if (!right) return;
        right.classList.remove('page-fx-exit');
        right.classList.add('page-fx-enter');
        const t = setTimeout(() => right.classList.remove('page-fx-enter'), 320);
        return () => clearTimeout(t);
    }, []);

    const [submissionMetadata, setSubmissionMetadata] = useState(() => {
        try {
            const raw = localStorage.getItem('api_cache:submission_tracking_raw');
            if (!raw) return [];
            const obj = safeDecompressAndParse(raw);
            const data = obj?.data || {};
            const payload = (data && typeof data === 'object' && 'value' in data) ? data.value : data;
            return Array.isArray(payload?.submissions) ? payload.submissions : (Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : []);
        } catch { return []; }
    });

    const [archivedCycles, setArchivedCycles] = useState(() => {
        try {
            const raw = localStorage.getItem('api_cache:archived_cycles');
            if (!raw) return new Set();
            const obj = safeDecompressAndParse(raw);
            const arr = Array.isArray(obj?.data?.items) ? obj.data.items : (Array.isArray(obj?.data) ? obj.data : (Array.isArray(obj) ? obj : []));
            return new Set(arr.map(c => c.cycle_name || c.name).filter(Boolean));
        } catch { return new Set(); }
    });

    const [remoteRows, setRemoteRows] = useState(() => {
        try {
            // Archived rows from its own cache
            const rawArc = localStorage.getItem('api_cache:archived_cycles');
            const objArc = rawArc ? safeDecompressAndParse(rawArc) : null;
            const itemsArc = objArc ? (Array.isArray(objArc?.data?.items) ? objArc.data.items : (Array.isArray(objArc?.data) ? objArc.data : (Array.isArray(objArc) ? objArc : []))) : [];
            const envArc = normalizeCyclesVal(itemsArc);

            // Actuals from submission tracking cache
            const rawFull = localStorage.getItem('api_cache:submission_tracking_raw');
            const objFull = rawFull ? safeDecompressAndParse(rawFull) : null;
            const dataFull = objFull?.data || {};
            const payloadFull = (dataFull && typeof dataFull === 'object' && 'value' in dataFull) ? dataFull.value : dataFull;
            const cycleMetadata = Array.isArray(payloadFull?.cycle_metadata) ? payloadFull.cycle_metadata : [];
            const activeCycles = normalizeCyclesVal(cycleMetadata);
            const actualsRows = activeCycles.filter(c => String(c.name || "").toLowerCase().includes("actuals"));

            return [...envArc, ...actualsRows];
        } catch { return []; }
    });

    const [loading, setLoading] = useState(false);
    const [initialLoadComplete, setInitialLoadComplete] = useState(true);

    const [archivedScenarios, setArchivedScenarios] = useState(() => {
        try {
            const saved = JSON.parse(localStorage.getItem('manuallyArchivedScenarios') || '[]');
            return new Set(saved);
        } catch { return new Set(); }
    });

    const CACHE_TTL_MS = 5 * 60 * 1000;
    const LS_CACHE_KEY = 'api_cache:submission_tracking_raw';

    const loadData = useCallback((skipStateUpdateIfReady = false) => {
        const rawFull = localStorage.getItem(LS_CACHE_KEY);
        const rawArchived = localStorage.getItem('api_cache:archived_cycles');

        if (!rawFull && !rawArchived) {
            return;
        }

        let activeCycles = [];
        let subMeta = [];
        if (rawFull) {
            const obj = safeDecompressAndParse(rawFull);
            if (obj) {
                const rawData = obj?.data || {};
                const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;
                const cycleMetadata = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];
                activeCycles = normalizeCyclesVal(cycleMetadata);
                subMeta = Array.isArray(payload?.submissions)
                    ? payload.submissions
                    : (Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : []);
            }
        }

        let envArc = [];
        let arcCyclesSet = new Set();
        if (rawArchived) {
            const objArc = safeDecompressAndParse(rawArchived);
            const arrArc = Array.isArray(objArc?.data?.items) ? objArc.data.items : (Array.isArray(objArc?.data) ? objArc.data : (Array.isArray(objArc) ? objArc : []));
            envArc = normalizeCyclesVal(arrArc);
            arcCyclesSet = new Set(arrArc.map(c => c.cycle_name || c.name).filter(Boolean));
        }

        const actualsRows = activeCycles.filter(c => String(c.name || "").toLowerCase().includes("actuals"));

        if (!skipStateUpdateIfReady) {
            // Optimization: Only update state if data actually changed
            setSubmissionMetadata(prev => JSON.stringify(prev) === JSON.stringify(subMeta) ? prev : subMeta);
            setRemoteRows(prev => JSON.stringify(prev) === JSON.stringify([...envArc, ...actualsRows]) ? prev : [...envArc, ...actualsRows]);
            setArchivedCycles(prev => {
                const prevArray = Array.from(prev).sort();
                const nextArray = Array.from(arcCyclesSet).sort();
                return JSON.stringify(prevArray) === JSON.stringify(nextArray) ? prev : arcCyclesSet;
            });
        }
    }, []);

    // const isArchiving = false; // For debugging UI
    // const isUnarchiving = false; // For debugging UI
    const isArchiving = useMemo(() => remoteRows.some(r => ["PENDING", "INPROGRESS"].includes(String(r.archiveStatus || "").toUpperCase())), [remoteRows]);
    const isUnarchiving = useMemo(() => remoteRows.some(r => ["PENDING", "INPROGRESS"].includes(String(r.unarchiveStatus || "").toUpperCase())), [remoteRows]);

    useEffect(() => {
        const interval = setInterval(async () => {
            try {
                const token = await getAccessToken();
                if (token) {
                    // Update: Refresh both Archived list and Submission Tracking (shared with Cycle Management)
                    const tasks = [fetchAndCacheArchivedCycles(token)];
                    if (userEmail) {
                        tasks.push(fetchAndCacheSubmissionTracking(token, userEmail));
                    }
                    await Promise.all(tasks);
                    loadData();
                }
            } catch (e) {
                AppLogger.error("[ArchivedCycles] Polling failed", e);
            }
        }, 10000);
        return () => clearInterval(interval);
    }, [loadData, userEmail]);

    useEffect(() => {
        localStorage.setItem('manuallyArchivedScenarios', JSON.stringify([...archivedScenarios]));
    }, [archivedScenarios]);

    // Scenario modal state
    const [targetActualsCycle, setTargetActualsCycle] = useState(null);
    const [showScenarioArchiveModal, setShowScenarioArchiveModal] = useState(false);





    useEffect(() => {
        const navEntry = performance.getEntriesByType("navigation")[0];
        const isPageRefresh = navEntry?.type === 'reload';

        const checkAndRefresh = async () => {
            const CACHE_TTL_MS = 5 * 60 * 1000;
            const rawArchived = localStorage.getItem('api_cache:archived_cycles');
            let needsFetch = false;

            if (isPageRefresh) {
                needsFetch = true;
            } else if (!rawArchived) {
                needsFetch = true;
            } else {
                try {
                    const obj = safeDecompressAndParse(rawArchived);
                    const ts = Number(obj?.timestamp || 0);
                    if (Date.now() - ts >= CACHE_TTL_MS) {
                        needsFetch = true;
                    }
                } catch {
                    needsFetch = true;
                }
            }

            if (needsFetch) {
                // Background refresh
                setLoading(!rawArchived); // Only show overlay if no cache at all
                try {
                    const token = await getAccessToken();
                    const attrs = await getUserAttributes();
                    if (token && attrs?.email) {
                        await Promise.all([
                            fetchAndCacheSubmissionTracking(token, attrs.email),
                            fetchAndCacheArchivedCycles(token)
                        ]);
                        loadData(); // Reload into state
                    }
                } catch (e) {
                    AppLogger.error("[ArchivedCycles] Fresh fetch failed", e);
                } finally {
                    setLoading(false);
                }
            } else {
                // Fresh, no action needed
            }
        };

        checkAndRefresh();
    }, [loadData]);

    const statsIdx = useMemo(() => ({}), []); // Simplified for now since we use remoteRows primary

    const scenariosForSelectedCycle = useMemo(() => {
        if (!targetActualsCycle) return [];
        const sameCycle = submissionMetadata.filter(r => pickCycle(r) === targetActualsCycle);
        const set = new Set(sameCycle.map(r => pickScenario(r)));
        return Array.from(set).filter(Boolean).sort();
    }, [submissionMetadata, targetActualsCycle]);

    const data = useMemo(() => {
        return remoteRows
            .map(r => {
                let status = "Active";
                const arcSt = String(r.archiveStatus || "").toUpperCase();
                const unarcSt = String(r.unarchiveStatus || "").toUpperCase();

                if (arcSt === "FAILED" || unarcSt === "FAILED") {
                    status = "Failed";
                } else if (arcSt === "COMPLETED" && (unarcSt === "PENDING" || unarcSt === "INPROGRESS")) {
                    status = "Unarchiving";
                } else if (arcSt === "COMPLETED" && (!unarcSt || unarcSt === "")) {
                    status = "Archived";
                } else if ((arcSt === "PENDING" || arcSt === "INPROGRESS") && (!unarcSt || unarcSt === "")) {
                    status = "Archiving";
                } else {
                    // Fallback for Actuals or previous cache logic
                    const nameLow = String(r.name || "").toLowerCase();
                    const isBackendArchived = archivedCycles.has(r.name);
                    const hasArchivedScenarios = Array.from(archivedScenarios).some(key => key.startsWith(`${r.name}||`));
                    if (isBackendArchived || (nameLow.includes("actuals") && hasArchivedScenarios)) {
                        status = "Archived";
                    }
                }

                return {
                    ...r,
                    _start: r.start,
                    _due: r.due,
                    _status: status
                };
            })
            .filter(r => ["Archived", "Archiving", "Unarchiving", "Failed"].includes(r._status));
    }, [remoteRows, archivedCycles, archivedScenarios]);

    const onUnarchive = useCallback(async (id) => {
        const r = data.find(x => x.id === id);
        if (!r) return;

        if (String(r.name || "").toLowerCase().includes("actuals")) {
            setTargetActualsCycle(r.name);
            setShowScenarioArchiveModal(true);
            return;
        }

        try {
            const token = await getAccessToken();
            if (!token) {
                notify("Session expired. Please log in again.", "error");
                return;
            }

            const payload = {
                cycle_id: r.cycleId,
                start_date: r.start,
                end_date: r.due
            };

            await unarchiveCycle(token, r.cycleId, payload);
            notify(`Unarchiving started for: ${r.name}`, "info");

            // Refresh to show status
            await fetchAndCacheArchivedCycles(token);
            loadData();
        } catch (err) {
            AppLogger.error("[ArchivedCycles] Unarchive failed", err);
            notify(`Failed to unarchive cycle: ${err.message || "Unknown error"}`, "error");
        }
    }, [data, loadData]);

    const columns = useMemo(() => ([
        { key: "cycle", header: "Cycle Name", sortable: true, field: "name", render: r => r.name },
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
    ]), []);

    const [sort, setSort] = useState({ key: "start", dir: "desc" });
    const handleSort = (k, d) => setSort({ key: k, dir: d });


    const tableActions = useCallback((r) => (
        <>
            <button
                className="ut-icon"
                title="Unarchive"
                onClick={() => onUnarchive(r.id)}
                disabled={!isCurrentUserAdmin || String(r.name || "").toLowerCase().includes("actuals") || isArchiving || isUnarchiving}
            >
                <RefreshCcw size={18} />
            </button>
        </>
    ), [onUnarchive, isCurrentUserAdmin, archivedCycles]);

    return (
        <LocalizationProvider dateAdapter={AdapterDayjs}>
            <LoggedInParent active="forecast">
                <div className="um-shell um-no-left">
                    <section className="um-right">
                        <div className="um-toolbar">
                            <div className="um-toolbar__flex-start">
                                <SegTabs />
                            </div>
                            <div className="um-toolbar__flex-end">
                                {(isArchiving || isUnarchiving) && (
                                    <span className="um-status-msg">
                                        {isArchiving
                                            ? "Archiving in progress, please wait for it to complete to unarchive another cycle"
                                            : "Unarchiving in progress, please wait for it to complete to unarchive another cycle"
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
                {loading && !initialLoadComplete && <LoadingOverlay message="Loading archived cycles..." />}

                {showScenarioArchiveModal && (
                    <div className="um-modal">
                        <div className="um-modal__backdrop" onClick={() => setShowScenarioArchiveModal(false)} />
                        <div className="um-modal__dialog um-modal__dialog--large" role="dialog" aria-modal="true" aria-labelledby="scenario-modal-title">
                            <div id="scenario-modal-title" className="um-modal__title">Unarchive Scenarios - {targetActualsCycle}</div>
                            <div className="um-modal__body um-modal__body--scenario">
                                <p className="um-modal__desc">
                                    Select the scenarios you want to unarchive from this actuals cycle.
                                </p>
                                <div className="um-scenario-list">
                                    {scenariosForSelectedCycle.length === 0 ? (
                                        <div className="um-empty-state">No scenarios found for this cycle.</div>
                                    ) : (
                                        scenariosForSelectedCycle.map(sc => {
                                            const key = `${targetActualsCycle}||${sc}`;
                                            const isArchived = archivedScenarios.has(key);
                                            // On archived page, we only show/allow unarchiving scenarios that ARE archived
                                            if (!isArchived) return null;

                                            return (
                                                <div key={sc} className="um-scenario-item">
                                                    <span className="um-scenario-name">{sc}</span>
                                                    <button
                                                        className="ut-icon"
                                                        title="Unarchive"
                                                        onClick={() => {
                                                            setArchivedScenarios(prev => {
                                                                const next = new Set(prev);
                                                                next.delete(key);
                                                                return next;
                                                            });
                                                            notify(`Scenario unarchived: ${sc}`, "success");
                                                        }}
                                                    >
                                                        <RefreshCcw size={18} />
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
            </LoggedInParent>
        </LocalizationProvider>
    );
}
