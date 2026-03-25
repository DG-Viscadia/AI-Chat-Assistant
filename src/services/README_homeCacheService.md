# Home Cache Service - Documentation

## Overview

The `homeCacheService.js` provides centralized cache management for all Home page data, including:
- User lists
- User access permissions
- Recent activity
- Submission tracking (cycles)
- Favourites
- User profile data

## Features

✅ **Centralized Cache Management** - All localStorage operations in one place
✅ **Auto-Refresh** - Automatically refreshes caches every 5 minutes
✅ **Cache Versioning** - Schema versioning (v2) to invalidate old caches
✅ **TTL Support** - 5-minute cache validity with configurable TTL
✅ **Error Handling** - Graceful error handling with detailed logging
✅ **Data Normalization** - Consistent data format across the app

## API Reference

### Cache Keys

```javascript
import { CACHE_KEYS } from '../services/homeCacheService';

CACHE_KEYS.USERS_LIST           // 'users_list_raw'
CACHE_KEYS.USER_ACCESS          // 'user_access_list_raw'
CACHE_KEYS.RECENT_ACTIVITY      // 'recent'
CACHE_KEYS.CYCLES               // 'cycles'
CACHE_KEYS.FAVOURITES           // 'favourites'
CACHE_KEYS.SUBMISSION_TRACKING  // 'submission_tracking_raw'
CACHE_KEYS.WELCOME              // 'welcome'
CACHE_KEYS.USER_PROFILE         // 'user_profile'
```

### Fetch and Cache Functions

#### `fetchAndCacheUsers(token)`
Fetches users from API and caches normalized data.

```javascript
const users = await fetchAndCacheUsers(token);
// Returns: Array of normalized user objects
```

#### `fetchAndCacheUserAccess(token)`
Fetches user access permissions and caches them.

```javascript
const access = await fetchAndCacheUserAccess(token);
```

#### `fetchAndCacheRecentActivity(token, email)`
Fetches recent activity and caches it.

```javascript
const activity = await fetchAndCacheRecentActivity(token, email);
```

#### `fetchAndCacheSubmissionTracking(token, email)`
Fetches submission tracking data and caches transformed cycles.

```javascript
const cycles = await fetchAndCacheSubmissionTracking(token, email);
```

#### `fetchAndCacheFavourites(token, email, pageKeyMapping)`
Fetches favourites and caches them.

```javascript
const PAGE_KEY_MAPPING = {
  'user-management': 'um',
  'access-management': 'am',
  // ... more mappings
};
const favs = await fetchAndCacheFavourites(token, email, PAGE_KEY_MAPPING);
```

### Cache Read/Write Functions

#### `getCachedData(key, ignoreTTL = false)`
Reads data from cache.

```javascript
// With TTL check (returns null if expired)
const data = getCachedData(CACHE_KEYS.RECENT_ACTIVITY);

// Ignore TTL (for instant rendering)
const data = getCachedData(CACHE_KEYS.RECENT_ACTIVITY, true);
```

#### `invalidateCache(key)`
Clears a specific cache entry.

```javascript
invalidateCache(CACHE_KEYS.USERS_LIST);
```

#### `invalidateAllCaches(exceptEmail = null)`
Clears all home caches, optionally preserving caches for a specific email.

```javascript
// Clear all caches
invalidateAllCaches();

// Clear all except current user's caches
invalidateAllCaches('user@example.com');
```

### Auto-Refresh Functions

#### `startAutoRefresh(getToken, getEmail, pageKeyMapping)`
Starts automatic cache refresh every 5 minutes.

```javascript
const getToken = async () => await getAccessToken();
const getEmail = async () => appStore.getState()?.auth?.userAttributes?.email;

const cleanup = startAutoRefresh(getToken, getEmail, PAGE_KEY_MAPPING);

// Later, to stop:
cleanup();
```

#### `stopAutoRefresh()`
Stops the auto-refresh interval.

```javascript
stopAutoRefresh();
```

#### `isAutoRefreshActive()`
Checks if auto-refresh is currently running.

```javascript
if (isAutoRefreshActive()) {
  console.log('Auto-refresh is active');
}
```

#### `refreshAllCaches(token, email, pageKeyMapping)`
Manually triggers a full cache refresh.

```javascript
const result = await refreshAllCaches(token, email, PAGE_KEY_MAPPING);
// Returns: { recentActivity, cycles, favourites, users, access }
```

### Utility Functions

#### `isCacheFresh(key)`
Checks if cache exists and is within TTL.

```javascript
if (isCacheFresh(CACHE_KEYS.USERS_LIST)) {
  console.log('Cache is fresh');
}
```

#### `getCacheAge(key)`
Gets cache age in milliseconds.

```javascript
const age = getCacheAge(CACHE_KEYS.USERS_LIST);
console.log(`Cache is ${age}ms old`);
```

## Usage Examples

### Basic Usage in Home.jsx

```javascript
import { useEffect } from 'react';
import { 
  startAutoRefresh,
  getCachedData,
  CACHE_KEYS 
} from '../services/homeCacheService';
import { getAccessToken } from '../api/auth';
import { store as appStore } from '../store';

function Home() {
  const PAGE_KEY_MAPPING = {
    'user-management': 'um',
    'access-management': 'am',
    // ... more mappings
  };

  // Set up auto-refresh
  useEffect(() => {
    const getToken = async () => await getAccessToken();
    const getEmail = async () => appStore.getState()?.auth?.userAttributes?.email;
    
    const cleanup = startAutoRefresh(getToken, getEmail, PAGE_KEY_MAPPING);
    
    return cleanup; // Cleanup on unmount
  }, []);

  // Load cached data immediately
  useEffect(() => {
    const cachedCycles = getCachedData(CACHE_KEYS.CYCLES, true);
    if (cachedCycles) {
      setCyclesData(cachedCycles);
    }
  }, []);

  return <div>...</div>;
}
```

### Cache Invalidation in UserManagement.jsx

```javascript
import { invalidateCache, CACHE_KEYS } from '../services/homeCacheService';

// After user creation/update/delete
const handleUserCreated = async () => {
  // ... API call
  
  // Invalidate users cache
  invalidateCache(CACHE_KEYS.USERS_LIST);
  
  // Home.jsx will fetch fresh data on next visit
};
```

## Cache Flow

```
┌─────────────────────────────────────────────────────────────┐
│ 1. User visits Home page                                     │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. startAutoRefresh() is called                             │
│    → Immediately fetches fresh data                          │
│    → Caches all data in localStorage                         │
│    → Sets up 5-minute interval                               │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. getCachedData() loads data for instant rendering         │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ 4. Every 5 minutes: refreshAllCaches() runs in background   │
│    → Fetches fresh data from all APIs                        │
│    → Updates localStorage caches                             │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ 5. User performs action in UserManagement                   │
│    → invalidateCache(CACHE_KEYS.USERS_LIST)                 │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ 6. User returns to Home                                      │
│    → Auto-refresh detects stale/missing cache               │
│    → Fetches fresh data immediately                          │
└─────────────────────────────────────────────────────────────┘
```

## Configuration

```javascript
const CACHE_VERSION = 'v2';           // Schema version
const CACHE_TTL_MS = 5 * 60 * 1000;   // 5 minutes
const CACHE_PREFIX = 'home_cache:';   // localStorage key prefix
```

## Console Logging

The service provides detailed console logs for debugging:

- `[HomeCache] Cached users list { count: 50 }`
- `[HomeCache] Starting cache refresh...`
- `[HomeCache] Cache refresh complete { duration: '1234ms', ... }`
- `[HomeCache] Auto-refresh started (interval: 5 minutes)`
- `[HomeCache] Cleared cache: users_list_raw`

## Benefits

1. **Single Source of Truth** - All cache logic in one place
2. **Easy Maintenance** - Update cache logic without touching components
3. **Automatic Refresh** - No manual refresh needed
4. **Consistent Data** - Same normalization across the app
5. **Better Performance** - Instant rendering with cached data
6. **Error Resilience** - Graceful degradation on API failures

## Migration Guide

### Before (Manual localStorage)

```javascript
// Home.jsx
try {
  const raw = localStorage.getItem('home_cache:users_list_raw');
  const parsed = JSON.parse(raw);
  // ... manual normalization
} catch { }
```

### After (Using Service)

```javascript
// Home.jsx
import { getCachedData, CACHE_KEYS } from '../services/homeCacheService';

const users = getCachedData(CACHE_KEYS.USERS_LIST, true);
```

Much cleaner and easier to maintain! 🎉
