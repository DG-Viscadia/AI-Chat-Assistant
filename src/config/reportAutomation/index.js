/**
 * ============================================================
 * REPORT AUTOMATION – Barrel Export
 * ============================================================
 * @file   index.js
 * @path   src/config/reportAutomation/index.js
 * @desc   Single entry-point for all Report Automation config.
 *         Re-exports every object, constant, and helper from
 *         the 6 config modules so consumers can import from
 *         one path.
 *
 * SOURCE FILES AGGREGATED:
 * ──────────────────────────────
 *  1. categoryConfig.js    – Deck types, sub-categories, API mapping, asset exclusions
 *  2. dropdownConfig.js    – Dropdown field definitions, dependency chains, visibility
 *  3. dropdownRules.js     – MBR/I-DXd rules, cascade resets, auto-populate, disable rules
 *  4. constants.js         – Cache keys, timing, indication maps, years, mock groups
 *  5. apiPayloadConfig.js  – Payload templates, conditional fields, slicer/download helpers
 *  6. validationRules.js   – Required fields, completeness check, review/forecast validation
 *
 * USAGE:
 *   import { DECK_CATEGORIES, MBR_RULES, CACHE_KEYS, ... } from "../config/reportAutomation";
 *
 * CONSUMED BY: ReportAutomation.jsx (primary consumer)
 * ============================================================
 */

// ── Config ──
export {
  DECK_CATEGORIES,
  DECK_SLIDE_MAPPING,
  getSubCategories,
  getCategoryById,
  getApiDeckType,
  getApiTemplateCategory,
  isAssetExcluded,
  getExcludedAssets,
} from "./categoryConfig.js";

export {
  DROPDOWN_FIELDS,
  getDropdownFieldsForDeck,
  getSelectableFields,
  isDropdownEnabled,
  getEmptyFilters,
} from "./dropdownConfig.js";

export {
  MBR_RULES,
  IDXD_RULES,
  CYCLE_FILTER_TERMS,
  getCycleFilterTerm,
  CASCADE_RESET_MAP,
  getFieldsToReset,
  buildResetUpdates,
  resolveComparatorCycle,
  derivePlanCycle,
  deriveBaseYear,
  shouldAutoSelectAllIndications,
  isIndicationDisabled,
  isScenarioStatusDisabled,
  isActualsDisabled,
  INDICATION_NOT_REQUIRED,
  isIndicationRequired,
} from "./dropdownRules.js";

export {
  CACHE_KEYS,
  TIMING,
  INDICATION_DISPLAY_TO_API_MAP,
  mapIndicationForAPI,
  EXCLUDED_STATUSES,
  isStatusExcluded,
  IDXD_ASSET_NAME,
  MODEL_TYPES,
  START_YEARS,
  END_YEARS,
  DURATIONS,
  generateUUID,
  FORECAST_ID_PREFIX,
  stripForecastPrefix,
  MOCK_GROUPS,
} from "./constants.js";

export {
  BASE_PAYLOAD_FIELDS,
  CONDITIONAL_PAYLOAD_FIELDS,
  deriveCyFy,
  SLICER_PAYLOAD_FIELDS,
  buildSlicerPayload,
  buildDownloadPayload,
} from "./apiPayloadConfig.js";

export {
  getRequiredFields,
  isConfigComplete,
  validateReviewData,
  validateForecastIds,
  comparatorWarning,
  planCycleWarning,
  VALIDATION_KEYS,
} from "./validationRules.js";
