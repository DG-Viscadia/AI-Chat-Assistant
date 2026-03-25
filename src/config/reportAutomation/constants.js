/**
 * ============================================================
 * CONSTANTS – Report Automation
 * ============================================================
 * @file   constants.js
 * @path   src/config/reportAutomation/constants.js
 * @desc   All hard-coded values, cache keys, timing config,
 *         display-to-API mappings, and preview constants
 *         centralised in one file.
 *
 * RULES DEFINED IN THIS FILE:
 * ──────────────────────────────
 *  1. CACHE_KEYS               – localStorage key names + storage format (plain JSON vs LZString)
 *  2. TIMING                   – Timing rules: polling interval, countdown, dev fallback, navigation delay
 *  3. INDICATION_DISPLAY_TO_API_MAP – Name-mapping rule: UI display name → API canonical name
 *  4. EXCLUDED_STATUSES        – Status filter rule: statuses hidden from the Scenario Status dropdown
 *  5. IDXD_ASSET_NAME          – Asset identity constant for I-DXd exception checks
 *  6. MODEL_TYPES              – Model type constant for aggregator filtering
 *  7. START_YEARS / END_YEARS  – Valid year range for base-year selection (2023–2035)
 *  8. DURATIONS                – Timeline duration options (reserved for future use)
 *  9. FORECAST_ID_PREFIX       – Prefix-strip rule for forecast UUIDs
 *  10. MOCK_GROUPS             – Preview page slide-group definitions (placeholder for real tags)
 *
 * EXPORTS:
 *   Objects   : CACHE_KEYS, TIMING, INDICATION_DISPLAY_TO_API_MAP, MODEL_TYPES, MOCK_GROUPS
 *   Arrays    : EXCLUDED_STATUSES, START_YEARS, END_YEARS, DURATIONS
 *   Constants : IDXD_ASSET_NAME, FORECAST_ID_PREFIX
 *   Helpers   : mapIndicationForAPI, isStatusExcluded, generateUUID, stripForecastPrefix
 *
 * CONSUMED BY: dropdownHelpers.js, payloadBuilder.js, validationRules.js, ReportAutomation.jsx
 * ============================================================
 */

// ────────────────────────────────────────────────────────────
// 1. LocalStorage Cache Keys
// ────────────────────────────────────────────────────────────
export const CACHE_KEYS = {
  // Main submission data used by ALL dropdown helpers.
  // Contains: { data: { submissions:[], cycle_metadata:[], AGG_ForecastMapp:[] } }
  // Stored as PLAIN JSON (JSON.parse) — NOT LZString compressed.
  // Written by the Submission Tracking page; consumed read-only here.
  SUBMISSION_TRACKING:  "api_cache:submission_tracking_raw",

  // User access list containing all platform users with id, email, role.
  // Used by getUserIdFromCache() to look up the current user's numeric ID.
  // Stored as PLAIN JSON (JSON.parse) — NOT LZString compressed.
  USER_ACCESS_LIST:     "api_cache:user_access_list_raw",

  // Report generation history (array of report objects).
  // Stored as LZString.compress(JSON.stringify(...)) for size savings.
  // Read with LZString.decompress() then JSON.parse().
  REPORT_HISTORY:       "api_cache:report_history",

  // Legacy key from before the naming convention was standardised.
  // Checked as a fallback when api_cache:report_history is not found.
  REPORT_HISTORY_LEGACY: "report_history_cache",
};

// ────────────────────────────────────────────────────────────
// 2. Timing
// ────────────────────────────────────────────────────────────
export const TIMING = {
  // How often the History tab polls the API for updated report statuses.
  // The component sets up a setInterval with this value when step === 1 (History page).
  HISTORY_REFRESH_INTERVAL_MS: 10 * 1000,  // 10 seconds

  // The countdown number displayed in the UI ("Next refresh in 8s...").
  // Counts down every second, resets to this value after each API refresh.
  HISTORY_COUNTDOWN_SECONDS: 10,

  // In development, when the generateReport API call fails, a mock/sample PDF
  // is loaded after this delay to let the developer continue testing the preview page.
  DEV_FALLBACK_DELAY_MS: 5000,

  // After a successful report generation, the UI waits this long before
  // auto-navigating from the Config page to the History page (step 0 → step 1).
  NAVIGATE_TO_HISTORY_DELAY_MS: 1500,
};

// ────────────────────────────────────────────────────────────
// 3. Indication Display ↔ API Value Mapping
// ────────────────────────────────────────────────────────────
/**
 * Frontend display names → API-expected names.
 * Some indications are shown with short/marketing names in the UI but the backend
 * API expects a different canonical name. This map handles that translation.
 * Any indication NOT in this map is sent as-is (no transformation).
 *
 * Used by:
 *   - mapIndicationForAPI() below
 *   - processIndicationsForAPI() in payloadBuilder.js
 *   - handleNext() in ReportAutomation.jsx (via payloadBuilder)
 *
 * Example flow:
 *   User selects "HER2+ TAL" in the dropdown
 *   → mapIndicationForAPI("HER2+ TAL") → returns "HER2+ Pan Tumors"
 *   → API payload.indication contains "HER2+ Pan Tumors"
 */
export const INDICATION_DISPLAY_TO_API_MAP = {
  "HER2+ TAL": "HER2+ Pan Tumors"   // UI shows "HER2+ TAL", API expects "HER2+ Pan Tumors"
  // Add more mappings here as needed when new indication aliases are introduced
};

/**
 * Map a frontend indication value to its API counterpart.
 * @param {string} indication - Display value
 * @returns {string} API value
 */
export function mapIndicationForAPI(indication) {
  return INDICATION_DISPLAY_TO_API_MAP[indication] || indication;
}

// ────────────────────────────────────────────────────────────
// 4. Scenario Status Exclusions
// ────────────────────────────────────────────────────────────
/**
 * Statuses to exclude when building the Scenario Status dropdown options.
 * "Interim" is an internal system status that represents incomplete/in-progress
 * submissions and should never be selectable by end users.
 * The comparison is case-insensitive (status.toLowerCase()).
 *
 * Used by getScenarioStatuses() in dropdownHelpers.js.
 */
export const EXCLUDED_STATUSES = ["interim"];

/**
 * Check if a status should be excluded
 * @param {string} status
 * @returns {boolean}
 */
export function isStatusExcluded(status) {
  return EXCLUDED_STATUSES.includes((status || "").toLowerCase());
}

// ────────────────────────────────────────────────────────────
// 5. I-DXd Asset Constants
// ────────────────────────────────────────────────────────────
// The exact asset name string as it appears in cache.submissions[].asset.
// Used throughout the codebase for I-DXd exception checks:
//   - Skip aggregator logic (no aggregator model exists for I-DXd)
//   - Disable actuals scenario dropdown
//   - Exclude from LE and MBR deck types
//   - Use direct-submission code path in buildReviewTableData()
export const IDXD_ASSET_NAME = "I-DXd";

// ────────────────────────────────────────────────────────────
// 6. Model Types
// ────────────────────────────────────────────────────────────
// Model type values found in cache.submissions[].model_type.
// Used to filter submissions: aggregator submissions roll up constituent forecasts
// into a single aggregated view. The getAggregatorSubmissions() and
// getAggregatorScenarioNames() helpers filter by model_type === "AGGREGATOR".
export const MODEL_TYPES = {
  AGGREGATOR: "AGGREGATOR",   // uppercase – compared via .toUpperCase()
};

// ────────────────────────────────────────────────────────────
// 7. Base Year Options
// ────────────────────────────────────────────────────────────
// Valid base-year options for the "base-year" field in the API payload.
// When a cycle is selected (e.g. "FY25 Jan LE"), the system derives "2025"
// and checks that it exists in this array before setting filters.baseYear.
// If a cycle's year is outside this range, baseYear remains empty.
export const START_YEARS = [
  "2023", "2024", "2025", "2026", "2027", "2028",
  "2029", "2030", "2031", "2032", "2033", "2034", "2035"
];

// Same range as START_YEARS – used for end-year selections in future timeline features.
export const END_YEARS = [...START_YEARS];

// Duration options for future timeline-range selections.
// Not currently wired into the API payload but reserved for upcoming features.
export const DURATIONS = ["3 Years", "5 Years", "Full Timeline", "Custom"];

// ────────────────────────────────────────────────────────────
// 8. UUID Generator
// ────────────────────────────────────────────────────────────
/**
 * Generate a UUID v4
 * @returns {string} UUID in format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
 */
export function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// ────────────────────────────────────────────────────────────
// 9. Forecast ID Prefix
// ────────────────────────────────────────────────────────────
/**
 * The prefix that the Submission Tracking system prepends to forecast UUIDs.
 * In cache.submissions[].forecast_id the value looks like "forecast_abc-123-..."
 * but the Report Generation API expects just the raw UUID "abc-123-...".
 * stripForecastPrefix() removes this before building the API payload.
 */
export const FORECAST_ID_PREFIX = "forecast_";

/**
 * Strip the "forecast_" prefix from a forecast ID if present
 * @param {string} forecastId
 * @returns {string}
 */
export function stripForecastPrefix(forecastId) {
  if (typeof forecastId === "string" && forecastId.startsWith(FORECAST_ID_PREFIX)) {
    return forecastId.replace(/^forecast_/, "");
  }
  return forecastId;
}

// ────────────────────────────────────────────────────────────
// 10. Slide Groups (Preview Page)
// ────────────────────────────────────────────────────────────
// Slide group definitions for the Preview page (Step 2).
// Each group defines a collapsible section in the slide navigator sidebar.
//   - id        → unique key for expand/collapse state tracking (collapsedGroups Set)
//   - title     → section header text in the sidebar
//   - pageStart → first PDF page number belonging to this group (1-based)
//   - pageEnd   → last PDF page number belonging to this group (inclusive)
// These are currently hardcoded ("MOCK") because the actual slide ranges
// vary per report. A future enhancement will derive them from the tags JSON.
export const MOCK_GROUPS = [
  { id: "introduction", title: "Introduction", pageStart: 1, pageEnd: 2 },
  { id: "leadership-summary", title: "Leadership Summary", pageStart: 3, pageEnd: 6 },
  { id: "brand-summary", title: "Brand Summary", pageStart: 7, pageEnd: 18 },
  { id: "indication", title: "Indication", pageStart: 19, pageEnd: 84 },
];
