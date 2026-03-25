# Report Automation Page - Comprehensive QC Analysis

**Date:** February 15, 2026  
**URL:** `http://localhost:5173/report-automation?ppt=1`  
**Component:** `src/pages/ReportAutomation.jsx` (5751 lines)  
**Status:** ⚠️ REQUIRES OPTIMIZATION

---

## 📊 PAGE OVERVIEW

### Purpose
The Report Automation page is a complex, multi-step wizard for generating PowerPoint reports from forecast data. It allows users to:
1. Configure report filters (deck type, cycle, asset, scenario, indication)
2. Preview generated report slides with filtering and selection capabilities
3. Download full or sliced reports
4. View and manage report generation history

### URL Parameter
- `?ppt=1` - Likely indicates to show PPT-related features or navigate to a specific step

---

## 🗂️ DATA SOURCES

### 1. **LocalStorage Cache Dependencies**

#### A. `api_cache:submission_tracking_raw` (Primary Data Source)
**Function:** `getSubmissionTrackingCache()`  
**Purpose:** Main data source for filters and forecast metadata  
**Structure:**
```javascript
{
  data: {
    value: {
      cycle_metadata: [...],     // All available forecast cycles
      submissions: [...],        // All forecast submissions
      AGG_ForecastMapp: [...]    // Aggregator → Constituent mapping
    }
  }
}
```

**Usage:**
- Extract unique cycles: `getCyclesFromCache()`
- Get scenario statuses: `getScenarioStatuses()`
- Get asset-indication mapping: `getAssetIndicationsForCycle()`
- Get forecast IDs: `getForecastIdsForLockedScenarios()`
- Get aggregator submissions: `getAggregatorSubmissions()`
- Parse constituent forecasts: `parseConstituentForecasts()`

**Critical Note:** This cache is shared with Submission Tracking page and populated by `homeCacheService.js`

#### B. `api_cache:user_access_list_raw`
**Function:** `getUserIdFromCache()`  
**Purpose:** Get current user's ID for API calls  
**Structure:**
```javascript
{
  data: {
    users: [
      { user_id: 123, email: "user@example.com", ... }
    ]
  }
}
```

**Fallback:** If cache is empty, triggers `fetchAndCacheUserAccess()` API call

#### C. `api_cache:report_history`
**Purpose:** Cache report generation history  
**Compression:** LZString compression enabled  
**Refresh:** 10-second auto-refresh from API  
**Structure:**
```javascript
[
  {
    id: "data_id",
    userId: "user_id",
    pptName: "file_name",
    generatedOn: "timestamp",
    status: "Ready" | "Processing" | "Generating" | "Failed",
    requestUUID: "request_id",
    pdfUrl: null,
    pptUrl: null,
    slides: [],
    configureFilters: {},
    previewFilters: {}
  }
]
```

**Legacy Support:** Also checks `report_history_cache` for backward compatibility

---

## 🔌 API ENDPOINTS USED

### 1. **getReportHistory()**
**File:** `src/api/apiService.js`  
**Endpoint:** `POST /PPTMetadata`  
**Retry:** ✅ Enabled (`API_RETRY_MAP.getReportHistory: true`)  
**Frequency:** 
- Initial load on step 1
- Auto-refresh every 10 seconds
- Manual refresh via UI button

**Request:**
```javascript
{
  user_id: userId
}
```

**Response Mapping:**
```javascript
// Backend status → UI status mapping
{
  'PENDING': 'Processing',
  'FETCHING_DATA': 'Processing',
  'MAIN_LAMBDA_INVOKED': 'Generating',
  'PPTX_UPLOADED': 'Generating',
  'COMPLETED': 'Ready',
  'FAILED': 'Failed'
}
```

**Usage:**
- Line 1455: Initial load in useEffect
- Line 1490: 10-second refresh interval
- Persisted to localStorage with compression

---

### 2. **generateReport()**
**File:** `src/api/apiService.js`  
**Endpoint:** `POST {REPORT_API_URL}`  
**Retry:** ❌ Disabled (`API_RETRY_MAP.generateReport: false`)  
**Trigger:** "Generate Report" button click

**Request Payload Structure:**
```javascript
{
  user_id: userId,
  request_id: "UUID-v4",
  template_selection: {
    template_type: "LE_Deck" | "Plan_Deck" | "AF_Deck" | "MBR_Deck",
    slide_group: "Brand" | "Indication" | "Leadership"
  },
  filter_selection: {
    forecast_cycle: "FY25 Jul LE",
    asset: "Enhertu",
    indication: "HER2+ Pan Tumors",  // Mapped via INDICATION_DISPLAY_TO_API_MAP
    base_year: "2025"
  },
  scenario_selection: {
    forecast_scenarios: ["forecast_id_1", "forecast_id_2"],
    actuals_scenario: "actuals_scenario_name",
    comparator_scenarios: ["forecast_id_3"],  // For LE deck
    plan_scenarios: ["forecast_id_4"]         // For Plan deck
  }
}
```

**Special Logic:**
- I-DXd Asset: Skips aggregator logic, uses direct submission forecast IDs
- Indication Mapping: Frontend displays "HER2+ TAL" → API sends "HER2+ Pan Tumors"
- Deck Type Mapping: Uses `DECK_SLIDE_MAPPING` constant

**Issues Found:**
⚠️ **Retry Disabled** - Should be enabled for timeout protection
⚠️ **Complex Payload Generation** - Nested logic in ~150 lines (line 2200-2350)
⚠️ **No Payload Validation** - Could send malformed data

---

### 3. **getReportFiles()**
**File:** `src/api/apiService.js`  
**Endpoint:** `POST {SQL_DB_QUERY_URL}`  
**Retry:** ✅ Enabled (`API_RETRY_MAP.getReportFiles: true`)  
**Trigger:** 
- "View" button in history table (line 2471)
- "Download" button in history table (line 2692)

**Request:**
```javascript
{
  action: "PowerPoint_Automation_DSI",
  secret_name: "dsivis-dev-remaining-secret",
  email_id: userEmail,
  UUID: [reportUUID]
}
```

**Response:**
```javascript
{
  // Response structure varies - needs normalization
  pptUrl: "S3_presigned_url",
  pdfUrl: "S3_presigned_url"
}
```

**Usage:**
- Fetch PDF/PPT URLs for viewing or downloading
- Downloads via `downloadPresignedFile()` helper

---

### 4. **sliceReportSlides()** (Not Currently Used)
**File:** `src/api/apiService.js`  
**Endpoint:** `POST {SLICER_API_URL}`  
**Retry:** ❌ Disabled  
**Status:** ⚠️ Code exists but not called (line ~2800-3000)

---

### 5. **getSlicedReportDownloadLink()** (Not Currently Used)
**File:** `src/api/apiService.js`  
**Endpoint:** `POST {SQL_DB_QUERY_URL}`  
**Retry:** ❌ Disabled  
**Status:** ⚠️ Code exists but not called

---

### 6. **fetchJsonFromUrl()**
**File:** `src/api/apiService.js`  
**Purpose:** Fetch slide tags JSON from S3  
**Retry:** ❌ Disabled (`API_RETRY_MAP.fetchJsonFromUrl: false`)  
**Status:** ⚠️ Not currently implemented in this page

---

### 7. **downloadPresignedFile()**
**File:** `src/api/apiService.js`  
**Purpose:** Download PPT/PDF from S3 presigned URLs  
**Retry:** ❌ Disabled (`API_RETRY_MAP.downloadPresignedFile: false`)  
**Usage:**
- Line 2700+: Download generated reports
- Uses browser download with `URL.createObjectURL`

---

## 🔄 DATA FLOW ANALYSIS

### **Step 0: Configure (Filter Selection)**

```
User Interaction
    ↓
localStorage: api_cache:submission_tracking_raw
    ↓
Helper Functions Extract Data:
  - getCyclesFromCache() → Forecast Cycles
  - getScenarioStatuses() → Status options
  - getAssetIndicationsForCycle() → Assets & Indications
  - getAggregatorScenarioNames() → Scenario Names
  - getActualsScenarios() → Actuals options
    ↓
Build Review Table Data
  - buildReviewTableData()
  - parseConstituentForecasts()
  - getForecastIdsForLockedScenarios()
    ↓
Update UI State (filters, validationErrors)
```

### **Step 1: History Tab**

```
Component Mount (step === 1)
    ↓
Try Load from localStorage: api_cache:report_history
    ↓ (if exists)
Decompress with LZString.decompress()
    ↓
Display cached data immediately
    ↓
API Call: getReportHistory(token, userId)
    ↓
Update state + localStorage (compressed)
    ↓
10-second interval auto-refresh
```

### **Step 2: Preview (Not fully implemented)**

```
PDF loaded from sample file
    ↓
Slide tags fetched (currently using MOCK_GROUPS)
    ↓
User applies filters (slideType, indication, section)
    ↓
Auto-select filtered slides
    ↓
Generate custom PPT with selected slides
```

### **Generate Report Flow**

```
User clicks "Generate Report"
    ↓
Validate filters (all required fields filled)
    ↓
Build API Payload:
  - template_selection (deck type, slide group)
  - filter_selection (cycle, asset, indication, base year)
  - scenario_selection (forecast_scenarios, actuals, comparator, plan)
    ↓
Get User ID from cache → getUserIdFromCache()
    ↓
API Call: generateReport(token, payload)
    ↓
Show success modal with UUID
    ↓
Navigate to History tab (step 1)
    ↓
10-second auto-refresh picks up new report status
```

---

## 🐛 ISSUES & PROBLEMS FOUND

### **CRITICAL Issues**

#### 1. **Over-Reliance on localStorage Cache**
**Severity:** 🔴 HIGH  
**Lines:** 48-70, 875-935  
**Problem:**
- All filter data comes from `api_cache:submission_tracking_raw`
- No fallback if cache is stale or missing
- No cache validation or TTL checks
- Cache is shared with another page (Submission Tracking)

**Impact:**
- Filter dropdowns could be empty
- Wrong data if cache is outdated
- Race condition: Report Automation loads before Submission Tracking populates cache

**Recommendation:**
```javascript
// Add cache validation
const cache = getSubmissionTrackingCache();
if (!cache || isStale(cache.timestamp)) {
    await fetchAndCacheSubmissionTracking();
}
```

---

#### 2. **Complex Nested Logic - Forecast ID Calculation**
**Severity:** 🔴 HIGH  
**Lines:** 312-420  
**Problem:**
- `getForecastIdsForLockedScenarios()` has 100+ lines of nested logic
- I-DXd exception handling scattered throughout
- Aggregator vs. Direct submission branching
- No unit tests possible due to complexity

**Issues:**
```javascript
// Multiple conditional branches
if (asset === "I-DXd") {
    // Special logic path 1
} else {
    // Normal logic path
    if (indications.includes("ALL")) {
        // Nested logic path 2
    } else {
        // Nested logic path 3
    }
}
```

**Impact:**
- Hard to maintain
- High risk of bugs
- Unclear business logic
- Performance issues (filtering full dataset multiple times)

**Recommendation:**
- Extract to separate service module
- Add unit tests
- Use strategy pattern for I-DXd vs normal assets
- Cache intermediate results

---

#### 3. **Missing API Error Handling**
**Severity:** 🔴 HIGH  
**Lines:** 1455, 1490, 2344  
**Problem:**
- API calls wrapped in try-catch but errors only logged
- No user feedback on API failures
- Silent failures could leave app in inconsistent state

**Examples:**
```javascript
// Line 1455
try {
    const history = await getReportHistory(token, userId);
    // ... success path
} catch (error) {
    console.error('[ReportAutomation] Error fetching history:', error);
    // ❌ No user notification
    // ❌ No state cleanup
    // ❌ No retry logic
}
```

**Recommendation:**
```javascript
try {
    const history = await getReportHistory(token, userId);
    setReportHistory(history);
    setError(null);
} catch (error) {
    setError('Failed to load report history. Please refresh the page.');
    setReportHistory([]);
    AppLogger.error('Report history fetch failed', error);
}
```

---

### **HIGH Priority Issues**

#### 4. **10-Second Polling is Inefficient**
**Severity:** 🟡 MEDIUM  
**Lines:** 1518-1526  
**Problem:**
- Fixed 10-second interval regardless of report status
- Continues polling even when no reports are generating
- Wastes API quota and Lambda executions
- No exponential backoff

**Current:**
```javascript
setInterval(() => {
    refreshHistoryFromAPI();
}, 10 * 1000); // Always every 10 seconds
```

**Recommendation:**
```javascript
// Only poll when reports are in "Processing" or "Generating" status
const hasActiveReports = reportHistory.some(r => 
    r.status === 'Processing' || r.status === 'Generating'
);

if (hasActiveReports) {
    // Poll every 5 seconds
} else {
    // Poll every 30 seconds or stop polling
}
```

---

#### 5. **Duplicate localStorage Reads**
**Severity:** 🟡 MEDIUM  
**Lines:** Multiple locations  
**Problem:**
- Same cache read multiple times per render
- No memoization of cache data
- Performance impact with large cache

**Example:**
```javascript
// Called multiple times in different helper functions
const cache = getSubmissionTrackingCache(); // Reads localStorage
const cycles = getCyclesFromCache();        // Reads localStorage again
const statuses = getScenarioStatuses();     // Reads localStorage again
```

**Recommendation:**
- Read cache once on mount
- Store in component state
- Pass as parameter to helper functions
- Use useMemo for derived data

---

#### 6. **No Validation for Generated Payload**
**Severity:** 🟡 MEDIUM  
**Lines:** 2200-2400  
**Problem:**
- Complex payload generation logic
- No schema validation before API call
- Could send malformed data to backend

**Missing Validation:**
- Forecast IDs exist and are valid
- Indication mapping succeeded
- Required fields present
- Data types correct

**Recommendation:**
```javascript
const validatePayload = (payload) => {
    if (!payload.user_id) throw new Error('Missing user_id');
    if (!payload.template_selection.template_type) throw new Error('Missing template_type');
    // ... more validation
    return true;
};

// Before API call
validatePayload(payload);
const response = await generateReport(token, payload);
```

---

### **MEDIUM Priority Issues**

#### 7. **Unnecessary Re-renders**
**Severity:** 🟡 MEDIUM  
**Lines:** 1180-1270 (State declarations)  
**Problem:**
- 30+ state variables
- Many useEffects with missing or incorrect dependencies
- Could cause performance issues with large reports

**State Variables:**
```javascript
const [step, setStep] = useState(0);
const [selectedCategory, setSelectedCategory] = useState(null);
const [selectedSubCategory, setSelectedSubCategory] = useState(null);
const [expandedCard, setExpandedCard] = useState(null);
// ... 26 more state variables
```

**Recommendation:**
- Combine related state into objects
- Use useReducer for complex state logic
- Memoize expensive calculations
- Audit all useEffect dependencies

---

#### 8. **Hardcoded Configuration Values**
**Severity:** 🟡 MEDIUM  
**Lines:** 760-855  
**Problem:**
- Template categories hardcoded in component
- Deck mapping configuration embedded
- Cannot be changed without code deployment

**Hardcoded:**
```javascript
const TEMPLATE_CATEGORIES = [
    { id: "le", label: "LE Storyboards", ... },
    { id: "plan", label: "Plan Storyboards", ... },
    // ...
];

const DECK_SLIDE_MAPPING = {
    le: { deckType: "LE_Deck", ... },
    // ...
};
```

**Recommendation:**
- Move to configuration file or API
- Make template options dynamic
- Support runtime configuration changes

---

#### 9. **Missing User Feedback**
**Severity:** 🟡 MEDIUM  
**Problem:**
- Loading states not shown during API calls
- No progress indicator for report generation
- Validation errors not displayed prominently

**Missing Indicators:**
- "Fetching report history..." spinner
- "Generating report..." progress bar
- "Failed to load data" error message with retry button

---

#### 10. **Incomplete Features**
**Severity:** 🟡 MEDIUM  
**Lines:** Various  
**Problem:**
- Slide filtering/slicing code exists but not used
- Preview step partially implemented
- Tags fetching not implemented

**Incomplete:**
```javascript
// Line ~2800: Slice report function exists but never called
const handleSliceReport = async (report) => {
    // ... complex logic that's never used
};

// Line ~1000: Tags state but no fetch implementation
const [slideTags, setSlideTags] = useState({});
// fetchJsonFromUrl never called to populate this
```

---

## 📝 RECOMMENDATIONS

### **Immediate Actions (This Sprint)**

1. **Add Error Boundaries**
   ```javascript
   <ErrorBoundary fallback={<ErrorScreen />}>
       <ReportAutomation />
   </ErrorBoundary>
   ```

2. **Implement Cache Validation**
   ```javascript
   const cache = getSubmissionTrackingCache();
   if (!cache || Date.now() - cache.timestamp > 5 * 60 * 1000) {
       await refreshCache();
   }
   ```

3. **Add User Error Feedback**
   - Toast notifications for API errors
   - Loading spinners for all async operations
   - Retry buttons for failed operations

4. **Enable Retry for generateReport**
   ```javascript
   // In API_RETRY_MAP
   generateReport: true  // Change from false
   ```

### **Short-term Improvements (Next Sprint)**

5. **Optimize Polling Strategy**
   - Only poll when reports are active
   - Use exponential backoff
   - Stop polling after X failures

6. **Refactor Forecast ID Logic**
   - Extract to separate service
   - Add unit tests
   - Use strategy pattern for asset types

7. **Implement Proper State Management**
   - Use useReducer for filter state
   - Combine related states
   - Add proper dependency arrays to useEffects

8. **Add Payload Validation**
   - Validate before API calls
   - Show validation errors to user
   - Prevent invalid submissions

### **Long-term Improvements (Future Sprints)**

9. **Complete Preview Feature**
   - Implement slide tag fetching
   - Complete filter and slice functionality
   - Add preview for generated reports

10. **Extract Business Logic**
    - Move helper functions to services
    - Create dedicated hooks for data fetching
    - Separate concerns (UI vs logic)

11. **Add Comprehensive Logging**
    - Use AppLogger consistently
    - Add performance metrics
    - Track user interactions

12. **Performance Optimization**
    - Lazy load PDF viewer
    - Virtualize long lists
    - Memoize expensive calculations
    - Code split large component

---

## 🎯 SUMMARY

### Current State
- **Size:** 5751 lines (TOO LARGE)
- **Complexity:** Very High
- **Maintainability:** Low
- **Performance:** Medium (could degrade with more data)
- **Error Handling:** Poor
- **Test Coverage:** Unknown (likely 0%)

### Key Strengths
✅ Feature-rich report generation wizard  
✅ Good UX with multi-step flow  
✅ Auto-refresh history (10s polling)  
✅ localStorage caching for instant load  
✅ Comprehensive filter options

### Key Weaknesses
❌ Over-reliance on localStorage  
❌ Complex nested business logic  
❌ Poor error handling  
❌ Missing validation  
❌ Inefficient polling  
❌ Incomplete features (preview, slicing)  
❌ Hardcoded configuration  
❌ No unit tests

### Risk Assessment
**Overall Risk:** 🔴 **HIGH**

- Cache dependency could cause data inconsistency
- Complex logic prone to bugs
- Silent failures could confuse users
- Performance could degrade with scale

---

**END OF ANALYSIS**
