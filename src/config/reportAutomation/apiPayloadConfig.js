/**
 * ============================================================
 * API PAYLOAD CONFIGURATION
 * ============================================================
 * @file   apiPayloadConfig.js
 * @path   src/config/reportAutomation/apiPayloadConfig.js
 * @desc   Maps filter state → API payload keys. Controls which
 *         fields are always included, conditionally included, or
 *         used for the slicer/download APIs.
 *
 * RULES DEFINED IN THIS FILE:
 * ──────────────────────────────
 *  1. BASE_PAYLOAD_FIELDS         – Always-include rule: 12 fields present in every API request
 *  2. CONDITIONAL_PAYLOAD_FIELDS  – Conditional-include rule: comparator-cycle, plan-cycle added
 *                                   only when their value is non-empty AND not "-" (DASH_NO_DATA)
 *  3. CY/FY Derivation Rule       – deriveCyFy(): "CY" if cycle starts with CY, else "FY"
 *  4. SLICER_PAYLOAD_FIELDS       – Slicer API payload structure: request_id, slice_mode,
 *                                   iteration_id, slide_numbers
 *  5. Download Payload Rule       – buildDownloadPayload(): payload for fetching sliced file URL
 *
 * EXPORTS:
 *   Arrays  : BASE_PAYLOAD_FIELDS, SLICER_PAYLOAD_FIELDS
 *   Objects : CONDITIONAL_PAYLOAD_FIELDS
 *   Helpers : deriveCyFy, buildSlicerPayload, buildDownloadPayload
 *
 * CONSUMED BY: payloadBuilder.js, ReportAutomation.jsx (handleDownload)
 * ============================================================
 */

// ────────────────────────────────────────────────────────────
// 1. Base Payload Template
// ────────────────────────────────────────────────────────────
/**
 * Every report-generation API call includes these fields.
 * This is a reference list — the actual object is built by buildReportPayload() in payloadBuilder.js.
 *
 * Field descriptions:
 *   request_id   – Unique UUID v4 generated per report request. Also used as "data-id".
 *   user_id      – Numeric ID of the logged-in user (from getUserIdFromCache()).
 *   actuals_id   – Forecast ID of the selected Actuals scenario, or "" if none selected.
 *                   Lets the backend overlay historical actuals data on the slides.
 *   forecast_ids – Array of constituent + aggregator forecast UUIDs ("forecast_" prefix stripped).
 *                   These are the core data inputs the backend uses to build each slide.
 *   data-id      – Same as request_id. Used by the backend as a secondary identifier.
 *   deck-type    – Template selector: "LE_Deck", "Plan_Deck", "AF_Deck", or "MBR_Deck".
 *                   Comes from DECK_SLIDE_MAPPING via getApiDeckType().
 *   slide-group  – Slide subset: "Brand", "Indication", or "Leadership".
 *                   Comes from DECK_SLIDE_MAPPING via getApiTemplateCategory().
 *   indication   – Array of indication names (API-mapped via INDICATION_DISPLAY_TO_API_MAP).
 *                   "ALL" is filtered out — it's a UI-only meta-value.
 *   cycle        – Selected forecast cycle string (e.g. "FY25 Jan LE").
 *   asset        – Selected asset name (e.g. "ENHERTU", "I-DXd").
 *   base-year    – Integer year derived from the cycle (e.g. 2025). Used for timeline alignment.
 *   cy-fy        – "CY" if the cycle starts with CY, otherwise "FY". Tells the backend
 *                   whether to use calendar-year or fiscal-year axes.
 */
export const BASE_PAYLOAD_FIELDS = [
  "request_id",
  "user_id",
  "actuals_id",
  "forecast_ids",
  "data-id",
  "deck-type",
  "slide-group",
  "indication",
  "cycle",
  "asset",
  "base-year",
  "cy-fy",
];

// ────────────────────────────────────────────────────────────
// 2. Conditional Payload Fields
// ────────────────────────────────────────────────────────────
/**
 * Fields that are ONLY added to the API payload when their value is non-empty.
 * If the user has no comparator or plan cycle, the key is omitted entirely
 * from the JSON body (the backend treats absence as "not applicable").
 *
 * Each entry:
 *   key       – the API payload field name (hyphenated, matching backend spec)
 *   filterKey – the corresponding key in the component's `filters` state object
 *   include() – predicate: returns true if the field should be included in the payload
 *
 * Used by buildReportPayload() in payloadBuilder.js:
 *   Object.entries(CONDITIONAL_PAYLOAD_FIELDS).forEach(([payloadKey, config]) => {
 *     if (config.include(filters[config.filterKey])) payload[payloadKey] = value;
 *   });
 */
export const CONDITIONAL_PAYLOAD_FIELDS = {
  // comparator-cycle – the previous cycle of the same type used for comparison slides.
  // e.g. "FY25 Oct LE" when the main cycle is "FY25 Jan LE".
  // GUARD: exclude empty strings AND the "-" dash sentinel (DASH_NO_DATA)
  // which means "cycle exists but has no Locked submissions".
  "comparator-cycle": {
    filterKey: "comparator",                           // reads filters.comparator
    include: (value) => value && value.trim() !== "" && value.trim() !== "-",
  },
  // plan-cycle – the Plan cycle for Forecast-vs-Plan comparison slides.
  // e.g. "FY25 Plan" when the main cycle is "FY25 Jan LE".
  // Only relevant for LE and AF decks.
  // GUARD: exclude empty strings AND the "-" dash sentinel.
  "plan-cycle": {
    filterKey: "planCycle",                            // reads filters.planCycle
    include: (value) => value && value.trim() !== "" && value.trim() !== "-",
  },
};

// ────────────────────────────────────────────────────────────
// 3. CY/FY Derivation
// ────────────────────────────────────────────────────────────
/**
 * Derive "CY" or "FY" from the cycle string.
 *
 * The backend needs to know whether the selected cycle uses Calendar Year
 * or Fiscal Year axes so it renders the correct time labels on the slides.
 *   - Cycle starting with "CY" → Calendar Year (e.g. "CY25 Jan LE")
 *   - Everything else → Fiscal Year ("FY25 Jan LE", "FY24 Plan", etc.)
 *
 * Called by buildReportPayload() to set payload["cy-fy"].
 *
 * @param {string} cycleName - e.g. "FY25 Jan LE" or "CY25 Oct AF"
 * @returns {"CY"|"FY"}
 */
export function deriveCyFy(cycleName) {
  if (cycleName && cycleName.startsWith("CY")) return "CY";
  return "FY";
}

// ────────────────────────────────────────────────────────────
// 4. Slicer Payload Template
// ────────────────────────────────────────────────────────────
/**
 * Payload structure for the slide-slicer API (called from handleDownload).
 * The slicer takes a full-length report and extracts only the user-selected slides
 * into a new .pptx file.
 *
 *   request_id   – The original report's UUID (links back to the full report).
 *   slice_mode   – Always "explicit" (we specify exact slide numbers, not ranges).
 *   iteration_id – A NEW UUID generated for this specific slice operation.
 *                  Used as the identifier for the sliced output file.
 *   slide_numbers – Array of 1-based page numbers the user selected in the preview.
 *                   e.g. [1, 3, 7, 8] → only those 4 slides are included.
 */
export const SLICER_PAYLOAD_FIELDS = [
  "request_id",
  "slice_mode",
  "iteration_id",
  "slide_numbers",
];

/**
 * Build the slicer payload for the slide-extraction API.
 *
 * When the user previews a report and selects specific slides to download,
 * the frontend calls the slicer API with this payload. The backend then
 * extracts only the selected slides from the full PPT and returns a new file.
 *
 * Called by handleDownload() in ReportAutomation.jsx.
 *
 * @param {string}        requestId    - Original report request UUID (links to the full PPT)
 * @param {string}        iterationId  - New UUID generated for this specific slice
 * @param {Array<number>} slideNumbers - 1-based page numbers the user selected
 * @returns {Object} API payload for the slicer endpoint
 */
export function buildSlicerPayload(requestId, iterationId, slideNumbers) {
  return {
    request_id: requestId,
    slice_mode: "explicit",
    iteration_id: iterationId,
    slide_numbers: slideNumbers,
  };
}

// ────────────────────────────────────────────────────────────
// 5. Download Link Payload Template
// ────────────────────────────────────────────────────────────

/**
 * Build the payload for fetching the sliced download link from the backend.
 *
 * After the slicer API finishes, the frontend calls getReportFiles() with this
 * payload to retrieve the pre-signed S3 URL for the sliced .pptx file.
 *
 * @param {string} action        - API action constant (e.g. API_ACTIONS.POWERPOINT_AUTOMATION_SLICED)
 * @param {string} email         - Logged-in user's email (for access control)
 * @param {string} secretName    - AWS secret name for API auth (e.g. API_SECRETS.DSI_DEV_REMAINING)
 * @param {string} iterationUUID - The slice iteration UUID (generated during slicing)
 * @param {string} originalUUID  - The original report UUID (links to the full report)
 * @returns {Object} API payload for the download-link endpoint
 */
export function buildDownloadPayload(action, email, secretName, iterationUUID, originalUUID) {
  return {
    action,
    email_id: email,
    secret_name: secretName,
    UUID: iterationUUID,
    UUID_original: originalUUID,
  };
}
