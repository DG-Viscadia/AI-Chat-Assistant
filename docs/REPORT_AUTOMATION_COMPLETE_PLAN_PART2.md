# Report Automation - COMPLETE Plan PART 2 (Continued)

## Remaining Implementation Files

### **File 8: `src/lib/reportAutomation/payloadBuilder.js`**

```javascript
/**
 * API Payload Builder
 * Constructs API request payloads based on deck type
 */

import LZString from 'lz-string';
import { getPayloadFields } from '../../config/reportAutomation/apiPayloadConfig';
import { CACHE_KEYS, INDICATION_DISPLAY_TO_API_MAP, SPECIAL_ASSETS } from '../../config/reportAutomation/constants';
import AppLogger from '../AppLogger';

/**
 * Map frontend indication values to API values
 */
function mapIndicationForAPI(indication) {
  return INDICATION_DISPLAY_TO_API_MAP[indication] || indication;
}

/**
 * Get forecast IDs for locked scenarios
 * @param {Object} filters - Current filter values
 * @returns {Array<number>} Array of forecast IDs
 */
export function getForecastIds(filters) {
  const { scenarioStatus, cycle, asset, scenarioName, indication } = filters;
  
  try {
    const compressed = localStorage.getItem(CACHE_KEYS.SUBMISSION_TRACKING);
    if (!compressed) return [];
    
    const decompressed = LZString.decompressFromUTF16(compressed);
    if (!decompressed) return [];
    
    const cache = JSON.parse(decompressed);
    const submissions = cache.submissions || [];
    
    // Filter submissions based on current filters
    const matchingSubmissions = submissions.filter(sub => {
      const matchesStatus = (sub.status || "") === scenarioStatus;
      const matchesCycle = (sub.cycle_name || sub.cycle || "") === cycle;
      const matchesAsset = (sub.asset || "") === asset;
      const matchesScenario = (sub.scenario_name || sub.scenario || "") === scenarioName;
      
      // Check indication match
      let matchesIndication = false;
      if (Array.isArray(indication) && indication.includes("ALL")) {
        matchesIndication = true;
      } else if (Array.isArray(indication)) {
        matchesIndication = indication.includes(sub.sub_indication || "");
      } else {
        matchesIndication = (sub.sub_indication || "") === indication;
      }
      
      // Only include locked scenarios
      const isLocked = (sub.is_locked || "").toLowerCase() === "yes";
      
      return matchesStatus && matchesCycle && matchesAsset && matchesScenario && matchesIndication && isLocked;
    });
    
    // Extract forecast IDs
    const forecastIds = matchingSubmissions
      .map(sub => {
        let fId = sub.forecast_id || sub.id;
        // Remove "forecast_" prefix if present
        if (typeof fId === 'string' && fId.startsWith('forecast_')) {
          fId = fId.replace(/^forecast_/, '');
        }
        return fId;
      })
      .filter(id => id !== null && id !== undefined);
    
    AppLogger.log('[PayloadBuilder] Found forecast IDs:', forecastIds);
    return forecastIds;
    
  } catch (error) {
    AppLogger.error('[PayloadBuilder] Failed to get forecast IDs:', error);
    return [];
  }
}

/**
 * Get actuals forecast ID for selected actuals scenario
 * @param {string} asset - Asset name
 * @param {string} actualsScenarioName - Actuals scenario name
 * @returns {string|null} Actuals forecast ID or null
 */
export function getActualsForecastId(asset, actualsScenarioName) {
  if (!asset || !actualsScenarioName) return null;
  
  try {
    const compressed = localStorage.getItem(CACHE_KEYS.SUBMISSION_TRACKING);
    if (!compressed) return null;
    
    const decompressed = LZString.decompressFromUTF16(compressed);
    if (!decompressed) return null;
    
    const cache = JSON.parse(decompressed);
    const submissions = cache.submissions || [];
    
    // Find actuals submission
    const actualsSubmission = submissions.find(s => {
      const cycleName = (s.cycle_name || s.cycle || "").toLowerCase();
      const assetMatch = (s.asset || "") === asset;
      const scenarioMatch = (s.scenario_name || s.scenario || "") === actualsScenarioName;
      return cycleName.includes("actuals") && assetMatch && scenarioMatch;
    });
    
    if (!actualsSubmission) {
      AppLogger.warn('[PayloadBuilder] No actuals submission found');
      return null;
    }
    
    let fId = actualsSubmission.forecast_id || actualsSubmission.id;
    // Remove "forecast_" prefix if present
    if (typeof fId === 'string' && fId.startsWith('forecast_')) {
      fId = fId.replace(/^forecast_/, '');
    }
    
    AppLogger.log('[PayloadBuilder] Found actuals forecast ID:', fId);
    return fId || null;
    
  } catch (error) {
    AppLogger.error('[PayloadBuilder] Failed to get actuals forecast ID:', error);
    return null;
  }
}

/**
 * Build API payload for report generation
 * @param {string} categoryId - Deck category (le, plan, af, mbr)
 * @param {string} deckType - API deck type value (LE_Deck, Plan_Deck, etc.)
 * @param {Object} filters - Filter values
 * @param {string} userEmail - User email
 * @param {string} templateCategory - Template sub-category API value (Brand, Indication, Leadership)
 * @returns {Object} API payload
 */
export function buildReportPayload(categoryId, deckType, filters, userEmail, templateCategory) {
  const payload = {};
  
  // Get required fields for this category
  const requiredFields = getPayloadFields(categoryId);
  
  // Add user email
  payload.email = userEmail;
  
  // Add template category
  payload.template_category = templateCategory;
  
  // Add deck type
  payload.deck_type = deckType;
  
  // Map filter values to API field names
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
  
  // Map indications (with display → API transformation)
  if (requiredFields.includes('indications')) {
    const indications = Array.isArray(filters.indication) 
      ? filters.indication 
      : [filters.indication];
    payload.indications = indications.map(mapIndicationForAPI);
  }
  
  // Get forecast IDs
  if (requiredFields.includes('forecast_ids')) {
    payload.forecast_ids = getForecastIds(filters);
  }
  
  // Get actuals forecast ID
  if (requiredFields.includes('actuals_forecast_id')) {
    const actualsId = getActualsForecastId(filters.asset, filters.actualsScenario);
    payload.actuals_forecast_id = actualsId || ""; // Send empty string if not found
  }
  
  // LE-specific fields
  if (categoryId === 'le') {
    payload.comparator_cycle = filters.comparator;
    
    // Get comparator forecast IDs
    const comparatorFilters = {
      ...filters,
      cycle: filters.comparator
    };
    payload.comparator_forecast_ids = getForecastIds(comparatorFilters);
  }
  
  // Plan-specific fields
  if (categoryId === 'plan') {
    payload.plan_cycle = filters.planCycle;
    payload.base_year = filters.baseYear;
  }
  
  AppLogger.log('[PayloadBuilder] Built payload for category', categoryId, ':', payload);
  return payload;
}

/**
 * Validate payload before sending to API
 * @param {Object} payload - API payload
 * @returns {{ isValid: boolean, errors: string[] }}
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
    errors.push('No locked scenarios found matching the selected filters');
  }
  
  if (payload.comparator_forecast_ids !== undefined && payload.comparator_forecast_ids.length === 0) {
    errors.push('No locked scenarios found for comparator cycle');
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
}
```

---

### **File 9: `src/services/notificationService.js`**

```javascript
/**
 * Centralized Notification Service
 * Replaces alert() with proper UI notifications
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

### **File 10: `src/components/ui/Toast.jsx`**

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

### **File 11: `src/styles/Toast.css`**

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

## 🔄 HOW TO USE IN REPORTAUTOMATION.JSX

### **Import Configuration Objects**

```javascript
import {
  DECK_CATEGORIES,
  DECK_SUB_CATEGORIES,
  getSubCategories,
  getCategoryById,
  isAssetExcluded,
  getApiDeckType,
  getApiTemplateCategory
} from '../config/reportAutomation/categoryConfig';

import {
  DROPDOWN_FIELDS,
  getDropdownConfig,
  getDropdownLabel,
  getDropdownPlaceholder,
  getDropdownHelpText
} from '../config/reportAutomation/dropdownConfig';

import {
  DROPDOWN_VISIBILITY,
  isDropdownVisible,
  isDropdownRequired,
  isDropdownDisabled,
  getLockedValue,
  getAutoValue,
  getCycleFilterRule,
  getDependentDropdowns,
  isAutoFilled
} from '../config/reportAutomation/dropdownRules';

import {
  CACHE_KEYS,
  TIMING,
  INDICATION_DISPLAY_TO_API_MAP,
  SPECIAL_ASSETS,
  I_DXD_RULES,
  SCENARIO_STATUS,
  REPORT_STATUS,
  STATUS_BADGE_COLORS,
  VALIDATION_MESSAGES
} from '../config/reportAutomation/constants';

import {
  getScenarioStatusOptions,
  getCycleOptions,
  getAssetOptions,
  getScenarioNameOptions,
  getIndicationOptions,
  getActualsScenarioOptions,
  getComparatorCycleOptions,
  getPlanCycleOptions,
  extractBaseYear
} from '../lib/reportAutomation/dropdownHelpers';

import {
  buildReportPayload,
  validatePayload,
  getForecastIds,
  getActualsForecastId
} from '../lib/reportAutomation/payloadBuilder';

import { validateFilters, validateReviewData } from '../config/reportAutomation/validationRules';
import { notificationService } from '../services/notificationService';
```

---

### **Usage Examples**

#### **Example 1: Use Deck Categories**
```javascript
// Get all deck categories
const categories = Object.values(DECK_CATEGORIES);

// Render category cards
categories.map(category => (
  <div key={category.id}>
    <h3>{category.label}</h3>
    <p>{category.description}</p>
  </div>
));

// Get sub-categories for selected category
const subCategories = getSubCategories(selectedCategory.id);
```

---

#### **Example 2: Use Dropdown Configuration**
```javascript
// Get dropdown config
const statusConfig = getDropdownConfig('scenarioStatus');

// Render dropdown with metadata
<div>
  <label>{statusConfig.label}</label>
  <Select
    placeholder={statusConfig.placeholder}
    options={getScenarioStatusOptions()}
    value={filters.scenarioStatus}
    onChange={(value) => handleFilterChange('scenarioStatus', value)}
  />
  <span className="help-text">{statusConfig.helpText}</span>
</div>
```

---

#### **Example 3: Use Dropdown Visibility Rules**
```javascript
// Check if dropdown should be visible for current deck type
const showComparator = isDropdownVisible(selectedCategory.id, 'comparator');
const showPlanCycle = isDropdownVisible(selectedCategory.id, 'planCycle');

// Render dropdowns conditionally
{showComparator && (
  <div>
    <label>{getDropdownLabel('comparator')}</label>
    <Select
      options={getComparatorCycleOptions(filters)}
      value={filters.comparator}
      disabled={isAutoFilled(selectedCategory.id, 'comparator')}
    />
  </div>
)}
```

---

#### **Example 4: Handle MBR Special Rules**
```javascript
// Check if status should be locked (MBR deck)
const lockedStatus = getLockedValue(selectedCategory.id, 'scenarioStatus');
if (lockedStatus) {
  // Auto-set status to "Locked" for MBR
  filters.scenarioStatus = lockedStatus;
}

// Check if indication should be auto-set to ALL (MBR deck)
const autoIndication = getAutoValue(selectedCategory.id, 'indication');
if (autoIndication) {
  filters.indication = autoIndication; // ['ALL']
}

// Filter cycles for MBR (LE cycles only)
const cycleFilter = getCycleFilterRule(selectedCategory.id);
const cycleOptions = getCycleOptions(cycleFilter); // Pass 'LE_ONLY' for MBR
```

---

#### **Example 5: Handle Asset Exclusions (I-DXd)**
```javascript
// Get assets excluding I-DXd for LE/MBR decks
const category = getCategoryById(selectedCategory.id);
const excludedAssets = category.excludeAssets || [];
const assetOptions = getAssetOptions(filters, excludedAssets);

// Alternative: Use helper function
const isIDXdExcluded = isAssetExcluded(selectedCategory.id, 'I-DXd');
if (isIDXdExcluded && filters.asset === 'I-DXd') {
  notificationService.warning(VALIDATION_MESSAGES.I_DXD_NOT_ALLOWED);
  filters.asset = '';
}
```

---

#### **Example 6: Handle Dropdown Dependencies**
```javascript
// When a dropdown changes, reset dependent dropdowns
const handleFilterChange = (fieldName, value) => {
  setFilters(prev => ({ ...prev, [fieldName]: value }));
  
  // Get dependent dropdowns
  const dependents = getDependentDropdowns(fieldName);
  
  // Reset dependent dropdowns
  if (dependents.length > 0) {
    const resetFields = {};
    dependents.forEach(dep => {
      resetFields[dep] = '';
    });
    setFilters(prev => ({ ...prev, ...resetFields }));
  }
};
```

---

#### **Example 7: Build API Payload**
```javascript
// Generate report
const handleGenerateReport = async () => {
  // Validate filters first
  const validation = validateFilters(selectedCategory.id, filters);
  if (!validation.isValid) {
    notificationService.error(validation.errors.join(', '));
    return;
  }
  
  // Build payload
  const deckType = getApiDeckType(selectedCategory.id);
  const templateCategory = getApiTemplateCategory(selectedCategory.id, selectedSubCategory.id);
  
  const payload = buildReportPayload(
    selectedCategory.id,
    deckType,
    filters,
    userEmail,
    templateCategory
  );
  
  // Validate payload
  const payloadValidation = validatePayload(payload);
  if (!payloadValidation.isValid) {
    notificationService.error(payloadValidation.errors.join(', '));
    return;
  }
  
  // Call API
  try {
    const response = await generateReport(token, payload);
    notificationService.success('Report generation started');
  } catch (error) {
    notificationService.error('Failed to generate report');
  }
};
```

---

#### **Example 8: Replace Browser Alerts**
```javascript
// BEFORE (❌ Remove)
alert('Please select a forecast cycle');
console.error('[ReportAutomation] Error:', error);

// AFTER (✅ Use notificationService + AppLogger)
notificationService.warning('Please select a forecast cycle');
AppLogger.error('[ReportAutomation] Error:', error);
```

---

## ✅ IMPLEMENTATION CHECKLIST

### Week 1: Create All Config Files
- [ ] Create `categoryConfig.js` (deck types + sub-categories)
- [ ] Create `dropdownConfig.js` (page-level dropdown metadata)
- [ ] Create `dropdownRules.js` (visibility + dependency rules)
- [ ] Create `constants.js` (all magic numbers/strings)
- [ ] Create `apiPayloadConfig.js` (API payload rules)
- [ ] Create `validationRules.js` (validation per deck)
- [ ] Create `dropdownHelpers.js` (dropdown option extractors)
- [ ] Create `payloadBuilder.js` (API payload builder)
- [ ] Create `notificationService.js` (notification system)
- [ ] Create `Toast.jsx` + `Toast.css` (toast UI)

### Week 2: Integration
- [ ] Import all configs into ReportAutomation.jsx
- [ ] Replace hardcoded deck categories with `DECK_CATEGORIES`
- [ ] Replace hardcoded dropdown logic with helper functions
- [ ] Replace all `alert()` with `notificationService`
- [ ] Replace hardcoded validation with `validateFilters()`
- [ ] Replace payload building with `buildReportPayload()`
- [ ] Test all 4 deck types (LE, Plan, AF, MBR)

### Week 3: QC & Testing
- [ ] Test dropdown cascading for all decks
- [ ] Test I-DXd exclusions (LE, MBR)
- [ ] Test MBR special rules (locked status, auto ALL indication)
- [ ] Test auto-filled fields (comparator, plan cycle, base year)
- [ ] Test API payload generation
- [ ] Test notification system
- [ ] Fix any bugs

---

## 📊 QC VERIFICATION SUMMARY

### ✅ **What Was Missing (Now Fixed)**

1. **Page-Level Dropdown Configuration** ✅
   - Added `dropdownConfig.js` with labels, placeholders, help text, order

2. **Dropdown Visibility Per Deck Type** ✅
   - Completed `dropdownRules.js` with ALL 4 decks (LE, Plan, AF, MBR)

3. **MBR Special Rules** ✅
   - Status locked to "Locked"
   - Cycles filtered to LE only
   - Indication auto-set to ALL and disabled

4. **I-DXd Asset Exceptions** ✅
   - Excluded from LE and MBR
   - Allowed in Plan and AF
   - Special logic documented in `categoryConfig.js`

5. **Auto-Filled Field Logic** ✅
   - Comparator cycle auto-selection
   - Plan cycle auto-selection
   - Base year extraction from cycle

6. **Constants Centralization** ✅
   - Cache keys, timing values, status values, colors, validation messages

7. **Actuals Forecast ID Handling** ✅
   - Added `getActualsForecastId()` function
   - Sends empty string if not found

8. **Complete API Payload Structure** ✅
   - All deck types covered
   - All special fields included

9. **Validation Rules** ✅
   - Filter validation per deck
   - Payload validation
   - Review data validation

10. **AppLogger NOT Removed** ✅
    - Keep as-is (can be turned off anytime)

---

**END OF COMPLETE PLAN**
