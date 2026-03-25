# Cache Compression Migration Plan

## Problem
Current compression implementation is scattered across multiple files with inconsistent patterns, causing:
- Unicode corruption errors when decompressing uncompressed data
- Missed cache reads/writes in various files
- Difficult to maintain and debug
- High risk of breaking pages

## Solution
**Centralized Cache Manager** - Single source of truth for all API cache operations

## Implementation Strategy

### Phase 1: Setup (DONE ✅)
- [x] Create `src/lib/localstorage/cacheManager.js`
- [x] Implement safe decompression with backward compatibility
- [x] Add utility functions (cacheGet, cacheSet, cacheExists, etc.)

### Phase 2: Revert Manual Compression (RECOMMENDED)
Revert all manual LZ-string compression changes to reduce risk:

**Files to revert:**
1. `src/api/apiService.js` - Remove manual compression
2. `src/pages/ReportAutomation.jsx` - Remove manual compression  
3. `src/pages/home/Home.jsx` - Remove manual compression
4. `src/pages/AccessManagement.jsx` - Remove safeDecompressAndParse helper
5. `src/pages/UserManagement.jsx` - Remove manual compression
6. `src/services/homeCacheService.js` - Will be replaced entirely
7. `src/utils/khDataStorage.js` - Remove manual compression
8. `src/utils/profilePicCache.js` - Remove manual compression

**Why revert?**
- Current state is unstable with mixed compressed/uncompressed data
- Easier to start clean than fix all edge cases
- Users can clear localStorage to start fresh

### Phase 3: Migrate to Cache Manager (File by File)
Systematically replace all `localStorage.getItem/setItem` calls for API caches:

**Migration Pattern:**
```javascript
// BEFORE
const raw = localStorage.getItem('api_cache:users_list_raw');
const data = JSON.parse(raw);

// AFTER
import { cacheGet } from '@/lib/localstorage/cacheManager';
const data = cacheGet('api_cache:users_list_raw', { parseData: true });
```

**Priority Order:**
1. ✅ `src/services/homeCacheService.js` - Core service (replace entirely)
2. 🔄 `src/api/apiService.js` - Core API service
3. 🔄 `src/pages/home/Home.jsx` - Home page (6 cards)
4. 🔄 `src/pages/AccessManagement.jsx` - Access management
5. 🔄 `src/pages/UserManagement.jsx` - User management
6. 🔄 `src/pages/SubmissionTracking.jsx` - Submission tracking (NEEDS WORK)
7. 🔄 `src/pages/CycleManagement.jsx` - Cycle management (NEEDS WORK)
8. 🔄 `src/pages/ModelManagement.jsx` - Model management (NEEDS WORK)
9. 🔄 `src/pages/ReportAutomation.jsx` - Report automation
10. 🔄 `src/pages/knowledge-hub/*.jsx` - Knowledge hub pages
11. 🔄 `src/utils/userUtils.js` - User utilities
12. 🔄 `src/utils/profilePicCache.js` - Profile pictures

### Phase 4: Testing
- Clear localStorage completely
- Test each page loads correctly
- Verify compression is working (check DevTools > Application > LocalStorage)
- Verify 96% size reduction
- Test page refresh vs navigation scenarios

### Phase 5: Cleanup
- Remove all LZString imports from individual files
- Remove safeDecompressAndParse helpers
- Update documentation

## Risk Mitigation

### Current Risk (Manual Compression): 🔴 HIGH
- Inconsistent implementation across 9+ files
- Missed localStorage calls in 5+ pages
- Unicode corruption errors
- Hard to debug and maintain

### Proposed Risk (Cache Manager): 🟢 LOW
- Single point of control
- Consistent error handling
- Easy to disable compression with one flag
- Easy to add logging/monitoring
- Type-safe API

## Recommendation

**OPTION A: Full Revert + Clean Migration (RECOMMENDED)**
1. Revert all manual compression changes
2. Ask users to clear localStorage: `localStorage.clear()`
3. Migrate files one by one to cacheManager
4. Test thoroughly after each file

**OPTION B: Keep Current + Gradual Migration (RISKY)**
1. Keep current compression code
2. Migrate files to use cacheManager
3. Higher risk of inconsistencies

## Decision Required
Which approach should we take?

**I recommend OPTION A** because:
- ✅ Cleaner, more predictable
- ✅ Easier to test
- ✅ Lower risk of edge cases
- ✅ Users just need to clear cache once
- ❌ Requires one-time cache clear (acceptable)
