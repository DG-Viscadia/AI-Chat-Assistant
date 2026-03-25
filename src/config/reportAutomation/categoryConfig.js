/**
 * ============================================================
 * DECK CATEGORIES & SUB-CATEGORIES CONFIGURATION
 * ============================================================
 * @file   categoryConfig.js
 * @path   src/config/reportAutomation/categoryConfig.js
 * @desc   Defines the 5 major deck types (LE, Plan, AF, MBR, Cycle Comparison)
 *         and their template sub-categories with API mapping
 *         values, icons, and special exclusion rules.
 *
 * RULES DEFINED IN THIS FILE:
 * ──────────────────────────────
 *  1. DECK_SLIDE_MAPPING    – Mapping rule: deckId → API deckType + subCategory → slideGroup
 *  2. DECK_CATEGORIES       – UI rendering rule: card structure, icons, disabled states
 *  3. Asset Exclusion Rules – isAssetExcluded / getExcludedAssets: I-DXd excluded from LE & MBR
 *
 * EXPORTS:
 *   Objects : DECK_SLIDE_MAPPING, DECK_CATEGORIES
 *   Helpers : getSubCategories, getCategoryById, getApiDeckType, getApiTemplateCategory,
 *             isAssetExcluded, getExcludedAssets
 *
 * CONSUMED BY: ReportAutomation.jsx, payloadBuilder.js, index.js (barrel)
 * ============================================================
 */

import { MBR_RULES, CYCLE_COMPARISON_RULES } from './dropdownRules';

/**
 * Deck Type and Slide Group Mapping Configuration
 * ─────────────────────────────────────────────────
 * Maps each frontend deck category ID (le, plan, af, mbr) to:
 *   • deckType      – The "deck-type" value sent in the API payload (e.g. "LE_Deck").
 *                     The backend PowerPoint Au1tomation Lambda uses this to choose
 *                     which master PPT template to generate from.
 *   • subCategories – Maps each sub-category ID to its API "slide-group" value.
 *                     Determines which slide subset the backend renders
 *                     (e.g. "Brand" = Brand Summary slides, "Indication" = per-indication slides).
 *
 * Consumed by:
 *   - getApiDeckType()         → resolves the "deck-type" field for the API payload
 *   - getApiTemplateCategory() → resolves the "slide-group" field for the API payload
 *   - payloadBuilder.js        → buildReportPayload() calls both helpers above
 *   - ReportAutomation.jsx     → handleNext() reads these when generating reports
 */
export const DECK_SLIDE_MAPPING = {
  // LE Storyboards – 3 sub-categories (Brand, Indication, Leadership)
  le: {
    deckType: "LE_Deck",           // API value → tells backend to use the LE master template
    subCategories: {
      "brand-summary": "Brand",         // "slide-group" = "Brand" for Brand Summary storyboard
      "indication-summary": "Indication", // "slide-group" = "Indication" for Indication-Level storyboard
      "leadership": "Leadership"         // "slide-group" = "Leadership" for Leadership Deck
    }
  },
  // Plan Storyboards – same 3 sub-categories
  plan: {
    deckType: "Plan_Deck",         // API value → backend uses the Plan master template
    subCategories: {
      "brand-summary": "Brand",
      "indication-summary": "Indication",
      "leadership": "Leadership"
    }
  },
  // AF (Aligned Forecast) Storyboards – only Brand Summary
  af: {
    deckType: "AF_Deck",           // API value → backend uses the AF master template
    subCategories: {
      "brand-summary": "Brand"          // AF only supports Brand Summary slides
    }
  },
  // MBR (Monthly Business Review) Storyboards – only Brand Summary
  mbr: {
    deckType: "MBR_Deck",          // API value → backend uses the MBR master template
    subCategories: {
      "brand-summary": "Brand"          // MBR only supports Brand Summary slides
    }
  },
  // Cycle Comparison Storyboards – only Brand Summary
  "cycle-comparison": {
    deckType: "Cycle_Comparison_Deck",  // API value → backend uses the Cycle Comparison master template
    subCategories: {
      "brand-summary": "Brand"          // Cycle Comparison only supports Brand Summary slides
    }
  }
};

/**
 * 4 Major Deck Categories
 * ─────────────────────────────────────────────────
 * The top-level array rendered as selectable cards on Step 0 of the
 * Report Automation wizard. When the user clicks a card the matching
 * object becomes `selectedCategory` in component state.
 *
 * Property breakdown:
 *   id            – Unique key ("le", "plan", "af", "mbr"). Used to look up
 *                   DECK_SLIDE_MAPPING, CYCLE_FILTER_TERMS, MBR_RULES, etc.
 *   label         – Display name shown on the card ("LE Storyboards").
 *   description   – Subtitle / tooltip text on the card.
 *   icon          – Icon component name (resolved in JSX via react-icons).
 *   disabled      – If true the card is greyed out and not clickable.
 *   subCategories – Array of template sub-types under this deck.
 *                   Each sub-category becomes a second-level card.
 *                   - id       → maps into DECK_SLIDE_MAPPING[deckId].subCategories[id]
 *                   - label    → display name
 *                   - icon     → icon component name
 *                   - disabled → grey-out flag
 *
 * Consumed by:
 *   - ReportAutomation.jsx → renders category/sub-category selection cards
 *   - handleCategorySelect() → sets selectedCategory, auto-selects if only 1 sub
 *   - handleSubCategorySelect() → sets selectedSubCategory
 *   - isConfigComplete useMemo → checks selectedCategory && selectedSubCategory
 */
export const DECK_CATEGORIES = [
  // ───── LE (Latest Estimate) ─────
  {
    id: "le",                                   // internal key – matches DECK_SLIDE_MAPPING.le
    label: "LE Storyboards",                    // card title
    description: "LE Review",                   // card subtitle
    icon: "LuChartNoAxesCombined",              // react-icon component name
    disabled: false,                            // card is clickable
    subCategories: [
      { id: "leadership", label: "Leadership Deck", icon: "briefcase", disabled: false },
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false },
      { id: "indication-summary", label: "Indication-Level Summary", icon: "layers", disabled: false }
    ]
  },
  // ───── Plan ─────
  {
    id: "plan",
    label: "Plan Storyboards",
    description: "Plan Review",
    icon: "map",
    disabled: false,
    subCategories: [
      { id: "leadership", label: "Leadership Deck", icon: "briefcase", disabled: false },
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false },
      { id: "indication-summary", label: "Indication-Level Summary", icon: "layers", disabled: false }
    ]
  },
  // ───── AF (Aligned Forecast) ─────
  {
    id: "af",
    label: "AF Storyboards",
    description: "AF Review",
    icon: "PiUsersThree",
    disabled: false,
    subCategories: [
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false }
      // AF only has Brand Summary – no Indication or Leadership sub-categories
    ]
  },
  // ───── MBR (Monthly Business Review) ─────
  {
    id: "mbr",
    label: "MBR Storyboards",
    description: "Monthly Business Review",
    icon: "CiCalendar",
    disabled: false,
    subCategories: [
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false }
      // MBR only has Brand Summary – special rules applied via MBR_RULES in dropdownRules.js
    ]
  },
  // ───── Cycle Comparison ─────
  {
    id: "cycle-comparison",
    label: "Cycle Comparison",
    description: "Cycle Comparison Review",
    icon: "LuChevronsUpDown",
    disabled: false,
    subCategories: [
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false }
      // Cycle Comparison only has Brand Summary – special rules similar to MBR
    ]
  }
];

/**
 * Get sub-categories for a deck type.
 * Called when rendering the second-level sub-category cards in the wizard.
 * If only 1 sub-category exists (AF, MBR) the component auto-selects it.
 *
 * @param {string} deckTypeId - The deck type id (le, plan, af, mbr)
 * @returns {Array} Sub-categories array, e.g. [{id:"brand-summary", label:"Brand Summary", ...}]
 */
export function getSubCategories(deckTypeId) {
  const category = DECK_CATEGORIES.find(c => c.id === deckTypeId);
  return category?.subCategories || [];
}

/**
 * Look up a category config object by its ID.
 * Useful for re-hydrating state from a stored category ID (e.g. from URL params or cache).
 *
 * @param {string} categoryId - e.g. "le", "plan", "af", "mbr"
 * @returns {Object|null} Full category object from DECK_CATEGORIES, or null if not found
 */
export function getCategoryById(categoryId) {
  return DECK_CATEGORIES.find(c => c.id === categoryId) || null;
}

/**
 * Resolve the API "deck-type" value for the report-generation payload.
 * Called by payloadBuilder.buildReportPayload() to set payload["deck-type"].
 * Example: "le" → "LE_Deck", "mbr" → "MBR_Deck"
 *
 * @param {string} categoryId - e.g. "le", "plan", "af", "mbr"
 * @returns {string} API deck-type string, or "" if not found
 */
export function getApiDeckType(categoryId) {
  return DECK_SLIDE_MAPPING[categoryId]?.deckType || "";
}

/**
 * Resolve the API "slide-group" value for the report-generation payload.
 * Called by payloadBuilder.buildReportPayload() to set payload["slide-group"].
 * Example: ("le", "brand-summary") → "Brand"
 *          ("le", "indication-summary") → "Indication"
 *
 * @param {string} categoryId - le, plan, af, mbr
 * @param {string} subCategoryId - brand-summary, indication-summary, leadership
 * @returns {string} API slide-group string, defaults to "Brand" if not found
 */
export function getApiTemplateCategory(categoryId, subCategoryId) {
  return DECK_SLIDE_MAPPING[categoryId]?.subCategories?.[subCategoryId] || "Brand";
}

/**
 * Check if an asset should be excluded from the Asset dropdown for a given deck type.
 * Business rule: I-DXd has no aggregator model and is NOT supported for LE and MBR decks.
 * Called by activeAssetOptions useMemo in ReportAutomation.jsx to filter the asset list.
 *
 * @param {string} categoryId - e.g. "le", "mbr"
 * @param {string} assetName  - e.g. "I-DXd"
 * @returns {boolean} true if this asset should NOT appear in the dropdown
 */
export function isAssetExcluded(categoryId, assetName) {
  if (assetName === "I-DXd") {
    // These decks exclude I-DXd entirely
    const decksExcludingIDXd = [MBR_RULES.deckId, CYCLE_COMPARISON_RULES.deckId, "le"];
    return decksExcludingIDXd.includes(categoryId);
  }
  return false;
}

/**
 * Get the full list of asset names that should be hidden from the dropdown
 * for a given deck type. Currently only I-DXd is excluded (from LE and MBR).
 * Can be extended to exclude additional assets per deck type in the future.
 *
 * @param {string} categoryId - e.g. "le", "mbr"
 * @returns {Array<string>} Asset names to exclude from the UI
 */
export function getExcludedAssets(categoryId) {
  const decksExcludingIDXd = [MBR_RULES.deckId, CYCLE_COMPARISON_RULES.deckId, "le"];
  if (decksExcludingIDXd.includes(categoryId)) {
    return ["I-DXd"];
  }
  return [];
}
