/**
 * Utility functions for Cycle Management and Archiving
 */

import dayjs from "dayjs";

/**
 * Format ISO date string to MM/DD/YYYY
 */
export const fmtDate = (iso) => {
    if (!iso) return "";
    const d = new Date(iso + "T00:00:00");
    return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
};

/**
 * Add ordinal suffix to numbers (1st, 2nd, etc)
 */
export const ordinal = (n) => {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/**
 * Pretty date for display e.g., "1st Feb, 2025"
 */
const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtPretty = (iso) => {
    if (!iso) return "";
    const d = new Date(iso + "T00:00:00");
    return `${ordinal(d.getDate())} ${MONTH_ABBR[d.getMonth()]}, ${d.getFullYear()}`;
};

/**
 * Normalize dayjs value to YYYY-MM-DD
 */
export const toIso = (val) => {
    if (!val) return "";
    const d = dayjs(val);
    return d.isValid() ? d.format("YYYY-MM-DD") : "";
};

/**
 * Calculate days since a given ISO date
 */
export const daysSince = (isoDate) => {
    if (!isoDate) return 0;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const due = new Date(isoDate + "T00:00:00");
    return Math.floor((today - due) / 86400000);
};

/* ---------- Normalization Pickers ---------- */
export const norm = (v) => String(v ?? "").trim();
export const pickCycle = (r) => norm(r.cycle_name || r.cycle || r.cycleName || r.Cycle);
export const pickAsset = (r) => norm(r.asset_name || r.asset || r.assetName || r.Asset || r.AssetName || r.drug || r.Drug);
export const pickSubIndication = (r) => norm(r.sub_indication || r.subindication || r.subIndication || r.sub_indication || r.subInd || "");
export const pickScenario = (r) => norm(r.scenario_name || r.scenario || r.Scenario || "");
export const pickStatus = (r) => norm(r.status || r.Status).toLowerCase();

/**
 * Determine the color tone for a status string
 */
export const statusTone = (s) =>
    s === "Ongoing" ? "green" :
        s === "Completed" ? "blue" :
            s === "Delayed" || s === "Failed" ? "red" :
                s === "Not Started" ? "yellow" :
                    s === "Archiving" || s === "Unarchiving" ? "orange" :
                        s === "Archived" ? "gray" :
                            "gray";

/**
 * Compute the display status for a cycle row
 */
export const computeCycleStatus = (row, statsIdx = {}, archivedSet = null) => {
    const arcSt = String(row.archiveStatus || "").toUpperCase();
    const unarcSt = String(row.unarchiveStatus || "").toUpperCase();

    if (arcSt === "COMPLETED" || (archivedSet && archivedSet.has(row.name))) return "Archived";
    if (arcSt === "PENDING" || arcSt === "INPROGRESS") return "Archiving";
    if (unarcSt === "PENDING" || unarcSt === "INPROGRESS") return "Unarchiving";

    const apiNum = row._submittedModels;
    const apiDen = row._totalModels;

    const stats = statsIdx[row.name] || statsIdx[row.cycle] || { num: 0, den: 0 };
    const hasApi = (typeof apiNum === 'number') && (typeof apiDen === 'number');

    const num = hasApi ? apiNum : (stats.num || 0);
    const den = hasApi ? apiDen : (stats.den || 0);

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const startIso = row._start || row.start || null;
    const start = startIso ? new Date(startIso + "T00:00:00") : null;
    const dueIso = row._due || row.due || null;
    const due = dueIso ? new Date(dueIso + "T23:59:59") : null;

    if (start && today < start) return "Not Started";
    if (num === den) return "Completed";
    if (due && today > due && num < den) return "Delayed";
    return "Ongoing";
};

/**
 * Normalize raw cycle metadata into table-friendly objects
 */
export const normalizeCyclesVal = (cycleMetadata) => {
    if (!Array.isArray(cycleMetadata)) return [];

    const toYYYYMMDD = (isoString) => {
        if (!isoString) return null;
        try {
            const date = new Date(isoString);
            if (isNaN(date.getTime())) return null;
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        } catch { return null; }
    };

    return cycleMetadata.map((r, i) => {
        const name = r.cycle_name || r.name || "";
        const startRaw = r.cycle_start_time || r.start_date || r.start || null;
        const dueRaw = r.cycle_end_time || r.end_date || r.due_date || r.due || null;
        const start = toYYYYMMDD(startRaw);
        const due = toYYYYMMDD(dueRaw);
        const createdBy = r.created_by || r.createdBy || "";
        const cycleId = r.cycle_id || r.gcm_id || r.id || null;
        const totalModels = Number(r.total_models) || 0;
        const submittedModels = Number(r.submitted_models) || 0;

        return {
            id: i + 1,
            cycleId,
            uid: r.uid,
            name,
            createdBy,
            start,
            due,
            _totalModels: totalModels,
            _submittedModels: submittedModels,
            backendStatus: r.status,
            archiveStatus: r.archive_status,
            unarchiveStatus: r.unarchive_status
        };
    }).filter(r => r.name);
};
