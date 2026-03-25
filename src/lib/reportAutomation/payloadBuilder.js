/**
 * ============================================================
 * PAYLOAD BUILDER
 * ============================================================
 * @file   payloadBuilder.js
 * @path   src/lib/reportAutomation/payloadBuilder.js
 * @desc   Builds the API request body for report generation from
 *         the filter state + cached data. Also extracts actuals IDs,
 *         forecast IDs, and handles all the I-DXd exception logic.
 *
 * RULES / LOGIC DEFINED IN THIS FILE:
 * ──────────────────────────────────────
 *  1. Forecast ID Extraction   – extractForecastIds(): collects constituent + aggregator IDs, de-dupes
 *  2. Actuals ID Lookup        – getActualsId(): finds actuals forecast UUID from cache
 *  3. Indication Processing    – processIndicationsForAPI(): removes "ALL", maps display→API names
 *  4. Payload Assembly         – buildReportPayload(): assembles complete API POST body
 *  5. Conditional Field Rule   – comparator-cycle + plan-cycle added only if non-empty
 *  6. Report History Entry     – buildNewReportEntry(): creates the local history object
 *  7. QC Logging               – logPayloadQC(): formatted payload dump via AppLogger
 *
 * EXPORTS:
 *   extractForecastIds, getActualsId, processIndicationsForAPI,
 *   buildReportPayload, buildNewReportEntry, logPayloadQC
 *
 * CONSUMED BY: ReportAutomation.jsx (handleNext)
 * ============================================================
 */

import { getSubmissionTrackingCache } from "./dropdownHelpers.js";
import AppLogger from "../AppLogger.js";
import { getApiDeckType, getApiTemplateCategory } from "../../config/reportAutomation/categoryConfig.js";
import { CONDITIONAL_PAYLOAD_FIELDS, deriveCyFy } from "../../config/reportAutomation/apiPayloadConfig.js";
import { mapIndicationForAPI, generateUUID, stripForecastPrefix, START_YEARS } from "../../config/reportAutomation/constants.js";
import { validateForecastIds } from "../../config/reportAutomation/validationRules.js";

// ────────────────────────────────────────────────────────────
// 1. Extract Forecast IDs from filteredSubmissionsData
// ────────────────────────────────────────────────────────────

/**
 * Extract all unique forecast IDs from the review-table's filteredSubmissionsData.
 *
 * Called in handleNext() after the user clicks "Generate Report".
 * Iterates over each cycle in filteredSubmissionsData.cycles and collects:
 *   - Constituent forecast IDs from filteredSubmissionsData.constituents[cycle]
 *     (for I-DXd these are direct-submission IDs; for others, parsed from AGG_ForecastMapp)
 *   - Aggregator forecast IDs from filteredSubmissionsData.aggregators[cycle]
 *     (stripped of "forecast_" prefix via stripForecastPrefix)
 *
 * De-duplicates with Set and returns as array.
 * These IDs become payload.forecast_ids in the API request.
 *
 * If this returns [], the report CANNOT be generated (validated by validateForecastIds).
 *
 * @param {Object} filteredSubmissionsData - Output of buildReviewTableData().filteredData
 * @returns {Array<string>} De-duplicated forecast UUIDs (without "forecast_" prefix)
 */
export function extractForecastIds(filteredSubmissionsData) {
  if (!filteredSubmissionsData?.cycles) return [];

  const constituentIds = [];
  const aggregatorIds = [];

  filteredSubmissionsData.cycles.forEach(cycleName => {
    // Constituent forecast IDs
    const constituents = filteredSubmissionsData.constituents[cycleName] || [];
    constituents.forEach(c => {
      if (c.forecastId) constituentIds.push(c.forecastId);
    });

    // Aggregator forecast IDs
    const aggregators = filteredSubmissionsData.aggregators[cycleName] || [];
    aggregators.forEach(agg => {
      let aggId = agg.forecast_id || agg.id;
      aggId = stripForecastPrefix(aggId);
      if (aggId) aggregatorIds.push(aggId);
    });
  });

  const all = [...constituentIds, ...aggregatorIds];
  return [...new Set(all)];
}

// ────────────────────────────────────────────────────────────
// 2. Extract Actuals ID
// ────────────────────────────────────────────────────────────

/**
 * Get the actuals forecast ID from cache for the selected actuals scenario + asset.
 *
 * Looks up `cache.submissions` for a row where:
 *   - cycle_name contains "actuals" (case-insensitive)
 *   - scenario_name matches the selected actualsScenario
 *   - asset matches the selected asset
 * Then extracts and returns the forecast_id (with "forecast_" prefix stripped).
 *
 * The returned ID becomes payload.actuals_id in the API request.
 * The backend uses it to overlay historical actuals data on the generated slides.
 *
 * Returns "" if no matching submission is found or if actualsScenario is empty.
 * (I-DXd never has actuals, so this will always return "" for I-DXd.)
 *
 * @param {string} actualsScenario - Selected actuals scenario name (e.g. "Base")
 * @param {string} asset           - Selected asset name (e.g. "ENHERTU")
 * @returns {string} Actuals forecast UUID (prefix stripped), or "" if not found
 */
export function getActualsId(actualsScenario, asset) {
  if (!actualsScenario) return "";

  const cache = getSubmissionTrackingCache();
  if (!cache) return "";

  const submissions = cache.submissions || [];

  const actualsSubmission = submissions.find(s => {
    const cycleName = (s.cycle_name || s.cycle || "").toLowerCase();
    const scenarioName = s.scenario_name || s.scenario || "";
    const subAsset = s.asset || "";
    return cycleName.includes("actuals") &&
           scenarioName === actualsScenario &&
           subAsset === asset;
  });

  if (!actualsSubmission) return "";

  let actualsId = actualsSubmission.forecast_id || actualsSubmission.id || "";
  actualsId = stripForecastPrefix(actualsId);
  return actualsId;
}

// ────────────────────────────────────────────────────────────
// 3. Process Indication Array
// ────────────────────────────────────────────────────────────

/**
 * Process the indication array for the API payload.
 *
 * Two transformations:
 *   1. Remove "ALL" – this is a UI-only meta-option used to select/deselect everything.
 *      When "ALL" is checked, the array contains ["ALL", "HER2+ mBC", "HER2+ TAL", ...]
 *      so removing "ALL" still leaves all the actual indication values.
 *   2. Map display names to API names using INDICATION_DISPLAY_TO_API_MAP.
 *      e.g. "HER2+ TAL" → "HER2+ Pan Tumors" (backend expects the canonical name).
 *
 * The returned array becomes payload.indication in the API request.
 *
 * @param {Array<string>} indications - Selected indications from filters.indication
 * @returns {Array<string>} API-ready indication names
 */
export function processIndicationsForAPI(indications) {
  if (!indications || indications.length === 0) return [];

  return indications
    .filter(ind => ind !== "ALL")
    .map(ind => mapIndicationForAPI(ind));
}

// ────────────────────────────────────────────────────────────
// 4. Build Report Payload
// ────────────────────────────────────────────────────────────

/**
 * Build the complete API payload for the generateReport() API call.
 *
 * Assembles all the data the backend needs to generate a PowerPoint report:
 *   - request_id / data-id     → generated UUID
 *   - user_id                  → from getUserIdFromCache()
 *   - actuals_id               → from getActualsId()
 *   - forecast_ids             → from extractForecastIds()
 *   - deck-type / slide-group  → from DECK_SLIDE_MAPPING via categoryConfig helpers
 *   - indication               → processed via processIndicationsForAPI()
 *   - cycle / asset / base-year / cy-fy → directly from filters state
 *   - comparator-cycle (optional) → from filters.comparator if non-empty
 *   - plan-cycle (optional)       → from filters.planCycle if non-empty
 *
 * Conditional fields are controlled by CONDITIONAL_PAYLOAD_FIELDS in apiPayloadConfig.js.
 * If a conditional field's include() returns false, the key is omitted entirely.
 *
 * The returned object is passed directly to generateReport(token, payload) in apiService.js.
 *
 * @param {Object} params
 * @param {string}       params.requestUUID   - Generated UUID for this request
 * @param {string|number} params.userId       - User's numeric ID from cache
 * @param {string}       params.actualsId     - Actuals forecast UUID or ""
 * @param {Array<string>} params.forecastIds  - Array of forecast UUIDs
 * @param {string}       params.categoryId    - "le", "plan", "af", "mbr"
 * @param {string}       params.subCategoryId - "brand-summary", "indication-summary", "leadership"
 * @param {Object}       params.filters       - Current filter state from component
 * @returns {Object} Complete API payload ready for POST
 */
export function buildReportPayload({
  requestUUID,
  userId,
  actualsId,
  forecastIds,
  categoryId,
  subCategoryId,
  filters,
  outputFileName,
}) {
  const deckType = getApiDeckType(categoryId);
  const slideGroup = getApiTemplateCategory(categoryId, subCategoryId);
  const indicationArray = processIndicationsForAPI(filters.indication);

  const payload = {
    request_id: requestUUID,
    user_id: userId || 1,
    actuals_id: actualsId || "",
    forecast_ids: forecastIds,
    "data-id": requestUUID,
    "deck-type": deckType,
    "slide-group": slideGroup,
    indication: indicationArray,
    cycle: filters.cycle,
    asset: filters.asset,
    "base-year": parseInt(filters.baseYear) || new Date().getFullYear(),
    "cy-fy": deriveCyFy(filters.cycle),
    output_file_name: outputFileName || "",
  };

  // Conditionally add comparator-cycle and plan-cycle
  Object.entries(CONDITIONAL_PAYLOAD_FIELDS).forEach(([payloadKey, config]) => {
    const value = filters[config.filterKey];
    if (config.include(value)) {
      payload[payloadKey] = value;
    }
  });

  return payload;
}

// ────────────────────────────────────────────────────────────
// 5. Build New Report Entry (for history)
// ────────────────────────────────────────────────────────────

/**
 * Create the report entry object that gets prepended to the reportHistory array.
 *
 * This object represents a single report in the History tab (Step 1). It stores:
 *   - id / pptName / status / generatedOn → display columns in the history table
 *   - requestUUID → links back to the backend for file retrieval (getReportFiles API)
 *   - pdfUrl / pptUrl → pre-signed S3 URLs populated after the report is ready
 *   - configureFilters → snapshot of what the user selected (for re-display in expanded row)
 *   - previewFilters → slide-level filter state for the preview page (initially empty)
 *
 * Status lifecycle: "Processing" → "Ready" (success) or "Failed" (API error).
 * The history polling interval updates status by re-fetching from the API.
 *
 * @param {Object} params
 * @param {number} params.reportId          - Next sequential ID (reportHistory.length + 1)
 * @param {string} params.requestUUID       - UUID sent to the API and stored for file retrieval
 * @param {Object} params.selectedCategory  - Currently selected deck category object
 * @param {Object} params.selectedSubCategory - Currently selected sub-category object
 * @param {Object} params.filters           - Current filter state snapshot
 * @returns {Object} Report entry ready to be prepended to reportHistory
 */
export function buildNewReportEntry({ reportId, requestUUID, selectedCategory, selectedSubCategory, filters }) {
  const currentDate = new Date();
  const formattedDate = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}-${String(currentDate.getDate()).padStart(2, "0")} ${String(currentDate.getHours()).padStart(2, "0")}:${String(currentDate.getMinutes()).padStart(2, "0")} ${currentDate.getHours() >= 12 ? "PM" : "AM"}`;

  const reportName = `${selectedCategory?.label.split(" ")[0]}_${selectedSubCategory?.label.replace(/[^a-zA-Z0-9]/g, "-")}_${filters.cycle}`;

  return {
    id: reportId,
    pptName: reportName,
    status: "Processing",
    generatedOn: formattedDate,
    requestUUID: requestUUID,
    pdfUrl: null,
    pptUrl: null,
    slides: [],
    configureFilters: {
      category: selectedCategory?.label || "",
      subCategory: selectedSubCategory?.label || "",
      asset: filters.asset || "",
      indication: filters.indication || [],
      cycle: filters.cycle || "",
      comparator: filters.comparator || "",
      planCycle: filters.planCycle || "",
      baseYear: filters.baseYear || "",
    },
    previewFilters: {
      slideType: [],
      indication: [],
      section: [],
    },
  };
}

// ────────────────────────────────────────────────────────────
// 6. Log Payload QC
// ────────────────────────────────────────────────────────────

/**
 * Log the API payload for quality checking during development.
 *
 * Prints a formatted summary of the payload to help developers verify that
 * all fields are populated correctly before the API call is made.
 * Checks for missing/empty fields and prints a tick/cross for each.
 *
 * Uses AppLogger.log() so it respects the global logging on/off toggle.
 * No fallback to console.log — all output goes through AppLogger.
 *
 * Called in handleNext() right after buildReportPayload(), before generateReport().
 * Can be safely removed or disabled in production without side effects.
 *
 * @param {Object} payload  - The API payload to log (output of buildReportPayload)
 */
export function logPayloadQC(payload) {
  AppLogger.log("\n========== API PAYLOAD - QUALITY CHECK ==========");
  AppLogger.log(JSON.stringify(payload, null, 2));
  AppLogger.log("\n[QC] Payload Validation:");
  AppLogger.log("  ✓ request_id:", payload.request_id ? "✓ Valid" : "✗ Missing");
  AppLogger.log("  ✓ user_id:", payload.user_id ? "✓ Valid" : "✗ Missing");
  AppLogger.log("  ✓ actuals_id:", payload.actuals_id ? "✓ Valid" : "✗ Missing");
  AppLogger.log("  ✓ forecast_ids count:", payload.forecast_ids?.length || 0);
  AppLogger.log("  ✓ deck-type:", payload["deck-type"]);
  AppLogger.log("  ✓ slide-group:", payload["slide-group"]);
  AppLogger.log("  ✓ indication count:", payload.indication?.length || 0);
  AppLogger.log("  ✓ cycle:", payload.cycle);
  AppLogger.log("  ✓ asset:", payload.asset);
  AppLogger.log("  ✓ base-year:", payload["base-year"]);
  AppLogger.log("  ✓ cy-fy:", payload["cy-fy"]);
  if (payload["comparator-cycle"]) AppLogger.log("  ✓ comparator-cycle:", payload["comparator-cycle"]);
  if (payload["plan-cycle"]) AppLogger.log("  ✓ plan-cycle:", payload["plan-cycle"]);
  AppLogger.log("  ✓ output_file_name:", payload.output_file_name || "(empty)");
  AppLogger.log("=================================================\n");
}
