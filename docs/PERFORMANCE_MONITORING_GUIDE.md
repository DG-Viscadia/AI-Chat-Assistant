# 📊 Performance Monitoring Setup Guide

## Quick Start

The performance monitoring system is now installed and ready to measure:
- ✅ **API Call Times** (network + parsing)
- ✅ **LocalStorage Operations** (read/write/parse/stringify)
- ✅ **Data Processing** (transformations, filtering, mapping)
- ✅ **UI Rendering** (component mount, hydration)

## 🚀 How to Use

### 1. View Current Performance

Open browser console and run:

```javascript
// View live performance report
perfMonitor.printReport()

// Get detailed summary
const summary = perfMonitor.getSummary()
console.log(summary)

// Export all data to JSON
const data = perfMonitor.exportData()
console.log(JSON.stringify(data, null, 2))

// View localStorage stats
storageMonitor.getStats()
```

### 2. Integration Examples

#### Monitor API Calls (in apiService.js or components)

```javascript
import { monitorApiCall } from '@/lib/monitoring/apiMonitor';

// Wrap existing API call
export async function getRecentActivity(token, email) {
  return monitorApiCall('getRecentActivity', async () => {
    const response = await fetch(`${API_BASE_URL}/users/${email}/recents`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return response.json();
  }, { email });
}
```

#### Monitor LocalStorage Operations

```javascript
import { storageMonitor } from '@/lib/monitoring/storageMonitor';

// Instead of:
localStorage.getItem('home_cache:recent')
localStorage.setItem('home_cache:recent', JSON.stringify(data))

// Use:
storageMonitor.getItem('home_cache:recent')
storageMonitor.setItem('home_cache:recent', JSON.stringify(data))
```

#### Monitor Data Transformations

```javascript
import { monitorTransform } from '@/lib/monitoring/apiMonitor';

// Wrap transformation logic
const transformedCycles = monitorTransform('transformCycles', () => {
  return meta.map(cycle => ({
    id: cycle.cycle_name,
    label: cycle.cycle_name,
    // ... transformation logic
  }));
}, { inputCount: meta.length });
```

#### Monitor JSON Operations

```javascript
import { monitorJsonParse, monitorJsonStringify } from '@/lib/monitoring/apiMonitor';

// Instead of:
const data = JSON.parse(rawString)
const jsonString = JSON.stringify(data)

// Use:
const data = monitorJsonParse('cacheData', rawString)
const jsonString = monitorJsonStringify('cacheData', data)
```

## 📈 Example Integration (Home.jsx)

See the modified Home.jsx for a complete example. Key changes:

1. **Import monitors:**
```javascript
import { perfMonitor } from '../lib/monitoring/performanceMonitor';
import { storageMonitor } from '../lib/monitoring/storageMonitor';
import { monitorApiCall, monitorTransform } from '../lib/monitoring/apiMonitor';
```

2. **Track page load:**
```javascript
useEffect(() => {
  const pageLoadId = perfMonitor.startOperation('Rendering', 'HomePage_Load', { email });
  // ... component logic
  perfMonitor.endOperation(pageLoadId, { success: true });
}, []);
```

3. **Monitor API calls:**
```javascript
const actVal = await monitorApiCall('getRecentActivity', 
  async () => await getRecentActivity(token, email),
  { email }
);
```

4. **Monitor transformations:**
```javascript
const transformedData = monitorTransform('transformRecentActivity', () => {
  return normalized.map(item => ({
    id: item.activity_id || item.id,
    text: item.description || item.text || '',
    date: item.timestamp || item.date || ''
  }));
}, { inputCount: normalized.length });
```

5. **Monitor localStorage:**
```javascript
storageMonitor.setItem(cacheKey('recent'), JSON.stringify({ timestamp: Date.now(), data: transformedData }));
const cached = storageMonitor.getItem(cacheKey('recent'));
```

## 📊 Reading the Reports

### Console Output Format

```
🟢 [API] START: getRecentActivity { email: 'user@example.com' }
  ⏱️  [API] PHASE: request_start (0ms)
  ⏱️  [API] PHASE: response_received (1245ms) { networkTime: 1245, hasData: true }
  ⏱️  [API] PHASE: response_parsed (1250ms) { responseSize: 5432, recordCount: 10 }
🟢 [API] END: getRecentActivity — 1252.34ms
┌─────────┬──────────────────────┬──────────┐
│ (index) │         name         │ duration │
├─────────┼──────────────────────┼──────────┤
│    0    │   'request_start'    │    0     │
│    1    │ 'response_received'  │ 1245.12  │
│    2    │  'response_parsed'   │   7.22   │
└─────────┴──────────────────────┴──────────┘
Metadata: { email: 'user@example.com' }
Result: { success: true, networkTime: 1245, responseSize: 5432, recordCount: 10 }
```

### Performance Report

```javascript
perfMonitor.printReport()

// Output:
📊 PERFORMANCE REPORT
Generated: 2025-12-05T10:30:00.000Z
Total Operations: 45
Total Time: 12453.23ms

📈 API (8 operations)
  Average: 1245.34ms
  Min: 567.12ms
  Max: 2345.67ms
  P50: 1234.56ms
  P95: 2100.45ms
  P99: 2300.12ms
  Total: 9962.72ms

📈 LocalStorage (18 operations)
  Average: 45.23ms
  Min: 2.34ms
  Max: 156.78ms
  P50: 34.12ms
  P95: 120.45ms
  P99: 145.23ms
  Total: 814.14ms

📈 DataProcessing (15 operations)
  Average: 78.45ms
  Min: 5.12ms
  Max: 234.56ms
  P50: 67.34ms
  P95: 189.23ms
  P99: 220.12ms
  Total: 1176.75ms
```

## 🎯 Next Steps

### Current Baseline Measurement (Week 1)

1. **Add monitoring to all pages:**
   - ✅ Home.jsx (example provided)
   - ⏳ UserManagement.jsx
   - ⏳ AccessManagement.jsx
   - ⏳ CycleManagement.jsx
   - ⏳ SubmissionTracking.jsx

2. **Test each page and collect data:**
   ```javascript
   // On each page, after using it:
   const report = perfMonitor.printReport()
   const data = perfMonitor.exportData()
   
   // Copy to file for baseline
   // Save as: baseline_home_2025-12-05.json
   ```

3. **Identify bottlenecks:**
   - Look for operations > 500ms
   - Check localStorage operations > 50ms
   - Find API calls > 1000ms
   - Spot duplicate operations

### After Optimization (Week 2-4)

1. **Re-run measurements** with same process
2. **Compare before/after** reports
3. **Document improvements** in percentages

## 🔧 Troubleshooting

### Monitor not showing data?

Check if monitoring is enabled:
```javascript
perfMonitor.setEnabled(true)
storageMonitor.setEnabled(true)
```

### Too much console output?

Disable logging but keep measuring:
```javascript
perfMonitor.setEnabled(false) // Still measures, but doesn't log
// Then view report when ready:
perfMonitor.printReport()
```

### Clear history?

```javascript
perfMonitor.clear()
```

## 📝 Notes

- Monitoring adds ~1-2ms overhead per operation (negligible)
- All timings use `performance.now()` for high precision
- Data is kept in memory (last 1000 operations)
- Console access via `window.perfMonitor` and `window.storageMonitor`
- Production-ready: can be enabled/disabled without code changes
