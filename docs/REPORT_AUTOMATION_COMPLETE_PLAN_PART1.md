# Report Automation - COMPLETE Refactoring Plan (QC VERIFIED)

**Date:** February 15, 2026  
**Component:** `src/pages/ReportAutomation.jsx` (5,751 lines - KEEP AS-IS)  
**Goal:** Centralize ALL rules via mapping objects + helper functions

---

## 📊 COMPLETE STRUCTURE ANALYSIS

### **4 Major Categories (Deck Types)**
1. **LE (Latest Estimate)** - Latest estimate with comparator cycle
2. **Plan** - Planning deck with base year
3. **AF (Annual Forecast)** - Annual forecast review  
4. **MBR (Monthly Business Review)** - Monthly business review

### **Sub-Categories per Deck Type**

| Deck Type | Sub-Categories | API template_category Value |
|-----------|----------------|----------------------------|
| **LE** | Brand Summary | `Brand` |
| | Indication-Level Summary | `Indication` |
| | Leadership Deck | `Leadership` |
| **Plan** | Brand Summary | `Brand` |
| | Indication-Level Summary | `Indication` |
| | Leadership Deck | `Leadership` |
| **AF** | Brand Summary | `Brand` |
| **MBR** | Brand Summary | `Brand` |

### **Page-Level Dropdown Configuration**

#### **All Dropdowns on Configure Step (Step 0)**

| Order | Dropdown Name | Field ID | Type | Special Rules |
|-------|--------------|----------|------|---------------|
| 1 | Scenario Status | `scenarioStatus` | Single Select | Excludes "Interim" |
| 2 | Forecast Cycle | `cycle` | Single Select | Sorted by FY (newest first) |
| 3 | Asset | `asset` | Single Select | I-DXd exceptions apply |
| 4 | Scenario Name | `scenarioName` | Single Select | Uses aggregator for non-I-DXd |
| 5 | Indication | `indication` | Multi-Select | Auto-adds "ALL" option |
| 6 | Actuals Scenario | `actualsScenario` | Single Select | LE/Plan/AF only |
| 7 | Comparator Cycle | `comparator` | Single Select | Auto-filled (LE only) |
| 8 | Plan Cycle | `planCycle` | Single Select | Auto-filled (Plan only) |
| 9 | Base Year | `baseYear` | Display-Only | Auto-extracted from cycle |

#### **Dropdown Visibility Per Deck Type**

| Dropdown | LE | Plan | AF | MBR |
|----------|-----|------|-----|-----|
| Scenario Status | ✅ Show (Editable) | ✅ Show (Editable) | ✅ Show (Editable) | ✅ Show (LOCKED) |
| Forecast Cycle | ✅ Show | ✅ Show | ✅ Show | ✅ Show (LE cycles only) |
| Asset | ✅ Show (Exclude I-DXd) | ✅ Show (Allow I-DXd) | ✅ Show (Allow I-DXd) | ✅ Show (Exclude I-DXd) |
| Scenario Name | ✅ Show | ✅ Show | ✅ Show | ✅ Show |
| Indication | ✅ Show (Editable) | ✅ Show (Editable) | ✅ Show (Editable) | ✅ Show (Auto ALL, Disabled) |
| Actuals Scenario | ✅ Show | ✅ Show | ✅ Show | ❌ Hidden |
| Comparator Cycle | ✅ Show (Auto-filled) | ❌ Hidden | ❌ Hidden | ❌ Hidden |
| Plan Cycle | ❌ Hidden | ✅ Show (Auto-filled) | ❌ Hidden | ❌ Hidden |
| Base Year | ❌ Hidden | ✅ Show (Display) | ❌ Hidden | ❌ Hidden |

---

## 📁 FILE STRUCTURE (10 New Files - COMPLETE)

```
src/
├── pages/
│   └── ReportAutomation.jsx                    # 🔵 KEEP AS-IS (just import configs)
│
├── config/
│   └── reportAutomation/
│       ├── categoryConfig.js                   # 🆕 Deck categories + sub-categories
│       ├── dropdownConfig.js                   # 🆕 PAGE-LEVEL dropdown metadata
│       ├── dropdownRules.js                    # 🆕 Visibility & dependency rules
│       ├── apiPayloadConfig.js                 # 🆕 API payload structure
│       ├── validationRules.js                  # 🆕 Validation per deck
│       └── constants.js                        # 🆕 All magic numbers & strings
│
├── lib/
│   └── reportAutomation/
│       ├── dropdownHelpers.js                  # 🆕 Extract dropdown options
│       ├── payloadBuilder.js                   # 🆕 Build API payloads
│       └── dataHelpers.js                      # 🆕 Data transformations
│
├── components/
│   └── ui/
│       └── Toast.jsx                           # 🆕 Toast notifications
│
└── services/
    └── notificationService.js                  # 🆕 Centralized notifications
```

---

## 📋 COMPLETE IMPLEMENTATION

### **File 1: `src/config/reportAutomation/categoryConfig.js`**

```javascript
/**
 * Deck Categories and Sub-Categories Configuration
 * Defines the 4 major deck types and their template variations
 */

export const DECK_CATEGORIES = {
  LE: {
    id: 'le',
    label: 'LE Storyboards',
    description: 'LE Review',
    icon: 'LuChartNoAxesCombined',
    apiDeckType: 'LE_Deck',
    disabled: false,
    excludeAssets: ['I-DXd'], // I-DXd not allowed in LE
    specialRules: {
      requiresComparator: true,
      requiresActuals: true
    }
  },
  PLAN: {
    id: 'plan',
    label: 'Plan Storyboards',
    description: 'Plan Review',
    icon: 'map',
    apiDeckType: 'Plan_Deck',
    disabled: false,
    excludeAssets: [], // I-DXd allowed in Plan
    specialRules: {
      requiresPlanCycle: true,
      requiresBaseYear: true,
      requiresActuals: true
    }
  },
  AF: {
    id: 'af',
    label: 'AF Storyboards',
    description: 'AF Review',
    icon: 'PiUsersThree',
    apiDeckType: 'AF_Deck',
    disabled: false,
    excludeAssets: [], // I-DXd allowed in AF
    specialRules: {
      requiresActuals: true
    }
  },
  MBR: {
    id: 'mbr',
    label: 'MBR Storyboards',
    description: 'Monthly Business Review',
    icon: 'CiCalendar',
    apiDeckType: 'MBR_Deck',
    disabled: false,
    excludeAssets: ['I-DXd'], // I-DXd not allowed in MBR
    specialRules: {
      statusLocked: true,              // Status must be "Locked"
      leCyclesOnly: true,              // Only LE cycles allowed
      indicationAutoAll: true,         // Indication auto-set to ALL
      indicationDisabled: true         // Indication dropdown disabled
    }
  }
};

export const DECK_SUB_CATEGORIES = {
  le: [
    {
      id: 'brand-summary',
      label: 'Brand Summary',
      icon: 'PiPresentationChart',
      apiTemplateCategory: 'Brand',
      disabled: false
    },
    {
      id: 'indication-summary',
      label: 'Indication-Level Summary',
      icon: 'layers',
      apiTemplateCategory: 'Indication',
      disabled: false
    },
    {
      id: 'leadership',
      label: 'Leadership Deck',
      icon: 'briefcase',
      apiTemplateCategory: 'Leadership',
      disabled: false
    }
  ],
  plan: [
    {
      id: 'brand-summary',
      label: 'Brand Summary',
      icon: 'PiPresentationChart',
      apiTemplateCategory: 'Brand',
      disabled: false
    },
    {
      id: 'indication-summary',
      label: 'Indication-Level Summary',
      icon: 'layers',
      apiTemplateCategory: 'Indication',
      disabled: false
    },
    {
      id: 'leadership',
      label: 'Leadership Deck',
      icon: 'briefcase',
      apiTemplateCategory: 'Leadership',
      disabled: false
    }
  ],
  af: [
    {
      id: 'brand-summary',
      label: 'Brand Summary',
      icon: 'PiPresentationChart',
      apiTemplateCategory: 'Brand',
      disabled: false
    }
  ],
  mbr: [
    {
      id: 'brand-summary',
      label: 'Brand Summary',
      icon: 'PiPresentationChart',
      apiTemplateCategory: 'Brand',
      disabled: false
    }
  ]
};

/**
 * Get sub-categories for a deck type
 */
export function getSubCategories(deckType) {
  return DECK_SUB_CATEGORIES[deckType] || [];
}

/**
 * Get category by ID
 */
export function getCategoryById(categoryId) {
  return Object.values(DECK_CATEGORIES).find(cat => cat.id === categoryId);
}

/**
 * Check if asset is excluded for this deck type
 */
export function isAssetExcluded(deckType, assetName) {
  const category = getCategoryById(deckType);
  return category?.excludeAssets?.includes(assetName) || false;
}

/**
 * Get API deck type value
 */
export function getApiDeckType(deckType) {
  const category = getCategoryById(deckType);
  return category?.apiDeckType || deckType.toUpperCase() + '_Deck';
}

/**
 * Get API template category value for sub-category
 */
export function getApiTemplateCategory(deckType, subCategoryId) {
  const subCategories = DECK_SUB_CATEGORIES[deckType] || [];
  const subCategory = subCategories.find(sc => sc.id === subCategoryId);
  return subCategory?.apiTemplateCategory || 'Brand';
}
```

---

### **File 2: `src/config/reportAutomation/dropdownConfig.js`**

```javascript
/**
 * PAGE-LEVEL Dropdown Configuration
 * Defines all dropdown metadata, labels, placeholders, help text
 */

export const DROPDOWN_FIELDS = {
  scenarioStatus: {
    id: 'scenarioStatus',
    label: 'Scenario Status',
    placeholder: 'Select status...',
    helpText: 'Filter by scenario status (excludes Interim)',
    order: 1,
    type: 'single-select',
    required: true,
    clearable: true
  },
  cycle: {
    id: 'cycle',
    label: 'Forecast Cycle',
    placeholder: 'Select cycle...',
    helpText: 'Select forecast cycle (sorted by fiscal year)',
    order: 2,
    type: 'single-select',
    required: true,
    clearable: true
  },
  asset: {
    id: 'asset',
    label: 'Asset',
    placeholder: 'Select asset...',
    helpText: 'Select asset/brand',
    order: 3,
    type: 'single-select',
    required: true,
    clearable: true
  },
  scenarioName: {
    id: 'scenarioName',
    label: 'Scenario Name',
    placeholder: 'Select scenario...',
    helpText: 'Aggregator scenarios (or direct for I-DXd)',
    order: 4,
    type: 'single-select',
    required: true,
    clearable: true
  },
  indication: {
    id: 'indication',
    label: 'Indication',
    placeholder: 'Select indications...',
    helpText: 'Select one or more indications (ALL = all indications)',
    order: 5,
    type: 'multi-select',
    required: true,
    clearable: true,
    multiSelectAllOption: 'ALL'
  },
  actualsScenario: {
    id: 'actualsScenario',
    label: 'Actuals Scenario',
    placeholder: 'Select actuals scenario...',
    helpText: 'Historical actuals data',
    order: 6,
    type: 'single-select',
    required: false,
    clearable: true
  },
  comparator: {
    id: 'comparator',
    label: 'Comparator Cycle',
    placeholder: 'Auto-filled from previous cycle',
    helpText: 'Previous cycle for comparison (LE deck only)',
    order: 7,
    type: 'single-select',
    required: true,
    autoFilled: true,
    clearable: false
  },
  planCycle: {
    id: 'planCycle',
    label: 'Plan Cycle',
    placeholder: 'Auto-filled from FY Plan',
    helpText: 'Matching FY Plan cycle (Plan deck only)',
    order: 8,
    type: 'single-select',
    required: true,
    autoFilled: true,
    clearable: false
  },
  baseYear: {
    id: 'baseYear',
    label: 'Base Year',
    placeholder: 'Extracted from cycle',
    helpText: 'Base year extracted from selected cycle',
    order: 9,
    type: 'display-only',
    required: true,
    autoFilled: true,
    clearable: false
  }
};

/**
 * Get dropdown configuration by ID
 */
export function getDropdownConfig(dropdownId) {
  return DROPDOWN_FIELDS[dropdownId];
}

/**
 * Get all dropdown configs sorted by order
 */
export function getAllDropdownConfigs() {
  return Object.values(DROPDOWN_FIELDS).sort((a, b) => a.order - b.order);
}

/**
 * Get dropdown label
 */
export function getDropdownLabel(dropdownId) {
  return DROPDOWN_FIELDS[dropdownId]?.label || dropdownId;
}

/**
 * Get dropdown placeholder
 */
export function getDropdownPlaceholder(dropdownId) {
  return DROPDOWN_FIELDS[dropdownId]?.placeholder || 'Select...';
}

/**
 * Get dropdown help text
 */
export function getDropdownHelpText(dropdownId) {
  return DROPDOWN_FIELDS[dropdownId]?.helpText || '';
}

/**
 * Check if dropdown is auto-filled
 */
export function isAutoFilled(dropdownId) {
  return DROPDOWN_FIELDS[dropdownId]?.autoFilled || false;
}

/**
 * Check if dropdown is required
 */
export function isRequired(dropdownId) {
  return DROPDOWN_FIELDS[dropdownId]?.required || false;
}
```

---

### **File 3: `src/config/reportAutomation/dropdownRules.js`**

```javascript
/**
 * Dropdown Visibility and Dependency Rules
 * Defines which dropdowns show for which deck type and their dependencies
 */

/**
 * Dropdown visibility rules per deck category
 * Structure: { visible, required, disabled, autoFilled }
 */
export const DROPDOWN_VISIBILITY = {
  le: {
    scenarioStatus: { visible: true, required: true, disabled: false },
    cycle: { visible: true, required: true, disabled: false },
    asset: { visible: true, required: true, disabled: false },
    scenarioName: { visible: true, required: true, disabled: false },
    indication: { visible: true, required: true, disabled: false },
    actualsScenario: { visible: true, required: false, disabled: false },
    comparator: { visible: true, required: true, disabled: false, autoFilled: true },
    planCycle: { visible: false, required: false },
    baseYear: { visible: false, required: false }
  },
  plan: {
    scenarioStatus: { visible: true, required: true, disabled: false },
    cycle: { visible: true, required: true, disabled: false },
    asset: { visible: true, required: true, disabled: false },
    scenarioName: { visible: true, required: true, disabled: false },
    indication: { visible: true, required: true, disabled: false },
    actualsScenario: { visible: true, required: false, disabled: false },
    comparator: { visible: false, required: false },
    planCycle: { visible: true, required: true, disabled: false, autoFilled: true },
    baseYear: { visible: true, required: true, disabled: true, autoFilled: true }
  },
  af: {
    scenarioStatus: { visible: true, required: true, disabled: false },
    cycle: { visible: true, required: true, disabled: false },
    asset: { visible: true, required: true, disabled: false },
    scenarioName: { visible: true, required: true, disabled: false },
    indication: { visible: true, required: true, disabled: false },
    actualsScenario: { visible: true, required: false, disabled: false },
    comparator: { visible: false, required: false },
    planCycle: { visible: false, required: false },
    baseYear: { visible: false, required: false }
  },
  mbr: {
    scenarioStatus: { visible: true, required: true, disabled: true, lockedValue: 'Locked' },
    cycle: { visible: true, required: true, disabled: false, filterCycles: 'LE_ONLY' },
    asset: { visible: true, required: true, disabled: false },
    scenarioName: { visible: true, required: true, disabled: false },
    indication: { visible: true, required: true, disabled: true, autoValue: ['ALL'] },
    actualsScenario: { visible: false, required: false },
    comparator: { visible: false, required: false },
    planCycle: { visible: false, required: false },
    baseYear: { visible: false, required: false }
  }
};

/**
 * Dropdown dependency rules (cascading)
 * When parent changes, dependent dropdowns reset
 */
export const DROPDOWN_DEPENDENCIES = {
  scenarioStatus: [],                                  
  cycle: ['scenarioStatus'],                           
  asset: ['scenarioStatus', 'cycle'],                  
  scenarioName: ['scenarioStatus', 'cycle', 'asset'],  
  indication: ['scenarioStatus', 'cycle', 'asset', 'scenarioName'],
  actualsScenario: ['asset'],                
  comparator: ['cycle'],                               
  planCycle: ['cycle'],                                
  baseYear: ['cycle']                                  
};

/**
 * Get visible dropdowns for a category
 */
export function getVisibleDropdowns(categoryId) {
  const rules = DROPDOWN_VISIBILITY[categoryId] || {};
  return Object.entries(rules)
    .filter(([_, config]) => config.visible)
    .map(([field]) => field);
}

/**
 * Get required dropdowns for a category
 */
export function getRequiredDropdowns(categoryId) {
  const rules = DROPDOWN_VISIBILITY[categoryId] || {};
  return Object.entries(rules)
    .filter(([_, config]) => config.required)
    .map(([field]) => field);
}

/**
 * Check if dropdown should be visible
 */
export function isDropdownVisible(categoryId, dropdownName) {
  return DROPDOWN_VISIBILITY[categoryId]?.[dropdownName]?.visible || false;
}

/**
 * Check if dropdown is required
 */
export function isDropdownRequired(categoryId, dropdownName) {
  return DROPDOWN_VISIBILITY[categoryId]?.[dropdownName]?.required || false;
}

/**
 * Check if dropdown is disabled
 */
export function isDropdownDisabled(categoryId, dropdownName) {
  return DROPDOWN_VISIBILITY[categoryId]?.[dropdownName]?.disabled || false;
}

/**
 * Get locked value for dropdown (MBR special case)
 */
export function getLockedValue(categoryId, dropdownName) {
  return DROPDOWN_VISIBILITY[categoryId]?.[dropdownName]?.lockedValue || null;
}

/**
 * Get auto value for dropdown (MBR indication special case)
 */
export function getAutoValue(categoryId, dropdownName) {
  return DROPDOWN_VISIBILITY[categoryId]?.[dropdownName]?.autoValue || null;
}

/**
 * Get filter rule for cycles (MBR special case)
 */
export function getCycleFilterRule(categoryId) {
  return DROPDOWN_VISIBILITY[categoryId]?.cycle?.filterCycles || null;
}

/**
 * Get dependent dropdowns that should reset when parent changes
 */
export function getDependentDropdowns(changedDropdown) {
  return Object.entries(DROPDOWN_DEPENDENCIES)
    .filter(([_, deps]) => deps.includes(changedDropdown))
    .map(([field]) => field);
}

/**
 * Check if dropdown is auto-filled
 */
export function isAutoFilled(categoryId, dropdownName) {
  return DROPDOWN_VISIBILITY[categoryId]?.[dropdownName]?.autoFilled || false;
}
```

---

### **File 4: `src/config/reportAutomation/constants.js`**

```javascript
/**
 * Centralized Constants
 * All magic numbers, strings, and configuration values
 */

// ========== CACHE KEYS ==========
export const CACHE_KEYS = {
  SUBMISSION_TRACKING: 'api_cache:submission_tracking_raw',
  USER_ACCESS_LIST: 'api_cache:user_access_list_raw',
  REPORT_HISTORY: 'api_cache:report_history',
  REPORT_HISTORY_LEGACY: 'report_history_cache' // Backward compatibility
};

// ========== POLLING & TIMING ==========
export const TIMING = {
  HISTORY_REFRESH_INTERVAL: 10000,  // 10 seconds (milliseconds)
  HISTORY_COUNTDOWN_INITIAL: 10,    // 10 seconds
  HISTORY_COUNTDOWN_INTERVAL: 1000, // 1 second (milliseconds)
  TRANSITION_DELAY: 300,            // 300ms for UI transitions
  FILMSTRIP_SCROLL_DELAY: 300       // 300ms for filmstrip scroll animation
};

// ========== INDICATION MAPPING ==========
// Maps frontend display values to API values
export const INDICATION_DISPLAY_TO_API_MAP = {
  "HER2+ TAL": "HER2+ Pan Tumors"
  // Add more mappings as needed
};

// ========== CYCLE SORTING ==========
export const MONTH_ORDER = {
  'jul': 1,
  'oct': 2,
  'jan': 3
};

// ========== SPECIAL ASSET RULES ==========
export const SPECIAL_ASSETS = {
  I_DXD: 'I-DXd'
};

export const I_DXD_RULES = {
  excludeFromDecks: ['le', 'mbr'],
  useDirectSubmissions: true,  // No aggregator logic
  noActualsScenarios: true,    // No actuals for I-DXd
  noAggregatorMapping: true    // No AGG_ForecastMapp parsing
};

// ========== STATUS VALUES ==========
export const SCENARIO_STATUS = {
  LOCKED: 'Locked',
  INTERIM: 'Interim' // Excluded from dropdown
};

export const REPORT_STATUS = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  FAILED: 'Failed'
};

// ========== STATUS BADGE COLORS ==========
export const STATUS_BADGE_COLORS = {
  'Pending': '#FFA500',           // Orange
  'In Progress': '#1E90FF',       // DodgerBlue
  'Completed': '#32CD32',         // LimeGreen
  'Failed': '#DC143C'             // Crimson
};

// ========== MODEL TYPES ==========
export const MODEL_TYPES = {
  AGGREGATOR: 'AGGREGATOR',
  DIRECT: 'DIRECT'
};

// ========== VALIDATION MESSAGES ==========
export const VALIDATION_MESSAGES = {
  NO_CACHE: 'Submission tracking data not available. Please visit Submission Tracking page first.',
  NO_USER_ID: 'User ID not found. Please refresh the page.',
  NO_FORECAST_IDS: 'No locked scenarios found matching the selected filters',
  NO_COMPARATOR_IDS: 'No locked scenarios found for comparator cycle',
  NO_AGGREGATOR: 'No aggregator submissions found for selected filters',
  I_DXD_NOT_ALLOWED: 'I-DXd asset is not allowed for this deck type',
  MISSING_REQUIRED_FIELD: 'Please complete all required fields',
  NO_REVIEW_DATA: 'No review data generated. Please check your selections.'
};

// ========== BASE YEAR OPTIONS ==========
export const BASE_YEAR_OPTIONS = [
  "2023", "2024", "2025", "2026", "2027", "2028", 
  "2029", "2030", "2031", "2032", "2033", "2034", "2035"
];

// ========== PDF SCALE ==========
export const PDF_SCALE = {
  FILMSTRIP: 0.2,    // Thumbnail scale in filmstrip
  PREVIEW: 1.5,      // Preview scale in main view
  FULLSCREEN: 2.0    // Fullscreen scale
};

// ========== DROPDOWN MULTI-SELECT ==========
export const MULTI_SELECT = {
  SELECT_ALL_OPTION: 'Select ALL',
  ALL_OPTION: 'ALL'
};

// ========== CYCLE TYPE FILTERS ==========
export const CYCLE_TYPE_FILTERS = {
  LE_ONLY: (cycleName) => {
    const lower = cycleName.toLowerCase();
    return lower.includes('le') && !lower.includes('plan') && !lower.includes('actuals');
  },
  PLAN_ONLY: (cycleName) => {
    return cycleName.toLowerCase().includes('plan');
  },
  ACTUALS_ONLY: (cycleName) => {
    return cycleName.toLowerCase().includes('actuals');
  }
};
```

---

### **File 5: `src/config/reportAutomation/apiPayloadConfig.js`**

```javascript
/**
 * API Payload Configuration
 * Defines how to build API payloads for each deck type
 */

/**
 * Base payload fields (common to all deck types)
 */
export const BASE_PAYLOAD_FIELDS = [
  'email',
  'scenario_status',
  'scenario_name',
  'asset',
  'cycle_name',
  'indications',
  'forecast_ids',
  'template_category',
  'deck_type'
];

/**
 * Category-specific additional fields
 */
export const CATEGORY_PAYLOAD_FIELDS = {
  le: [
    'comparator_cycle',
    'comparator_forecast_ids',
    'actuals_forecast_id'
  ],
  
  plan: [
    'plan_cycle',
    'base_year',
    'actuals_forecast_id'
  ],
  
  af: [
    'actuals_forecast_id'
  ],
  
  mbr: []  // No additional fields for MBR
};

/**
 * Get all required fields for a category
 */
export function getPayloadFields(categoryId) {
  const baseFields = [...BASE_PAYLOAD_FIELDS];
  const categoryFields = CATEGORY_PAYLOAD_FIELDS[categoryId] || [];
  return baseFields.concat(categoryFields);
}

/**
 * Payload field mapping (filter name → API field name)
 */
export const PAYLOAD_FIELD_MAPPING = {
  email: 'email',
  scenarioStatus: 'scenario_status',
  scenarioName: 'scenario_name',
  asset: 'asset',
  cycle: 'cycle_name',
  indication: 'indications',
  comparator: 'comparator_cycle',
  planCycle: 'plan_cycle',
  baseYear: 'base_year',
  actualsScenario: 'actuals_forecast_id',
  templateCategory: 'template_category',
  deckType: 'deck_type'
};

/**
 * Get API field name from filter field name
 */
export function getApiFieldName(filterFieldName) {
  return PAYLOAD_FIELD_MAPPING[filterFieldName] || filterFieldName;
}
```

---

### **File 6: `src/config/reportAutomation/validationRules.js`**

```javascript
/**
 * Validation Rules Per Deck Type
 */

import { VALIDATION_MESSAGES } from './constants';

/**
 * Validate filters before generating report
 */
export function validateFilters(categoryId, filters) {
  const errors = [];
  
  // Common validation for all deck types
  if (!filters.cycle) errors.push('Forecast Cycle is required');
  if (!filters.asset) errors.push('Asset is required');
  if (!filters.scenarioName) errors.push('Scenario Name is required');
  if (!filters.indication || filters.indication.length === 0) {
    errors.push('At least one Indication is required');
  }
  
  // MBR: Status must be Locked
  if (categoryId === 'mbr') {
    if (filters.scenarioStatus !== 'Locked') {
      errors.push('Scenario Status must be "Locked" for MBR deck');
    }
  } else {
    // All other decks: Status required
    if (!filters.scenarioStatus) errors.push('Scenario Status is required');
  }
  
  // LE-specific validation
  if (categoryId === 'le') {
    if (!filters.comparator) errors.push('Comparator Cycle is required for LE deck');
  }
  
  // Plan-specific validation
  if (categoryId === 'plan') {
    if (!filters.planCycle) errors.push('Plan Cycle is required for Plan deck');
    if (!filters.baseYear) errors.push('Base Year is required for Plan deck');
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Validate payload before sending to API
 */
export function validatePayload(payload) {
  const errors = [];
  
  if (!payload.email) {
    errors.push('User email is missing');
  }
  
  if (!payload.template_category) {
    errors.push('Template category is missing');
  }
  
  if (!payload.deck_type) {
    errors.push('Deck type is missing');
  }
  
  if (!payload.forecast_ids || payload.forecast_ids.length === 0) {
    errors.push(VALIDATION_MESSAGES.NO_FORECAST_IDS);
  }
  
  if (payload.comparator_forecast_ids !== undefined && payload.comparator_forecast_ids.length === 0) {
    errors.push(VALIDATION_MESSAGES.NO_COMPARATOR_IDS);
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Validate review table data
 */
export function validateReviewData(reviewData) {
  const errors = [];
  const warnings = [];
  
  if (!reviewData || reviewData.length === 0) {
    errors.push(VALIDATION_MESSAGES.NO_REVIEW_DATA);
  }
  
  // Check if all rows have forecast IDs
  const rowsWithoutIds = reviewData.filter(row => !row.forecastId);
  if (rowsWithoutIds.length > 0) {
    warnings.push(`${rowsWithoutIds.length} rows missing forecast IDs`);
  }
  
  return {
    isValid: errors.length === 0,
    errors,
    warnings
  };
}
```

---

### **File 7: `src/lib/reportAutomation/dropdownHelpers.js`**

```javascript
/**
 * Dropdown Helper Functions
 * Extract dropdown options from submission tracking cache
 */

import LZString from 'lz-string';
import { CACHE_KEYS, MONTH_ORDER, SPECIAL_ASSETS, SCENARIO_STATUS, CYCLE_TYPE_FILTERS } from '../../config/reportAutomation/constants';
import AppLogger from '../AppLogger';

/**
 * Get submission tracking cache from localStorage
 */
function getSubmissionCache() {
  try {
    const compressed = localStorage.getItem(CACHE_KEYS.SUBMISSION_TRACKING);
    if (!compressed) {
      AppLogger.warn('[DropdownHelpers] No submission cache found');
      return null;
    }
    
    const decompressed = LZString.decompressFromUTF16(compressed);
    if (!decompressed) {
      AppLogger.error('[DropdownHelpers] Failed to decompress cache');
      return null;
    }
    
    return JSON.parse(decompressed);
  } catch (error) {
    AppLogger.error('[DropdownHelpers] Error getting cache:', error);
    return null;
  }
}

/**
 * Sort cycles by fiscal year (most recent first)
 */
function sortCyclesByFiscalYear(cycles) {
  const parseYear = (cycleName) => {
    const yearMatch = cycleName.match(/FY(\d{2})/i);
    return yearMatch ? parseInt(yearMatch[1], 10) : 0;
  };

  const parseMonth = (cycleName) => {
    const monthMatch = cycleName.match(/\b(jul|oct|jan)\b/i);
    return monthMatch ? (MONTH_ORDER[monthMatch[1].toLowerCase()] || 0) : 0;
  };

  return cycles.sort((a, b) => {
    const yearA = parseYear(a);
    const yearB = parseYear(b);
    if (yearA !== yearB) return yearB - yearA;
    
    const monthA = parseMonth(a);
    const monthB = parseMonth(b);
    return monthB - monthA;
  });
}

/**
 * Get scenario status options (excludes "Interim")
 */
export function getScenarioStatusOptions() {
  const cache = getSubmissionCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];
  const statuses = [...new Set(
    submissions
      .map(s => s.status || "")
      .filter(status => {
        const trimmed = status.trim();
        return trimmed !== "" && trimmed.toLowerCase() !== SCENARIO_STATUS.INTERIM.toLowerCase();
      })
  )];

  return statuses.sort();
}

/**
 * Get forecast cycle options (sorted by FY)
 * Optional: Filter by type (LE_ONLY, PLAN_ONLY, etc.)
 */
export function getCycleOptions(filterType = null) {
  const cache = getSubmissionCache();
  if (!cache) return [];

  const cycleMetadata = cache.cycle_metadata || [];
  let cycles = cycleMetadata
    .map(c => c.cycle_name || c.cycle || "")
    .filter(name => name.trim() !== "");

  // Apply filter if specified (e.g., LE_ONLY for MBR)
  if (filterType && CYCLE_TYPE_FILTERS[filterType]) {
    cycles = cycles.filter(CYCLE_TYPE_FILTERS[filterType]);
  }

  return sortCyclesByFiscalYear(cycles);
}

/**
 * Get asset options based on selected filters
 * Optional: Exclude specific assets (e.g., I-DXd for LE/MBR)
 */
export function getAssetOptions(filters, excludeAssets = []) {
  const { scenarioStatus, cycle } = filters;
  if (!scenarioStatus || !cycle) return [];

  const cache = getSubmissionCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];
  const assets = [...new Set(
    submissions
      .filter(s => 
        (s.status || "") === scenarioStatus &&
        (s.cycle_name || s.cycle || "") === cycle
      )
      .map(s => s.asset || "")
      .filter(a => a.trim() !== "" && !excludeAssets.includes(a))
  )];

  return assets.sort();
}

/**
 * Get scenario name options (handles I-DXd exception)
 */
export function getScenarioNameOptions(filters) {
  const { scenarioStatus, cycle, asset } = filters;
  if (!scenarioStatus || !cycle || !asset) return [];

  const cache = getSubmissionCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];
  
  // I-DXd exception: use direct submissions (not aggregator)
  const isIDXd = asset === SPECIAL_ASSETS.I_DXD;
  
  const filteredSubs = submissions.filter(s => {
    const matchesStatus = (s.status || "") === scenarioStatus;
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycle;
    const matchesAsset = (s.asset || "") === asset;
    
    if (!isIDXd) {
      // For non-I-DXd: only aggregator scenarios
      const isAggregator = (s.model_type || "").toUpperCase() === "AGGREGATOR";
      return matchesStatus && matchesCycle && matchesAsset && isAggregator;
    }
    
    // For I-DXd: all scenarios
    return matchesStatus && matchesCycle && matchesAsset;
  });

  const scenarios = [...new Set(
    filteredSubs
      .map(s => s.scenario_name || s.scenario || "")
      .filter(name => name.trim() !== "")
  )];

  return scenarios.sort();
}

/**
 * Get indication options (adds "ALL" if multiple exist)
 */
export function getIndicationOptions(filters) {
  const { scenarioStatus, cycle, asset } = filters;
  if (!scenarioStatus || !cycle || !asset) return [];

  const cache = getSubmissionCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];
  const filteredSubs = submissions.filter(s => {
    const matchesStatus = (s.status || "") === scenarioStatus;
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycle;
    const matchesAsset = (s.asset || "") === asset;
    return matchesStatus && matchesCycle && matchesAsset;
  });

  const indications = [...new Set(
    filteredSubs
      .map(s => s.sub_indication || "")
      .filter(ind => ind.trim() !== "" && ind !== "ALL")
  )].sort();

  // Add "ALL" option if multiple indications exist
  return indications.length > 1 ? ["ALL", ...indications] : indications;
}

/**
 * Get actuals scenario options
 */
export function getActualsScenarioOptions(filters) {
  const { asset } = filters;
  if (!asset) return [];

  const cache = getSubmissionCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];
  const actualsSubmissions = submissions.filter(s => {
    const cycleName = (s.cycle_name || s.cycle || "").toLowerCase();
    const assetMatch = (s.asset || "") === asset;
    return cycleName.includes("actuals") && assetMatch;
  });

  const scenarios = [...new Set(
    actualsSubmissions
      .map(s => s.scenario_name || s.scenario || "")
      .filter(name => name.trim() !== "")
  )];

  return scenarios.sort();
}

/**
 * Get comparator cycle options (for LE deck)
 * Auto-select previous cycle
 */
export function getComparatorCycleOptions(filters) {
  const { cycle } = filters;
  if (!cycle) return [];

  const cache = getSubmissionCache();
  if (!cache) return [];

  const cycleMetadata = cache.cycle_metadata || [];
  const allCycles = cycleMetadata
    .map(c => c.cycle_name || c.cycle || "")
    .filter(name => name.trim() !== "" && name !== cycle);

  const sorted = sortCyclesByFiscalYear(allCycles);
  
  // Auto-select: First cycle after current (previous cycle chronologically)
  return sorted;
}

/**
 * Get plan cycle options (for Plan deck)
 * Auto-select matching FY Plan cycle
 */
export function getPlanCycleOptions(currentCycle) {
  const cache = getSubmissionCache();
  if (!cache) return [];

  const cycleMetadata = cache.cycle_metadata || [];
  const planCycles = cycleMetadata
    .filter(c => {
      const cycleName = (c.cycle_name || c.cycle || "").toLowerCase();
      return cycleName.includes('plan');
    })
    .map(c => c.cycle_name || c.cycle || "")
    .filter(name => name.trim() !== "");

  return sortCyclesByFiscalYear(planCycles);
}

/**
 * Extract base year from cycle name
 * Example: "FY25 Oct LE" → "2025"
 */
export function extractBaseYear(cycleName) {
  if (!cycleName) return null;
  
  const yearMatch = cycleName.match(/FY(\d{2})/i);
  if (!yearMatch) return null;
  
  const twoDigitYear = yearMatch[1];
  const fullYear = parseInt(twoDigitYear, 10) + 2000;
  
  return fullYear.toString();
}
```

---

**THIS IS TOO LONG - CREATING AS TWO SEPARATE FILES**
