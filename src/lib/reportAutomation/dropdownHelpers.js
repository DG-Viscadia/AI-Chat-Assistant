/**
 * ============================================================
 * DROPDOWN HELPERS
 * ============================================================
 * @file   dropdownHelpers.js
 * @path   src/lib/reportAutomation/dropdownHelpers.js
 * @desc   Pure functions that read from localStorage cache and
 *         return option arrays for each dropdown on the
 *         Report Automation page.
 *
 * IMPORTANT: submission_tracking_raw uses plain JSON.parse()
 *            (it is NOT LZString compressed).
 *
 * RULES / LOGIC DEFINED IN THIS FILE:
 * ──────────────────────────────────────
 *  1. Cache Reading Rule       – getSubmissionTrackingCache(): normalises 2 cache shapes
 *  2. Cycle Sorting Rule       – getCyclesFromCache(): FY year desc + month weight (Jul=1, Oct=2, Jan=3)
 *  3. Status Filter Rule       – getScenarioStatuses(): excludes "Interim" from cache.submissions
 *  4. Asset→Indication Map    – getAssetIndicationsForCycle(): builds asset→indications + "ALL" meta-option
 *  5. Actuals Filter Rule      – getActualsScenarios(): cycle_name must contain "actuals"
 *  6. Aggregator Filter Rule   – getAggregatorScenarioNames/Submissions(): model_type === "AGGREGATOR"
 *  7. I-DXd Direct Submission  – I-DXd bypasses aggregator logic, uses direct submissions
 *  8. Constituent Parsing Rule – parseConstituentForecasts(): parses "Indication - UUID" format
 *  9. Review Table Builder     – buildReviewTableData(): processes forecast + comparator + plan cycles
 *  10. User ID Lookup          – getUserIdFromCache(): matches Cognito email against access list cache
 *
 * EXPORTS:
 *   getSubmissionTrackingCache, getCyclesFromCache, getScenarioStatuses,
 *   getAssetIndicationsForCycle, getActualsScenarios, getAggregatorScenarioNames,
 *   getAggregatorSubmissions, parseConstituentForecasts, buildReviewTableData,
 *   getUserIdFromCache, hasLockedSubmissionsForCycle
 *
 * CONSUMED BY: ReportAutomation.jsx (useMemo hooks), payloadBuilder.js
 * ============================================================
 */

import { CACHE_KEYS, EXCLUDED_STATUSES, IDXD_ASSET_NAME, MODEL_TYPES } from "../config/reportAutomation/constants.js";
import AppLogger from "../AppLogger.js";
import AppCompression from '../AppCompression.js';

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

// ────────────────────────────────────────────────────────────
// 1. Cache Reader
// ────────────────────────────────────────────────────────────

/**
 * Read and parse the submission tracking cache from localStorage.
 *
 * The cache is written by the Submission Tracking page when it fetches data from
 * the backend API. It is stored under the key "api_cache:submission_tracking_raw"
 * as PLAIN JSON (not LZString compressed).
 *
 * The stored JSON has one of two shapes depending on the API response:
 *   Shape A: { data: { submissions: [...], cycle_metadata: [...], AGG_ForecastMapp: [...] } }
 *   Shape B: { data: { value: { submissions: [...], cycle_metadata: [...], ... } } }
 *
 * This function normalises both shapes and returns the inner data object so callers
 * can access `cache.submissions`, `cache.cycle_metadata`, `cache.AGG_ForecastMapp` etc.
 *
 * Called by virtually every other function in this file (getCyclesFromCache,
 * getScenarioStatuses, getAssetIndicationsForCycle, getAggregatorScenarioNames,
 * getAggregatorSubmissions, parseConstituentForecasts, buildReviewTableData).
 *
 * @returns {Object|null} Parsed cache object, or null if not available / parse fails.
 */
export function getSubmissionTrackingCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEYS.SUBMISSION_TRACKING);
    if (!raw) return null;

    const obj = safeDecompressAndParse(raw);
    if (!obj) return null;
    let rawData = obj?.data;
    if (!rawData) return null;

    // Handle wrapped shape: { data: { value: {...} } }
    if (rawData.value && typeof rawData.value === "object") {
      rawData = rawData.value;
    }

    return rawData;
  } catch (error) {
    AppLogger.error("[dropdownHelpers] Error reading submission tracking cache:", error);
    return null;
  }
}

// ────────────────────────────────────────────────────────────
// 2. Cycle Options
// ────────────────────────────────────────────────────────────

/**
 * Extract all forecast cycles from cache, sorted descending by FY (newest first).
 *
 * Reads `cache.cycle_metadata` — an array of objects with `cycle_name` (or `name`).
 * De-duplicates and sorts using a custom comparator:
 *
 *   1. Parse fiscal year: FY25 → 25, FY24 → 24. Higher year comes first.
 *   2. Within the same year, sort by month token:
 *        "Jul" → weight 1, "Oct" → weight 2, "Jan" → weight 3
 *      Higher weight comes first in descending order, so the final order is:
 *        FY25 Jan LE → FY25 Oct LE → FY25 Jul LE → FY24 Jan LE → ...
 *
 * The returned array feeds the "Forecast Cycle" dropdown (activeCycleOptions useMemo)
 * and the "Comparator Cycle" dropdown (activeComparatorOptions useMemo).
 * The comparator auto-populate logic picks the NEXT item in this sorted array.
 *
 * @returns {Array<string>} e.g. ["FY25 Jan LE", "FY25 Oct LE", "FY24 Jul LE", ...]
 */
export function getCyclesFromCache() {
  const cache = getSubmissionTrackingCache();
  if (!cache) return [];

  const cycleMetadata = cache.cycle_metadata;
  if (!cycleMetadata || !Array.isArray(cycleMetadata)) return [];

  const cycleNames = cycleMetadata
    .map(c => c.cycle_name || c.name || "")
    .filter(Boolean);

  // De-duplicate
  const unique = [...new Set(cycleNames)];

  // Sort descending by FY year, then by month within the same year
  const parseYear = (name) => {
    const m = name.match(/FY(\d{2})/i);
    return m ? parseInt(m[1], 10) : 0;
  };

  const parseMonth = (name) => {
    const lower = name.toLowerCase();
    if (lower.includes("jul")) return 1;
    if (lower.includes("oct")) return 2;
    if (lower.includes("jan")) return 3;
    return 0;
  };

  unique.sort((a, b) => {
    const yearDiff = parseYear(b) - parseYear(a);
    if (yearDiff !== 0) return yearDiff;
    return parseMonth(b) - parseMonth(a);
  });

  return unique;
}

// ────────────────────────────────────────────────────────────
// 3. Scenario Status Options
// ────────────────────────────────────────────────────────────

/**
 * Get unique scenario statuses from all submissions in cache, excluding "Interim".
 *
 * Reads `cache.submissions[].status`, collects unique values, and filters out
 * any status whose lowercase matches the EXCLUDED_STATUSES list (currently ["interim"]).
 *
 * Returned values populate the "Scenario Status" dropdown.
 * Typical values: ["Draft", "Locked", "Final", "Submitted"].
 *
 * For MBR decks, the component auto-selects "Locked" and disables the dropdown
 * (see MBR_RULES.lockedStatus).
 *
 * @returns {Array<string>} Unique status strings
 */
export function getScenarioStatuses() {
  const cache = getSubmissionTrackingCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];

  const statuses = [...new Set(
    submissions
      .map(s => s.status || "")
      .filter(Boolean)
      .filter(status => !EXCLUDED_STATUSES.includes(status.toLowerCase()))
  )];

  return statuses;
}

// ────────────────────────────────────────────────────────────
// 4. Asset → Indication Mapping
// ────────────────────────────────────────────────────────────

/**
 * Build a map of asset name → array of indications for a given cycle + status + asset.
 *
 * Scans `cache.submissions` and collects the `sub_indication` field for each submission
 * that matches the provided cycle, status, and optionally a specific asset name.
 * Accumulates unique indications per asset into a Set, then converts to arrays.
 *
 * If an asset has MORE than 1 unique indication, "ALL" is prepended to the array
 * as a convenience meta-option (the UI uses it to select/deselect everything).
 *
 * Returned map feeds:
 *   - activeIndicationOptions useMemo → populates the Indication multi-select dropdown
 *   - handleFilterChange (key === "asset" && deckId === "mbr") → auto-selects all indications
 *   - handleFilterChange (key === "scenarioName") → auto-selects all indications
 *   - handleFilterChange (key === "indication") → ALL toggle logic
 *
 * @param {string} cycleName       - Forecast cycle name (e.g. "FY25 Jan LE")
 * @param {string} [scenarioStatus] - Optional status filter (e.g. "Locked")
 * @param {string} [assetFilter]    - Optional asset filter (e.g. "ENHERTU")
 * @returns {Object} { [assetName]: string[] }  e.g. { "ENHERTU": ["ALL", "HER2+ mBC", "HER2+ TAL"] }
 */
export function getAssetIndicationsForCycle(cycleName, scenarioStatus, assetFilter) {
  const cache = getSubmissionTrackingCache();
  if (!cache) return {};

  const submissions = cache.submissions || [];

  const assetMap = {};

  submissions.forEach(s => {
    const subCycle = s.cycle_name || s.cycle || "";
    const subAsset = s.asset || "";
    const subStatus = s.status || "";
    const subIndication = s.sub_indication || "";

    if (subCycle !== cycleName) return;
    if (scenarioStatus && subStatus !== scenarioStatus) return;
    if (assetFilter && subAsset !== assetFilter) return;
    if (!subIndication) return;

    if (!assetMap[subAsset]) {
      assetMap[subAsset] = new Set();
    }
    assetMap[subAsset].add(subIndication);
  });

  // Convert Sets to arrays, prepend "ALL" if > 1
  const result = {};
  Object.keys(assetMap).forEach(asset => {
    const arr = [...assetMap[asset]];
    if (arr.length > 1) {
      result[asset] = ["ALL", ...arr];
    } else {
      result[asset] = arr;
    }
  });

  return result;
}

// ────────────────────────────────────────────────────────────
// 5. Actuals Scenario Options
// ────────────────────────────────────────────────────────────

/**
 * Get actuals scenario names for a given asset.
 *
 * Actuals submissions are identified by `cycle_name` containing the word "actuals"
 * (case-insensitive). These represent historical/realised data rather than forecasts.
 * The user picks one to overlay actual values on the generated slides.
 *
 * The returned array feeds the "Actuals Scenario" dropdown.
 * For I-DXd, this returns [] because I-DXd has no actuals submissions
 * (the dropdown is disabled via isActualsDisabled() in dropdownRules.js).
 *
 * @param {string} assetName - e.g. "ENHERTU", "I-DXd"
 * @returns {Array<string>} Unique scenario names (e.g. ["Base", "Upside"])
 */
export function getActualsScenarios(assetName) {
  const cache = getSubmissionTrackingCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];

  const scenarios = [...new Set(
    submissions
      .filter(s => {
        const cycleName = (s.cycle_name || s.cycle || "").toLowerCase();
        const asset = s.asset || "";
        return cycleName.includes("actuals") && asset === assetName;
      })
      .map(s => s.scenario_name || s.scenario || "")
      .filter(Boolean)
  )];

  return scenarios;
}

// ────────────────────────────────────────────────────────────
// 6. Aggregator Scenario Names
// ────────────────────────────────────────────────────────────

/**
 * Get scenario names for aggregator submissions (populates the "Scenario Name" dropdown).
 *
 * Normal flow: filters `cache.submissions` for rows where
 *   status === scenarioStatus AND cycle_name === cycleName AND asset === assetName
 *   AND model_type === "AGGREGATOR"
 * then extracts unique `scenario_name` values.
 *
 * I-DXd EXCEPTION: I-DXd has no aggregator model, so instead of filtering by
 * model_type === "AGGREGATOR", it returns scenario names from ALL direct submissions
 * matching the status + cycle + asset criteria.
 *
 * @param {string} scenarioStatus - e.g. "Locked"
 * @param {string} cycleName      - e.g. "FY25 Jan LE"
 * @param {string} assetName      - e.g. "ENHERTU" or "I-DXd"
 * @returns {Array<string>} Unique scenario names (e.g. ["Base", "Upside"])
 */
export function getAggregatorScenarioNames(scenarioStatus, cycleName, assetName) {
  const cache = getSubmissionTrackingCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];

  // I-DXd EXCEPTION: No aggregator — get direct submission scenarios
  if (assetName === IDXD_ASSET_NAME) {
    const scenarios = [...new Set(
      submissions
        .filter(s => {
          const matchesStatus = (s.status || "") === scenarioStatus;
          const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
          const matchesAsset = (s.asset || "") === assetName;
          return matchesStatus && matchesCycle && matchesAsset;
        })
        .map(s => s.scenario_name || s.scenario || "")
        .filter(Boolean)
    )];
    return scenarios;
  }

  // Normal: Filter for AGGREGATOR model_type
  const scenarios = [...new Set(
    submissions
      .filter(s => {
        const matchesStatus = (s.status || "") === scenarioStatus;
        const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
        const matchesAsset = (s.asset || "") === assetName;
        const isAggregator = (s.model_type || "").toUpperCase() === MODEL_TYPES.AGGREGATOR;
        return matchesStatus && matchesCycle && matchesAsset && isAggregator;
      })
      .map(s => s.scenario_name || s.scenario || "")
      .filter(Boolean)
  )];

  return scenarios;
}

// ────────────────────────────────────────────────────────────
// 7. Aggregator Submissions
// ────────────────────────────────────────────────────────────

/**
 * Get full aggregator submission objects for a given status + cycle + asset + scenario.
 *
 * Unlike getAggregatorScenarioNames (which returns just names), this returns the
 * complete submission objects so callers can access `forecast_id`, `scenario_name`, etc.
 *
 * Used by buildReviewTableData() to:
 *   1. Get aggregator forecast IDs → pass to parseConstituentForecasts()
 *   2. Build aggregator rows in the review table
 *   3. Store aggregator objects in filteredData.aggregators for the API payload
 *
 * I-DXd EXCEPTION: immediately returns [] because I-DXd has no aggregator model.
 * I-DXd submissions are handled via the direct-submission code path instead.
 *
 * @param {string} scenarioStatus   - e.g. "Locked"
 * @param {string} cycleName        - e.g. "FY25 Jan LE"
 * @param {string} asset            - e.g. "ENHERTU" or "I-DXd"
 * @param {string|null} scenarioName - scenario to match, or null to match all scenarios
 * @returns {Array<Object>} Full submission objects with forecast_id, scenario_name, etc.
 */
export function getAggregatorSubmissions(scenarioStatus, cycleName, asset, scenarioName) {
  if (asset === IDXD_ASSET_NAME) return [];

  const cache = getSubmissionTrackingCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];

  return submissions.filter(s => {
    const matchesStatus = (s.status || "") === scenarioStatus;
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
    const matchesAsset = (s.asset || "") === asset;
    const isAggregator = (s.model_type || "").toUpperCase() === MODEL_TYPES.AGGREGATOR;
    const matchesScenario = scenarioName
      ? (s.scenario_name || s.scenario || "") === scenarioName
      : true;

    return matchesStatus && matchesCycle && matchesAsset && isAggregator && matchesScenario;
  });
}

// ────────────────────────────────────────────────────────────
// 8. Parse Constituent Forecasts
// ────────────────────────────────────────────────────────────

/**
 * Parse constituent (child) forecast IDs from the AGG_ForecastMapp cache entries.
 *
 * The AGG_ForecastMapp is an array stored in `cache.AGG_ForecastMapp` that maps
 * aggregator forecast IDs to their constituent (individual indication-level) forecasts.
 *
 * Each mapping entry has:
 *   - aggregator_forecast_id  → the aggregator's forecast UUID
 *   - constituent_forecast_id → string in format "IndicationName - UUID"
 *     e.g. "HER2+ mBC - abc-123-def-456"
 *
 * This function:
 *   1. For each aggregator forecast ID, finds matching rows in AGG_ForecastMapp
 *      (handles with/without "forecast_" prefix)
 *   2. Parses the "IndicationName - UUID" format to extract indication and forecastId
 *   3. Returns an array of { indication, forecastId, aggregatorForecastId }
 *
 * The returned constituent IDs are:
 *   - Added to the review table as individual indication rows
 *   - Included in the API payload's forecast_ids array
 *
 * NOT used for I-DXd (I-DXd has no aggregator, so no AGG_ForecastMapp entries).
 *
 * @param {Array<string>} aggregatorForecastIds - Aggregator forecast UUIDs to look up
 * @returns {Array<{ indication: string, forecastId: string, aggregatorForecastId: string }>}
 */
export function parseConstituentForecasts(aggregatorForecastIds) {
  const cache = getSubmissionTrackingCache();
  if (!cache || !cache.AGG_ForecastMapp) return [];

  const mappings = cache.AGG_ForecastMapp;
  if (!Array.isArray(mappings)) return [];

  const results = [];

  aggregatorForecastIds.forEach(aggId => {
    const matching = mappings.filter(m => {
      const mappedAggId = m.aggregator_forecast_id || m.agg_forecast_id || "";
      // Match with or without "forecast_" prefix
      return mappedAggId === aggId ||
        mappedAggId === `forecast_${aggId}` ||
        `forecast_${mappedAggId}` === aggId;
    });

    matching.forEach(m => {
      const constituentId = m.constituent_forecast_id || "";
      // Parse "IndicationName - UUID" format
      const dashIndex = constituentId.indexOf(" - ");
      if (dashIndex === -1) return;

      const indication = constituentId.substring(0, dashIndex).trim();
      const forecastId = constituentId.substring(dashIndex + 3).trim();

      if (indication && forecastId) {
        results.push({
          indication,
          forecastId,
          aggregatorForecastId: aggId,
        });
      }
    });
  });

  return results;
}

// ────────────────────────────────────────────────────────────
// 9. Build Review Table Data
// ────────────────────────────────────────────────────────────

/**
 * Build the review table data based on current filters.
 *
 * This is the MAIN data-processing function for the Report Automation page.
 * It takes the user's current filter selections and produces:
 *   - tableData    → array of row objects rendered in the review table (configStep 1)
 *   - filteredData → structured data passed to the API payload builder
 *
 * Processing steps:
 *   1. Collect all cycles to process: forecast cycle + comparator + planCycle (de-duplicated)
 *   2. For each cycle, determine the status and scenarioName to use:
 *      - Forecast cycle uses the user-selected status and scenario
 *      - Auto-populated cycles (comparator/plan) always use "Locked" status and no scenario filter
 *   3. Two code paths per cycle:
 *      a. I-DXd path: filter cache.submissions directly (no aggregator), build rows from matches
 *      b. Normal path: get aggregator submissions → extract forecast IDs → parse constituents
 *         from AGG_ForecastMapp → build aggregator + constituent rows
 *   4. Sort all rows by cycle then indication
 *   5. Package into filteredData with cycles[], constituents{}, aggregators{} for the payload builder
 *
 * The returned `filteredData` is stored in component state (`filteredSubmissionsData`) and
 * consumed by handleNext() → extractForecastIds() → buildReportPayload().
 *
 * @param {Object} filters - Current filter state { scenarioStatus, cycle, comparator, planCycle,
 *                            asset, scenarioName, actualsScenario, indication }
 * @returns {{ tableData: Array, filteredData: Object|null }}
 */
export function buildReviewTableData(filters) {
  const { scenarioStatus, cycle, comparator, planCycle, asset, scenarioName, actualsScenario, indication } = filters;

  if (!scenarioStatus || !cycle || !asset || !scenarioName) {
    return { tableData: [], filteredData: null };
  }

  const cache = getSubmissionTrackingCache();
  if (!cache) {
    return { tableData: [], filteredData: null };
  }

  const submissions = cache.submissions || [];

  // Collect all cycles to process (de-duplicated)
  const cyclesToProcess = [cycle];
  if (comparator && comparator.trim() !== "") cyclesToProcess.push(comparator);
  if (planCycle && planCycle.trim() !== "") cyclesToProcess.push(planCycle);
  const uniqueCycles = [...new Set(cyclesToProcess)];

  const reviewData = [];
  const allConstituents = {};
  const allAggregators = {};

  const isIDXd = asset === IDXD_ASSET_NAME;

  uniqueCycles.forEach(cycleName => {
    // Auto-populated cycles (comparator/plan) always use "Locked" status
    const isAutopopulatedCycle = cycleName === planCycle || cycleName === comparator;
    const statusForThisCycle = isAutopopulatedCycle ? "Locked" : scenarioStatus;
    const scenarioNameForThisCycle = isAutopopulatedCycle ? null : scenarioName;

    // ========== I-DXd: Direct Submissions ==========
    if (isIDXd) {
      const directSubmissions = submissions.filter(s => {
        const matchesStatus = (s.status || "") === statusForThisCycle;
        const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
        const matchesAsset = (s.asset || "") === asset;
        const matchesScenario = scenarioNameForThisCycle
          ? (s.scenario_name || s.scenario || "") === scenarioNameForThisCycle
          : true;

        if (indication && indication.length > 0) {
          const subIndication = s.sub_indication || "";
          return matchesStatus && matchesCycle && matchesAsset && matchesScenario && indication.includes(subIndication);
        }

        return matchesStatus && matchesCycle && matchesAsset && matchesScenario;
      });

      allConstituents[cycleName] = directSubmissions.map(s => {
        let fId = s.forecast_id || s.id;
        if (typeof fId === "string" && fId.startsWith("forecast_")) {
          fId = fId.replace(/^forecast_/, "");
        }
        return {
          indication: s.sub_indication || "",
          forecastId: fId,
          aggregatorForecastId: null,
        };
      });

      directSubmissions.forEach(s => {
        let fId = s.forecast_id || s.id;
        if (typeof fId === "string" && fId.startsWith("forecast_")) {
          fId = fId.replace(/^forecast_/, "");
        }
        reviewData.push({
          cycle: cycleName,
          indication: s.sub_indication || "",
          scenarioName: s.scenario_name || s.scenario || "",
          actualsScenario: actualsScenario || "N/A",
          forecastId: fId,
          aggregatorForecastId: null,
          isAggregator: false,
        });
      });

      return; // skip aggregator logic for I-DXd
    }

    // ========== Normal: Aggregator Path ==========
    const aggregators = getAggregatorSubmissions(statusForThisCycle, cycleName, asset, scenarioNameForThisCycle);
    if (aggregators.length === 0) return;

    allAggregators[cycleName] = aggregators;

    const aggForecastIds = aggregators.map(agg => agg.forecast_id || agg.id).filter(Boolean);
    const constituents = parseConstituentForecasts(aggForecastIds);
    if (constituents.length === 0) return;

    allConstituents[cycleName] = constituents;

    // Aggregator rows
    aggregators.forEach(agg => {
      const aggForecastId = agg.forecast_id || agg.id;
      const cleanId = typeof aggForecastId === "string" && aggForecastId.startsWith("forecast_")
        ? aggForecastId.replace(/^forecast_/, "")
        : aggForecastId;

      reviewData.push({
        cycle: cycleName,
        indication: "AGGREGATOR",
        scenarioName: agg.scenario_name || agg.scenario || "",
        actualsScenario: actualsScenario || "N/A",
        forecastId: cleanId,
        aggregatorForecastId: cleanId,
        isAggregator: true,
      });
    });

    // Constituent rows
    constituents.forEach(constituent => {
      const forecastIdWithPrefix = `forecast_${constituent.forecastId}`;
      const submission = submissions.find(s => {
        const subForecastId = s.forecast_id || s.id || "";
        return subForecastId === forecastIdWithPrefix;
      });

      if (submission) {
        reviewData.push({
          cycle: cycleName,
          indication: constituent.indication,
          scenarioName: submission.scenario_name || submission.scenario || "",
          actualsScenario: actualsScenario || "N/A",
          forecastId: constituent.forecastId,
          aggregatorForecastId: constituent.aggregatorForecastId,
        });
      }
    });
  });

  // Sort by cycle, then indication
  const sortedData = reviewData.sort((a, b) => {
    const cycleCompare = a.cycle.localeCompare(b.cycle);
    if (cycleCompare !== 0) return cycleCompare;
    return a.indication.localeCompare(b.indication);
  });

  const filteredData = {
    cycles: uniqueCycles,
    constituents: allConstituents,
    aggregators: allAggregators,
    reviewData: sortedData,
    filters: {
      scenarioStatus,
      cycle,
      comparator: comparator || null,
      planCycle: planCycle || null,
      asset,
      indication,
      actualsScenario,
    },
  };

  return { tableData: sortedData, filteredData };
}

// ────────────────────────────────────────────────────────────
// 10. User ID from Cache
// ────────────────────────────────────────────────────────────

/**
 * Get the logged-in user's numeric ID from the user access list cache.
 *
 * Steps:
 *   1. Calls getUserAttributes() (from auth.js) to get the current Cognito user's email
 *   2. Reads "api_cache:user_access_list_raw" from localStorage (plain JSON)
 *   3. Parses the access list array (handles both `data.value` and `data` shapes)
 *   4. Finds the user object whose email matches (case-insensitive)
 *   5. Returns user.id / user.Id / user.user_id
 *
 * The returned ID is included as `user_id` in the report-generation API payload
 * and used to fetch report history (getReportHistory API call).
 *
 * Uses dynamic import() for auth.js to avoid circular dependency issues.
 *
 * @returns {Promise<string|null>} The user's numeric ID, or null if not found
 */
export async function getUserIdFromCache() {
  try {
    // Lazy-import auth functions to avoid circular deps
    const { getUserAttributes } = await import("../api/auth.js");

    const userAttributes = await getUserAttributes();
    const currentEmail = userAttributes?.email;
    if (!currentEmail) {
      AppLogger.warn("[dropdownHelpers] No current user email found");
      return null;
    }

    const raw = localStorage.getItem(CACHE_KEYS.USER_ACCESS_LIST);
    if (!raw) return null;

    const parsed = safeDecompressAndParse(raw);
    if (!parsed) return null;
    const accessList = parsed?.data?.value || parsed?.data || [];

    if (!Array.isArray(accessList)) return null;

    const user = accessList.find(u => {
      const email = (u.email || u.Email || "").toLowerCase();
      return email === currentEmail.toLowerCase();
    });

    if (user) {
      return user.id || user.Id || user.user_id || null;
    }

    AppLogger.warn("[dropdownHelpers] User not found in cache for email:", currentEmail);
    return null;
  } catch (error) {
    AppLogger.error("[dropdownHelpers] Error fetching user ID from cache:", error);
    return null;
  }
}

// ────────────────────────────────────────────────────────────
// 11. Locked Submissions Validation
// ────────────────────────────────────────────────────────────

/**
 * Check whether a given cycle has at least one submission with "Locked" status.
 *
 * Comparator and Plan cycles are always rendered using Locked data by
 * buildReviewTableData(). If no Locked submissions exist for the derived
 * cycle name the backend will return empty slides, so the UI needs to warn
 * the user and show a "-" dash instead of the cycle name.
 *
 * Scans cache.submissions for any row where:
 *   status === "Locked"  AND  cycle_name (or cycle) === cycleName
 *
 * @param {string} cycleName - e.g. "FY25 Oct LE" or "FY25 Plan"
 * @returns {boolean} true if ≥1 Locked submission exists for this cycle
 */
export function hasLockedSubmissionsForCycle(cycleName) {
  if (!cycleName || cycleName.trim() === "") return false;

  const cache = getSubmissionTrackingCache();
  if (!cache) return false;

  const submissions = cache?.submissions || [];
  return submissions.some(s => {
    const status = (s.status || "").trim();
    const cycle = (s.cycle_name || s.cycle || "").trim();
    return status === "Locked" && cycle === cycleName;
  });
}
