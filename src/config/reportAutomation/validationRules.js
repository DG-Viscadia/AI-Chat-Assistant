/**
 * ============================================================
 * VALIDATION RULES
 * ============================================================
 * @file   validationRules.js
 * @path   src/config/reportAutomation/validationRules.js
 * @desc   Centralised filter-level and payload-level validation
 *         for the Report Automation wizard.
 *
 * RULES DEFINED IN THIS FILE:
 * ──────────────────────────────
 *  1. BASE_REQUIRED                 – Minimum required fields for ALL sub-categories
 *                                     [scenarioStatus, cycle, asset]
 *  2. SUB_CATEGORY_EXTRA_REQUIRED   – Per-subcategory additional required fields
 *                                     (indication-summary needs "indication")
 *  3. Config Completeness Rule      – isConfigComplete(): gates the Generate button
 *  4. Review Data Validation        – validateReviewData(): blocks if review table is empty
 *  5. Forecast ID Validation        – validateForecastIds(): blocks if no IDs extracted
 *  6. Comparator Warning Rule       – comparatorWarning(): non-blocking missing-comparator notice
 *  7. Plan Cycle Warning Rule       – planCycleWarning(): non-blocking missing-plan notice
 *  8. VALIDATION_KEYS               – 10 named keys for the validationErrors state object
 *
 * EXPORTS:
 *   Objects  : VALIDATION_KEYS
 *   Helpers  : getRequiredFields, isConfigComplete, validateReviewData,
 *              validateForecastIds, comparatorWarning, planCycleWarning
 *
 * CONSUMED BY: ReportAutomation.jsx (handleViewReview, handleNext, useMemos)
 * ============================================================
 */

import { IDXD_ASSET_NAME } from "./constants.js";

// ────────────────────────────────────────────────────────────
// 1. Required Fields per Sub-Category
// ────────────────────────────────────────────────────────────

/**
 * Base required fields that EVERY sub-category must have filled before the
 * user can proceed to the review table or generate a report.
 * These correspond to keys in the component's `filters` state object.
 *   - scenarioStatus → at least one status selected (e.g. "Locked", "Final")
 *   - cycle          → a forecast cycle selected (e.g. "FY25 Jan LE")
 *   - asset          → an asset selected (e.g. "ENHERTU")
 */
const BASE_REQUIRED = ["scenarioStatus", "cycle", "asset"];

/**
 * Additional required fields per sub-category ID.
 *   - "brand-summary"        → no extra fields (Brand Summary doesn't need explicit indications)
 *   - "indication-summary"   → ["indication"] → user must select ≥ 1 indication
 *   - "leadership"           → no extra fields (Leadership Deck is a rollup)
 *
 * Used by getRequiredFields() → isConfigComplete() to gate the Generate button.
 */
const SUB_CATEGORY_EXTRA_REQUIRED = {
  "brand-summary": [],
  "indication-summary": ["indication"],
  "leadership": [],
};

/**
 * Get the complete list of required filter keys for a sub-category.
 * Merges BASE_REQUIRED with any extra fields specific to the sub-category.
 *
 * Example results:
 *   - "brand-summary"      → ["scenarioStatus", "cycle", "asset"]
 *   - "indication-summary" → ["scenarioStatus", "cycle", "asset", "indication"]
 *   - "leadership"         → ["scenarioStatus", "cycle", "asset"]
 *
 * Called by isConfigComplete() below to decide whether the "Generate" button is enabled.
 *
 * @param {string} subCategoryId - e.g. "brand-summary", "indication-summary", "leadership"
 * @returns {Array<string>} All required filter keys
 */
export function getRequiredFields(subCategoryId) {
  const extra = SUB_CATEGORY_EXTRA_REQUIRED[subCategoryId] || [];
  return [...BASE_REQUIRED, ...extra];
}

// ────────────────────────────────────────────────────────────
// 2. Config Completeness Check
// ────────────────────────────────────────────────────────────

/**
 * Check if all required filters are filled (i.e., the user has provided enough
 * input for the "Generate Report" / "Next" button to be enabled).
 *
 * Logic:
 *   1. Must have both a category and sub-category selected (configStep ≥ 0)
 *   2. Every key in getRequiredFields(subCategoryId) must have a truthy, non-empty value
 *      - For arrays (e.g. indication): length > 0
 *      - For strings (e.g. cycle): not empty
 *
 * Called in a useMemo in the component to compute `isConfigComplete` reactively.
 * The result gates the "Next" / "Generate" button's disabled state.
 *
 * @param {Object}      filters       - Current filter values from component state
 * @param {string|null} categoryId    - Selected category id (e.g. "le")
 * @param {string|null} subCategoryId - Selected sub-category id (e.g. "brand-summary")
 * @returns {boolean} true if all required fields are filled
 */
export function isConfigComplete(filters, categoryId, subCategoryId) {
  if (!categoryId || !subCategoryId) return false;

  const required = getRequiredFields(subCategoryId);

  return required.every(key => {
    const val = filters[key];
    if (Array.isArray(val)) return val.length > 0;
    return val !== "" && val !== null && val !== undefined;
  });
}

// ────────────────────────────────────────────────────────────
// 3. Review Validation
// ────────────────────────────────────────────────────────────

/**
 * Validate the review table data before proceeding to report generation.
 *
 * Called after buildReviewTableData() returns tableData. If the table is empty,
 * the validation error is stored in validationErrors[VALIDATION_KEYS.REVIEW_DATA]
 * and the user cannot proceed. The error message includes the current filter values
 * so the user can identify what went wrong.
 *
 * Different error wording for I-DXd ("direct submissions") vs normal ("aggregator submissions").
 *
 * @param {Array}  reviewTableData - Rows in the review table
 * @param {Object} filters         - Current filters (for error message details)
 * @returns {{ valid: boolean, error: { message: string, type: string }|null }}
 */
export function validateReviewData(reviewTableData, filters) {
  if (!reviewTableData || reviewTableData.length === 0) {
    const isIDXd = filters.asset === IDXD_ASSET_NAME;
    const assetType = isIDXd ? "I-DXd direct submissions" : "aggregator submissions";

    return {
      valid: false,
      error: {
        message:
          `No ${assetType} found for selected filters. Please verify:\n` +
          `- Status: ${filters.scenarioStatus}\n` +
          `- Cycle: ${filters.cycle}\n` +
          `- Asset: ${filters.asset}\n` +
          `- Scenario: ${filters.scenarioName}`,
        type: "error",
      },
    };
  }

  return { valid: true, error: null };
}

// ────────────────────────────────────────────────────────────
// 4. Forecast ID Validation
// ────────────────────────────────────────────────────────────

/**
 * Validate that at least one forecast ID was extracted before calling the API.
 *
 * Called in handleNext() after extractForecastIds(). If zero IDs are found,
 * report generation is blocked because the backend needs at least one forecast
 * to produce slides. This typically indicates a data issue in the cache.
 *
 * @param {Array<string>} forecastIds - De-duplicated forecast UUIDs
 * @returns {{ valid: boolean, error: { message: string, type: string }|null }}
 */
export function validateForecastIds(forecastIds) {
  if (!forecastIds || forecastIds.length === 0) {
    return {
      valid: false,
      error: {
        message: "Cannot generate report: No forecast IDs found. Please contact support.",
        type: "error",
      },
    };
  }
  return { valid: true, error: null };
}

// ────────────────────────────────────────────────────────────
// 5. Comparator / PlanCycle Warning Messages
// ────────────────────────────────────────────────────────────

/**
 * Build a warning message when no comparator cycle is found.
 * This is a NON-BLOCKING warning — the report can still be generated,
 * but the comparison slides will be missing the comparator overlay.
 * Stored in validationErrors[VALIDATION_KEYS.COMPARATOR].
 *
 * @param {string} deckLabel - Human-readable deck name (e.g. "LE", "AF")
 * @returns {{ message: string, type: string }}
 */
export function comparatorWarning(deckLabel) {
  return {
    message: `No previous ${deckLabel} cycle found. Comparator will not be included.`,
    type: "warning",
  };
}

/**
 * Build a warning message when no Plan cycle is found.
 * This is a NON-BLOCKING warning — the report can still be generated,
 * but Forecast-vs-Plan comparison slides will not be available.
 * Stored in validationErrors[VALIDATION_KEYS.PLAN_CYCLE].
 *
 * @param {string} yearShort - 2-digit fiscal year (e.g. "25")
 * @returns {{ message: string, type: string }}
 */
export function planCycleWarning(yearShort) {
  return {
    message: `No Plan cycle found for FY${yearShort}. Plan comparison will not be available.`,
    type: "warning",
  };
}

// ────────────────────────────────────────────────────────────
// 6. Validation Keys
// ────────────────────────────────────────────────────────────
/**
 * All validation-error keys used in the component's `validationErrors` state object.
 * Each key maps to a slot that can hold { message, type } or null.
 *
 *   CACHE        → "No submission tracking cache found" (critical – blocks everything)
 *   CYCLES       → "No cycles available for this deck type"
 *   ASSETS       → "No assets with aggregator data for selected status"
 *   SCENARIOS    → "No scenario names found for status + cycle + asset"
 *   INDICATIONS  → "No indications found for this asset/cycle"
 *   ACTUALS      → "No actuals scenarios available" (warning, not blocking)
 *   COMPARATOR   → "No previous cycle found" (warning – comparator omitted from payload)
 *   PLAN_CYCLE   → "No matching Plan cycle found" (warning – plan comparison unavailable)
 *   REVIEW_DATA  → "No submissions match filters" (error – blocks review)
 *   FORECAST_IDS → "No forecast IDs extracted" (critical – blocks API call)
 *
 * Used by setValidationError() / clearValidationErrors() in the component.
 */
export const VALIDATION_KEYS = {
  CACHE: "cache",              // localStorage cache unavailable
  CYCLES: "cycles",            // no cycles to populate dropdown
  ASSETS: "assets",            // no assets to populate dropdown
  SCENARIOS: "scenarios",      // no scenario names to populate dropdown
  INDICATIONS: "indications",  // no indications to populate dropdown
  ACTUALS: "actuals",          // no actuals scenarios (or I-DXd selected)
  COMPARATOR: "comparator",    // auto-populate couldn't find a comparator cycle
  PLAN_CYCLE: "planCycle",     // auto-populate couldn't find a matching plan cycle
  REVIEW_DATA: "reviewData",   // review table has zero rows
  FORECAST_IDS: "forecastIds", // no forecast IDs extracted from review data
};
