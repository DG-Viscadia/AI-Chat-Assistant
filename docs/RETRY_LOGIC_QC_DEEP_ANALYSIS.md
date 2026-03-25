# Retry Logic - Deep QC Analysis

## 🔍 Comparison: API_RETRY_MAP vs Actual Implementation

### ✅ PROPERLY IMPLEMENTED (6 functions)

| Function | Retry Map Entry | Implementation | Status |
|----------|----------------|----------------|--------|
| `getUsers` | `getUsers: true` | ✅ `apiRequest(url, { accessToken }, API_RETRY_MAP.getUsers)` | **CORRECT** |
| `downloadPresignedFile` | `downloadPresignedFile: false` | ✅ `fetchWithRetry(url, {...}, 1, API_RETRY_MAP.downloadPresignedFile)` | **CORRECT** |
| `extractReportSlides` | `extractReportSlides: false` | ✅ `fetchBlob(..., API_RETRY_MAP.extractReportSlides)` | **CORRECT** |
| `fetchJsonFromUrl` | `fetchJsonFromUrl: false` | ✅ `fetchWithRetry(url, {...}, 1, API_RETRY_MAP.fetchJsonFromUrl)` | **CORRECT** |
| `apiRequest` | N/A (helper) | ✅ Accepts `enableRetry` parameter | **CORRECT** |
| `fetchBlob` | N/A (helper) | ✅ Accepts `enableRetry` parameter | **CORRECT** |

---

## ❌ MISSING IMPLEMENTATION (27 functions)

### USER MANAGEMENT (3 missing)

| Function | Line | Current Code | Required Fix |
|----------|------|--------------|--------------|
| `createUser` | 759 | `apiRequest(url, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.createUser` as 3rd param |
| `deleteUserByEmail` | 782 | `apiRequest(url, { method: 'DELETE', accessToken })` | Add `API_RETRY_MAP.deleteUserByEmail` as 2nd param |
| `updateUserByEmail` | 793 | `apiRequest(url, { method: 'PATCH', accessToken, body: payload })` | Add `API_RETRY_MAP.updateUserByEmail` as 3rd param |

### ACCESS MANAGEMENT (3 missing)

| Function | Line | Current Code | Required Fix |
|----------|------|--------------|--------------|
| `getUserAccess` | 830 | `return apiRequest(url, { accessToken })` | Add `API_RETRY_MAP.getUserAccess` as 2nd param |
| `updateUserModelAccess` | 841 | `apiRequest(url, { method: 'PATCH', accessToken, body: payload })` | Add `API_RETRY_MAP.updateUserModelAccess` as 3rd param |
| `updateUserFeatures` | 852 | `apiRequest(url, { method: 'PATCH', accessToken, body: payload })` | Add `API_RETRY_MAP.updateUserFeatures` as 3rd param |

### CYCLE MANAGEMENT (4 missing)

| Function | Line | Current Code | Required Fix |
|----------|------|--------------|--------------|
| `getCycles` | 866 | `const data = await apiRequest(url, { accessToken })` | Add `API_RETRY_MAP.getCycles` as 2nd param |
| `createCycle` | 878 | `apiRequest(url, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.createCycle` as 3rd param |
| `updateCycle` | 889 | `apiRequest(url, { method: 'PATCH', accessToken, body: payload })` | Add `API_RETRY_MAP.updateCycle` as 3rd param |
| `getSubmissionTracking` | 903 | `return apiRequest(url, { accessToken })` | Add `API_RETRY_MAP.getSubmissionTracking` as 2nd param |

### HOME PAGE (4 missing)

| Function | Line | Current Code | Required Fix |
|----------|------|--------------|--------------|
| `getRecentActivity` | 916 | `const payload = await apiRequest(url, { accessToken })` | Add `API_RETRY_MAP.getRecentActivity` as 2nd param |
| `getChartData` | 941 | `return apiRequest(url, { accessToken })` | Add `API_RETRY_MAP.getChartData` as 2nd param |
| `updateFavourites` | 953 | `const data = await apiRequest(url, { method: 'PUT', accessToken, body: payload })` | Add `API_RETRY_MAP.updateFavourites` as 3rd param |
| `getFavourites` | 973 | `const payload = await apiRequest(url, { accessToken })` | Add `API_RETRY_MAP.getFavourites` as 2nd param |

### KNOWLEDGE HUB (3 missing)

| Function | Line | Current Code | Required Fix |
|----------|------|--------------|--------------|
| `getForecasterNotes` | 989 | `return apiRequest(url, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.getForecasterNotes` as 3rd param |
| `getKnowledgeHubData` | 1008 | `return apiRequest(url, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.getKnowledgeHubData` as 3rd param |
| `fetchAndProcessKHData` | 1032 | Calls `getKnowledgeHubData` internally | **No change needed** (inherits from getKnowledgeHubData) |

### REPORT AUTOMATION (4 missing)

| Function | Line | Current Code | Required Fix |
|----------|------|--------------|--------------|
| `generateReport` | 1167 | `return apiRequest(REPORT_API_URL, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.generateReport` as 3rd param |
| `getReportHistory` | 1180 | `const response = await apiRequest(url, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.getReportHistory` as 3rd param |
| `sliceReportSlides` | 1247 | `return apiRequest(SLICER_API_URL, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.sliceReportSlides` as 3rd param |
| `getSlicedReportDownloadLink` | 1255 | `return apiRequest(SQL_DB_QUERY_URL, { method: 'POST', accessToken: idToken, body: payload })` | Add `API_RETRY_MAP.getSlicedReportDownloadLink` as 3rd param |
| `getReportFiles` | 1263 | `return apiRequest(SQL_DB_QUERY_URL, { method: 'POST', accessToken: idToken, body: payload })` | Add `API_RETRY_MAP.getReportFiles` as 3rd param |

### MODEL LIBRARY (2 missing)

| Function | Line | Current Code | Required Fix |
|----------|------|--------------|--------------|
| `fetchModels` | 1291 | `const response = await apiRequest(MODEL_LIBRARY_URL, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.fetchModels` as 3rd param |
| `getModelDownloadUrl` | 1316 | `return apiRequest(MODEL_LIBRARY_URL, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.getModelDownloadUrl` as 3rd param |

### ASSET MANAGEMENT (2 missing)

| Function | Line | Current Code | Required Fix |
|----------|------|--------------|--------------|
| `fetchAssets` | 1361 | `const response = await apiRequest(url, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.fetchAssets` as 3rd param |
| `createAsset` | 1400 | `const response = await apiRequest(url, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.createAsset` as 3rd param |

### MODEL CREATION (2 missing)

| Function | Line | Current Code | Required Fix |
|----------|------|--------------|--------------|
| `checkModelCreationStatus` | 1470 | `return apiRequest(CREATE_MODEL_URL, { method: 'POST', accessToken, body: {...} })` | Add `API_RETRY_MAP.checkModelCreationStatus` as 3rd param |
| `createNewModel` | 1488 | `return apiRequest(CREATE_MODEL_URL, { method: 'POST', accessToken, body: payload })` | Add `API_RETRY_MAP.createNewModel` as 3rd param |

### CONTACT FORM (1 - correctly excluded)

| Function | Line | Status | Notes |
|----------|------|--------|-------|
| `submitContactForm` | 1443 | ✅ **CORRECT** | Uses raw `fetch()` - intentionally NO retry to prevent duplicate form submissions |

---

## 📊 Summary Statistics

| Category | Count |
|----------|-------|
| **Total API Functions** | 34 |
| **Properly Implemented** | 6 (18%) |
| **Missing Implementation** | 27 (79%) |
| **Correctly Excluded** | 1 (3%) |

---

## 🔧 Required Changes

### Pattern for Functions Using `apiRequest`

**Before:**
```javascript
return apiRequest(url, { method: 'POST', accessToken, body: payload });
```

**After:**
```javascript
return apiRequest(url, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.functionName);
```

### Pattern for Functions Using `fetchBlob`

**Before:**
```javascript
return fetchBlob(url, { method: 'POST', accessToken, body: payload });
```

**After:**
```javascript
return fetchBlob(url, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.functionName);
```

---

## 🚨 Critical Issues Found

### 1. **Profile Picture Hooks** ✅ FIXED
- **Issue:** Missing `fetchWithRetry` import
- **Status:** Fixed in previous operation
- **Files:** 
  - `src/hooks/useProfilePicture.js`
  - `src/hooks/useUserProfilePicture.js`

### 2. **Inconsistent Parameter Passing** ❌ UNFIXED
- **Issue:** Most functions NOT passing `enableRetry` parameter
- **Impact:** Retry configuration ignored for 27 out of 34 API calls
- **Risk:** Users still experiencing timeout errors without retry protection

### 3. **getReportFiles Missing from Export** ✅ VERIFIED
- **Status:** Already present in default export (line ~1582)

---

## 🎯 Next Steps (Priority Order)

### Priority 1: Add Retry Parameters to All Functions
**27 functions need updating**

Use `multi_replace_string_in_file` to batch update all apiRequest/fetchBlob calls.

### Priority 2: Verify Profile Picture Hooks
**Status:** ✅ Already completed

### Priority 3: Export API_RETRY_MAP
**Recommendation:** Add to default export for external configuration access

```javascript
export default {
    API_BASE_URL,
    RETRY_CONFIG,
    API_RETRY_MAP, // ADD THIS
    getUsers,
    // ... rest of exports
};
```

---

## 📝 Testing Checklist

After implementing fixes:

- [ ] All 34 functions respect API_RETRY_MAP configuration
- [ ] Toggle retry on/off for each endpoint works correctly
- [ ] Exponential backoff timing verified (1s, 2s, 4s)
- [ ] 30-second timeout per attempt verified
- [ ] Max 3 retries enforced
- [ ] Contact form still has NO retry
- [ ] Profile pictures load correctly
- [ ] Zero compilation errors

---

**END OF ANALYSIS**
