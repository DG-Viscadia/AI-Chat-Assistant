/**
 * ============================================================
 * DROPDOWN CONFIGURATION
 * ============================================================
 * @file   dropdownConfig.js
 * @path   src/config/reportAutomation/dropdownConfig.js
 * @desc   Metadata for every dropdown on the Report Automation page.
 *         Controls label, placeholder, type (single/multi), order,
 *         dependency chain, deck visibility, and auto-populated state.
 *
 * RULES DEFINED IN THIS FILE:
 * ──────────────────────────────
 *  1. DROPDOWN_FIELDS         – Field definition rules: 9 dropdowns with key, label,
 *                               placeholder, type, order, dependsOn, showForDecks
 *  2. Dependency Chain Rules  – dependsOn arrays define which fields must be filled
 *                               before a dropdown becomes enabled
 *  3. Deck Visibility Rules   – showForDecks (null = all, ["le","af"] = LE & AF only)
 *  4. Auto-Populated Rules    – autoPopulated: true = system fills the value (read-only)
 *
 * EXPORTS:
 *   Objects : DROPDOWN_FIELDS
 *   Helpers : getDropdownFieldsForDeck, getSelectableFields, isDropdownEnabled, getEmptyFilters
 *
 * CONSUMED BY: ReportAutomation.jsx (dropdown rendering, enabling/disabling)
 * ============================================================
 */

/**
 * All dropdown fields in display order.
 * 
 * Each entry defines:
 *  - key:            matches the `filters` state key
 *  - label:          user-visible label
 *  - placeholder:    placeholder text
 *  - type:           "single" or "multi"
 *  - autoPopulated:  true if system fills the value automatically (read-only for the user)
 *  - order:          display order (1-based)
 *  - dependsOn:      which other filter keys must be filled before this dropdown is active
 *  - showForDecks:   array of deck IDs where this dropdown appears; null = all decks
 */
export const DROPDOWN_FIELDS = [
  // ── 1. Scenario Status ──
  // First dropdown the user interacts with.  Options come from getScenarioStatuses()
  // which reads unique statuses from cache.submissions (excluding "Interim").
  // For MBR decks this is auto-locked to "Locked" (see MBR_RULES in dropdownRules.js).
  {
    key: "scenarioStatus",        // maps to filters.scenarioStatus in component state
    label: "Scenario Status",     // UI label above the dropdown
    placeholder: "Select Status", // grey placeholder text when empty
    type: "single",               // single-select dropdown
    autoPopulated: false,         // user must choose manually (except MBR)
    order: 1,                     // rendered first
    dependsOn: [],                // no prerequisites – always active
    showForDecks: null            // null = visible for ALL deck types
  },
  // ── 2. Forecast Cycle ──
  // Shows cycles from cache.cycle_metadata filtered by deck type (LE cycles for LE & MBR,
  // Plan cycles for Plan, AF cycles for AF). Enabled only after scenarioStatus is chosen.
  // Selecting a cycle auto-populates Comparator, Plan Cycle, and Base Year.
  {
    key: "cycle",
    label: "Forecast Cycle",
    placeholder: "Select Cycle",
    type: "single",
    autoPopulated: false,
    order: 2,
    dependsOn: ["scenarioStatus"],   // must pick status first
    showForDecks: null
  },
  // ── 3. Comparator Cycle (Auto-Populated) ──
  // System picks the PREVIOUS cycle of the same type from the sorted list.
  // e.g. if user picks "FY25 Jan LE", comparator = "FY25 Oct LE" (next-older).
  // Read-only – user cannot change it. Sent as "comparator-cycle" in API payload.
  {
    key: "comparator",
    label: "Comparator Cycle",
    placeholder: "Auto-populated",
    type: "single",
    autoPopulated: true,              // system fills this – dropdown disabled
    order: 3,
    dependsOn: ["cycle"],             // populated when cycle is selected
    showForDecks: null
  },
  // ── 4. Plan Cycle (Auto-Populated, LE & AF only) ──
  // System derives "FY{YY} Plan" from the selected forecast cycle.
  // e.g. "FY25 Jan LE" → looks for "FY25 Plan" in available cycles.
  // Only relevant for LE and AF decks (Plan deck already IS the Plan cycle).
  // Sent as "plan-cycle" in API payload if found.
  {
    key: "planCycle",
    label: "Plan Cycle",
    placeholder: "Auto-populated",
    type: "single",
    autoPopulated: true,
    order: 4,
    dependsOn: ["cycle"],
    showForDecks: ["le", "af"]        // only shown for LE and AF decks
  },
  // ── 5. Asset ──
  // Shows assets that have AGGREGATOR submissions for the selected status.
  // Exception: I-DXd has no aggregator but is included if it has direct submissions
  //            (and the deck type is NOT LE or MBR, where I-DXd is excluded).
  // Options come from activeAssetOptions useMemo in the component.
  {
    key: "asset",
    label: "Asset",
    placeholder: "Select Asset",
    type: "single",
    autoPopulated: false,
    order: 5,
    dependsOn: ["scenarioStatus"],    // needs status to filter submissions
    showForDecks: null
  },
  // ── 6. Scenario Name ──
  // Shows aggregator scenario names for the selected status + cycle + asset.
  // For I-DXd: shows direct-submission scenario names instead (no aggregator).
  // When the user picks a scenario, all indications are auto-selected.
  {
    key: "scenarioName",
    label: "Scenario Name",
    placeholder: "Select Scenario",
    type: "single",
    autoPopulated: false,
    order: 6,
    dependsOn: ["scenarioStatus", "cycle", "asset"],  // needs all three
    showForDecks: null
  },
  // ── 7. Indication (Multi-Select) ──
  // Shows indications for the selected cycle + status + asset.
  // Has an "ALL" meta-option that selects/deselects every indication.
  // For MBR decks: auto-set to ALL and the dropdown is disabled.
  // For brand-summary and leadership sub-categories: NOT required
  //   (indication is handled behind the scenes as ALL).
  {
    key: "indication",
    label: "Indication",
    placeholder: "Select Indication(s)",
    type: "multi",                    // multi-select with checkboxes
    autoPopulated: false,
    order: 7,
    dependsOn: ["scenarioStatus", "cycle", "asset"],
    showForDecks: null
  },
  // ── 8. Actuals Scenario ──
  // Shows actuals scenarios for the selected asset (cycles where
  // cycle_name contains "actuals"). The actuals_id is included in the
  // API payload so the backend can overlay historical actuals on slides.
  // Disabled for I-DXd (no actuals scenarios exist for that asset).
  {
    key: "actualsScenario",
    label: "Actuals",
    placeholder: "Select Actuals",
    type: "single",
    autoPopulated: false,
    order: 8,
    dependsOn: ["asset"],             // only needs asset
    showForDecks: null
  },
  // ── 9. Base Year (Auto-Populated) ──
  // Extracted from the forecast cycle string: "FY25 Jan LE" → 2025.
  // Sent as "base-year" (integer) in the API payload.
  // Read-only – user cannot change it.
  {
    key: "baseYear",
    label: "Base Year",
    placeholder: "Auto-populated",
    type: "single",
    autoPopulated: true,
    order: 9,
    dependsOn: ["cycle"],
    showForDecks: null
  }
];

/**
 * Get dropdown fields visible for a specific deck type, sorted by display order.
 * Filters out fields whose showForDecks excludes this deck (e.g. planCycle hidden for Plan & MBR).
 * Called when rendering the dropdown form in the wizard to decide which fields to show.
 *
 * @param {string} deckId - Category ID (le, plan, af, mbr)
 * @returns {Array} Ordered array of field configs
 */
export function getDropdownFieldsForDeck(deckId) {
  return DROPDOWN_FIELDS
    .filter(f => f.showForDecks === null || f.showForDecks.includes(deckId))
    .sort((a, b) => a.order - b.order);
}

/**
 * Get only the fields the user can manually interact with (excludes auto-populated
 * read-only fields like Comparator, Plan Cycle, Base Year).
 * Useful for validation – only selectable fields need explicit user input.
 *
 * @param {string} deckId - Category ID (le, plan, af, mbr)
 * @returns {Array} Subset of DROPDOWN_FIELDS where autoPopulated === false
 */
export function getSelectableFields(deckId) {
  return getDropdownFieldsForDeck(deckId).filter(f => !f.autoPopulated);
}

/**
 * Check if a dropdown should be enabled based on its dependency chain.
 * A dropdown is disabled if:
 *   - It's auto-populated (read-only, system fills it), OR
 *   - Any of its dependsOn fields are still empty/unselected.
 * Used in JSX to set the `disabled` prop on each dropdown.
 *
 * @param {string} fieldKey - The filter key to check (e.g. "cycle", "asset")
 * @param {Object} filters  - Current filter values from component state
 * @returns {boolean} true = dropdown should be enabled / interactive
 */
export function isDropdownEnabled(fieldKey, filters) {
  const field = DROPDOWN_FIELDS.find(f => f.key === fieldKey);
  if (!field) return false;
  if (field.autoPopulated) return false; // Auto-populated fields are read-only

  return field.dependsOn.every(dep => {
    const val = filters[dep];
    if (Array.isArray(val)) return val.length > 0;
    return val !== "" && val !== null && val !== undefined;
  });
}

/**
 * Returns a fresh empty filters object matching the shape expected by
 * ReportAutomation's `filters` state. Used when:
 *   - Component first mounts
 *   - User changes the selected category (all filters reset)
 *   - User clicks "Back" from the review table
 *
 * @returns {Object} { scenarioStatus:"", cycle:"", comparator:"", planCycle:"",
 *                     asset:"", scenarioName:"", indication:[], actualsScenario:"", baseYear:"" }
 */
export function getEmptyFilters() {
  return {
    scenarioStatus: "",
    cycle: "",
    comparator: "",
    planCycle: "",
    asset: "",
    scenarioName: "",
    indication: [],
    actualsScenario: "",
    baseYear: ""
  };
}
