# Performance Baseline Collection Guide

## ✅ Integration Complete

Performance monitoring has been integrated into **Home.jsx**. All API calls, data transformations, and localStorage operations are now being tracked.

## 🎯 How to Collect Baseline Data

### Step 1: Start the Application

```powershell
# From project root
npm run dev
```

### Step 2: Navigate to Home Page

1. Open browser to `http://localhost:5173` (or your dev URL)
2. Log in to the application
3. Navigate to the Home page
4. Wait for all cards to load completely

### Step 3: Open Browser DevTools Console

Press `F12` or `Ctrl+Shift+I` to open DevTools, then click the **Console** tab.

### Step 4: View Performance Report

In the console, type and execute:

```javascript
perfMonitor.printReport()
```

**Expected Output:**
```
📊 PERFORMANCE REPORT
Generated: 2025-12-05T10:30:00.000Z
Total Operations: 18
Total Time: 4580.12ms

📈 API (3 operations)
  Average: 1496.08ms
  Min: 890.23ms
  Max: 2345.67ms
  P50: 1252.34ms
  P95: 2345.67ms
  Total: 4488.24ms

📈 LocalStorage (8 operations)
  Average: 8.95ms
  Min: 3.12ms
  Max: 15.67ms
  Total: 53.70ms

📈 DataProcessing (7 operations)
  Average: 16.52ms
  Min: 3.12ms
  Max: 45.23ms
  Total: 132.16ms
```

### Step 5: Get Detailed Breakdown

To see individual operations:

```javascript
// Get all operations by category
perfMonitor.getSummary()

// See API call details
console.table(perfMonitor.getReport('API').operations)

// See LocalStorage details
console.table(perfMonitor.getReport('LocalStorage').operations)

// See transformation details
console.table(perfMonitor.getReport('DataProcessing').operations)
```

### Step 6: Check LocalStorage Usage

```javascript
storageMonitor.getStats()
```

**Expected Output:**
```
LocalStorage Statistics:
- Total Keys: 8
- Total Size: 24.5 KB
- Average Value Size: 3.1 KB
- Largest Key: home_cache:submission_tracking_raw (12.3 KB)
- Operations: { reads: 12, writes: 8, totalReadTime: 45ms, totalWriteTime: 38ms }
```

### Step 7: Export Baseline Data

```javascript
// Export all performance data
const baseline = perfMonitor.exportData()

// Copy to clipboard
copy(JSON.stringify(baseline, null, 2))

// Or log to console
console.log(JSON.stringify(baseline, null, 2))
```

Then create a file: `baseline_home_before_optimization.json` and paste the data.

---

## 📋 What to Look For

### 🔴 Critical Issues (Need Immediate Attention)
- **API calls > 2000ms**: Very slow network requests
- **localStorage operations > 50ms**: Large data being stored
- **Transformations > 100ms**: Heavy data processing

### 🟡 Performance Concerns
- **API calls > 1000ms**: Moderately slow
- **localStorage operations > 20ms**: Moderate data size
- **Transformations > 50ms**: Some optimization possible

### 🟢 Acceptable Performance
- **API calls < 500ms**: Good
- **localStorage operations < 10ms**: Excellent
- **Transformations < 20ms**: Efficient

---

## 🧪 Testing Scenarios

### Test 1: Fresh Visit (No Cache)
1. Clear localStorage: `localStorage.clear()`
2. Refresh page
3. Run `perfMonitor.printReport()`
4. **Expected**: All 3 API calls fired, longer load time

### Test 2: Cached Visit (5-minute TTL valid)
1. Visit Home page
2. Wait 30 seconds
3. Navigate away (to another page)
4. Navigate back to Home
5. Run `perfMonitor.printReport()`
6. **Expected**: No API calls, instant load from cache

### Test 3: Stale Cache (After 5+ minutes)
1. Visit Home page
2. Wait 6 minutes
3. Run `perfMonitor.printReport()`
4. **Expected**: Background refresh triggered, API calls made

### Test 4: Auto-Refresh Interval
1. Visit Home page and wait
2. After 5 minutes, check console for: `[Home] interval refresh tick`
3. Run `perfMonitor.printReport()`
4. **Expected**: See new API operations from auto-refresh

---

## 📊 Baseline Metrics to Document

Create a spreadsheet or document with these values:

| Metric | Value | Notes |
|--------|-------|-------|
| **Page Load Time** | ___ms | Total time from mount to data displayed |
| **API: getRecentActivity** | ___ms | Average response time |
| **API: getFavourites** | ___ms | Average response time |
| **API: getSubmissionTracking** | ___ms | Average response time (usually slowest) |
| **Transform: Recent Activity** | ___ms | Data mapping time |
| **Transform: Favourites** | ___ms | Sorting & filtering time |
| **Transform: Cycles** | ___ms | Complex nested transformation |
| **LocalStorage: Write Recent** | ___ms | JSON stringify + write |
| **LocalStorage: Write Cycles** | ___ms | JSON stringify + write (largest) |
| **LocalStorage: Read Recent** | ___ms | Read + JSON parse |
| **Total localStorage Size** | ___KB | From `storageMonitor.getStats()` |
| **Cache Hit Rate** | __% | (Cached loads / Total loads) × 100 |

---

## 🎨 Console Output Legend

**Color Indicators:**
- 🟢 **Green**: Operation < 100ms (Fast)
- 🟡 **Yellow**: Operation 100-500ms (Medium)
- 🔴 **Red**: Operation > 500ms (Slow - needs optimization)

**Log Prefixes:**
- `[API] START: getRecentActivity` → API call beginning
- `⏱️ [API] PHASE: response_received (1245ms)` → Network complete
- `[API] END: getRecentActivity — 1252.34ms` → Total API time
- `[DataProcessing] START: transformRecentActivity` → Transform start
- `[LocalStorage] START: setItem` → Storage write start

---

## 🔍 Quick Diagnostics

### If no logs appear:
1. Check browser console for import errors
2. Verify monitoring files exist in `src/lib/monitoring/`
3. Check network tab for failed module loads

### If "perfMonitor is not defined":
```javascript
// Try accessing through window
window.perfMonitor = perfMonitor
```

### To reset monitoring data:
```javascript
perfMonitor.clear()
```

### To see real-time logs:
- Open console **before** navigating to Home page
- Watch live performance logs as page loads
- Green/yellow/red color codes show speed at a glance

---

## 📝 Sample Baseline Report Format

```markdown
# Home Page Performance Baseline
Date: 2025-12-05
Environment: Development
Network: Fast 3G throttled

## Summary
- Total Page Load: 4,580ms
- API Calls: 3 (4,488ms total)
- LocalStorage Ops: 8 (54ms total)
- Data Transforms: 7 (132ms total)

## API Performance
1. getSubmissionTracking: 2,345ms ⚠️ SLOWEST
2. getRecentActivity: 1,252ms
3. getFavourites: 890ms

## LocalStorage Performance
- All operations < 20ms ✅
- Largest write: submission_tracking_raw (12.3KB, 15ms)
- Total cache size: 24.5KB

## Optimization Priorities
1. 🔴 Reduce getSubmissionTracking response time
2. 🟡 Implement request deduplication
3. 🟡 Add batch localStorage writes
4. 🟢 Current transform performance acceptable
```

---

## 🚀 Next Steps

After collecting baseline:

1. **Document current performance** (save console output + screenshots)
2. **Identify bottlenecks** (slowest API, largest localStorage)
3. **Review `DATA_PROCESSING_AUDIT.md`** (47 issues catalogued)
4. **Begin Week 1 optimizations**:
   - Remove duplicate localStorage writes
   - Add request deduplication
   - Implement batch operations
5. **Re-measure after optimizations** (compare before/after)

---

## 📞 Quick Commands Reference

```javascript
// Main report
perfMonitor.printReport()

// Category-specific
perfMonitor.getReport('API')
perfMonitor.getReport('LocalStorage')
perfMonitor.getReport('DataProcessing')

// Storage analysis
storageMonitor.getStats()

// Export data
perfMonitor.exportData()

// Clear and restart
perfMonitor.clear()
```

**Ready to measure!** 🎯
