# Report Automation Cleanup - PRAGMATIC Refactoring Guide

**Date:** February 15, 2026  
**Component:** `src/pages/ReportAutomation.jsx` (5,751 lines)  
**Goal:** Centralize rules via mapping objects, NOT component splitting

---

## 🎯 REFACTORING OBJECTIVES (REVISED)

### 1. **Centralize Category & Sub-Category Rules**
Create mapping object for 4 major categories + 3 sub-categories

### 2. **Centralize Dropdown Rules**
Mapping object defining what dropdowns show based on category/sub-category

### 3. **Centralize API Configuration**
Mapping object for API payloads based on deck type

### 4. **Replace Browser Alerts**
Use notification service (keep AppLogger as-is)

### 5. **Keep Component Intact**
NO page splitting - use helper functions + config objects

---

## 📁 PRAGMATIC FILE STRUCTURE (Minimal Changes)

```
src/
├── pages/
│   └── ReportAutomation.jsx                    # KEEP AS-IS (5,751 lines)
│                                                # Only change: use config objects
│
├── config/
│   └── reportAutomation/
│       ├── categoryConfig.js                   # 🆕 4 categories + 3 sub-categories
│       ├── dropdownRules.js                    # 🆕 What dropdowns show where
│       ├── apiPayloadConfig.js                 # 🆕 API payload mapping
│       └── validationRules.js                  # 🆕 Validation per deck type
│
├── lib/
│   └── reportAutomation/
│       ├── dropdownHelpers.js                  # 🆕 Helper functions for dropdowns
│       ├── dataHelpers.js                      # 🆕 Data extraction helpers
│       └── payloadBuilder.js                   # 🆕 Build API payloads
│
├── components/
│   └── ui/
│       └── Toast.jsx                           # 🆕 Toast notification UI
│
└── services/
    └── notificationService.js                  # 🆕 Replace alerts
```

**Total New Files:** 8 (vs. 20+ in previous plan)
**Component Changes:** Minimal - just import configs

---

## 📋 PHASE 1: CREATE CENTRALIZED SERVICES

### **File 1: `src/features/reportAutomation/services/filterRules.js`**

**Purpose:** Centralize ALL filter logic and dropdown rules

```javascript
/**
 * Category and Sub-Category Configuration
 * Defines the 4 major deck types and their sub-categories
 */

/**
 * Main deck categories (4 major types)
 */
export const DECK_CATEGORIES = {
  REVENUE: {
    id: 'revenue',
    label: 'Revenue Forecast',
    description: 'Standard revenue projections',
    icon: '📊',
    color: '#3b82f6'
  },
  LE: {
    id: 'le',
    label: 'Latest Estimate (LE)',
    description: 'Latest estimate with comparator',
    icon: '📈',
    color: '#8b5cf6'
  },
```

---

### **File 2: `src/config/reportAutomation/dropdownRules.js`**

**Purpose:** Define which dropdowns show for which category

```javascript
/**
 * Dropdown Rules Configuration
 * Defines which dropdowns are visible/required for each deck type
 */

/**
 * Dropdown visibility rules per deck category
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
    scenarioStatus: { visible: false, required: false },
    cycle: { visible: true, required: true },          // Actuals cycle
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
 * Defines which dropdowns depend on which other dropdowns
 */
export const DROPDOWN_DEPENDENCIES = {
  scenarioStatus: [],                                  // Independent
  cycle: ['scenarioStatus'],                           // Depends on status
  asset: ['scenarioStatus', 'cycle'],                  // Depends on status + cycle
  scenarioName: ['scenarioStatus', 'cycle', 'asset'],  // Full cascade
  indication: ['scenarioStatus', 'cycle', 'asset', 'scenarioName'],
  actualsScenario: ['asset', 'cycle'],                 // For actuals only
  comparator: ['cycle'],                               // For LE only
  planCycle: ['cycle'],                                // For plan only
  baseYear: []                                         // Independent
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
 * Get dependent dropdowns that should reset when parent changes
 */
export function getDependentDropdowns(changedDropdown) {
  return Object.entries(DROPDOWN_DEPENDENCIES)
    .filter(([_, deps]) => deps.includes(changedDropdown))
    .map(([field]) => field);
}
```

---

### **File 3: `src/config/reportAutomation/apiPayloadConfig.js`**

**Purpose:** Configure API payload structure per deck type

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
  'template_category'
];

/**
 * Category-specific additional fields
 */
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

/**
 * Get all required fields for a category
 */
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
  actualsScenario: 'actuals_scenario',
  templateCategory: 'template_category'
};

/**
 * Get API field name from filter field name
 */
export function getApiFieldName(filterFieldName) {
  return PAYLOAD_FIELD_MAPPING[filterFieldName] || filterFieldName;
}
```

---

### **File 4: `src/lib/reportAutomation/dropdownHelpers.js`**

**Purpose:** Helper functions to populate dropdowns

```javascript
/**
 * Dropdown Helper Functions
 * Extract dropdown options from submission cache
 */

/**
 * Get submission tracking cache
 */
function getSubmissionCache()
    color: '#10b981'
  },
  ACTUALS: {
    id: 'actuals',
    label: 'Actuals',
    description: 'Historical actuals data',
    icon: '📉',
    color: '#f59e0b'
  }
};

/**
 * Sub-categories mapping (3 template types per category)
 */
export const DECK_SUB_CATEGORIES = {
  revenue: [
    { id: 'revenue_full', label: 'Full Report', slides: 'All slides' },
    { id: 'revenue_exec', label: 'Executive Summary', slides: 'Summary slides only' },
    { id: 'revenue_appendix', label: 'Appendix Only', slides: 'Appendix slides' }
  ],
  le: [
    { id: 'le_full', label: 'LE Full Report', slides: 'All LE slides' },
    { id: 'le_exec', label: 'LE Executive Summary', slides: 'LE summary slides' },
    { id: 'le_appendix', label: 'LE Appendix', slides: 'LE appendix slides' }
  ],
  plan: [
    { id: 'plan_full', label: 'Plan Full Report', slides: 'All plan slides' },
    { id: 'plan_exec', label: 'Plan Executive Summary', slides: 'Plan summary slides' },
    { id: 'plan_appendix', label: 'Plan Appendix', slides: 'Plan appendix slides' }
  ],
  actuals: [
    { id: 'actuals_full', label: 'Actuals Full Report', slides: 'All actuals slides' },
    { id: 'actuals_summary', label: 'Actuals Summary', slides: 'Summary slides only' }
  ]
};

/**
 * Get sub-categories for a specific deck type
 */
export function getSubCategories(deckType) {
  return DECK_SUB_CATEGORIES[deckType] || [];
}

/**
 * Get category info by ID
 */
export function getCategoryById(categoryId) {
  return Object.values(DECK_CATEGORIES).find(cat => cat.id === categoryId);
}# **3 Sub-Categories (Template Types)**
Based on selected deck type:
- **Revenue Forecast:** Full Report, Executive Summary, Appendix
- **LE:** LE Full, LE Executive, LE Appendix  
- **Plan:** Plan Full, Plan Executive, Plan Appendix
- **Actuals:** Actuals Full, Actuals Summary

### **Dropdown Visibility Rules**
Different categories show different dropdowns:
- **All Categories:** Scenario Status, Cycle, Asset, Scenario Name, Indication
- **LE Only:** + Comparator Cycle
- **Plan Only:** + Plan Cycle, Base Year
- **Actuals Only:** + Actuals Scenario (replaces Scenario Name)

---

## 📋 PHASE 1: CREATE MAPPING CONFIGURATIONS

### **File 1: `src/config/reportAutomation/categoryConfig.js`**

**Purpose:** Define 4 categories + sub-categories mapping
  comparator: ['scenarioStatus', 'cycle'],
  planCycle: ['scenarioStatus', 'cycle'],
  baseYear: []                                   // Independent
};

/**
 * Get scenario status options
 * Excludes "Interim" status
 */
export const getScenarioStatusOptions = () => {
  const cache = submissionDataService.getCache();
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
};

/**
 * Get forecast cycle options
 * Sorted by fiscal year (most recent first)
 */
export const getCycleOptions = (filters) => {
  const cache = submissionDataService.getCache();
  if (!cache) return [];

  const cycleMetadata = cache.cycle_metadata || [];
  const cycles = cycleMetadata
    .map(c => c.cycle_name || c.cycle || "")
    .filter(name => name.trim() !== "");

  return sortCyclesByFiscalYear(cycles);
};

/**
 * Get asset options for selected filters
 */
export const getAssetOptions = (filters) => {
  const { scenarioStatus, cycle } = filters;
  if (!scenarioStatus || !cycle) return [];

  const cache = submissionDataService.getCache();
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
};

/**
 * Get scenario name options (aggregator scenarios)
 */
export const getScenarioNameOptions = (filters) => {
  const { scenarioStatus, cycle, asset } = filters;
  if (!scenarioStatus || !cycle || !asset) return [];

  // I-DXd exception: Use direct submissions
  if (asset === "I-DXd") {
    return getDirectSubmissionScenarios(filters);
  }

  return getAggregatorScenarios(filters);
};

/**
 * Get indication options
 */
export const getIndicationOptions = (filters) => {
  const { scenarioStatus, cycle, asset } = filters;
  if (!scenarioStatus || !cycle || !asset) return [];

  const cache = submissionDataService.getCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];
  const filteredSubs = submissions.filter(s => {
    const matchesStatus = (s.status || "") === scenarioStatus;
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycle;
    const matchesAsset = (s.asset || "") === asset;
    return matchesStatus && matchesCycle && matchesAsset;
  });

  const assetIndiMap = {};
  filteredSubs.forEach(sub => {
    const indication = sub.sub_indication || "";
    if (!indication) return;

    if (!assetIndiMap[asset]) {
      assetIndiMap[asset] = new Set();
    }
    assetIndiMap[asset].add(indication);
  });

  const indications = Array.from(assetIndiMap[asset] || [])
    .filter(ind => ind !== "ALL")
    .sort();

  // Add "ALL" option if multiple indications
  return indications.length > 1 ? ["ALL", ...indications] : indications;
};

/**
 * Get actuals scenario options
 */
export const getActualsScenarioOptions = (filters) => {
  const { asset } = filters;
  if (!asset) return [];

  const cache = submissionDataService.getCache();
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
};

/**
 * Validate filters for report generation
 * Returns { isValid: boolean, errors: string[] }
 */
export const validateFilters = (filters, selectedCategory) => {
  const errors = [];

  // Required for all deck types
  if (!filters.scenarioStatus) errors.push("Scenario Status is required");
  if (!filters.cycle) errors.push("Forecast Cycle is required");
  if (!filters.asset) errors.push("Asset is required");
  if (!filters.scenarioName) errors.push("Scenario Name is required");
  if (!filters.indication || filters.indication.length === 0) {
    errors.push("At least one Indication is required");
  }

  // Category-specific validation
  if (selectedCategory?.id === "le") {
    if (!filters.comparator) errors.push("Comparator Cycle is required for LE deck");
  }

  if (selectedCategory?.id === "plan") {
    if (!filters.planCycle) errors.push("Plan Cycle is required for Plan deck");
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

// ========== PRIVATE HELPER FUNCTIONS ==========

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
    const monthA = parseMonth(a);
    const monthB = parseMonth(b);

    if (yearA !== yearB) return yearB - yearA;
    return monthB - monthA;
  });
}

function getAggregatorScenarios(filters) {
  const { scenarioStatus, cycle, asset } = filters;
  const cache = submissionDataService.getCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];
  const aggregatorSubs = submissions.filter(s => {
    const matchesStatus = (s.status || "") === scenarioStatus;
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycle;
    const matchesAsset = (s.asset || "") === asset;
    const isAggregator = (s.model_type || "").toUpperCase() === "AGGREGATOR";
    return matchesStatus && matchesCycle && matchesAsset && isAggregator;
  });

  const scenarios = [...new Set(
    aggregatorSubs
      .map(s => s.scenario_name || s.scenario || "")
      .filter(name => name.trim() !== "")
  )];

  return scenarios.sort();
}

function getDirectSubmissionScenarios(filters) {
  const { scenarioStatus, cycle, asset } = filters;
  const cache = submissionDataService.getCache();
  if (!cache) return [];

  const submissions = cache.submissions || [];
  const directSubs = submissions.filter(s => {
    const matchesStatus = (s.status || "") === scenarioStatus;
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycle;
    const matchesAsset = (s.asset || "") === asset;
    return matchesStatus && matchesCycle && matchesAsset;
  });

  const scenarios = [...new Set(
    directSubs
      .map(s => s.scenario_name || s.scenario || "")
      .filter(name => name.trim() !== "")
  )];

  return scenarios.sort();
}
```

---

### **File 2: `src/features/reportAutomation/services/reportApi.js`**

**Purpose:** Centralize ALL API calls for Report Automation

```javascript
/**
 * Report Automation API Service Layer
 * Centralized API calls with error handling
 */

import { 
  generateReport as apiGenerateReport,
  getReportHistory as apiGetReportHistory,
  getReportFiles as apiGetReportFiles,
  downloadPresignedFile as apiDownloadFile
} from '../../../api/apiService';
import { getAccessToken, getIdToken, getUserAttributes } from '../../../api/auth';
import AppLogger from '../../../lib/AppLogger';
import { notificationService } from '../../../services/notificationService';

/**
 * Fetch report history for current user
 * @param {number} userId - User ID
 * @returns {Promise<Array>} Report history array
 */
export async function fetchReportHistory(userId) {
  try {
    const token = await getAccessToken();
    if (!token) {
      throw new Error('Authentication token not available');
    }

    if (!userId) {
      throw new Error('User ID not available');
    }

    AppLogger.log('[ReportAPI] Fetching report history for user:', userId);
    const history = await apiGetReportHistory(token, userId);
    
    if (!Array.isArray(history)) {
      throw new Error('Invalid response format from API');
    }

    AppLogger.log('[ReportAPI] Fetched', history.length, 'reports');
    return history;

  } catch (error) {
    AppLogger.error('[ReportAPI] Failed to fetch report history:', error);
    notificationService.error('Failed to load report history');
    throw error;
  }
}

/**
 * Generate a new report
 * @param {Object} payload - Report generation payload
 * @returns {Promise<Object>} API response
 */
export async function createReport(payload) {
  try {
    const token = await getAccessToken();
    if (!token) {
      throw new Error('Authentication token not available');
    }

    AppLogger.log('[ReportAPI] Generating report with payload:', payload);
    const response = await apiGenerateReport(token, payload);
    
    AppLogger.log('[ReportAPI] Report generated successfully:', response);
    notificationService.success('Report generation started');
    return response;

  } catch (error) {
    AppLogger.error('[ReportAPI] Failed to generate report:', error);
    notificationService.error('Failed to generate report. Please try again.');
    throw error;
  }
}

/**
 * Fetch report files (PDF/PPT URLs)
 * @param {string} reportUUID - Report request UUID
 * @returns {Promise<Object>} { pdfUrl, pptUrl }
 */
export async function fetchReportFiles(reportUUID) {
  try {
    const idToken = await getIdToken();
    const userAttributes = await getUserAttributes();
    const userEmail = userAttributes?.email;

    if (!idToken || !userEmail) {
      throw new Error('Authentication not available');
    }

    if (!reportUUID) {
      throw new Error('Report UUID not provided');
    }

    AppLogger.log('[ReportAPI] Fetching files for report:', reportUUID);
    const response = await apiGetReportFiles(idToken, userEmail, reportUUID);
    
    // Parse presigned URLs from response
    const presignedUrls = response?.['presigned urls']?.DOWNLOAD?.PowerPoint_Automation_DSI || {};
    
    let pdfUrl = null;
    let pptUrl = null;

    Object.entries(presignedUrls).forEach(([filename, url]) => {
      if (filename.endsWith('.pdf')) {
        pdfUrl = url;
      } else if (filename.endsWith('.pptx')) {
        pptUrl = url;
      }
    });

    AppLogger.log('[ReportAPI] Report files:', { pdfUrl: !!pdfUrl, pptUrl: !!pptUrl });
    return { pdfUrl, pptUrl };

  } catch (error) {
    AppLogger.error('[ReportAPI] Failed to fetch report files:', error);
    notificationService.error('Failed to load report files');
    throw error;
  }
}

/**
 * Download a report file
 * @param {string} url - Presigned URL
 * @param {string} filename - Desired filename
 */
export async function downloadReport(url, filename) {
  try {
    if (!url) {
      throw new Error('Download URL not available');
    }

    AppLogger.log('[ReportAPI] Downloading file:', filename);
    const blob = await apiDownloadFile(url);
    
    // Create download link
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    // Cleanup
    setTimeout(() => URL.revokeObjectURL(blobUrl), 100);
    
    AppLogger.log('[ReportAPI] Download completed:', filename);
    notificationService.success('Download started');

  } catch (error) {
    AppLogger.error('[ReportAPI] Download failed:', error);
    notificationService.error('Download failed. Please try again.');
    throw error;
  }
}
```

---

### **File 3: `src/services/notificationService.js`**

**Purpose:** Replace ALL browser alerts with centralized notification system

```javascript
/**
 * Centralized Notification Service
 * Replaces all alert(), confirm(), and console.error() with proper UI notifications
 */

class NotificationService {
  constructor() {
    this.listeners = [];
  }

  /**
   * Subscribe to notifications
   * @param {Function} callback - Called with { type, message, duration }
   * @returns {Function} Unsubscribe function
   */
  subscribe(callback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(cb => cb !== callback);
    };
  }

  /**
   * Notify all subscribers
   */
  notify(type, message, duration = 5000) {
    this.listeners.forEach(callback => {
      callback({ type, message, duration });
    });
  }

  /**
   * Show success notification
   */
  success(message, duration) {
    this.notify('success', message, duration);
  }

  /**
   * Show error notification
   */
  error(message, duration) {
    this.notify('error', message, duration);
  }

  /**
   * Show warning notification
   */
  warning(message, duration) {
    this.notify('warning', message, duration);
  }

  /**
   * Show info notification
   */
  info(message, duration) {
    this.notify('info', message, duration);
  }

  /**
   * Show loading notification (returns dismiss function)
   */
  loading(message) {
    const id = Date.now();
    this.notify('loading', message, null);
    return () => this.dismiss(id);
  }

  /**
   * Dismiss notification
   */
  dismiss(id) {
    this.notify('dismiss', null, null);
  }
}

export const notificationService = new NotificationService();
```

---

### **File 4: `src/components/ui/Toast.jsx`**

**Purpose:** Toast notification UI component

```javascript
import React, { useState, useEffect } from 'react';
import { notificationService } from '../../services/notificationService';
import { LuCheck, LuX, LuAlertCircle, LuInfo, LuLoader2 } from 'react-icons/lu';
import '../../styles/Toast.css';

export default function Toast() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const unsubscribe = notificationService.subscribe(({ type, message, duration }) => {
      if (type === 'dismiss') {
        setToasts([]);
        return;
      }

      const id = Date.now();
      const newToast = { id, type, message, duration };
      
      setToasts(prev => [...prev, newToast]);

      // Auto-dismiss after duration (unless loading)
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
            {toast.type === 'loading' && <LuLoader2 className="toast-spinner" />}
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

## 📋 PHASE 2: REFACTORING STEPS

### **Step 1: Remove All Browser Alerts** ❌→✅

**Search & Replace:**
```javascript
// BEFORE (❌ Remove all instances)
alert('Error message');
alert(`Dynamic ${message}`);
console.error('[Component] Error:', error);
confirm('Are you sure?');

// AFTER (✅ Replace with)
notificationService.error('Error message');
notificationService.error(`Dynamic ${message}`);
AppLogger.error('[Component] Error:', error);
// For confirm, use modal component
```

**Files to Update:**
- `src/pages/ReportAutomation.jsx` (multiple locations)

---

### **Step 2: Extract Filter Logic**

**Move from `ReportAutomation.jsx` to `filterRules.js`:**

| Current Location | Move To | Function Name |
|------------------|---------|---------------|
| Lines 65-115 | `filterRules.js` | `getCycleOptions()` |
| Lines 117-135 | `filterRules.js` | `getScenarioStatusOptions()` |
| Lines 137-185 | `filterRules.js` | `getAssetOptions()` |
| Lines 240-290 | `filterRules.js` | `getScenarioNameOptions()` |
| Lines 292-310 | `filterRules.js` | `getActualsScenarioOptions()` |

---

### **Step 3: Create Custom Hooks**

**Hook 1: `useReportHistory.js`**
```javascript
export function useReportHistory() {
  const [history, setHistory] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    try {
      setIsLoading(true);
      const userId = await getUserIdFromCache();
      const data = await fetchReportHistory(userId);
      setHistory(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial load + auto-refresh every 10s
  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 10000);
    return () => clearInterval(interval);
  }, [refresh]);

  return { history, isLoading, error, refresh };
}
```

**Hook 2: `useReportFilters.js`**
```javascript
export function useReportFilters(selectedCategory) {
  const [filters, setFilters] = useState({
    scenarioStatus: "",
    cycle: "",
    asset: "",
    scenarioName: "",
    indication: [],
    actualsScenario: "",
    comparator: "",
    planCycle: "",
    baseYear: ""
  });

  const [validationErrors, setValidationErrors] = useState([]);

  const updateFilter = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    // Clear dependent filters when parent changes
    clearDependentFilters(key);
  };

  const validate = () => {
    const result = validateFilters(filters, selectedCategory);
    setValidationErrors(result.errors);
    return result.isValid;
  };

  return {
    filters,
    updateFilter,
    validate,
    validationErrors,
    isValid: validationErrors.length === 0
  };
}
```

---

### **Step 4: Break Down Component**

**Current:** 1 file × 5,751 lines  
**Target:** 15 files × avg 200 lines each

**Create these components:**
```
ConfigureStep.jsx      → Lines 3800-4500 (filter panel + review table)
HistoryStep.jsx        → Lines 4600-5200 (history table + actions)
PreviewStep.jsx        → Lines 5300-5751 (PDF viewer + slide selection)
FilterPanel.jsx        → Reusable dropdown panel
HistoryTable.jsx       → Table with status badges
ReviewTable.jsx        → Scenario review table
```

---

## 🚀 IMPLEMENTATION CHECKLIST

### Phase 1: Foundation (Week 1)
- [ ] Create `filterRules.js` with all dropdown logic
- [ ] Create `reportApi.js` with centralized API calls
- [ ] Create `notificationService.js` 
- [ ] Create `Toast.jsx` component
- [ ] Add Toast to `App.jsx` or `LoggedInParent.jsx`

### Phase 2: Cleanup (Week 1-2)
- [ ] Replace all `alert()` with `notificationService.error()`
- [ ] Replace all `console.error()` with `AppLogger.error()`
- [ ] Test notification system works

### Phase 3: Extract Logic (Week 2)
- [ ] Move all helper functions to `filterRules.js`
- [ ] Create `useReportHistory` hook
- [ ] Create `useReportFilters` hook
- [ ] Create `useReportGeneration` hook

### Phase 4: Component Split (Week 3)
- [ ] Extract `ConfigureStep.jsx`
- [ ] Extract `HistoryStep.jsx`
- [ ] Extract `PreviewStep.jsx`
- [ ] Extract `FilterPanel.jsx`
- [ ] Extract `ReviewTable.jsx`
- [ ] Extract `HistoryTable.jsx`

### Phase 5: Testing & Polish (Week 4)
- [ ] Add unit tests for `filterRules.js`
- [ ] Add integration tests for hooks
- [ ] Test all dropdown cascading
- [ ] Test notification system
- [ ] Performance testing
- [ ] User acceptance testing

---

## 🎨 TOAST CSS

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
.toast-loading { border-left: 4px solid #8b5cf6; }

.toast-icon {
  font-size: 20px;
  flex-shrink: 0;
}

.toast-success .toast-icon { color: #10b981; }
.toast-error .toast-icon { color: #ef4444; }
.toast-warning .toast-icon { color: #f59e0b; }
.toast-info .toast-icon { color: #3b82f6; }
.toast-loading .toast-icon { color: #8b5cf6; }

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

.toast-spinner {
  animation: spin 1s linear infinite;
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

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
```

---

## 📌 MIGRATION EXAMPLES

### Example 1: Replace Alert

**BEFORE:**
```javascript
if (!filters.cycle) {
  alert('Please select a forecast cycle');
  return;
}
```

**AFTER:**
```javascript
if (!filters.cycle) {
  notificationService.warning('Please select a forecast cycle');
  return;
}
```

---

### Example 2: Replace Console Error

**BEFORE:**
```javascript
try {
  const response = await generateReport(token, payload);
} catch (error) {
  console.error('[ReportAutomation] Error:', error);
}
```

**AFTER:**
```javascript
try {
  const response = await createReport(payload);
} catch (error) {
  AppLogger.error('[ReportAutomation] Failed to generate report:', error);
  // notificationService already called in reportApi.js
}
```

---

### Example 3: Use Filter Rules

**BEFORE:**
```javascript
const cycles = getCyclesFromCache(); // Function in component
```

**AFTER:**
```javascript
import { getCycleOptions } from './services/filterRules';

const cycles = getCycleOptions(filters);
```

---

## 🎯 SUCCESS METRICS

| Metric | Before | Target | Status |
|--------|--------|--------|--------|
| Component Size | 5,751 lines | <500 lines | 🔴 |
| Number of Files | 1 | 15-20 | 🔴 |
| Browser Alerts | 8+ | 0 | 🔴 |
| Console Errors | 20+ | 0 | 🔴 |
| API Centralization | No | Yes | 🔴 |
| Filter Rules Centralized | No | Yes | 🔴 |
| Unit Test Coverage | 0% | >60% | 🔴 |

---

**END OF GUIDE**
