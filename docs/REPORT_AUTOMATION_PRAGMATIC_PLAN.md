# Report Automation - PRAGMATIC Refactoring Plan

**Date:** February 15, 2026  
**Component:** `src/pages/ReportAutomation.jsx` (5,751 lines - KEEP AS-IS)  
**Goal:** Centralize rules via mapping objects + helper functions

---

## 🎯 YOUR QUESTION ANSWERED

**"Can't we make helper functions and mapping objects for rules?"**

✅ **YES! That's exactly what we'll do.**

**"Should we create separate pages?"**

❌ **NO! Keep the page as-is, just import config objects.**

---

## 🗂️ UNDERSTANDING THE STRUCTURE

### **4 Major Categories (Deck Types)**
1. **Revenue Forecast** - Standard revenue projections
2. **LE (Latest Estimate)** - Needs comparator cycle
3. **Plan** - Needs plan cycle + base year
4. **Actuals** - Historical data

### **3 Sub-Categories (Template Types per Category)**
- **Revenue:** Full Report, Executive Summary, Appendix
- **LE:** LE Full, LE Executive, LE Appendix  
- **Plan:** Plan Full, Plan Executive, Plan Appendix
- **Actuals:** Actuals Full, Actuals Summary

### **Dropdown Rules (What Shows Where)**

| Dropdown | Revenue | LE | Plan | Actuals |
|----------|---------|-----|------|---------|
| Scenario Status | ✅ Required | ✅ Required | ✅ Required | ❌ Hidden |
| Cycle | ✅ Required | ✅ Required | ✅ Required | ✅ Required |
| Asset | ✅ Required | ✅ Required | ✅ Required | ✅ Required |
| Scenario Name | ✅ Required | ✅ Required | ✅ Required | ❌ Hidden |
| Indication | ✅ Required | ✅ Required | ✅ Required | ✅ Required |
| Actuals Scenario | ❌ Hidden | ❌ Hidden | ❌ Hidden | ✅ Required |
| **Comparator Cycle** | ❌ Hidden | ✅ **Required** | ❌ Hidden | ❌ Hidden |
| **Plan Cycle** | ❌ Hidden | ❌ Hidden | ✅ **Required** | ❌ Hidden |
| **Base Year** | ❌ Hidden | ❌ Hidden | ✅ **Required** | ❌ Hidden |

---

## 📁 MINIMAL FILE STRUCTURE (8 New Files Only)

```
src/
├── pages/
│   └── ReportAutomation.jsx                    # 🔵 KEEP AS-IS (just import configs)
│
├── config/
│   └── reportAutomation/
│       ├── categoryConfig.js                   # 🆕 4 categories + 3 sub-categories
│       ├── dropdownRules.js                    # 🆕 What dropdowns show where
│       ├── apiPayloadConfig.js                 # 🆕 API payload rules per deck
│       └── validationRules.js                  # 🆕 Validation per deck
│
├── lib/
│   └── reportAutomation/
│       ├── dropdownHelpers.js                  # 🆕 Extract dropdown options from cache
│       ├── payloadBuilder.js                   # 🆕 Build API payloads
│       └── dataHelpers.js                      # 🆕 Data extraction helpers
│
├── components/
│   └── ui/
│       └── Toast.jsx                           # 🆕 Replace browser alerts
│
└── services/
    └── notificationService.js                  # 🆕 Centralized notifications
```

**Total:** 8 new files + keep existing ReportAutomation.jsx  
**AppLogger:** KEEP IT - just turn off when needed

---

## 📋 IMPLEMENTATION PLAN

### **STEP 1: Create Config Objects (Week 1 - Day 1-2)**

Create 4 configuration files that define the rules:

#### **File 1: `src/config/reportAutomation/categoryConfig.js`**
```javascript
/**
 * 4 Major Categories + Sub-Categories Mapping
 */

export const DECK_CATEGORIES = {
  REVENUE: {
    id: 'revenue',
    label: 'Revenue Forecast',
    icon: '📊',
    color: '#3b82f6'
  },
  LE: {
    id: 'le',
    label: 'Latest Estimate (LE)',
    icon: '📈',
    color: '#8b5cf6'
  },
  PLAN: {
    id: 'plan',
    label: 'Plan',
    icon: '📅',
    color: '#10b981'
  },
  ACTUALS: {
    id: 'actuals',
    label: 'Actuals',
    icon: '📉',
    color: '#f59e0b'
  }
};

export const DECK_SUB_CATEGORIES = {
  revenue: [
    { id: 'revenue_full', label: 'Full Report', slides: 'All slides' },
    { id: 'revenue_exec', label: 'Executive Summary' },
    { id: 'revenue_appendix', label: 'Appendix Only' }
  ],
  le: [
    { id: 'le_full', label: 'LE Full Report' },
    { id: 'le_exec', label: 'LE Executive Summary' },
    { id: 'le_appendix', label: 'LE Appendix' }
  ],
  plan: [
    { id: 'plan_full', label: 'Plan Full Report' },
    { id: 'plan_exec', label: 'Plan Executive Summary' },
    { id: 'plan_appendix', label: 'Plan Appendix' }
  ],
  actuals: [
    { id: 'actuals_full', label: 'Actuals Full Report' },
    { id: 'actuals_summary', label: 'Actuals Summary' }
  ]
};

export function getSubCategories(deckType) {
  return DECK_SUB_CATEGORIES[deckType] || [];
}
```

#### **File 2: `src/config/reportAutomation/dropdownRules.js`**
```javascript
/**
 * Dropdown Visibility Rules - What Shows Where
 */

export const DROPDOWN_VISIBILITY = {
  revenue: {
    scenarioStatus: { visible: true, required: true },
    cycle: { visible: true, required: true },
    asset: { visible: true, required: true },
    scenarioName: { visible: true, required: true },
    indication: { visible: true, required: true },
    actualsScenario: { visible: false, required: false },
    comparator: { visible: false, required: false },
    planCycle: { visible: false, required: false },
    baseYear: { visible: false, required: false }
  },
  le: {
    scenarioStatus: { visible: true, required: true },
    cycle: { visible: true, required: true },
    asset: { visible: true, required: true },
    scenarioName: { visible: true, required: true },
    indication: { visible: true, required: true },
    actualsScenario: { visible: false, required: false },
    comparator: { visible: true, required: true },    // LE-specific
    planCycle: { visible: false, required: false },
    baseYear: { visible: false, required: false }
  },
  plan: {
    scenarioStatus: { visible: true, required: true },
    cycle: { visible: true, required: true },
    asset: { visible: true, required: true },
    scenarioName: { visible: true, required: true },
    indication: { visible: true, required: true },
    actualsScenario: { visible: false, required: false },
    comparator: { visible: false, required: false },
    planCycle: { visible: true, required: true },      // Plan-specific
    baseYear: { visible: true, required: true }        // Plan-specific
  },
  actuals: {
    scenarioStatus: { visible: false, required: false }, // Hidden for actuals
    cycle: { visible: true, required: true },
    asset: { visible: true, required: true },
    scenarioName: { visible: false, required: false }, // Replaced by actualsScenario
    indication: { visible: true, required: true },
    actualsScenario: { visible: true, required: true }, // Actuals-specific
    comparator: { visible: false, required: false },
    planCycle: { visible: false, required: false },
    baseYear: { visible: false, required: false }
  }
};

/**
 * Dropdown dependency rules (cascading)
 */
export const DROPDOWN_DEPENDENCIES = {
  scenarioStatus: [],                                  // Independent
  cycle: ['scenarioStatus'],                           
  asset: ['scenarioStatus', 'cycle'],                  
  scenarioName: ['scenarioStatus', 'cycle', 'asset'],  
  indication: ['scenarioStatus', 'cycle', 'asset', 'scenarioName'],
  actualsScenario: ['asset', 'cycle'],                 
  comparator: ['cycle'],                               
  planCycle: ['cycle'],                                
  baseYear: []                                         
};

// Helper functions
export function isDropdownVisible(categoryId, dropdownName) {
  return DROPDOWN_VISIBILITY[categoryId]?.[dropdownName]?.visible || false;
}

export function isDropdownRequired(categoryId, dropdownName) {
  return DROPDOWN_VISIBILITY[categoryId]?.[dropdownName]?.required || false;
}

export function getDependentDropdowns(changedDropdown) {
  return Object.entries(DROPDOWN_DEPENDENCIES)
    .filter(([_, deps]) => deps.includes(changedDropdown))
    .map(([field]) => field);
}
```

#### **File 3: `src/config/reportAutomation/apiPayloadConfig.js`**
```javascript
/**
 * API Payload Configuration - What Fields to Send
 */

export const BASE_PAYLOAD_FIELDS = [
  'email',
  'scenario_status',
  'scenario_name', 
  'asset',
  'cycle_name',
  'indications',
  'forecast_ids',
  'template_category'
];

export const CATEGORY_PAYLOAD_FIELDS = {
  revenue: [],  // No additional fields
  
  le: [
    'comparator_cycle',
    'comparator_forecast_ids'
  ],
  
  plan: [
    'plan_cycle',
    'base_year'
  ],
  
  actuals: [
    'actuals_scenario'  // Replaces scenario_name
  ]
};

export function getPayloadFields(categoryId) {
  const baseFields = [...BASE_PAYLOAD_FIELDS];
  const categoryFields = CATEGORY_PAYLOAD_FIELDS[categoryId] || [];
  
  // For actuals, remove scenario_name and scenario_status
  if (categoryId === 'actuals') {
    return baseFields
      .filter(f => f !== 'scenario_name' && f !== 'scenario_status')
      .concat(categoryFields);
  }
  
  return baseFields.concat(categoryFields);
}
```

#### **File 4: `src/config/reportAutomation/validationRules.js`**
```javascript
/**
 * Validation Rules Per Deck Type
 */

export function validateFilters(categoryId, filters) {
  const errors = [];
  
  // Common validation for all except actuals
  if (categoryId !== 'actuals') {
    if (!filters.scenarioStatus) errors.push('Scenario Status is required');
    if (!filters.scenarioName) errors.push('Scenario Name is required');
  }
  
  // Common validation for all
  if (!filters.cycle) errors.push('Forecast Cycle is required');
  if (!filters.asset) errors.push('Asset is required');
  if (!filters.indication || filters.indication.length === 0) {
    errors.push('At least one Indication is required');
  }
  
  // Category-specific validation
  if (categoryId === 'le') {
    if (!filters.comparator) errors.push('Comparator Cycle is required for LE deck');
  }
  
  if (categoryId === 'plan') {
    if (!filters.planCycle) errors.push('Plan Cycle is required for Plan deck');
    if (!filters.baseYear) errors.push('Base Year is required for Plan deck');
  }
  
  if (categoryId === 'actuals') {
    if (!filters.actualsScenario) errors.push('Actuals Scenario is required');
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
}
```

---

### **STEP 2: Create Helper Functions (Week 1 - Day 3-4)**

#### **File 5: `src/lib/reportAutomation/dropdownHelpers.js`**
```javascript
/**
 * Helper Functions to Populate Dropdowns
 */

import LZString from 'lz-string';

function getSubmissionCache() {
  try {
    const compressed = localStorage.getItem('api_cache:submission_tracking_raw');
    if (!compressed) return null;
    const decompressed = LZString.decompressFromUTF16(compressed);
    if (!decompressed) return null;
    return JSON.parse(decompressed);
  } catch (error) {
    console.error('[DropdownHelpers] Cache error:', error);
    return null;
  }
}

function sortCyclesByFiscalYear(cycles) {
  const parseYear = (cycleName) => {
    const yearMatch = cycleName.match(/FY(\d{2})/i);
    return yearMatch ? parseInt(yearMatch[1], 10) : 0;
  };
  const parseMonth = (cycleName) => {
    const monthOrder = { 'jul': 1, 'oct': 2, 'jan': 3 };
    const monthMatch = cycleName.match(/\b(jul|oct|jan)\b/i);
    return monthMatch ? (monthOrder[monthMatch[1].toLowerCase()] || 0) : 0;
  };
  return cycles.sort((a, b) => {
    const yearA = parseYear(a);
    const yearB = parseYear(b);
    if (yearA !== yearB) return yearB - yearA;
    return parseMonth(b) - parseMonth(a);
  });
}

export function getScenarioStatusOptions() {
  const cache = getSubmissionCache();
  if (!cache) return [];
  const submissions = cache.submissions || [];
  const statuses = [...new Set(
    submissions
      .map(s => s.status || "")
      .filter(status => {
        const trimmed = status.trim();
        return trimmed !== "" && trimmed.toLowerCase() !== "interim";
      })
  )];
  return statuses.sort();
}

export function getCycleOptions() {
  const cache = getSubmissionCache();
  if (!cache) return [];
  const cycleMetadata = cache.cycle_metadata || [];
  const cycles = cycleMetadata
    .map(c => c.cycle_name || c.cycle || "")
    .filter(name => name.trim() !== "");
  return sortCyclesByFiscalYear(cycles);
}

export function getAssetOptions(filters) {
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
      .filter(a => a.trim() !== "")
  )];
  return assets.sort();
}

export function getScenarioNameOptions(filters) {
  const { scenarioStatus, cycle, asset } = filters;
  if (!scenarioStatus || !cycle || !asset) return [];
  const cache = getSubmissionCache();
  if (!cache) return [];
  const submissions = cache.submissions || [];
  
  // I-DXd exception: use direct submissions (not aggregator)
  const isIDXd = asset === "I-DXd";
  
  const filteredSubs = submissions.filter(s => {
    const matchesStatus = (s.status || "") === scenarioStatus;
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycle;
    const matchesAsset = (s.asset || "") === asset;
    
    if (!isIDXd) {
      const isAggregator = (s.model_type || "").toUpperCase() === "AGGREGATOR";
      return matchesStatus && matchesCycle && matchesAsset && isAggregator;
    }
    return matchesStatus && matchesCycle && matchesAsset;
  });
  
  const scenarios = [...new Set(
    filteredSubs
      .map(s => s.scenario_name || s.scenario || "")
      .filter(name => name.trim() !== "")
  )];
  return scenarios.sort();
}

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
  
  return indications.length > 1 ? ["ALL", ...indications] : indications;
}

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

export function getComparatorCycleOptions(filters) {
  const { cycle } = filters;
  if (!cycle) return [];
  const cache = getSubmissionCache();
  if (!cache) return [];
  const cycleMetadata = cache.cycle_metadata || [];
  const allCycles = cycleMetadata
    .map(c => c.cycle_name || c.cycle || "")
    .filter(name => name.trim() !== "" && name !== cycle);
  return sortCyclesByFiscalYear(allCycles);
}

export function getPlanCycleOptions() {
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
```

#### **File 6: `src/lib/reportAutomation/payloadBuilder.js`**
```javascript
/**
 * API Payload Builder
 */

import LZString from 'lz-string';
import { getPayloadFields } from '../../config/reportAutomation/apiPayloadConfig';
import AppLogger from '../AppLogger';

const INDICATION_DISPLAY_TO_API_MAP = {
  "HER2+ TAL": "HER2+ Pan Tumors"
};

function mapIndicationForAPI(indication) {
  return INDICATION_DISPLAY_TO_API_MAP[indication] || indication;
}

export function getForecastIds(filters) {
  const { scenarioStatus, cycle, asset, scenarioName, indication } = filters;
  
  try {
    const compressed = localStorage.getItem('api_cache:submission_tracking_raw');
    if (!compressed) return [];
    const decompressed = LZString.decompressFromUTF16(compressed);
    if (!decompressed) return [];
    const cache = JSON.parse(decompressed);
    const submissions = cache.submissions || [];
    
    const matchingSubmissions = submissions.filter(sub => {
      const matchesStatus = (sub.status || "") === scenarioStatus;
      const matchesCycle = (sub.cycle_name || sub.cycle || "") === cycle;
      const matchesAsset = (sub.asset || "") === asset;
      const matchesScenario = (sub.scenario_name || sub.scenario || "") === scenarioName;
      
      let matchesIndication = false;
      if (Array.isArray(indication) && indication.includes("ALL")) {
        matchesIndication = true;
      } else if (Array.isArray(indication)) {
        matchesIndication = indication.includes(sub.sub_indication || "");
      } else {
        matchesIndication = (sub.sub_indication || "") === indication;
      }
      
      const isLocked = (sub.is_locked || "").toLowerCase() === "yes";
      return matchesStatus && matchesCycle && matchesAsset && matchesScenario && matchesIndication && isLocked;
    });
    
    const forecastIds = matchingSubmissions
      .map(sub => sub.forecast_id)
      .filter(id => id !== null && id !== undefined);
    
    AppLogger.log('[PayloadBuilder] Found forecast IDs:', forecastIds);
    return forecastIds;
    
  } catch (error) {
    AppLogger.error('[PayloadBuilder] Failed to get forecast IDs:', error);
    return [];
  }
}

export function buildReportPayload(categoryId, filters, userEmail, templateCategory) {
  const payload = {};
  const requiredFields = getPayloadFields(categoryId);
  
  payload.email = userEmail;
  payload.template_category = templateCategory;
  
  if (requiredFields.includes('scenario_status')) {
    payload.scenario_status = filters.scenarioStatus;
  }
  if (requiredFields.includes('cycle_name')) {
    payload.cycle_name = filters.cycle;
  }
  if (requiredFields.includes('asset')) {
    payload.asset = filters.asset;
  }
  if (requiredFields.includes('scenario_name')) {
    payload.scenario_name = filters.scenarioName;
  }
  if (requiredFields.includes('actuals_scenario')) {
    payload.actuals_scenario = filters.actualsScenario;
  }
  if (requiredFields.includes('indications')) {
    const indications = Array.isArray(filters.indication) 
      ? filters.indication 
      : [filters.indication];
    payload.indications = indications.map(mapIndicationForAPI);
  }
  if (requiredFields.includes('forecast_ids')) {
    payload.forecast_ids = getForecastIds(filters);
  }
  
  // LE-specific
  if (categoryId === 'le') {
    payload.comparator_cycle = filters.comparator;
    const comparatorFilters = { ...filters, cycle: filters.comparator };
    payload.comparator_forecast_ids = getForecastIds(comparatorFilters);
  }
  
  // Plan-specific
  if (categoryId === 'plan') {
    payload.plan_cycle = filters.planCycle;
    payload.base_year = filters.baseYear;
  }
  
  AppLogger.log('[PayloadBuilder] Built payload:', payload);
  return payload;
}

export function validatePayload(payload) {
  const errors = [];
  
  if (!payload.email) errors.push('User email is missing');
  if (!payload.template_category) errors.push('Template category is missing');
  if (payload.forecast_ids && payload.forecast_ids.length === 0) {
    errors.push('No locked scenarios found matching the selected filters');
  }
  if (payload.comparator_forecast_ids && payload.comparator_forecast_ids.length === 0) {
    errors.push('No locked scenarios found for comparator cycle');
  }
  
  return { isValid: errors.length === 0, errors };
}
```

---

### **STEP 3: Replace Browser Alerts (Week 1 - Day 5)**

#### **File 7: `src/services/notificationService.js`**
```javascript
/**
 * Centralized Notification Service
 * Replaces alert() with proper UI notifications
 */

class NotificationService {
  constructor() {
    this.listeners = [];
  }

  subscribe(callback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(cb => cb !== callback);
    };
  }

  notify(type, message, duration = 5000) {
    this.listeners.forEach(callback => {
      callback({ type, message, duration });
    });
  }

  success(message, duration) {
    this.notify('success', message, duration);
  }

  error(message, duration) {
    this.notify('error', message, duration);
  }

  warning(message, duration) {
    this.notify('warning', message, duration);
  }

  info(message, duration) {
    this.notify('info', message, duration);
  }
}

export const notificationService = new NotificationService();
```

#### **File 8: `src/components/ui/Toast.jsx`**
```javascript
import React, { useState, useEffect } from 'react';
import { notificationService } from '../../services/notificationService';
import { LuCheck, LuX, LuAlertCircle, LuInfo } from 'react-icons/lu';
import '../../styles/Toast.css';

export default function Toast() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const unsubscribe = notificationService.subscribe(({ type, message, duration }) => {
      const id = Date.now();
      const newToast = { id, type, message, duration };
      setToasts(prev => [...prev, newToast]);

      if (duration) {
        setTimeout(() => {
          setToasts(prev => prev.filter(t => t.id !== id));
        }, duration);
      }
    });

    return unsubscribe;
  }, []);

  const dismissToast = (id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  if (toasts.length === 0) return null;

  return (
    <div className="toast-container">
      {toasts.map(toast => (
        <div key={toast.id} className={`toast toast-${toast.type}`}>
          <div className="toast-icon">
            {toast.type === 'success' && <LuCheck />}
            {toast.type === 'error' && <LuX />}
            {toast.type === 'warning' && <LuAlertCircle />}
            {toast.type === 'info' && <LuInfo />}
          </div>
          <div className="toast-message">{toast.message}</div>
          {toast.duration && (
            <button className="toast-close" onClick={() => dismissToast(toast.id)}>
              <LuX />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
```

---

## 🎨 CSS FOR TOAST

**File:** `src/styles/Toast.css`

```css
.toast-container {
  position: fixed;
  top: 20px;
  right: 20px;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  gap: 12px;
  pointer-events: none;
}

.toast {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: white;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  min-width: 300px;
  max-width: 500px;
  pointer-events: auto;
  animation: slideIn 0.3s ease-out;
}

.toast-success { border-left: 4px solid #10b981; }
.toast-error { border-left: 4px solid #ef4444; }
.toast-warning { border-left: 4px solid #f59e0b; }
.toast-info { border-left: 4px solid #3b82f6; }

.toast-icon {
  font-size: 20px;
  flex-shrink: 0;
}

.toast-success .toast-icon { color: #10b981; }
.toast-error .toast-icon { color: #ef4444; }
.toast-warning .toast-icon { color: #f59e0b; }
.toast-info .toast-icon { color: #3b82f6; }

.toast-message {
  flex: 1;
  font-size: 14px;
  color: #374151;
}

.toast-close {
  background: none;
  border: none;
  cursor: pointer;
  padding: 4px;
  color: #9ca3af;
  transition: color 0.2s;
}

.toast-close:hover {
  color: #374151;
}

@keyframes slideIn {
  from {
    transform: translateX(100%);
    opacity: 0;
  }
  to {
    transform: translateX(0);
    opacity: 1;
  }
}
```

---

## 🔄 HOW TO USE IN REPORTAUTOMATION.JSX

### **Example 1: Use Category Config**
```javascript
// Import at top
import { DECK_CATEGORIES, getSubCategories } from '../config/reportAutomation/categoryConfig';

// In component
const selectedCategory = DECK_CATEGORIES.REVENUE;
const subCategories = getSubCategories(selectedCategory.id);
```

### **Example 2: Use Dropdown Rules**
```javascript
// Import
import { isDropdownVisible, isDropdownRequired } from '../config/reportAutomation/dropdownRules';

// In component
const showComparator = isDropdownVisible(selectedCategory.id, 'comparator');
const isComparatorRequired = isDropdownRequired(selectedCategory.id, 'comparator');
```

### **Example 3: Use Dropdown Helpers**
```javascript
// Import
import { getScenarioStatusOptions, getCycleOptions, getAssetOptions } from '../lib/reportAutomation/dropdownHelpers';

// In component
const statusOptions = getScenarioStatusOptions();
const cycleOptions = getCycleOptions();
const assetOptions = getAssetOptions(filters);
```

### **Example 4: Build API Payload**
```javascript
// Import
import { buildReportPayload, validatePayload } from '../lib/reportAutomation/payloadBuilder';

// In handleGenerateReport function
const payload = buildReportPayload(
  selectedCategory.id,
  filters,
  userEmail,
  selectedTemplate.id
);

const validation = validatePayload(payload);
if (!validation.isValid) {
  notificationService.error(validation.errors.join(', '));
  return;
}
```

### **Example 5: Replace Alerts**
```javascript
// BEFORE
alert('Please select a forecast cycle');

// AFTER
import { notificationService } from '../services/notificationService';
notificationService.warning('Please select a forecast cycle');
```

---

## ✅ IMPLEMENTATION CHECKLIST

### Week 1: Foundation
- [ ] Day 1-2: Create 4 config files (categoryConfig, dropdownRules, apiPayloadConfig, validationRules)
- [ ] Day 3-4: Create 3 helper files (dropdownHelpers, payloadBuilder, dataHelpers)
- [ ] Day 5: Create notificationService + Toast component

### Week 2: Integration
- [ ] Day 1: Import configs into ReportAutomation.jsx
- [ ] Day 2: Replace hardcoded dropdown logic with helper functions
- [ ] Day 3: Replace payload building with payloadBuilder
- [ ] Day 4: Replace all alert() with notificationService
- [ ] Day 5: Test all deck types (Revenue, LE, Plan, Actuals)

### Week 3: QC & Polish
- [ ] Test dropdown cascading for all 4 categories
- [ ] Test API payload generation
- [ ] Test validation rules
- [ ] Test notification system
- [ ] Fix any bugs found

---

## 📊 SUCCESS METRICS

| Metric | Before | After | Status |
|--------|--------|-------|--------|
| Config Files | 0 | 4 | 🔴 |
| Helper Files | 0 | 3 | 🔴 |
| Notification System | Browser alerts | Toast UI | 🔴 |
| Dropdown Logic | Hardcoded | Centralized | 🔴 |
| API Payload Logic | Hardcoded | Centralized | 🔴 |
| Component Size | 5,751 lines | 5,751 lines | ✅ (No change) |
| AppLogger | Keep | Keep | ✅ (No change) |

---

**END OF PRAGMATIC PLAN**
