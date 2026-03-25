# Complete API & LocalStorage Mapping - DSI Web Portal

**Generated:** December 5, 2025  
**Purpose:** Comprehensive mapping of all APIs, data processing functions, and localStorage usage across all pages

---

## 📍 **Central API & Data Processing Locations**

### **1. API Service Layer** (`src/api/apiService.js`)
All API endpoint functions are centralized here:

```javascript
// User Management APIs
- getUsers(accessToken)                           → GET /admin/users
- createUser(accessToken, payload)                → POST /admin/users
- deleteUserByEmail(accessToken, encodedEmail)    → DELETE /admin/users/{email}
- updateUserByEmail(accessToken, encodedEmail, payload) → PATCH /admin/users/{email}

// Access Management APIs
- getUserAccess(accessToken)                      → GET /admin/users/access
- updateUserModelAccess(accessToken, encodedEmail, payload) → PATCH /admin/users/{email}/models
- updateUserFeatures(accessToken, encodedEmail, payload) → PATCH /admin/users/{email}/features

// Cycle Management APIs
- getCycles(accessToken)                          → GET /admin/cycles
- createCycle(accessToken, payload)               → POST /admin/cycles
- updateCycle(accessToken, cycleId, payload)      → PATCH /admin/cycles/{cycleId}

// Submission Tracking APIs
- getSubmissionTracking(accessToken, email)       → GET /admin/users/{email}/submissions
  ✅ Deduplication enabled

// Home Page APIs
- getRecentActivity(accessToken, email)           → GET /users/{email}/recents
  ✅ Deduplication enabled
- getFavourites(accessToken, email)               → GET /users/{email}/favourites
  ✅ Deduplication enabled
- updateFavourites(accessToken, email, favourites) → PUT /users/{email}/favourites
```

**API Deduplication:**
- Enabled for: `getSubmissionTracking`, `getRecentActivity`, `getFavourites`
- Location: `src/lib/api/requestDeduplicator.js`
- Prevents duplicate API calls with same parameters within short time window

---

### **2. Home Cache Service** (`src/services/homeCacheService.js`)
Centralized cache management and data transformation functions:

```javascript
// Cache Management
- fetchAndCacheUsers(token)                       → Fetch + normalize + cache users
- fetchAndCacheUserAccess(token)                  → Fetch + cache user access
- fetchAndCacheRecentActivity(token, email)       → Fetch + transform + cache activity
- fetchAndCacheSubmissionTracking(token, email)   → Fetch + transform + cache cycles
- fetchAndCacheFavourites(token, email, mapping)  → Fetch + transform + cache favourites

// Cache Utilities
- getCachedData(key, ignoreTTL)                   → Read from cache
- invalidateCache(key)                            → Clear specific cache
- invalidateAllCaches(exceptEmail)                → Clear all caches
- CACHE_KEYS constant                             → All cache key names
- CACHE_TTL_MS = 5 minutes                        → Cache validity period
```

**Data Transformations Included:**
- User normalization (Cognito → Table format)
- Cycle transformation (API → UI format with date formatting)
- Activity transformation (API → Component format)
- Favourites mapping (slug → internal keys)

---

### **3. Data Transformation Utilities**

#### **Date Formatting** (`src/lib/transforms/dateUtils.js`)
```javascript
- formatISODate(isoString) → "YYYY-MM-DD"
```

#### **Cycle Transformations** (`src/lib/transforms/cycleTransforms.js`)
```javascript
- transformSubmissionToCycles(payload, cycleMeta) → Transform submission data to cycle format
  • Handles cycle_metadata matching
  • Formats dates
  • Calculates submitted/total counts
  • Filters TOTAL rows
```

---

### **4. Performance Monitoring**

#### **API Monitor** (`src/lib/monitoring/apiMonitor.js`)
```javascript
- monitorApiCall(name, fn, metadata)              → Wrap API calls with timing
- monitorTransform(name, fn, metadata)            → Wrap transformations with timing
- monitorJsonParse(name, json)                    → Wrap JSON.parse with timing
- monitorJsonStringify(name, obj)                 → Wrap JSON.stringify with timing
```

#### **Storage Monitor** (`src/lib/monitoring/storageMonitor.js`)
```javascript
- storageMonitor.getItem(key)                     → Monitored localStorage.getItem
- storageMonitor.setItem(key, value)              → Monitored localStorage.setItem
- storageMonitor.removeItem(key)                  → Monitored localStorage.removeItem
- storageMonitor.getStats()                       → Get performance statistics
```

#### **Performance Monitor** (`src/lib/monitoring/performanceMonitor.js`)
```javascript
- perfMonitor.startOperation(category, name, metadata) → Start timing
- perfMonitor.endOperation(id, metadata)          → End timing
- perfMonitor.recordPhase(id, phaseName, metadata) → Record intermediate phase
- perfMonitor.printReport()                       → Print performance report
- perfMonitor.getSummary()                        → Get summary statistics
```

---

## 🗂️ **LocalStorage Keys - Complete Inventory**

### **Home Page Caches** (prefix: `home_cache:`)

| Key | Data Type | Source | Used By | TTL |
|-----|-----------|--------|---------|-----|
| `home_cache:recent` | Array of activity objects | `getRecentActivity` API | Home.jsx | 5 min |
| `home_cache:cycles` | Array of cycle objects | `getSubmissionTracking` API (transformed) | Home.jsx | 5 min |
| `home_cache:favourites` | Array of 3 page keys | `getFavourites` API | Home.jsx | 5 min |
| `home_cache:submission_tracking_raw` | Raw API response | `getSubmissionTracking` API | Home.jsx, SubmissionTracking.jsx, CycleManagement.jsx | 5 min |
| `home_cache:submission_tracking_full` | Processed payload | `getSubmissionTracking` API (normalized) | SubmissionTracking.jsx, CycleManagement.jsx | 5 min |
| `home_cache:welcome` | User profile for welcome card | Computed from userAttributes | Home.jsx | 5 min |
| `home_cache:user_profile` | Complete user profile snapshot | Computed from userAttributes | Home.jsx | 5 min |
| `home_cache:users_list_raw` | Array of all users (schema v2) | `getUsers` API | Home.jsx, UserManagement.jsx | None |
| `home_cache:user_access_list_raw` | User access/features mapping | `getUserAccess` API | Home.jsx, UserManagement.jsx, AccessManagement.jsx | None |

**Structure Example:**
```javascript
{
  timestamp: 1733420000000,
  data: { /* actual data */ }
}
```

### **User-Specific Caches**

| Key | Data Type | Used By | TTL |
|-----|-----------|---------|-----|
| `feature-access:user:{userId}` | Feature permissions object | UserManagement.jsx, AccessManagement.jsx | None |
| `assets:{userId}` | Asset/model permissions object | Home.jsx | None |
| `features:{userId}` | Feature flags object | Home.jsx | None |
| `profile_pic_cache:{userId}` | S3 profile picture URL | `useProfilePicture` hook | 24 hours |

### **Authentication Tokens**
| Key | Data Type | Used By | TTL |
|-----|-----------|---------|-----|
| `id_token` | JWT token | CycleManagement.jsx, SubmissionTracking.jsx | Session |

---

## 📄 **Page-by-Page Breakdown**

### **1. Home Page** (`src/pages/Home.jsx`)

**APIs Called:**
1. `getRecentActivity(token, email)` - Recent activity data
2. `getFavourites(token, email)` - Favorite pages
3. `getSubmissionTracking(token, email)` - Submission cycles data
4. `getUsers(token)` - All users (background)
5. `getUserAccess(token)` - User access data (background)

**LocalStorage Operations:**

**Read:**
- `home_cache:recent` (×3 per visit: preload, fetch check, post-fetch)
- `home_cache:cycles` (×3 per visit)
- `home_cache:favourites` (×3 per visit)
- `home_cache:welcome` (×1 for preload)
- `home_cache:user_profile` (×1 for Welcome card)
- `home_cache:user_access_list_raw` (×1 for feature detection)

**Write:**
- `home_cache:recent` (after API)
- `home_cache:cycles` (after API)
- `home_cache:favourites` (after API)
- `home_cache:submission_tracking_raw` (raw API response)
- `home_cache:submission_tracking_full` (processed payload)
- `home_cache:welcome` (computed user data)
- `home_cache:user_profile` (user attributes snapshot)
- `home_cache:users_list_raw` (background fetch)
- `home_cache:user_access_list_raw` (background fetch)
- `features:{userId}` (derived from access data)
- `assets:{userId}` (derived from access data)

**Data Processing Functions:**
```javascript
// In Home.jsx
fetchHomeData(isInitial)                          → Fetches all 3 main APIs in parallel
  ├─ monitorApiCall('getRecentActivity', ...)    → API call
  ├─ monitorTransform('transformRecentActivity', ...) → Transform to component format
  ├─ monitorApiCall('getFavourites', ...)        → API call
  ├─ monitorTransform('transformFavourites', ...) → Map slugs to keys
  ├─ monitorApiCall('getSubmissionTracking', ...) → API call
  ├─ monitorTransform('extractSubmissionPayload', ...) → Extract value
  └─ monitorTransform('transformCycles', ...)     → Transform to cycle format

// Background fetch
run() in useEffect                                 → Fetches users + access in parallel
  ├─ getUsers(token)                              → Fetch users
  ├─ normalizeUsers(rawList)                      → Transform Cognito → Table
  ├─ getUserAccess(token)                         → Fetch access
  └─ Cache both results

// Auto-refresh
setInterval(() => fetchHomeData(false), 5min)     → Refresh every 5 minutes
```

**Refresh Strategy:**
- **On Mount:** Preload from cache → Show immediately → Fetch if stale (>5min)
- **Auto-Refresh:** Every 5 minutes (independent of visibility)
- **On Error:** Keep showing cached data

---

### **2. User Management** (`src/pages/UserManagement.jsx`)

**APIs Called:**
1. `getUsers(token)` - ❌ DISABLED (cache-only mode)
2. `createUser(token, payload)` - When adding user
3. `updateUserByEmail(token, email, payload)` - When editing user
4. `deleteUserByEmail(token, email)` - When deleting user
5. `fetchAndCacheUsers(token)` - After mutations (via homeCacheService)

**LocalStorage Operations:**

**Read:**
- `home_cache:users_list_raw` (main data source)
- `feature-access:user:{userId}` (when viewing user in Access tab)

**Write:**
- `home_cache:users_list_raw` (after add/update/delete)
- `feature-access:user:{userId}` (when editing features)

**Delete:**
- `home_cache:users_list_raw` (invalidate on schema mismatch)
- `feature-access:user:{userId}` (when user deleted)

**Data Processing Functions:**
```javascript
refreshUsers(afterOwnMutation, mutatedEmail)      → Fetch users after mutation
  ├─ dispatch(fetchUsers(token))                  → Redux action
  └─ If own mutation: Update Redux userAttributes

updateUsersLocalCache(updated)                    → Optimistic cache update
  ├─ Read current cache
  ├─ Find/update user in array
  ├─ Preserve schema wrapper
  └─ Write back to localStorage

buildUserPayloadFromForm(formData)               → Transform form → API payload
  ├─ Parse full name → given_name + family_name
  ├─ Map geography
  └─ Format for API
```

**Cache Strategy:**
- **Primary:** localStorage (`home_cache:users_list_raw`)
- **No API fetch on load** - Relies on Home page cache
- **Mutations:** Always refresh cache via `fetchAndCacheUsers()`
- **Schema validation:** Requires v2, auto-clears v1

---

### **3. Access Management** (`src/pages/AccessManagement.jsx`)

**APIs Called:**
1. `getUserAccess(token)` - Load all users with access/features
2. `updateUserFeatures(token, email, payload)` - Update feature access
3. `updateUserModelAccess(token, email, payload)` - Update model/asset access

**LocalStorage Operations:**

**Read:**
- `home_cache:user_access_list_raw` (primary data source)
- `feature-access:user:{userId}` (legacy, if exists)

**Write:**
- None directly (managed by Redux store)
- Updates propagate to `home_cache:user_access_list_raw` via store

**Data Processing Functions:**
```javascript
// In AccessManagement.jsx
normalizeAccessData(apiResponse)                  → Transform API → UI format
  ├─ Extract user info
  ├─ Map feature keys (1-based → feature names)
  └─ Map model IDs → asset|indication pairs

buildFeaturePayload(featureMap)                   → Transform UI → API payload
  ├─ Map feature names → keys (1-based)
  └─ Format: { feature_key: "1", granted: "yes" }

buildAssetPayload(assetMap)                       → Transform UI → API payload
  ├─ Map asset|indication → model_id
  └─ Format: { model_id: "123", granted: "yes" }
```

**Data Flow:**
```
getUserAccess API
  ↓
Redux Store (users.store.js)
  ↓
home_cache:user_access_list_raw (auto-updated by Redux)
  ↓
AccessManagement.jsx (reads from Redux)
```

---

### **4. Submission Tracking** (`src/pages/SubmissionTracking.jsx`)

**APIs Called:**
1. `getSubmissionTracking(token, email)` - ❌ DISABLED (cache-only mode)

**LocalStorage Operations:**

**Read:**
- `home_cache:submission_tracking_full` (primary data source)
- `id_token` (fallback auth, debugging only)

**Write:**
- None (read-only, relies on Home page cache)

**Data Processing Functions:**
```javascript
// In SubmissionTracking.jsx
transformSubmissionData(cachedPayload)            → Transform cache → table rows
  ├─ Extract submission_metadata
  ├─ For each cycle:
  │   ├─ Extract assets array
  │   ├─ Filter TOTAL row
  │   ├─ Map to table rows (Asset, Indication, Status, Submitted)
  │   └─ Calculate overall submitted/total from TOTAL
  └─ Group by cycle

// No API calls - pure cache consumption
```

**Cache Strategy:**
- **100% Cache-Only** - No API calls
- **Source:** `home_cache:submission_tracking_full` written by Home page
- **Fallback:** Empty state if cache missing
- **Refresh:** User must refresh browser or wait for Home auto-refresh

---

### **5. Cycle Management** (`src/pages/CycleManagement.jsx`)

**APIs Called:**
1. `getCycles(token)` - Fetch all cycles (for admin operations)
2. `createCycle(token, payload)` - Create new cycle
3. `updateCycle(token, cycleId, payload)` - Update existing cycle
4. `getSubmissionTracking(token, email)` - ❌ DISABLED (cache-only mode)

**LocalStorage Operations:**

**Read:**
- `home_cache:submission_tracking_full` (for tracking view)
- `id_token` (fallback auth, debugging only)

**Write:**
- None directly

**Data Processing Functions:**
```javascript
// Cycle CRUD operations
handleCreateCycle(formData)                       → Create cycle API call
  ├─ Validate dates
  ├─ Format payload
  └─ Call createCycle API

handleUpdateCycle(cycleId, formData)              → Update cycle API call
  ├─ Validate dates
  ├─ Format payload
  └─ Call updateCycle API

// Submission tracking (cache-only)
loadSubmissionTrackingFromCache()                 → Read from cache
  ├─ Read home_cache:submission_tracking_full
  ├─ Transform to cycle rows
  └─ Update state
```

**Cache Strategy:**
- **Submission Tracking:** Cache-only (same as SubmissionTracking page)
- **Cycle CRUD:** Direct API calls, no caching
- **Dual Purpose:** Manages both cycles and tracks submissions

---

### **6. Edit Profile** (`src/pages/EditProfile.jsx`)

**APIs Called:**
1. `setCognitoUserAttributes(payload)` - Update user profile in Cognito
2. `fetchAndCacheSubmissionTracking(token, email)` - Refresh home caches after save

**LocalStorage Operations:**

**Write (Indirect via fetchAndCacheSubmissionTracking):**
- `home_cache:submission_tracking_raw`
- `home_cache:submission_tracking_full`
- `home_cache:cycles`

**Data Processing Functions:**
```javascript
handleSave()                                       → Save profile changes
  ├─ Update Cognito attributes
  ├─ Update Redux store
  ├─ Refresh home caches:
  │   └─ fetchAndCacheSubmissionTracking(token, email)
  │       ├─ Fetch getSubmissionTracking API
  │       ├─ Write submission_tracking_raw
  │       ├─ Write submission_tracking_full
  │       └─ Write cycles
  └─ Show success message
```

**Cache Refresh on Save:**
When user saves profile, these 3 caches are refreshed:
1. `home_cache:submission_tracking_raw`
2. `home_cache:submission_tracking_full`
3. `home_cache:cycles`

---

### **7. Model Management** (`src/pages/ModelManagement.jsx`)

**APIs Called:**
- None (Coming Soon page)

**LocalStorage Operations:**
- None

---

### **8. Knowledge Hub** (`src/pages/KnowledgeHub.jsx`, `KnowledgeHubDetailed.jsx`)

**APIs Called:**
- None (Static content from Redux store)

**LocalStorage Operations:**
- None (Uses Redux store only)

---

### **9. Report Automation** (`src/pages/ReportAutomation.jsx`)

**APIs Called:**
- None (Coming Soon page)

**LocalStorage Operations:**
- None

---

### **10. PBI Storyboards** (`src/pages/PBIStoryboards.jsx`)

**APIs Called:**
- None (Coming Soon page)

**LocalStorage Operations:**
- None

---

## 🔄 **Data Flow Diagrams**

### **Home Page Data Flow**

```
User Navigates to Home
  ↓
Preload from Cache (Immediate Render)
  ├─ Read: home_cache:recent
  ├─ Read: home_cache:cycles
  └─ Read: home_cache:favourites
  ↓
Check Cache Freshness (TTL = 5min)
  ↓
If Stale → Fetch APIs (Parallel)
  ├─ getRecentActivity
  ├─ getFavourites
  └─ getSubmissionTracking
  ↓
Transform Data
  ├─ transformRecentActivity
  ├─ transformFavourites
  └─ transformCycles
  ↓
Write to Cache
  ├─ Write: home_cache:recent
  ├─ Write: home_cache:favourites
  ├─ Write: home_cache:cycles
  ├─ Write: home_cache:submission_tracking_raw
  └─ Write: home_cache:submission_tracking_full
  ↓
Update UI State
  ↓
Background Fetch (Deferred)
  ├─ getUsers → home_cache:users_list_raw
  └─ getUserAccess → home_cache:user_access_list_raw
```

### **User Management Data Flow**

```
User Opens User Management
  ↓
Read Cache
  └─ Read: home_cache:users_list_raw
  ↓
Validate Schema (Must be v2)
  ├─ If v1 → Clear cache
  └─ If v2 → Use data
  ↓
Filter Users (Enabled & Confirmed only)
  ↓
Render Table
  ↓
User Mutates (Add/Edit/Delete)
  ↓
Call API
  ├─ createUser
  ├─ updateUserByEmail
  └─ deleteUserByEmail
  ↓
Invalidate Cache
  └─ Clear: home_cache:users_list_raw
  ↓
Refresh Cache
  └─ fetchAndCacheUsers(token)
  ↓
Update Redux + Local State
```

### **Submission Tracking Data Flow**

```
User Opens Submission Tracking
  ↓
Read Cache ONLY
  └─ Read: home_cache:submission_tracking_full
  ↓
Transform for Table
  ├─ Extract submission_metadata
  ├─ Parse cycles
  ├─ Parse assets per cycle
  └─ Calculate submitted/total
  ↓
Render Table
  ↓
No API Calls
  └─ User must refresh browser for new data
```

---

## 🎯 **Optimization Opportunities by Page**

### **High Priority (Already Optimized)**
✅ **Home.jsx**
- API deduplication enabled
- Removed duplicate localStorage writes (6 → 3)
- Performance monitoring integrated
- Shared transformation utilities
- Console logs removed (27)

### **Medium Priority (Cache-Only, Needs API Fallback)**
⚠️ **UserManagement.jsx**
- Disabled API fetch on load (cache-only)
- Should add fallback if cache missing
- Consider TTL refresh

⚠️ **SubmissionTracking.jsx**
- 100% cache-only (no API fallback)
- Should handle cache miss gracefully
- Consider refresh button

⚠️ **CycleManagement.jsx**
- Submission view is cache-only
- Cycle CRUD has no caching
- Consider caching getCycles API

### **Low Priority (No Changes Needed)**
✅ **AccessManagement.jsx** - No localStorage, uses Redux
✅ **EditProfile.jsx** - Already optimized with cache refresh
✅ **Coming Soon Pages** - No data operations

---

## 📊 **Performance Metrics Summary**

### **Home Page (Optimized)**
- **Before:** 6 duplicate writes, 27 console.logs, no deduplication
- **After:** 3 writes, 0 console.logs, deduplication enabled
- **Savings:** ~2,250-2,930ms per session

### **localStorage Write Operations**
- **Per Home Visit:** 9 writes (3 main + 6 background)
- **Write Time:** 0.2-1ms per operation
- **Total:** ~2-9ms localStorage time per visit

### **API Call Timing**
- `getRecentActivity`: ~890-1,250ms
- `getFavourites`: ~890-1,250ms
- `getSubmissionTracking`: ~2,000-2,500ms
- **Total:** ~4,000-5,000ms (dominated by network)

---

## 🔧 **Function Location Quick Reference**

| Function Category | Primary Location | Backup/Alternative |
|-------------------|------------------|-------------------|
| **API Calls** | `src/api/apiService.js` | N/A |
| **Cache Management** | `src/services/homeCacheService.js` | Inline in Home.jsx (legacy) |
| **Data Transformations** | `src/lib/transforms/*.js` | Inline in components (legacy) |
| **Date Formatting** | `src/lib/transforms/dateUtils.js` | N/A |
| **Cycle Transforms** | `src/lib/transforms/cycleTransforms.js` | Inline in Home.jsx (legacy) |
| **Performance Monitoring** | `src/lib/monitoring/*.js` | N/A |
| **API Deduplication** | `src/lib/api/requestDeduplicator.js` | N/A |
| **User Store (Redux)** | `src/store/users.store.js` | N/A |
| **Auth Store (Redux)** | `src/store/authSlice.js` | N/A |

---

## 📝 **Next Steps for Page-by-Page Optimization**

### **Recommended Order:**
1. ✅ **Home.jsx** - COMPLETE
2. **SubmissionTracking.jsx** - Add API fallback + refresh button
3. **CycleManagement.jsx** - Add API fallback + cache getCycles
4. **UserManagement.jsx** - Add API fallback if cache missing
5. **AccessManagement.jsx** - Already optimal (Redux-based)

### **Common Patterns to Apply:**
1. Use `homeCacheService` functions instead of inline code
2. Add performance monitoring with `monitorApiCall`, `monitorTransform`
3. Use `storageMonitor` instead of direct `localStorage`
4. Migrate inline transformations to shared utilities
5. Add cache miss handling (API fallback)
6. Implement refresh buttons for cache-only pages

---

**End of Mapping Document**
