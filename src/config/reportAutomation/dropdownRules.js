/**
 * ============================================================
 * DROPDOWN RULES (Visibility, Locking, Auto-Fill)
 * ============================================================
 * @file   dropdownRules.js
 * @path   src/config/reportAutomation/dropdownRules.js
 * @desc   Centralised rules that control which dropdowns are visible,
 *         disabled, locked, or auto-filled for each deck type / asset.
 *
 * RULES DEFINED IN THIS FILE:
 * ──────────────────────────────
 *  1. MBR_RULES               – MBR special overrides: locked status, LE-only cycles,
 *                               auto-ALL indications, disabled indication dropdown, asset exclusions
 *  2. IDXD_RULES              – I-DXd exception rules: no aggregator, no actuals,
 *                               excluded from LE/MBR, uses direct submissions
 *  2b. DASH_NO_DATA           – Sentinel value ("-") shown in Comparator / Plan Cycle
 *                               dropdowns when the cycle exists but has no Locked submissions
 *  3. CYCLE_FILTER_TERMS      – Cycle filtering rules: deckId → cycle substring match
 *  4. CASCADE_RESET_MAP       – Cascade reset rules: when filter X changes, clear filters [Y, Z, ...]
 *  5. Auto-Populate Rules     – resolveComparatorCycle, derivePlanCycle, deriveBaseYear:
 *                               system-derived read-only values from selected cycle
 *  6. Indication Auto-Select  – shouldAutoSelectAllIndications: auto-ALL for MBR and scenarioName change
 *  7. Dropdown Disable Rules  – isIndicationDisabled, isScenarioStatusDisabled, isActualsDisabled
 *  8. INDICATION_NOT_REQUIRED – Sub-categories where indication is optional (brand-summary, leadership)
 *
 * EXPORTS:
 *   Objects : MBR_RULES, IDXD_RULES, CYCLE_FILTER_TERMS, CASCADE_RESET_MAP, INDICATION_NOT_REQUIRED,
 *             DASH_NO_DATA
 *   Helpers : getCycleFilterTerm, getFieldsToReset, buildResetUpdates, resolveComparatorCycle,
 *             derivePlanCycle, deriveBaseYear, shouldAutoSelectAllIndications,
 *             isIndicationDisabled, isScenarioStatusDisabled, isActualsDisabled, isIndicationRequired
 *
 * CONSUMED BY: ReportAutomation.jsx (handleFilterChange, useEffects, render), validationRules.js
 * ============================================================
 */

// ────────────────────────────────────────────────────────────
// 1. MBR Special Rules
// ────────────────────────────────────────────────────────────
/**
 * MBR deck has fixed overrides:
 *  - scenarioStatus is always "Locked" and disabled
 *  - Only LE cycles are shown
 *  - Indication is auto-selected to ALL and disabled
 *  - I-DXd is excluded from asset list
 */
export const MBR_RULES = {
  deckId: "mbr",               // which deck these rules apply to
  lockedStatus: "Locked",      // scenarioStatus is forced to this value and the dropdown is disabled.
  // Business rule: MBR always runs against Locked data only.
  // Applied in the useEffect that watches selectedCategory.
  cycleFilter: "LE",           // the Forecast Cycle dropdown only shows cycles whose name contains "LE".
  // Business rule: MBR uses LE data (not AF or Plan cycles).
  // Applied in activeCycleOptions useMemo.
  indicationAutoAll: true,     // when an asset is selected, ALL indications are auto-checked.
  // Applied in handleFilterChange when key === "asset" && deckId === "mbr".
  indicationDisabled: true,    // the Indication multi-select dropdown is greyed out (not clickable).
  // The user cannot deselect individual indications for MBR.
  excludeAssets: ["I-DXd"],    // these assets are hidden from the Asset dropdown for MBR.
  // Business rule: I-DXd has no aggregator and is not supported in MBR.
  excludeActualsFromCycles: true,   // Exclude "Actuals" from cycle dropdown
  hasCustomComparator: false,       // Uses auto-comparator logic
  supportsPlanCycle: true,          // Supports Plan cycle derivation
};

// ────────────────────────────────────────────────────────────
// 1b. Cycle Comparison Special Rules
// ────────────────────────────────────────────────────────────
/**
 * Cycle Comparison deck has fixed overrides:
 *  - Indication is auto-selected to ALL and disabled
 *  - I-DXd is excluded from asset list
 */
export const CYCLE_COMPARISON_RULES = {
  deckId: "cycle-comparison",  // which deck these rules apply to
  lockedStatus: null,          // scenarioStatus is NOT forced — user selects freely.
  cycleFilter: null,           // No cycle filter — all cycles are shown for both primary and comparator.
  indicationAutoAll: true,     // Indication is auto-selected to ALL
  indicationDisabled: true,    // Indication dropdown is disabled
  excludeAssets: ["I-DXd"],    // I-DXd is excluded (no aggregator support).
  excludeActualsFromCycles: true,   // Exclude "Actuals" from cycle dropdown
  hasCustomComparator: true,        // Uses custom comparator dropdowns, bypasses auto-comparator
  supportsPlanCycle: false,         // Plan cycle is not used/supported in this deck
};

/**
 * Get the full rule object for a deck, providing defaults for missing properties
 */
export function getDeckRule(deckId) {
  const rule = [MBR_RULES, CYCLE_COMPARISON_RULES].find(r => r.deckId === deckId);
  return {
    lockedStatus: null,
    cycleFilter: null,
    indicationAutoAll: false,
    indicationDisabled: false,
    excludeAssets: [],
    excludeActualsFromCycles: deckId !== "mbr" ? true : false, // MBR generally only has LE cycles, others exclude Actuals
    hasCustomComparator: false,
    supportsPlanCycle: deckId !== "plan", // Plan deck doesn't have a plan cycle comparator
    ...(rule || {})
  };
}

// ────────────────────────────────────────────────────────────
// 2. I-DXd Asset Exception Rules
// ────────────────────────────────────────────────────────────
/**
 * I-DXd has no aggregator model; uses direct submissions.
 * It also has no actuals scenarios and is excluded from LE/MBR decks.
 */
export const IDXD_RULES = {
  assetName: "I-DXd",          // the asset name as it appears in the submissions cache.
  hasAggregator: false,        // I-DXd does NOT have an aggregator model in the system.
  // This means getAggregatorSubmissions() returns [] for I-DXd,
  // and buildReviewTableData() takes the "direct submissions" code path.
  hasActuals: false,           // I-DXd has NO actuals scenarios in the cache.
  // The Actuals Scenario dropdown is disabled when I-DXd is selected.
  excludedFromDecks: ["le", "mbr"],  // I-DXd is hidden from the Asset dropdown for LE and MBR decks.
  // It IS available in AF and Plan decks.
  useDirectSubmissions: true,  // instead of looking up AGG_ForecastMapp and parsing constituent
  // forecast IDs, we search cache.submissions directly by
  // status + cycle + asset + scenario + indication.
};

// ────────────────────────────────────────────────────────────
// 2b. No-Data Dash Constant
// ────────────────────────────────────────────────────────────
/**
 * Sentinel value displayed in the Comparator / Plan Cycle dropdowns when the
 * auto-derived cycle exists in cycle_metadata but has NO submissions with
 * "Locked" status.  The backend requires Locked data for these cycles, so
 * we show a visual dash instead of an empty string to signal "no data".
 *
 * IMPORTANT: This value must be rejected by the API payload include()
 * predicates in apiPayloadConfig.js so it is never sent to the backend.
 */
export const DASH_NO_DATA = "-";

// ────────────────────────────────────────────────────────────
// 3. Cycle → Category Term Mapping
// ────────────────────────────────────────────────────────────
/**
 * Maps deck id to the substring that cycles must contain.
 * MBR uses "LE" cycles, all others match their own term.
 */
export const CYCLE_FILTER_TERMS = {
  le: "LE",               // LE decks → only show cycles containing "LE" (e.g. "FY25 Jan LE")
  plan: "Plan",           // Plan decks → only show cycles containing "Plan" (e.g. "FY25 Plan")
  af: "AF",               // AF decks → only show cycles containing "AF" (e.g. "FY25 Oct AF")
  mbr: "LE",              // MBR decks → use LE cycles ("FY25 Jan LE"), NOT MBR-specific ones.
  // This is a business rule: MBR reports are built from LE data.
  "cycle-comparison": ""  // Cycle Comparison → no filter, all cycle types available for comparison.
};

/**
 * Get the filter term for a given deck type
 * @param {string} deckId - le, plan, af, mbr
 * @returns {string} The substring cycles must contain
 */
export function getCycleFilterTerm(deckId) {
  return CYCLE_FILTER_TERMS[deckId] || "";
}

// ────────────────────────────────────────────────────────────
// 4. Cascade Reset Rules
// ────────────────────────────────────────────────────────────
/**
 * When a parent dropdown changes, which children must be reset.
 * Key = the filter that changed; Value = array of filters to clear.
 */
export const CASCADE_RESET_MAP = {
  // When scenarioStatus changes → clear EVERYTHING below it.
  // Rationale: a different status means different submissions are available,
  // so all downstream selections (cycles, assets, scenarios, indications) are invalid.
  scenarioStatus: ["cycle", "comparator", "planCycle", "asset", "scenarioName", "indication", "actualsScenario"],

  // When cycle changes → clear asset, scenario, indication.
  // Comparator + planCycle are NOT listed because they are auto-re-derived from the new cycle.
  cycle: ["asset", "scenarioName", "indication"],

  // When asset changes → clear scenario, indication, and actuals.
  // A different asset has different aggregator scenarios and different indications.
  asset: ["scenarioName", "indication", "actualsScenario"],

  // When scenarioName changes → DO NOT reset anything.
  // Instead, all indications for this scenario are auto-selected (handled in handleFilterChange).
  scenarioName: []
};

/**
 * Get the filters that should be reset when a given filter changes.
 * Called by handleFilterChange() in the component to cascade-clear downstream dropdowns.
 * Example: changing "cycle" → returns ["asset", "scenarioName", "indication"]
 *          → those 3 dropdowns are cleared back to empty.
 *
 * @param {string} changedKey - The filter key that just changed (e.g. "scenarioStatus")
 * @returns {Array<string>} Filter keys to reset to empty
 */
export function getFieldsToReset(changedKey) {
  return CASCADE_RESET_MAP[changedKey] || [];
}

/**
 * Build a reset-updates object with empty values for each key.
 * "indication" resets to [] (empty array) because it's a multi-select;
 * all other fields reset to "" (empty string).
 *
 * The returned object is spread into the filters state update:
 *   setFilters(prev => ({ ...prev, [changedKey]: newValue, ...buildResetUpdates(keysToReset) }))
 *
 * @param {Array<string>} keys - Filter keys to reset
 * @returns {Object} e.g. { asset: "", scenarioName: "", indication: [] }
 */
export function buildResetUpdates(keys) {
  const updates = {};
  keys.forEach(key => {
    updates[key] = key === "indication" ? [] : "";
  });
  return updates;
}

// ────────────────────────────────────────────────────────────
// 5. Auto-Populate Rules (Cycle → Comparator, PlanCycle, BaseYear)
// ────────────────────────────────────────────────────────────

/**
 * Given the selected cycle and ordered list of comparator options,
 * find the PREVIOUS cycle (the next item in the sorted-descending array).
 *
 * Cycles are sorted newest-first by getCyclesFromCache():
 *   ["FY25 Jan LE", "FY25 Oct LE", "FY24 Jul LE", ...]
 * So if the user picks "FY25 Jan LE" (index 0), the comparator is
 * index 1 → "FY25 Oct LE" (the prior cycle).
 *
 * Called by the cycle useEffect in the component to auto-populate
 * filters.comparator when the user selects a forecast cycle.
 * The comparator is displayed as read-only and included in the API payload
 * as "comparator-cycle" (via CONDITIONAL_PAYLOAD_FIELDS).
 *
 * @param {string} selectedCycle       - The selected forecast cycle (e.g. "FY25 Jan LE")
 * @param {Array<string>} comparatorOptions - Sorted descending (newest first)
 * @returns {string} The comparator cycle or "" if none found
 */
export function resolveComparatorCycle(selectedCycle, comparatorOptions) {
  const idx = comparatorOptions.indexOf(selectedCycle);
  if (idx !== -1 && idx + 1 < comparatorOptions.length) {
    return comparatorOptions[idx + 1];
  }
  return "";
}

/**
 * Extract a Plan cycle candidate from a forecast cycle string.
 * Parses the fiscal year from the cycle name and constructs the standard
 * Plan cycle name: "FY25 Jan LE" → "FY25 Plan".
 *
 * The component then checks if this candidate exists in the available cycles list.
 * If found, it's set as filters.planCycle (read-only) and sent as "plan-cycle" in the payload.
 * If not found, a warning validation error is shown (planCycleWarning).
 *
 * Only relevant for LE and AF decks (Plan deck IS the plan, so it doesn't need
 * a separate plan-cycle reference).
 *
 * @param {string} cycleName - e.g. "FY25 Jan LE"
 * @returns {string|null} candidate plan cycle name (e.g. "FY25 Plan"), or null
 */
export function derivePlanCycle(cycleName) {
  const match = cycleName.match(/([FC]Y)(\d{2})/);
  if (match && match[2]) {
    return `FY${match[2]} Plan`;
  }
  return null;
}

/**
 * Extract the base year from a cycle string.
 * Parses the 2-digit year and prepends "20" to get a 4-digit year.
 * e.g. "FY25 Jan LE" → "2025", "CY24 Oct AF" → "2024"
 *
 * The base year is set as filters.baseYear (read-only) and sent as
 * "base-year" (integer) in the API payload. The backend uses it to
 * align the timeline axes on generated slides.
 *
 * @param {string} cycleName - e.g. "FY25 Jan LE"
 * @returns {string|null} 4-digit year string (e.g. "2025"), or null if no match
 */
export function deriveBaseYear(cycleName) {
  const match = cycleName.match(/([FC]Y)(\d{2})/);
  if (match && match[2]) {
    return "20" + match[2];
  }
  return null;
}

// ────────────────────────────────────────────────────────────
// 6. Indication Auto-Select Logic
// ────────────────────────────────────────────────────────────

/**
 * Determine whether ALL indications should be auto-selected.
 *
 * Three triggers:
 *   1. deckId === "mbr"               → MBR always uses ALL indications (business rule)
 *   2. triggerKey === "scenarioName"   → when a scenario is picked, all its indications auto-select
 *   3. triggerKey === "asset" && deckId === "mbr" → redundant safety check for MBR
 *
 * Called by handleFilterChange() to decide whether to set filters.indication
 * to the full indications array including "ALL".
 *
 * @param {string} deckId     - le, plan, af, mbr
 * @param {string} triggerKey - which filter key just changed
 * @returns {boolean} true = auto-select all indications
 */
export function shouldAutoSelectAllIndications(deckId, triggerKey) {
  const rule = [MBR_RULES, CYCLE_COMPARISON_RULES].find(r => r.deckId === deckId);
  if (rule?.indicationAutoAll) return true;
  if (triggerKey === "scenarioName") return true;
  if (triggerKey === "asset" && rule?.indicationAutoAll) return true;
  return false;
}

/**
 * Check if the indication dropdown should be disabled.
 * Only MBR disables it (indications are auto-ALL and cannot be changed).
 * Used in JSX to set the `disabled` prop on the Indication multi-select.
 *
 * @param {string} deckId - le, plan, af, mbr
 * @returns {boolean} true = dropdown greyed out
 */
export function isIndicationDisabled(deckId) {
  const rule = [MBR_RULES, CYCLE_COMPARISON_RULES].find(r => r.deckId === deckId);
  return rule?.indicationDisabled || false;
}

/**
 * Check if the scenario status dropdown should be disabled.
 * Only MBR disables it (status is auto-locked to "Locked" and cannot be changed).
 * Used in JSX to set the `disabled` prop on the Scenario Status dropdown.
 *
 * @param {string} deckId - le, plan, af, mbr
 * @returns {boolean} true = dropdown greyed out
 */
export function isScenarioStatusDisabled(deckId) {
  const rule = [MBR_RULES, CYCLE_COMPARISON_RULES].find(r => r.deckId === deckId);
  return !!rule?.lockedStatus;
}

/**
 * Check if actuals scenario should be disabled for a given asset.
 * I-DXd has no actuals submissions in the system, so the Actuals Scenario
 * dropdown is greyed out when I-DXd is selected.
 * Used in JSX to set the `disabled` prop on the Actuals Scenario dropdown.
 *
 * @param {string} assetName - e.g. "ENHERTU", "I-DXd"
 * @returns {boolean} true = dropdown greyed out
 */
export function isActualsDisabled(assetName) {
  return assetName === "I-DXd";
}

// ────────────────────────────────────────────────────────────
// 7. Deck-Specific Sub-Category Rules
// ────────────────────────────────────────────────────────────

/**
 * Sub-categories where indication selection is NOT required for config completeness.
 * For these templates the backend always generates ALL indications regardless of what
 * the user picks, so the "Generate" button is enabled even with an empty indication array.
 *   - "brand-summary" → Brand Summary slides already aggregate across all indications.
 *   - "leadership"    → Leadership Deck is a high-level rollup, not indication-specific.
 *
 * Only "indication-summary" requires the user to explicitly pick ≥ 1 indication.
 *
 * Used by isConfigComplete() in validationRules.js.
 */
export const INDICATION_NOT_REQUIRED = ["brand-summary", "leadership"];

/**
 * Check if indication is required for config completeness
 * @param {string} subCategoryId - brand-summary, indication-summary, leadership
 * @returns {boolean}
 */
export function isIndicationRequired(subCategoryId) {
  return !INDICATION_NOT_REQUIRED.includes(subCategoryId);
}
