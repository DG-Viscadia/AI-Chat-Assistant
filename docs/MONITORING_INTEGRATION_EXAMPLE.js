// EXAMPLE: How to instrument Home.jsx with performance monitoring
// This shows the key changes needed - not the full file

// ========== ADD THESE IMPORTS AT TOP ==========
import { perfMonitor } from '../lib/monitoring/performanceMonitor';
import { storageMonitor } from '../lib/monitoring/storageMonitor';
import { monitorApiCall, monitorTransform, monitorJsonParse, monitorJsonStringify } from '../lib/monitoring/apiMonitor';

// ========== EXAMPLE 1: Monitor Page Load ==========
function HomePageBody() {
  // ... existing state ...

  useEffect(() => {
    const pageLoadId = perfMonitor.startOperation('Rendering', 'HomePage_Mount', { 
      email: userAttrs?.email,
      hasCache: welcomeHasCache
    });

    // Existing mount logic here...

    perfMonitor.endOperation(pageLoadId, { 
      success: true,
      cacheLoaded: welcomeHasCache
    });
  }, []);

  // ========== EXAMPLE 2: Monitor Cache Operations ==========
  
  // BEFORE:
  const cachedRecent = (() => {
    try {
      const raw = localStorage.getItem(cacheKey('recent'));
      const parsed = JSON.parse(raw);
      return parsed?.data ?? null;
    } catch {
      return null;
    }
  })();

  // AFTER:
  const cachedRecent = (() => {
    try {
      const raw = storageMonitor.getItem(cacheKey('recent')); // ✅ Monitored
      if (!raw) return null;
      const parsed = monitorJsonParse('cache_recent', raw); // ✅ Monitored
      return parsed?.data ?? null;
    } catch {
      return null;
    }
  })();

  // ========== EXAMPLE 3: Monitor API Calls ==========
  
  const fetchHomeData = async (isInitial = false) => {
    const fetchOpId = perfMonitor.startOperation('DataProcessing', 'fetchHomeData', { 
      isInitial, 
      email 
    });

    try {
      const token = await getAccessToken();
      
      // Recent Activity - BEFORE:
      // const actVal = await getRecentActivity(token, email);
      
      // Recent Activity - AFTER:
      const actVal = await monitorApiCall('getRecentActivity', 
        async () => await getRecentActivity(token, email),
        { email }
      );

      const normalized = Array.isArray(actVal?.value) ? actVal.value : [];
      
      // Transform - BEFORE:
      // const transformedData = normalized.map(item => ({ ... }));
      
      // Transform - AFTER:
      const transformedData = monitorTransform('transformRecentActivity', () => {
        return normalized.map(item => ({
          id: item.activity_id || item.id,
          text: item.description || item.text || '',
          date: item.timestamp || item.date || ''
        }));
      }, { inputCount: normalized.length });

      // Cache Write - BEFORE:
      // localStorage.setItem('home_cache:recent', JSON.stringify({ timestamp: Date.now(), data: transformedData }));
      
      // Cache Write - AFTER:
      const cacheData = { timestamp: Date.now(), data: transformedData };
      const jsonString = monitorJsonStringify('cache_recent', cacheData);
      storageMonitor.setItem('home_cache:recent', jsonString);

      // Favourites API
      const favVal = await monitorApiCall('getFavourites',
        async () => await getFavourites(token, email),
        { email }
      );

      const items = Array.isArray(favVal?.value) ? favVal.value : [];
      
      const keys = monitorTransform('transformFavourites', () => {
        const arr = items.slice().sort((a, b) => 
          (Number(a?.sort_order || 0) - Number(b?.sort_order || 0))
        );
        const result = [];
        for (const it of arr) {
          const slug = (it?.page_key || '').toString();
          const k = PAGE_KEY_SLUG_TO_KEY[slug];
          if (k && !result.includes(k)) result.push(k);
          if (result.length === 3) break;
        }
        return result;
      }, { inputCount: items.length });

      // Submission Tracking (Most Complex)
      const subVal = await monitorApiCall('getSubmissionTracking',
        async () => await getSubmissionTracking(token, email),
        { email }
      );

      const payload = monitorTransform('extractSubmissionPayload', () => {
        return (subVal && typeof subVal === 'object' && 'value' in subVal) 
          ? (subVal.value || {}) 
          : (subVal || {});
      });

      // Cache raw response
      const rawCacheData = { timestamp: Date.now(), data: subVal };
      const rawJsonString = monitorJsonStringify('cache_submission_raw', rawCacheData);
      storageMonitor.setItem('home_cache:submission_tracking_raw', rawJsonString);

      // Transform cycles
      const meta = Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : [];
      const cycleMeta = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];

      const transformedCycles = monitorTransform('transformCycles', () => {
        const formatDate = (iso) => {
          try {
            if (!iso) return '';
            const d = new Date(iso);
            if (isNaN(d.getTime())) return String(iso);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const day = String(d.getDate()).padStart(2, '0');
            return `${y}-${m}-${day}`;
          } catch {
            return String(iso || '');
          }
        };

        return meta.map((cycle) => {
          const cycleName = cycle?.cycle_name || cycle?.cycle || '';
          const assets = Array.isArray(cycle?.assets) ? cycle.assets : [];
          const gcmId = cycle?.gcm_id;
          
          let dueIso = cycle?.cycle_end_time || '';
          if (cycleMeta.length) {
            const match = cycleMeta.find(cm =>
              (cm?.gcm_id && gcmId && cm.gcm_id === gcmId) ||
              (cm?.cycle_name && cm.cycle_name === cycleName)
            );
            if (match?.cycle_end_time) dueIso = match.cycle_end_time;
          }
          
          const rows = assets
            .filter(a => String(a?.asset || '').toUpperCase() !== 'TOTAL' && String(a?.asset || '').trim() !== '-')
            .map(a => ({
              asset: a?.asset || '',
              sub: `${Number(a?.submitted_models || 0)}/${Number(a?.total_models || 0)}`,
            }));
          
          const totalRow = assets.find(a => String(a?.asset || '').toUpperCase() === 'TOTAL');
          const submitted = Number(totalRow?.submitted_models || 0);
          const total = Number(totalRow?.total_models || 0);
          
          return {
            uid: undefined,
            id: cycleName ? String(cycleName).replace(/\s+/g, '_') : cycleName,
            label: cycleName || '',
            due: formatDate(dueIso),
            submitted,
            total,
            rows,
          };
        });
      }, { inputCycles: meta.length, inputAssets: cycleMeta.length });

      // Cache transformed cycles
      const cyclesCacheData = { timestamp: Date.now(), data: transformedCycles };
      const cyclesJsonString = monitorJsonStringify('cache_cycles', cyclesCacheData);
      storageMonitor.setItem('home_cache:cycles', cyclesJsonString);

      perfMonitor.endOperation(fetchOpId, { 
        success: true,
        apiCalls: 3,
        totalRecords: normalized.length + items.length + meta.length
      });

    } catch (error) {
      perfMonitor.endOperation(fetchOpId, { 
        success: false, 
        error: error.message 
      });
      throw error;
    }
  };

  // ========== EXAMPLE 4: Monitor Background Tasks ==========
  
  useEffect(() => {
    // Interval-based refresh
    const refreshOpId = perfMonitor.startOperation('Rendering', 'HomePage_AutoRefresh', { 
      intervalMs: REFRESH_INTERVAL_MS 
    });

    const interval = setInterval(() => {
      fetchHomeData(false);
    }, REFRESH_INTERVAL_MS);

    perfMonitor.endOperation(refreshOpId, { 
      success: true,
      intervalSet: true
    });

    return () => {
      clearInterval(interval);
      perfMonitor.recordPhase(refreshOpId, 'cleanup_complete');
    };
  }, [email]);

  // ... rest of component
}

// ========== EXAMPLE 5: How to View Results ==========

/*
After navigating to Home page, open browser console and run:

1. View real-time performance:
   perfMonitor.printReport()

2. Get detailed data:
   const summary = perfMonitor.getSummary()
   console.table(summary.API.operations)
   console.table(summary.LocalStorage.operations)

3. Check localStorage usage:
   storageMonitor.getStats()

4. Export baseline data:
   const baseline = perfMonitor.exportData()
   console.log(JSON.stringify(baseline, null, 2))
   // Copy this to: baseline_home_before_optimization.json

5. Check specific operation:
   const apiOps = perfMonitor.getReport('API')
   console.log('Slowest API call:', apiOps.maxDuration + 'ms')
   console.log('Average API time:', apiOps.avgDuration + 'ms')

6. Clear and start fresh:
   perfMonitor.clear()
*/

// ========== EXPECTED CONSOLE OUTPUT ==========

/*
Example output when page loads:

🟢 [Rendering] START: HomePage_Mount { email: 'user@example.com', hasCache: true }
🟢 [LocalStorage] START: getItem { key: 'home_cache:recent', keyLength: 18 }
  ⏱️  [LocalStorage] PHASE: read_start (0ms)
  ⏱️  [LocalStorage] PHASE: read_complete (2ms) { found: true, valueLength: 5432 }
  ⏱️  [LocalStorage] PHASE: parse_start (2ms)
  ⏱️  [LocalStorage] PHASE: parse_complete (8ms) { type: 'object', keys: 2 }
🟢 [LocalStorage] END: getItem — 8.45ms

🟢 [DataProcessing] START: parse_cache_recent { inputSize: 5432, inputSizeKB: 5.3 }
🟢 [DataProcessing] END: parse_cache_recent — 5.23ms

🟢 [DataProcessing] START: fetchHomeData { isInitial: true, email: 'user@example.com' }
🟢 [API] START: getRecentActivity { email: 'user@example.com' }
  ⏱️  [API] PHASE: request_start (0ms)
  ⏱️  [API] PHASE: response_received (1245ms) { networkTime: 1245, hasData: true }
  ⏱️  [API] PHASE: response_parsed (1252ms) { responseSize: 5432, recordCount: 10 }
🟡 [API] END: getRecentActivity — 1252.34ms

🟢 [DataProcessing] START: transformRecentActivity { inputCount: 10 }
  ⏱️  [DataProcessing] PHASE: transform_start (0ms)
  ⏱️  [DataProcessing] PHASE: transform_complete (12ms) { outputSize: 987, outputCount: 10 }
🟢 [DataProcessing] END: transformRecentActivity — 12.45ms

🟢 [DataProcessing] START: stringify_cache_recent { type: 'object', keys: 2 }
🟢 [DataProcessing] END: stringify_cache_recent — 3.12ms { outputSize: 1023, outputSizeKB: 1.0 }

🟢 [LocalStorage] START: setItem { key: 'home_cache:recent', valueLength: 1023 }
  ⏱️  [LocalStorage] PHASE: json_detected (0ms) { type: 'object', dataSize: 2 }
  ⏱️  [LocalStorage] PHASE: write_start (0ms)
  ⏱️  [LocalStorage] PHASE: write_complete (5ms)
🟢 [LocalStorage] END: setItem — 5.67ms

🟢 [API] START: getFavourites { email: 'user@example.com' }
  ... (similar pattern)
🟡 [API] END: getFavourites — 890.23ms

🟢 [API] START: getSubmissionTracking { email: 'user@example.com' }
  ... (similar pattern)
🔴 [API] END: getSubmissionTracking — 2345.67ms

🟢 [DataProcessing] START: transformCycles { inputCycles: 6, inputAssets: 6 }
  ⏱️  [DataProcessing] PHASE: transform_start (0ms)
  ⏱️  [DataProcessing] PHASE: transform_complete (45ms) { outputSize: 3456, outputCount: 6 }
🟢 [DataProcessing] END: transformCycles — 45.23ms

🟡 [DataProcessing] END: fetchHomeData — 4567.89ms

🟢 [Rendering] END: HomePage_Mount — 4580.12ms

Then run: perfMonitor.printReport()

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
  P99: 2345.67ms
  Total: 4488.24ms

📈 LocalStorage (6 operations)
  Average: 8.95ms
  Min: 3.12ms
  Max: 15.67ms
  P50: 8.45ms
  P95: 15.67ms
  P99: 15.67ms
  Total: 53.70ms

📈 DataProcessing (8 operations)
  Average: 16.52ms
  Min: 3.12ms
  Max: 45.23ms
  P50: 12.45ms
  P95: 45.23ms
  P99: 45.23ms
  Total: 132.16ms

Key Findings:
- API calls take 98% of total time (4488ms / 4580ms)
- getSubmissionTracking is slowest (2345ms)
- LocalStorage ops are fast (<16ms each)
- Data transformations are efficient (<50ms)

OPTIMIZATION TARGETS:
1. 🔴 Reduce API calls (duplicate prevention, caching)
2. 🟡 Optimize getSubmissionTracking (heavy response)
3. 🟢 Current localStorage performance is acceptable
*/
