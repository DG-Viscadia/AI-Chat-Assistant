// src/api/apiService.js
// Centralized API Service
// This file contains all API related components and configurations.
// All API calls across the project should be made from this file.

// ============================================================================
// IMPORTS
// ============================================================================

import AppCompression from '../lib/AppCompression';
import { apiDeduplicator } from '../lib/api/requestDeduplicator';
import { isDebugLogsEnabled } from '../lib/monitoring/PerformanceMonitor';
import { getTumorForIndication, getOutputNameForAsset, getCanonicalIndication } from '../config/chartMappings';
import AppLogger from '../lib/AppLogger';

// Shared debug toggle
const API_DEBUG = isDebugLogsEnabled();

// ============================================================================
// CONFIGURATION & CONSTANTS
// ============================================================================

// // Base URL for all API endpoints
// // // Dev
export const API_BASE_URL = import.meta?.env?.VITE_API_BASE_URL || "https://fofrwnzuv3.execute-api.us-east-1.amazonaws.com/default";

export const ASSISTANT_API_BASE_URL =
    import.meta?.env?.VITE_ASSISTANT_API_BASE_URL || "http://localhost:5000";

const REPORT_API_URL = "https://3u609nxsy3.execute-api.us-east-1.amazonaws.com/dev/data-fetch";
const SLICER_API_URL = "https://3u609nxsy3.execute-api.us-east-1.amazonaws.com/slicer";
const SQL_DB_QUERY_URL = "https://tj67lue8y7.execute-api.us-east-1.amazonaws.com/dev/sqldbquery";
const CREATE_MODEL_URL = normalizeUrl(API_BASE_URL, '/createnewmodel');
const CONTACT_FLOW_URL = import.meta?.env?.VITE_PA_FLOW_URL;
 
//ADDING THIS NEW THING HERE FOR TESTING PURPOSES 



// Prod
// export const API_BASE_URL = import.meta?.env?.VITE_API_BASE_URL || "https://3wmhrf981j.execute-api.us-east-2.amazonaws.com/default";
// const REPORT_API_URL = "https://flwaqsbjp0.execute-api.us-east-2.amazonaws.com/dev/data-fetch";
// const SLICER_API_URL = "https://flwaqsbjp0.execute-api.us-east-2.amazonaws.com/slicer";
// const SQL_DB_QUERY_URL = "https://29xxlo1ehl.execute-api.us-east-2.amazonaws.com/prod/sqldbquery";
// const CREATE_MODEL_URL = normalizeUrl(API_BASE_URL, '/createnewmodel');
// const CONTACT_FLOW_URL = import.meta?.env?.VITE_PA_FLOW_URL;


// Prod

// API Secret Names (Global Configuration)
// export const API_SECRETS = {
//     DSI_DEV_REMAINING: "DSI-prod-remaining-secrets",
// };

// // Dev
// API Secret Names (Global Configuration)
export const API_SECRETS = {
    DSI_DEV_REMAINING: "dsivis-dev-remaining-secret",
};

// API Action Names (Global Configuration)
export const API_ACTIONS = {
    POWERPOINT_AUTOMATION: "PowerPoint_Automation_DSI",
    POWERPOINT_AUTOMATION_SLICED: "PowerPoint_Automation_DSI_sliced",
};

// API Operation Types (Global Configuration)
export const API_OPERATIONS = {
    // Model Library Operations
    FETCH_MODELS: "FETCH_MODELS",
    GENERATE_DOWNLOAD_URL: "GENERATE_DOWNLOAD_URL",

    // Asset Management Operations
    FETCH_ASSETS: "FETCH_ASSETS",
    CREATE_ASSET: "CREATE_ASSET",

    // Model Creation Operations
    CHECK_STATUS: "CHECK_STATUS",
};

// API Status Filters (Global Configuration)
export const API_STATUS_FILTERS = {
    ALL: "ALL",
    PENDING: "PENDING",
    COMPLETED: "COMPLETED",
    FAILED: "FAILED",
};

// Retry Configuration (Global)
export const RETRY_CONFIG = {
    MAX_RETRIES: 3,
    TIMEOUT_MS: 300000, // 30 seconds per attempt
    RETRY_DELAY_MS: 1000, // Base delay (1 second)
    BACKOFF_MULTIPLIER: 2, // Exponential backoff (1s, 2s, 4s)

    // HTTP status codes that trigger retry
    RETRYABLE_STATUS_CODES: [
        408, // Request Timeout
        503, // Service Unavailable
        504, // Gateway Timeout
        522, // Connection Timed Out (Cloudflare)
        524, // A Timeout Occurred (Cloudflare)
    ]
};

// ============================================================================
// RETRY CONTROL MAP - Enable/Disable Retry Per API Endpoint
// ============================================================================
// Set to `false` to disable retry for specific endpoints
// All APIs use fetchWithRetry unless explicitly excluded

export const API_RETRY_MAP = {
    // ========== AI ASSISTANT ==========
    sendAssistantQuery: false,

    // ========== USER MANAGEMENT ==========
    // Used in: UserManagement.jsx, AccessManagement.jsx
    getUsers: true,                    // GET /admin/users - Fetch all users (Admin)
    createUser: false,                  // POST /admin/users - Create new user (Admin)
    deleteUserByEmail: false,           // DELETE /admin/users/{email} - Delete user (Admin)
    updateUserByEmail: false,           // PATCH /admin/users/{email} - Update user details (Admin)

    // ========== ACCESS MANAGEMENT ==========
    // Used in: AccessManagement.jsx
    getUserAccess: true,               // GET /admin/users/access - Get user permissions/model access (Admin)
    updateUserModelAccess: false,       // PATCH /admin/users/{email}/models - Update user's model access (Admin)
    updateUserFeatures: false,          // PATCH /admin/users/{email}/features - Update user's feature flags (Admin)

    // ========== CYCLE MANAGEMENT ==========
    // Used in: CycleManagement.jsx, Home.jsx
    getCycles: true,                   // GET /admin/cycles - Get all forecast cycles (Admin + User)
    createCycle: false,                 // POST /admin/cycles - Create new forecast cycle (Admin)
    updateCycle: false,                 // PATCH /admin/cycles/{id} - Update existing cycle (Admin)
    getSubmissionTracking: true,       // GET /admin/users/{email}/submissions - Get submission tracking (Admin)
    getArchivedCycles: true,           // GET /admin/cycles/archive - Get all archived forecast cycles
    archiveCycle: false,               // PATCH /admin/cycles/archive/{id} - Archive an existing cycle
    unarchiveCycle: false,             // PATCH /admin/cycles/unarchive/{id} - Unarchive an existing cycle

    // ========== HOME PAGE ==========
    // Used in: Home.jsx
    getRecentActivity: true,           // GET /users/{email}/recents - Get recent activity feed (User Dashboard)
    getChartData: true,                // GET /users/{cycle}/charts - Get chart/forecast data (User Dashboard)
    updateFavourites: true,            // PUT /users/{email}/favourites - Update favorite reports (User Dashboard)
    getFavourites: true,               // GET /users/{email}/favourites - Get favorite reports (User Dashboard)

    // ========== KNOWLEDGE HUB ==========
    // Used in: KnowledgeHub.jsx, KnowledgeHubDetailed.jsx
    getForecasterNotes: true,          // POST /KnowledgehubNotesExtract - Get qualitative notes (Knowledge Hub)
    getKnowledgeHubData: true,         // POST /KnowledgehubDataExtract - Get raw forecast data (Knowledge Hub)
    fetchAndProcessKHData: true,       // Wrapper for getKnowledgeHubData with transformation (Knowledge Hub)

    // ========== REPORT AUTOMATION ==========
    // Used in: ReportAutomation.jsx
    generateReport: false,              // POST {REPORT_API_URL} - Generate PowerPoint report (Report Automation)
    getReportHistory: true,            // POST /PPTMetadata - Get report generation history (Report Automation)
    sliceReportSlides: false,           // POST {SLICER_API_URL} - Trigger slide slicing (Report Automation)
    getSlicedReportDownloadLink: false, // POST {SQL_DB_QUERY_URL} - Get sliced report download link (Report Automation)
    getReportFiles: true,              // POST {SQL_DB_QUERY_URL} - Get PDF/PPT URLs (Report Automation)

    // ========== MODEL LIBRARY ==========
    // Used in: ModelManagement.jsx
    fetchModels: true,                 // POST /ModelLibrary - Fetch all models for user (Model Library)
    getModelDownloadUrl: false,         // POST /ModelLibrary - Get presigned download URL (Model Library)

    // ========== ASSET MANAGEMENT ==========
    // Used in: CreateModelWizard.jsx (Model Builder)
    fetchAssets: true,                 // POST /AssetReadCreate - Fetch all assets (Model Builder)
    createAsset: false,                 // POST /AssetReadCreate - Create new asset (Model Builder)

    // ========== MODEL CREATION ==========
    // Used in: CreateModelWizard.jsx, ModelManagement.jsx
    checkModelCreationStatus: false,    // POST /createnewmodel - Check status of model creation requests (Model Builder)
    createNewModel: false,              // POST /createnewmodel - Create new forecasting model (Model Builder)

    // ========== FILE DOWNLOADS ==========
    // Used in: ReportAutomation.jsx, ModelManagement.jsx, CreateModelWizard.jsx
    downloadPresignedFile: false,       // Direct S3 presigned URL download (Multiple pages)
    extractReportSlides: false,         // POST /api/reports/extract-slides - Extract specific slides from PPT (Report Automation)
    fetchJsonFromUrl: false,            // Public/presigned JSON fetch (Report Automation - tags)

    // ========== PROFILE PICTURES ==========
    // Used in: useProfilePicture.js, useUserProfilePicture.js
    fetchProfilePicture: false,         // S3 presigned URL for profile images (Header, User Profile)

    // ========== CONTACT FORM ==========
    // Used in: Contactus.jsx, ContactSupportInApp.jsx
    submitContactForm: false,          // POST {CONTACT_FLOW_URL} - Submit contact/support form (NO RETRY - Risk of duplicates)
};

// Common Headers Builder
function buildHeaders(accessToken) {
    const h = { 'Content-Type': 'application/json' };
    if (accessToken) h['Authorization'] = `Bearer ${accessToken}`;
    return h;
}

// Helper to normalize URLs
function normalizeUrl(base, path) {
    const cleanBase = base.replace(/\/+$/, '');
    // If path starts with http, return it as is (handling absolute URLs passed by mistake or design)
    if (path.startsWith('http')) return path;
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${cleanBase}${cleanPath}`;
}

// Helper: UUID Generator
function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

/**
 * Wraps fetch with retry logic and timeout handling.
 * Automatically retries on timeout/service unavailable errors up to 3 times.
 * Uses exponential backoff between retries.
 * 
 * @param {string} url - Request URL
 * @param {Object} options - Fetch options (method, headers, body, signal, etc.)
 * @param {number} attemptNumber - Current attempt (internal, starts at 1)
 * @param {boolean} enableRetry - Override to enable/disable retry (defaults to true)
 * @returns {Promise<Response>} - Fetch Response object
 */
export async function fetchWithRetry(url, options = {}, attemptNumber = 1, enableRetry = true) {
    // If retry is disabled, just do a normal fetch with timeout
    if (!enableRetry) {
        const controller = options.signal ? null : new AbortController();
        const timeoutId = controller ? setTimeout(() => controller.abort(), RETRY_CONFIG.TIMEOUT_MS) : null;

        try {
            const response = await fetch(url, {
                ...options,
                signal: controller?.signal || options.signal
            });
            if (timeoutId) clearTimeout(timeoutId);
            return response;
        } catch (error) {
            if (timeoutId) clearTimeout(timeoutId);
            throw error;
        }
    }

    // Don't override signal if already provided (e.g., contact form)
    const controller = options.signal ? null : new AbortController();
    const timeoutId = controller ? setTimeout(() => controller.abort(), RETRY_CONFIG.TIMEOUT_MS) : null;

    try {
        const response = await fetch(url, {
            ...options,
            signal: controller?.signal || options.signal
        });

        if (timeoutId) clearTimeout(timeoutId);

        // Success - return response
        if (response.ok) {
            return response;
        }

        // Check if error is retryable
        const isRetryableStatus = RETRY_CONFIG.RETRYABLE_STATUS_CODES.includes(response.status);
        const canRetry = attemptNumber < RETRY_CONFIG.MAX_RETRIES && isRetryableStatus;

        if (!canRetry) {
            return response; // Not retryable or max retries reached
        }

        // Calculate exponential backoff delay
        const delay = RETRY_CONFIG.RETRY_DELAY_MS * Math.pow(RETRY_CONFIG.BACKOFF_MULTIPLIER, attemptNumber - 1);

        if (API_DEBUG) {
            console.warn(
                `[ApiService] ⚠️ Retry ${attemptNumber}/${RETRY_CONFIG.MAX_RETRIES} for ${url}`,
                `Status: ${response.status}, Waiting ${delay}ms...`
            );
        }

        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, delay));

        // Recursive retry
        return fetchWithRetry(url, options, attemptNumber + 1, enableRetry);

    } catch (error) {
        if (timeoutId) clearTimeout(timeoutId);

        // Check if error is retryable (timeout/network error)
        const isTimeout = error.name === 'AbortError';
        const isNetworkError = error.message?.includes('fetch') || error.message?.includes('network');
        const canRetry = attemptNumber < RETRY_CONFIG.MAX_RETRIES && (isTimeout || isNetworkError);

        if (!canRetry) {
            throw error; // Not retryable or max retries reached
        }

        // Calculate exponential backoff delay
        const delay = RETRY_CONFIG.RETRY_DELAY_MS * Math.pow(RETRY_CONFIG.BACKOFF_MULTIPLIER, attemptNumber - 1);

        if (API_DEBUG) {
            console.warn(
                `[ApiService] ⚠️ Retry ${attemptNumber}/${RETRY_CONFIG.MAX_RETRIES} for ${url}`,
                `Error: ${error.message}, Waiting ${delay}ms...`
            );
        }

        // Wait before retrying
        await new Promise(resolve => setTimeout(resolve, delay));

        // Recursive retry
        return fetchWithRetry(url, options, attemptNumber + 1, enableRetry);
    }
}

// Helper: Centralized Response Handler
async function handleResponse(res, url, method = 'GET') {
    if (!res.ok) {
        let bodyText = '';
        let parsed = null;
        try { bodyText = await res.text(); } catch { }
        try { parsed = bodyText ? JSON.parse(bodyText) : null; } catch { }

        const status = res.status;
        const code = parsed?.code || parsed?.error || parsed?.errorCode || parsed?.__type || res.statusText || 'Error';
        let message = parsed?.message || parsed?.error_description || parsed?.Message || '';

        if (!message) {
            if (status === 409 || /exist/i.test(String(code))) message = 'Resource already exists or conflict occurred.';
            else if (status === 401 || status === 403) message = 'You are not authorized to perform this action.';
            else message = `Request failed: ${method} ${url} -> ${status}`;
        }

        const err = new Error(message);
        err.status = status;
        err.code = code;
        err.raw = parsed || bodyText;
        throw err;
    }

    // Try parsing JSON, fallback to text or success object
    try {
        const text = await res.text();
        return text ? JSON.parse(text) : { success: true };
    } catch {
        return { success: true };
    }
}

// Helper: Generic API Request Wrapper
async function apiRequest(url, { method = 'GET', body, accessToken, headers = {}, mode = 'cors' } = {}, enableRetry = true) {
    // If url refers to our main API but is passed as relative path, normalize it (optional safety)
    const finalUrl = url.startsWith('http') ? url : normalizeUrl(API_BASE_URL, url);
    const finalHeaders = { ...buildHeaders(accessToken), ...headers };

    const res = await fetchWithRetry(finalUrl, {
        method,
        mode,
        headers: finalHeaders,
        body: body ? JSON.stringify(body) : undefined,
    }, 1, enableRetry);

    return handleResponse(res, finalUrl, method);
}

// Helper: Fetch binary/blob responses (S3 downloads, file extractions)
// Unlike apiRequest(), does NOT parse JSON — returns raw Blob.
async function fetchBlob(url, { method = 'GET', body, accessToken, headers = {}, mode = 'cors' } = {}, enableRetry = true) {
    // Don't normalize relative URLs (e.g., /api/... used with Vite proxy)
    const finalUrl = url.startsWith('http') ? url : url;
    const finalHeaders = accessToken ? { ...buildHeaders(accessToken), ...headers } : { ...headers };
    // Don't set Content-Type for GET requests without a body
    if (method === 'GET' && !body) {
        delete finalHeaders['Content-Type'];
    }

    const res = await fetchWithRetry(finalUrl, {
        method,
        mode,
        headers: finalHeaders,
        body: body ? JSON.stringify(body) : undefined,
    }, 1, enableRetry);

    if (!res.ok) {
        let errorMsg = `Request failed: ${method} ${url} -> ${res.status}`;
        try {
            const errorData = await res.json();
            errorMsg = errorData.message || errorMsg;
        } catch { }
        throw new Error(errorMsg);
    }

    return res.blob();
}

// ============================================================================
// CACHE & TRANSFORMATION HELPERS
// ============================================================================

const CACHE_PREFIX = 'api_cache:';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// ============================================================================
// ON-LOAD CACHE CLEANUP (Force Refresh Behavior)
// ============================================================================
// Only run this once when the module loads (page refresh/hard reload).
// This wipes all API caches to ensure fresh data is fetched irrespective of TTL.
try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(CACHE_PREFIX)) {
            keysToRemove.push(key);
        }
    }

    if (keysToRemove.length > 0) {
        if (API_DEBUG) console.log(`[ApiService] 🧹 Hard refresh detected: Clearing ${keysToRemove.length} API cache keys to force fresh fetch.`);
        keysToRemove.forEach(k => localStorage.removeItem(k));
    }
} catch (e) {
    console.warn('[ApiService] Failed to clear API cache on module load', e);
}

/**
 * Generic caching wrapper for API calls with stale-while-revalidate pattern.
 * 
 * Logic:
 * 1. Read from LocalStorage.
 * 2. If data exists:
 *      - If Fresh (< 5 min): Return data immediately.
 *      - If Stale (> 5 min): Return stale data immediately, trigger background refresh.
 * 3. If data missing:
 *      - Call API -> Transform -> Save -> Return (blocking).
 * 
 * This ensures instant rendering from cache even when stale, preventing loading screens
 * on navigation while keeping data fresh in the background.
 * 
 * @param {string} key - Unique cache key alias
 * @param {Function} fetchFn - Async function to fetch raw data
 * @param {Function} transformFn - Optional function to transform raw data before caching
 * @param {boolean} forceRefresh - If true, bypass cache read
 */
async function fetchWithCache(key, fetchFn, transformFn = null, forceRefresh = false) {
    const cacheKey = `${CACHE_PREFIX}${key}`;
    const now = Date.now();

    // 1. Try reading from cache
    if (!forceRefresh) {
        try {
            const raw = localStorage.getItem(cacheKey);
            if (raw) {
                let parsed;

                // Try to decompress first (for new compressed data)
                try {
                    const decompressed = AppCompression.decompress(raw);
                    if (decompressed) {
                        parsed = JSON.parse(decompressed);
                    }
                } catch (decompressError) {
                    // Decompression failed, will try uncompressed below
                }

                // If decompression failed, try parsing raw (backward compatibility)
                if (!parsed) {
                    try {
                        parsed = JSON.parse(raw);
                    } catch (parseError) {
                        console.warn('[ApiService] Failed to parse cache:', cacheKey, parseError);
                    }
                }

                if (parsed && parsed.data) {
                    const age = now - (parsed.timestamp || 0);
                    // If fresh, return cached data
                    if (age < CACHE_TTL_MS) {
                        if (key.startsWith('chart:')) console.log(`[ApiService] ✅ Data is coming from the cache memory (local/redis) for ${key}`);
                        return parsed.data;
                    }
                    // STALE-WHILE-REVALIDATE: Return stale data immediately, refresh in background
                    if (key.startsWith('chart:')) console.log(`[ApiService] ⚠️ Cache memory (local/redis) is STALE for ${key} (Age: ${Math.round(age / 1000)}s), returning stale data and fetching fresh data directly in background...`);

                    // Trigger background refresh (non-blocking)
                    (async () => {
                        try {
                            await apiDeduplicator.dedupe(key, async () => {
                                const rawData = await fetchFn();
                                let finalData = rawData;
                                if (transformFn) {
                                    finalData = transformFn(rawData);
                                }
                                // Update cache with fresh data
                                try {
                                    const serialized = JSON.stringify({
                                        timestamp: Date.now(),
                                        data: finalData
                                    });
                                    const compressed = AppCompression.compress(serialized);
                                    localStorage.setItem(cacheKey, compressed);
                                    if (key.startsWith('chart:')) console.log(`[ApiService] 💾 Background fetching completed directly from API for ${key}`);
                                } catch (e) {
                                    console.warn(`[ApiService] Cache write error for ${key}`, e);
                                }
                                return finalData;
                            });
                        } catch (err) {
                            console.warn(`[ApiService] Background refresh failed for ${key}`, err);
                        }
                    })();

                    // Return stale data immediately
                    return parsed.data;
                }
            }
        } catch (e) {
            console.warn(`[ApiService] Cache read error for ${key}`, e);
        }
    }

    // 2. No cache or forceRefresh: Fetch, Transform, Cache (blocking)
    try {


        return await apiDeduplicator.dedupe(key, async () => {
            const rawData = await fetchFn();

            // Apply transformation if provided
            let finalData = rawData;
            if (transformFn) {
                if (API_DEBUG) console.log(`[ApiService] 🔄 Transforming data for ${key}`);
                finalData = transformFn(rawData);
            }

            // Save to LocalStorage with compression
            try {
                const serialized = JSON.stringify({
                    timestamp: Date.now(),
                    data: finalData
                });
                const compressed = AppCompression.compress(serialized);
                localStorage.setItem(cacheKey, compressed);
                if (API_DEBUG) console.log(`[ApiService] 💾 Saved to cache: ${key}`);
            } catch (e) {
                console.warn(`[ApiService] Cache write error for ${key}`, e);
            }

            return finalData;
        });

    } catch (err) {
        // AbortError is expected during React StrictMode double-mount or component unmount — suppress it
        if (err.name === 'AbortError') {
            if (API_DEBUG) console.log(`[ApiService] ⏹ Request aborted for ${key} (component unmounted or StrictMode)`);
            return null;
        }
        console.error(`[ApiService] ❌ API Flow failed for ${key}`, err);
        throw err;
    }
}

/**
 * Transformation Logic for Chart Data
 * Consolidates aggregation logic from Chart.jsx
 */
function transformChartData(rawResponse) {
    // 1. Initial Aggregation (Raw API -> byOutputName)
    const charts = rawResponse?.charts || [];
    const cycle = rawResponse?.cycle || 'Unknown';

    // Structure: Output Name → Asset → Tumor → Indication → Year -> CY/FY arrays
    const aggregatedByOutputName = {};
    const assetNames = ['Enhertu', 'Datroway', 'I-DXd', 'HER3-DXd'];
    const tumorTypes = ['GI', 'Breast', 'Lung', 'TAL', 'Inventory Build/Burn', 'Others'];

    // Process all forecasts
    charts.forEach((forecast) => {
        const exFactorySeries = forecast.ex_factory_series || [];

        // Group series by output_name + asset + tumor + indication
        const groupedSeries = {};

        // --- Debug: Log unique combinations ---
        const debugIndications = {
            "Net Sales (Demand) - Actuals Adj.": {},
            "Inventory Build/ (Burn) - Net": {}
        };
        // -------------------------------------

        exFactorySeries.forEach((series) => {
            const rawIndication = series.indication || 'Unknown';
            const asset = series.asset || 'Unknown';
            const outputName = series.output_name || 'Unknown';

            // --- Debug Collection (Raw Data) ---
            if (debugIndications[outputName]) {
                if (!debugIndications[outputName][asset]) {
                    debugIndications[outputName][asset] = new Set();
                }
                debugIndications[outputName][asset].add(rawIndication);
            }
            // ----------------------------------

            const timeline = series.timeline || '';
            const value = parseFloat(series.value) || 0;

            if (!assetNames.includes(asset)) return;

            let indication, tumor;

            // Special handling for Inventory Build/Burn
            // This comes at asset level, so we create a synthetic indication
            if (outputName === 'Inventory Build/ (Burn) - Net') {
                indication = 'Inventory Build/Burn';
                tumor = 'Inventory Build/Burn';
            } else {
                // Normalize case: "her2+ mbc" -> "HER2+ mBC"
                indication = getCanonicalIndication(asset, rawIndication);
                if (!indication) return;

                // Skip ACTUALS and ALL indications
                if (indication === 'ACTUALS' || indication === 'ALL') return;

                tumor = getTumorForIndication(indication);
            }

            const groupKey = `${outputName}|${asset}|${tumor}|${indication}`;

            if (!groupedSeries[groupKey]) {
                groupedSeries[groupKey] = { outputName, asset, tumor, indication, dataPoints: [] };
            }
            groupedSeries[groupKey].dataPoints.push({ timeline, value });
        });

        // Aggregate each group
        Object.values(groupedSeries).forEach((group) => {
            const { outputName, asset, tumor, indication, dataPoints } = group;

            if (!aggregatedByOutputName[outputName]) aggregatedByOutputName[outputName] = {};
            if (!aggregatedByOutputName[outputName][asset]) {
                aggregatedByOutputName[outputName][asset] = {
                    annualCY: Array(8).fill(0),
                    annualFY: Array(8).fill(0), // FY: Apr-Mar
                    tumors: {}
                };
                tumorTypes.forEach(t => {
                    aggregatedByOutputName[outputName][asset].tumors[t] = {
                        annualCY: Array(8).fill(0),
                        annualFY: Array(8).fill(0),
                        indications: {}
                    };
                });
            }

            const tumorRef = aggregatedByOutputName[outputName][asset].tumors[tumor];
            if (!tumorRef.indications[indication]) {
                tumorRef.indications[indication] = {
                    annualCY: Array(8).fill(0),
                    annualFY: Array(8).fill(0)
                };
            }

            dataPoints.forEach((point) => {
                const { timeline, value } = point;
                const numMatch = timeline.match(/^(\d+)/);
                if (!numMatch) return;

                const timelineNum = parseInt(numMatch[1]);
                let yearIndexCY, yearIndexFY;

                if (timelineNum > 10000) {
                    // Excel serial date
                    const excelEpoch = new Date(1899, 11, 30);
                    const date = new Date(excelEpoch.getTime() + timelineNum * 24 * 60 * 60 * 1000);

                    // CY Logic (Jan-Dec)
                    yearIndexCY = date.getFullYear() - 2023;

                    // FY Logic (Apr-Mar)
                    // Apr 2023 starts FY23. Jan 2024 is still FY23.
                    // If Month < 3 (Jan, Feb, Mar) -> FY is Year - 1
                    const month = date.getMonth(); // 0-11
                    const fyYear = month < 3 ? date.getFullYear() - 1 : date.getFullYear();
                    yearIndexFY = fyYear - 2023;
                } else {
                    // Month index (0 = Jan 2023)
                    yearIndexCY = Math.floor(timelineNum / 12);

                    // FY Logic: Shift by -3 months (Apr becomes month 0 of FY)
                    yearIndexFY = Math.floor((timelineNum - 3) / 12);
                }

                if (yearIndexCY >= 0 && yearIndexCY < 8) {
                    tumorRef.indications[indication].annualCY[yearIndexCY] += value;
                    tumorRef.annualCY[yearIndexCY] += value;
                    aggregatedByOutputName[outputName][asset].annualCY[yearIndexCY] += value;
                }

                if (yearIndexFY >= 0 && yearIndexFY < 8) {
                    tumorRef.indications[indication].annualFY[yearIndexFY] += value;
                    tumorRef.annualFY[yearIndexFY] += value;
                    aggregatedByOutputName[outputName][asset].annualFY[yearIndexFY] += value;
                }
            });
        });
    });

    // 2. Computed Data (byOutputName -> Annual/Granular for UI)
    const granularPerAssetCY = {};
    const annualPerAssetCY = {};
    const granularPerAssetFY = {};
    const annualPerAssetFY = {};

    // Initialize all assets with empty arrays to prevent undefined errors
    assetNames.forEach(asset => {
        annualPerAssetCY[asset] = Array(8).fill(0);
        annualPerAssetFY[asset] = Array(8).fill(0);
        granularPerAssetCY[asset] = {};
        granularPerAssetFY[asset] = {};
    });

    Object.entries(aggregatedByOutputName).forEach(([outputName, assets]) => {
        Object.entries(assets).forEach(([asset, assetData]) => {
            let expectedOutput = getOutputNameForAsset(asset);
            const expectedList = Array.isArray(expectedOutput) ? expectedOutput : [expectedOutput];

            if (!expectedList.includes(outputName)) return;

            // Accumulate Annual Data
            const incomingAnnualCY = assetData.annualCY.slice(0, 8);
            annualPerAssetCY[asset] = annualPerAssetCY[asset].map((v, i) => v + (incomingAnnualCY[i] || 0));

            const incomingAnnualFY = assetData.annualFY.slice(0, 8);
            annualPerAssetFY[asset] = annualPerAssetFY[asset].map((v, i) => v + (incomingAnnualFY[i] || 0));

            // Accumulate Granular Data
            Object.entries(assetData.tumors || {}).forEach(([tumor, tumorData]) => {
                // CY
                if (!granularPerAssetCY[asset][tumor]) granularPerAssetCY[asset][tumor] = {};
                Object.entries(tumorData.indications || {}).forEach(([indication, indicData]) => {
                    const existing = granularPerAssetCY[asset][tumor][indication] || Array(8).fill(0);
                    const incoming = (indicData.annualCY || []).slice(0, 8);
                    granularPerAssetCY[asset][tumor][indication] = existing.map((v, i) => v + (incoming[i] || 0));
                });

                // FY
                if (!granularPerAssetFY[asset][tumor]) granularPerAssetFY[asset][tumor] = {};
                Object.entries(tumorData.indications || {}).forEach(([indication, indicData]) => {
                    const existing = granularPerAssetFY[asset][tumor][indication] || Array(8).fill(0);
                    const incoming = (indicData.annualFY || []).slice(0, 8);
                    granularPerAssetFY[asset][tumor][indication] = existing.map((v, i) => v + (incoming[i] || 0));
                });
            });
        });
    });

    const normCycleKey = (s) => String(s || 'Default').trim().replace(/\s+/g, '_');
    const cycleKey = normCycleKey(cycle);

    return {
        annualCY: { [cycleKey]: annualPerAssetCY, Default: annualPerAssetCY },
        annualFY: { [cycleKey]: annualPerAssetFY, Default: annualPerAssetFY },
        granularCY: { [cycleKey]: granularPerAssetCY, Default: granularPerAssetCY },
        granularFY: { [cycleKey]: granularPerAssetFY, Default: granularPerAssetFY },
        metadata: { cycle, generatedAt: Date.now() },
        byOutputName: aggregatedByOutputName // Keep this if needed
    };
}

// ============================================================================
// AI ASSISTANT API COMPONENTS
// ============================================================================

/**
 * Send user query to AI assistant backend
 * Payload: { message }
 */
export async function sendAssistantQuery(message, sessionId, accessToken, userEmail) {
    const url = normalizeUrl(ASSISTANT_API_BASE_URL, "/assistant/query");

    return await apiRequest(
        url,
        {
            method: "POST",
            body: {
                message,
                session_id: sessionId,
                access_token: accessToken,
                user_email: userEmail
            },
            headers: {
                "Content-Type": "application/json"
            }
        },
        API_RETRY_MAP.sendAssistantQuery
    );
}
export async function submitToolExecution(payload) {
  const url = normalizeUrl(ASSISTANT_API_BASE_URL, "/assistant/execute");

  return await apiRequest(
    url,
    {
      method: "POST",
      body: payload
    },
    false
  );
}

// ============================================================================
// USER MANAGEMENT API COMPONENTS
// ============================================================================

/**
 * Fetch all users (admin)
 * Used in: UserManagement.jsx, AccessManagement.jsx
 */
export async function getUsers(accessToken) {
    const url = normalizeUrl(API_BASE_URL, '/admin/users');

    // Use deduplicator but bypass local cache to avoid duplicates with homeCacheService
    return apiDeduplicator.dedupe('users_list_nocache', async () => {
        const data = await apiRequest(url, { accessToken }, API_RETRY_MAP.getUsers);
        return data?.users || data;
    });
}

/**
 * Create a new user
 * Payload: { name, given_name, family_name, email, title, business_unit, organization, geo_name, access_level, active_status }
 */
export async function createUser(accessToken, payload) {
    const url = normalizeUrl(API_BASE_URL, '/admin/users');

    try {
        const data = await apiRequest(url, {
            method: 'POST',
            accessToken,
            body: payload
        }, API_RETRY_MAP.createUser);

        // Invalidate users cache on create
        localStorage.removeItem(`${CACHE_PREFIX}users_list`);
        return data;
    } catch (err) {
        // Custom message handling for create user if needed, or rely on generalized one
        if (err.status === 409) err.message = 'A user with this email already exists.';
        throw err;
    }
}

/**
 * Delete a user by email
 */
export async function deleteUserByEmail(accessToken, encodedEmail) {
    const url = normalizeUrl(API_BASE_URL, `/admin/users/${encodedEmail}`);
    const data = await apiRequest(url, { method: 'DELETE', accessToken }, API_RETRY_MAP.deleteUserByEmail);
    localStorage.removeItem(`${CACHE_PREFIX}users_list`);
    return data;
}

/**
 * Update a user's details
 * Payload: same as createUser
 */
export async function updateUserByEmail(accessToken, encodedEmail, payload) {
    const url = normalizeUrl(API_BASE_URL, `/admin/users/${encodedEmail}`);
    const data = await apiRequest(url, { method: 'PATCH', accessToken, body: payload }, API_RETRY_MAP.updateUserByEmail);
    localStorage.removeItem(`${CACHE_PREFIX}users_list`);
    return data;
}

export function buildUserPayloadFromForm({ name, email, isAdmin, businessUnit, organization, title, geography, active }) {
    const fullName = (name || '').trim();
    const parts = fullName.split(/\s+/).filter(Boolean);
    const first = parts.shift() || '';
    const family = parts.length ? parts.join(' ') : first;
    const emailPlain = (email || '').trim();
    const accessLevel = isAdmin ? 'Admin' : 'Forecaster';
    const geoLabel = geography?.label || geography?.value || '';

    return {
        name: fullName,
        given_name: first,
        family_name: family,
        email: emailPlain,
        title: title || '',
        business_unit: businessUnit || '',
        organization: organization || '',
        geo_name: geoLabel,
        access_level: accessLevel,
        active_status: active === false ? 'Inactive' : 'Active',
    };
}

// ============================================================================
// ACCESS MANAGEMENT API COMPONENTS
// ============================================================================

/**
 * Get user access models/permissions
 */
export async function getUserAccess(accessToken) {
    const url = normalizeUrl(API_BASE_URL, '/admin/users/access');
    return apiDeduplicator.dedupe('user_access_nocache', async () => {
        return apiRequest(url, { accessToken }, API_RETRY_MAP.getUserAccess);
    });
}

/**
 * Update user's model access
 * Payload: { models, assets }
 */
export async function updateUserModelAccess(accessToken, encodedEmail, payload) {
    const url = normalizeUrl(API_BASE_URL, `/admin/users/${encodedEmail}/models`);
    const data = await apiRequest(url, { method: 'PATCH', accessToken, body: payload }, API_RETRY_MAP.updateUserModelAccess);
    localStorage.removeItem(`${CACHE_PREFIX}user_access`);
    return data;
}

/**
 * Update user's feature flags
 * Payload: { features: { [key]: boolean } }
 */
export async function updateUserFeatures(accessToken, encodedEmail, payload) {
    const url = normalizeUrl(API_BASE_URL, `/admin/users/${encodedEmail}/features`);
    const data = await apiRequest(url, { method: 'PATCH', accessToken, body: payload }, API_RETRY_MAP.updateUserFeatures);
    localStorage.removeItem(`${CACHE_PREFIX}user_access`);
    return data;
}

// ============================================================================
// CYCLE MANAGEMENT API COMPONENTS
// ============================================================================

/**
 * Get all forecast cycles
 */
export async function getCycles(accessToken) {
    const url = normalizeUrl(API_BASE_URL, '/admin/cycles');
    return fetchWithCache('cycles_list', async () => {
        const data = await apiRequest(url, { accessToken }, API_RETRY_MAP.getCycles);
        return data?.cycles || data;
    });
}

/**
 * Create a new forecast cycle
 * Payload: { cycle_name, start_date, end_date, status }
 */
export async function createCycle(accessToken, payload) {
    const url = normalizeUrl(API_BASE_URL, '/admin/cycles');
    const data = await apiRequest(url, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.createCycle);
    localStorage.removeItem(`${CACHE_PREFIX}cycles_list`);
    return data;
}

/**
 * Update an existing cycle
 * Payload: { cycle_name, start_date, end_date, status }
 */
export async function updateCycle(accessToken, cycleId, payload) {
    const url = normalizeUrl(API_BASE_URL, `/admin/cycles/${cycleId}`);
    const data = await apiRequest(url, { method: 'PATCH', accessToken, body: payload }, API_RETRY_MAP.updateCycle);
    localStorage.removeItem(`${CACHE_PREFIX}cycles_list`);
    return data;
}

/**
 * Get all archived forecast cycles
 */
export async function getArchivedCycles(accessToken) {
    const url = normalizeUrl(API_BASE_URL, '/admin/cycles/archive');
    return fetchWithCache('archived_cycles', async () => {
        // We will cache it with key 'archived_cycles'
        const data = await apiRequest(url, { accessToken }, API_RETRY_MAP.getArchivedCycles);
        return data?.cycles || data;
    });
}

/**
 * Archive an existing cycle
 * Payload: { cycle_id, start_date, end_date }
 */
export async function archiveCycle(accessToken, cycleId, payload) {
    const url = normalizeUrl(API_BASE_URL, `/admin/cycles/archive/${cycleId}`);

    // According to specs, org_id has to be 2 and request_id must be provided
    const finalPayload = {
        ...payload,
        org_id: 2,
        request_id: payload.request_id || generateUUID()
    };

    const data = await apiRequest(url, { method: 'PATCH', accessToken, body: finalPayload }, API_RETRY_MAP.archiveCycle);

    // Invalidate caches upon successful archive
    localStorage.removeItem(`${CACHE_PREFIX}archived_cycles`);
    localStorage.removeItem(`${CACHE_PREFIX}cycles_list`);
    return data;
}

/**
 * Unarchive an existing cycle
 * Payload: { cycle_id, start_date, end_date }
 */
export async function unarchiveCycle(accessToken, cycleId, payload) {
    const url = normalizeUrl(API_BASE_URL, `/admin/cycles/unarchive/${cycleId}`);

    // According to specs, org_id has to be 2 and request_id must be provided
    const finalPayload = {
        ...payload,
        org_id: 2,
        request_id: payload.request_id || generateUUID()
    };

    const data = await apiRequest(url, { method: 'PATCH', accessToken, body: finalPayload }, API_RETRY_MAP.unarchiveCycle);

    // Invalidate caches upon successful unarchive
    localStorage.removeItem(`${CACHE_PREFIX}archived_cycles`);
    localStorage.removeItem(`${CACHE_PREFIX}cycles_list`);
    return data;
}

// ============================================================================
// SUBMISSION TRACKING API COMPONENTS
// ============================================================================

/**
 * Get submission tracking info for a user
 */
export async function getSubmissionTracking(accessToken, email) {
    const encodedEmail = encodeURIComponent(email);
    const url = normalizeUrl(API_BASE_URL, `/admin/users/${encodedEmail}/submissions`);
    return apiRequest(url, { accessToken }, API_RETRY_MAP.getSubmissionTracking);
}

// ============================================================================
// HOME PAGE API COMPONENTS
// ============================================================================

/**
 * Get recent activity feed
 */
export async function getRecentActivity(accessToken, email) {
    return fetchWithCache(`recentActivity:${email}`, async () => {
        const encodedEmail = encodeURIComponent(email);
        const url = normalizeUrl(API_BASE_URL, `/users/${encodedEmail}/recents`);
        const payload = await apiRequest(url, { accessToken }, API_RETRY_MAP.getRecentActivity);

        // Normalize logic
        const activities = Array.isArray(payload) ? payload :
            (Array.isArray(payload?.recent) ? payload.recent :
                (Array.isArray(payload?.activities) ? payload.activities :
                    (Array.isArray(payload?.data) ? payload.data : [])));

        // Transform for UI
        return activities.map(item => ({
            id: item.activity_id || item.id,
            text: item.description || item.text || '',
            date: item.timestamp || item.date || ''
        }));
    });
}

/**
 * GET chart data with integrated transformation and caching.
 * Returns { annual, granular, metadata } ready for UI.
 */
export async function getChartData(accessToken, cycleName) {
    const encodedName = encodeURIComponent(cycleName);
    const url = normalizeUrl(API_BASE_URL, `/users/${encodedName}/charts`);
    return fetchWithCache(`chart:${cycleName}`, async () => {
        return await apiRequest(url, { accessToken }, API_RETRY_MAP.getChartData);
    }, transformChartData); // Pass the transformation function
}

/**
 * Update user's favorite reports/views
 * Payload: { request_id, favourites }
 */
export async function updateFavourites(accessToken, email, favourites) {
    const encodedEmail = encodeURIComponent(email);
    const url = normalizeUrl(API_BASE_URL, `/users/${encodedEmail}/favourites`);
    const requestId = `REQ_${Date.now()}_${Math.random().toString(36).substring(2, 9).toUpperCase()}`;

    const payload = {
        request_id: requestId,
        favourites: Array.isArray(favourites) ? favourites.slice(0, 3) : [],
    };

    const data = await apiRequest(url, { method: 'PUT', accessToken, body: payload }, API_RETRY_MAP.updateFavourites);

    // Invalidate favourites cache
    localStorage.removeItem(`${CACHE_PREFIX}favourites:${email}`);
    return data;
}

/*
 * Get user's favourites
 */
export async function getFavourites(accessToken, email) {
    return fetchWithCache(`favourites:${email}`, async () => {
        const encodedEmail = encodeURIComponent(email);
        const url = normalizeUrl(API_BASE_URL, `/users/${encodedEmail}/favourites`);
        const payload = await apiRequest(url, { accessToken }, API_RETRY_MAP.getFavourites);

        return Array.isArray(payload) ? payload :
            (Array.isArray(payload?.favourites) ? payload.favourites :
                (Array.isArray(payload?.data) ? payload.data : []));
    });
}

/**
 * Fetch qualitative notes associated with forecasts
 * Payload: { request_id, forecast_ids, user_id }
 */
export async function getForecasterNotes(accessToken, userId, forecastIds) {
    const url = normalizeUrl(API_BASE_URL, '/KnowledgehubNotesExtract');
    const payload = {
        request_id: generateUUID(),
        forecast_ids: forecastIds,
        user_id: userId
    };
    return apiRequest(url, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.getForecasterNotes);
}

/**
 * Get Knowledge Hub Data
 * Fetches raw forecast data for Knowledge Hub calculations and aggregations
 * @param {string} accessToken - User's access token
 * @param {number} userId - User's ID
 * @param {Array<string>} forecastIds - Array of forecast IDs (without 'forecast_' prefix)
 * @param {number} year - Year for data filtering
 * @returns {Promise<object>} Raw API response data
 */
export async function getKnowledgeHubData(accessToken, userId, forecastIds, year) {
    const url = normalizeUrl(API_BASE_URL, '/KnowledgehubDataExtract');
    const payload = {
        request_id: generateUUID(),
        forecast_ids: forecastIds,
        user_id: userId,
        year: year
    };
    return apiRequest(url, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.getKnowledgeHubData);
}

/**
 * Fetch, Transform, Aggregate, and Cache Knowledge Hub Data
 * Complete pipeline wrapper for Knowledge Hub data operations
 * 
 * localStorage stores: filters, transformedData, aggregatedResults (rawData not cached to save space)
 * 
 * @param {string} accessToken - User's access token
 * @param {number} userId - User's ID
 * @param {Array<string>} forecastIds - Array of forecast IDs (without 'forecast_' prefix)
 * @param {object} filters - { cycle, asset, indication, year }
 * @param {object} nameMap - Optional mapping of forecastId -> scenarioName
 * @returns {Promise<object>} { rawData, transformedData, aggregatedResults, cached: boolean, stats }
 */
export async function fetchAndProcessKHData(accessToken, userId, forecastIds, filters, nameMap = {}) {
    // console.log('='.repeat(80));
    // console.log('[KH API Pipeline] 🚀 Starting Complete Data Pipeline...');
    // console.log('='.repeat(80));
    // console.log('[KH API Pipeline] Filters:', filters);
    // console.log('[KH API Pipeline] Forecast IDs:', forecastIds);
    // console.log('[KH API Pipeline] User ID:', userId);

    try {
        // Import required utilities (dynamic import to avoid circular dependencies)
        const { transformKnowledgeHubData } = await import('../utils/forecastProcessor.js');
        const { processForecastData } = await import('../utils/forecastProcessor.js');
        const { saveKHData, getKHData } = await import('../utils/khDataStorage.js');

        // Step 1: Fetch raw data from API
        // console.log('-'.repeat(80));
        // console.log('[KH API Pipeline] 📡 Step 1: Fetching data from API...');
        const rawData = await getKnowledgeHubData(accessToken, userId, forecastIds, filters.year);

        console.log('[KH API Pipeline] Raw Data from API:', rawData);

        // console.log('[KH API Pipeline] ✅ API Response received');

        const responseData = rawData?.data || {};
        const responseForecastIds = Object.keys(responseData);

        // console.log(`[KH API Pipeline] Processing ${responseForecastIds.length} scenarios...`);

        const results = [];
        let totalSaved = 0;
        const storageData = {};

        // Process and save each scenario individually for Detailed View
        for (const fid of responseForecastIds) {
            const info = nameMap[fid] || {};
            const scenarioName = typeof info === 'object' ? info.scenario || fid : info;
            const cycleName = typeof info === 'object' ? info.cycle || filters.cycle : filters.cycle;
            const scenarioRows = responseData[fid];

            if (!Array.isArray(scenarioRows)) continue;

            // console.log(`[KH API Pipeline] 🛠️ Processing Scenario: ${scenarioName} (${fid})`);

            // Step 2: Transform (Scenario-specific)
            // Create a mini-response to reuse the transformer
            const miniResponse = { data: { [fid]: scenarioRows } };
            const transformedData = transformKnowledgeHubData(miniResponse);

            // Step 3: Aggregate (Scenario-specific)
            const aggregationFilters = {
                asset: filters.asset?.toUpperCase() || filters.asset, // Normalize to uppercase to match data
                indication: filters.indication,
                year: filters.year
            };
            AppLogger.log('[KH API Pipeline] Aggregation filters:', aggregationFilters);
            AppLogger.log('[KH API Pipeline] Transformed data rows:', transformedData.length);
            if (transformedData.length > 0) {
                AppLogger.log('[KH API Pipeline] First row sample:', transformedData[0]);
                AppLogger.log('[KH API Pipeline] Sample assets:', [...new Set(transformedData.slice(0, 100).map(r => r.asset || r.asset_name))]);
                AppLogger.log('[KH API Pipeline] Sample indications:', [...new Set(transformedData.slice(0, 100).map(r => r.indication || r.indication_name))]);
            }
            const aggregatedResults = processForecastData(transformedData, aggregationFilters);
            AppLogger.log('[KH API Pipeline] Aggregation complete, metrics:', Object.keys(aggregatedResults).length);
            AppLogger.log('[KH API Pipeline] Sample metrics:', Object.entries(aggregatedResults).slice(0, 5));
            AppLogger.log('[KH API Pipeline] Sample metric values:', Object.entries(aggregatedResults).slice(0, 3).map(([k, v]) => `${k}: ${v}`));

            // Step 4: Add to storage object
            // Use forecastId as the unique key for storage
            if (!storageData[fid]) {
                storageData[fid] = {
                    cycle: cycleName,
                    forecastId: fid,
                    scenarioName: scenarioName,
                    transformedData,
                    aggregatedResults
                };
                totalSaved++;
            }
            results.push({
                forecastId: fid,
                scenarioName,
                transformedCount: transformedData.length,
                metricsCount: Object.keys(aggregatedResults).length,
                aggregatedResults
            });
        }

        // SAVE MEGA LOCAL (With Merge)
        // Key: api_cache:khdetailed
        // Structure: { [ScenarioName]: { cycle, transformedData, aggregatedResults } }

        // 1. Get existing data
        const existingData = getKHData({}) || {};

        // 2. Merge new data on top of existing
        const finalStorage = { ...existingData, ...storageData };

        // 3. Save merged data
        saveKHData({}, finalStorage);

        const endTime = performance.now();

        // console.log('='.repeat(80));
        // console.log(`[KH API Pipeline] ✅ Pipeline Complete! Saved ${totalSaved} scenarios.`);
        // console.log('='.repeat(80));

        return {
            rawData,
            results,
            stats: {
                scenariosProcessed: results.length,
                scenariosSaved: totalSaved,
                totalForecasts: responseForecastIds.length
            }
        };

    } catch (error) {
        console.error('='.repeat(80));
        console.error('[KH API Pipeline] ❌ Pipeline Failed!');
        console.error('='.repeat(80));
        console.error('[KH API Pipeline] Error:', error.message);
        console.error('[KH API Pipeline] Stack:', error.stack);
        console.error('='.repeat(80));

        throw error;
    }
}


// ============================================================================
// REPORT AUTOMATION API COMPONENTS
// ============================================================================

/**
 * Generate PowerPoint Report
 * Payload: { user_id, request_id, template_selection, filter_selection, scenario_selection }
 */
export async function generateReport(accessToken, payload) {
    if (API_DEBUG) {
        // console.log('[ReportAPI] Generating report with payload:', payload);
    }
    AppLogger.log('\n========== [generateReport] API BODY ==========');
    AppLogger.log(JSON.stringify(payload, null, 2));
    AppLogger.log('================================================\n');
    return apiRequest(REPORT_API_URL, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.generateReport);
}

/**
 * Get Report History
 * @param {string} accessToken - User's access token
 * @param {string} userId - User's ID
 * @returns {Promise<Array>} List of generated reports
 */
export async function getReportHistory(accessToken, userId) {
    const url = normalizeUrl(API_BASE_URL, '/PPTMetadata');
    const payload = { user_id: userId };

    console.log('[getReportHistory] Fetching history for userId:', userId);
    const response = await apiRequest(url, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.getReportHistory);
    console.log('[getReportHistory] Raw API response:', response);

    // Extract data from the response structure
    // Response format: { ok: true, request_id: "...", rds: { ok: true, data: [...] } }
    // Some responses use 'metadata' instead of 'data'
    const reportData = response?.rds?.data || response?.rds?.metadata || [];
    console.log('[getReportHistory] Extracted reportData:', reportData);

    // Map backend status to UI status
    const statusMap = {
        // Group 1: Processing
        'PENDING': 'Processing',
        'FETCHING_DATA': 'Processing',
        'DATA_MERGED': 'Processing',
        'DATA_UPLOADED': 'Processing',

        // Group 2: Generating (Consolidated)
        'MAIN_LAMBDA_INVOKED': 'Generating',
        'PROCESSING': 'Generating',
        'PPTX_UPLOADED': 'Generating',
        'SLICER_INVOKED': 'Generating',
        'AUTO_SLICING': 'Generating',
        'AUTO_SLICE_UPLOADED': 'Generating',
        'AUTO_PDF_TRIGGERED': 'Generating',
        'GENERATING_PDF': 'Generating',

        // Group 3: Ready
        'COMPLETED': 'Ready',

        // Group 4: Failed
        'FAILED': 'Failed'
    };

    // Reverse-map API deck-type values to display labels
    const DECK_TYPE_TO_CATEGORY = {
        'LE_Deck': 'LE Storyboards',
        'Plan_Deck': 'Plan Storyboards',
        'AF_Deck': 'AF Storyboards',
        'MBR_Deck': 'MBR Storyboards'
    };

    // Reverse-map API slide-group values to display labels
    const SLIDE_GROUP_TO_SUBCATEGORY = {
        'Brand': 'Brand Summary',
        'Indication': 'Indication-Level Summary',
        'Leadership': 'Leadership Deck'
    };

    // Transform API response to match frontend expected format
    const transformedData = reportData.map(item => {
        const rawStatus = item.status || 'Unknown';
        const mappedStatus = statusMap[rawStatus] || 'Failed';

        // Parse payload_json to extract the original request body
        // payload_json contains the exact API body that was sent when the report was generated
        let parsedPayload = {};
        if (item.payload_json) {
            try {
                parsedPayload = typeof item.payload_json === 'string'
                    ? JSON.parse(item.payload_json)
                    : item.payload_json;
            } catch (e) {
                console.warn('[getReportHistory] Failed to parse payload_json for item:', item.data_id, e);
            }
        }

        // Build configureFilters from the parsed payload using reverse mappings
        const configureFilters = {
            category: DECK_TYPE_TO_CATEGORY[parsedPayload['deck-type']] || parsedPayload['deck-type'] || '',
            subCategory: SLIDE_GROUP_TO_SUBCATEGORY[parsedPayload['slide-group']] || parsedPayload['slide-group'] || '',
            asset: parsedPayload['asset'] || '',
            indication: Array.isArray(parsedPayload['indication']) ? parsedPayload['indication'] : [],
            cycle: parsedPayload['cycle'] || '',
            comparator: parsedPayload['comparator-cycle'] || '',
            planCycle: parsedPayload['plan-cycle'] || '',
            baseYear: parsedPayload['base-year'] || ''
        };

        return {
            id: item.data_id,
            userId: item.user_id,
            pptName: item.file_name,
            generatedOn: item.file_generation_timestamp,
            status: mappedStatus,
            requestUUID: item.request_id,
            // Default UI fields
            pdfUrl: null,
            pptUrl: null,
            slides: [],
            configureFilters,
            previewFilters: {}
        };
    });
    console.log('[getReportHistory] Transformed data:', transformedData);
    return transformedData;
}

/**
 * Trigger Slide Slicing for a generated report
 * Payload: { file_id, selected_slides }
 */
export async function sliceReportSlides(accessToken, payload) {
    return apiRequest(SLICER_API_URL, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.sliceReportSlides);
}

/**
 * Get Sliced Report Download Link
 * Payload: { action, request_id }
 */
export async function getSlicedReportDownloadLink(idToken, payload) {
    return apiRequest(SQL_DB_QUERY_URL, { method: 'POST', accessToken: idToken, body: payload }, API_RETRY_MAP.getSlicedReportDownloadLink);
}

/**
 * Get Report Files (PDF and PPT URLs)
 * Payload: { action, secret_name, email_id, UUID }
 */
export async function getReportFiles(idToken, email, uuid) {
    const payload = {
        action: API_ACTIONS.POWERPOINT_AUTOMATION,
        secret_name: API_SECRETS.DSI_DEV_REMAINING,
        email_id: email,
        UUID: [uuid]
    };

    return apiRequest(SQL_DB_QUERY_URL, {
        method: 'POST',
        accessToken: idToken,
        body: payload
    }, API_RETRY_MAP.getReportFiles);
}

// ============================================================================
// MODEL LIBRARY API COMPONENTS
// ============================================================================

const MODEL_LIBRARY_URL = normalizeUrl(API_BASE_URL, '/ModelLibrary');

/**
 * Fetch all models for a user
 * Uses 5-min cache with stale-while-revalidate pattern
 * @param {string} accessToken - User's access token
 * @param {number} userId - User's ID
 * @returns {Promise<Array>} Transformed models grouped by asset
 */
export async function fetchModels(accessToken, userId) {
    return fetchWithCache(`model_library:${userId}`, async () => {
        const payload = {
            user_id: userId,
            operation: API_OPERATIONS.FETCH_MODELS
        };

        const response = await apiRequest(MODEL_LIBRARY_URL, {
            method: 'POST',
            accessToken,
            body: payload
        }, API_RETRY_MAP.fetchModels);

        return response?.models || [];
    });
}

/**
 * Get presigned download URL for a model
 * Always makes a fresh request (no caching)
 * @param {string} accessToken - User's access token  
 * @param {number} userId - User's ID
 * @param {string} modelUuid - Model's UUID (model_id from fetchModels)
 * @returns {Promise<Object>} { ok, download_url, ... }
 */
export async function getModelDownloadUrl(accessToken, userId, modelUuid) {
    const payload = {
        user_id: userId,
        operation: API_OPERATIONS.GENERATE_DOWNLOAD_URL,
        model_uuid: modelUuid
    };

    return apiRequest(MODEL_LIBRARY_URL, {
        method: 'POST',
        accessToken,
        body: payload
    }, API_RETRY_MAP.getModelDownloadUrl);
}

/**
 * Clear Model Library cache (called on logout)
 */
export function clearModelLibraryCache() {
    try {
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(`${CACHE_PREFIX}model_library:`)) {
                keysToRemove.push(key);
            }
        }
        keysToRemove.forEach(k => localStorage.removeItem(k));
        if (API_DEBUG && keysToRemove.length > 0) {
            console.log(`[ApiService] 🧹 Cleared ${keysToRemove.length} Model Library cache keys`);
        }
    } catch (e) {
        console.warn('[ApiService] Failed to clear Model Library cache', e);
    }
}

// ============================================================================
// ASSET MANAGEMENT API COMPONENTS
// ============================================================================

/**
 * Fetch all assets
 * @param {string} accessToken - User's access token
 * @param {number} userId - User's ID
 * @returns {Promise<Array>} List of assets
 */
export async function fetchAssets(accessToken, userId) {
    const url = normalizeUrl(API_BASE_URL, '/AssetReadCreate');
    const payload = {
        operation: API_OPERATIONS.FETCH_ASSETS,
        user_id: userId
    };

    if (API_DEBUG) console.log('[API] Fetching assets for user:', userId);

    try {
        const response = await apiRequest(url, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.fetchAssets);

        if (API_DEBUG) {
            console.log(`[API] Fetched ${response?.assets?.length || 0} assets`);
        }

        // Filter out deprecated assets
        const assets = (response?.assets || []).filter(asset => asset.is_deprecated !== "Yes");

        return {
            ok: response.ok,
            assets: assets,
            total: assets.length,
            request_id: response.request_id
        };
    } catch (err) {
        console.error('[API] Failed to fetch assets:', err);
        throw err;
    }
}

/**
 * Create a new asset
 * @param {string} accessToken - User's access token
 * @param {number} userId - User's ID
 * @param {string} assetName - Name of the asset to create
 * @param {string} isDeprecated - "Yes" or "No"
 * @returns {Promise<Object>} Created asset details
 */
export async function createAsset(accessToken, userId, assetName, isDeprecated = "No") {
    const url = normalizeUrl(API_BASE_URL, '/AssetReadCreate');
    const payload = {
        operation: API_OPERATIONS.CREATE_ASSET,
        user_id: userId,
        asset: assetName,
        is_deprecated: isDeprecated
    };

    if (API_DEBUG) console.log('[API] Creating asset:', assetName);

    try {
        const response = await apiRequest(url, { method: 'POST', accessToken, body: payload }, API_RETRY_MAP.createAsset);

        if (API_DEBUG) {
            console.log('[API] Asset created successfully:', response.asset_id);
        }

        return response;
    } catch (err) {
        console.error('[API] Failed to create asset:', err);
        throw err;
    }
}

// ============================================================================
// CONTACT FORM API COMPONENTS
// ============================================================================

/**
 * Submit contact/support form to Power Automate flow.
 * Supports both JSON and FormData payloads.
 * Cannot use apiRequest() because:
 *   - apiRequest() calls JSON.stringify(body) which destroys FormData
 *   - Contact form needs AbortController.signal support
 *   - Sends to VITE_PA_FLOW_URL, not API_BASE_URL
 *
 * @param {Object} options
 * @param {string|FormData} options.body - JSON string or FormData
 * @param {Object} options.headers - Custom headers (e.g., Content-Type for JSON)
 * @param {AbortSignal} [options.signal] - Optional AbortController signal
 * @returns {Promise<void>} - Resolves on success, throws on failure
 */
export async function submitContactForm({ body, headers = {}, signal }) {
    if (!CONTACT_FLOW_URL) {
        throw new Error('Contact form is not configured.');
    }

    const res = await fetch(CONTACT_FLOW_URL, {
        method: 'POST',
        headers,
        body,
        signal,
    });

    if (!res.ok) {
        throw new Error('Flow error');
    }
}

// ============================================================================
// MODEL CREATION API COMPONENTS
// ============================================================================

/**
 * Check status of model creation requests for a user.
 * @param {string} accessToken
 * @param {number|string} userId
 * @returns {Promise<Object>} - { success, requests: [...] }
 */
export async function checkModelCreationStatus(accessToken, userId) {
    return apiRequest(CREATE_MODEL_URL, {
        method: 'POST',
        accessToken,
        body: {
            operation: API_OPERATIONS.CHECK_STATUS,
            user_id: userId,
            status_filter: API_STATUS_FILTERS.ALL
        }
    }, API_RETRY_MAP.checkModelCreationStatus);
}

/**
 * Create a new forecasting model.
 * @param {string} accessToken
 * @param {Object} payload - Output of buildAPIPayload() from CreateModelWizard
 * @returns {Promise<Object>} - { success, model_uuid, model_name, message }
 */
export async function createNewModel(accessToken, payload) {
    return apiRequest(CREATE_MODEL_URL, {
        method: 'POST',
        accessToken,
        body: payload
    }, API_RETRY_MAP.createNewModel);
}

// ============================================================================
// FILE DOWNLOAD API COMPONENTS
// ============================================================================

/**
 * Download a file from a presigned/public URL as a Blob.
 * Used for S3 presigned URLs, sample PDFs, or any binary download.
 * No auth header is sent (presigned URLs contain auth in query params).
 * Uses plain fetch without timeout to handle large file downloads properly.
 * Used in: ReportAutomation.jsx, ModelManagement.jsx, CreateModelWizard.jsx
 *
 * @param {string} url - Presigned or public URL
 * @returns {Promise<Blob>} - The downloaded file as a Blob
 */
export async function downloadPresignedFile(url) {
    // Use plain fetch for presigned URLs - no timeout, no retry logic
    // This prevents corruption of large files due to timeout abort
    const res = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        cache: 'no-cache'
    });

    if (!res.ok) {
        throw new Error(`Download failed: ${res.status}`);
    }

    return res.blob();
}

/**
 * Extract specific slides from a PPT file via backend API.
 * Returns Blob (binary PPTX content).
 * Used in: ReportAutomation.jsx
 *
 * @param {string} accessToken
 * @param {Object} payload - { ppt_url, slide_numbers, report_id, metadata }
 * @returns {Promise<Blob>} - PPTX file as Blob
 */
export async function extractReportSlides(accessToken, payload) {
    return fetchBlob('/api/reports/extract-slides', {
        method: 'POST',
        accessToken,
        body: payload
    }, API_RETRY_MAP.extractReportSlides);
}

/**
 * Fetch JSON from a public/presigned URL (no auth).
 * Used for S3 tags JSON files and similar public resources.
 * Used in: ReportAutomation.jsx
 *
 * @param {string} url - Public URL to fetch JSON from
 * @returns {Promise<Object>} - Parsed JSON response
 */
export async function fetchJsonFromUrl(url) {
    const res = await fetchWithRetry(url, { method: 'GET' }, 1, API_RETRY_MAP.fetchJsonFromUrl);
    if (!res.ok) {
        throw new Error(`Failed to fetch: ${res.status}`);
    }
    return res.json();
}

// Export default object
export default {
    API_BASE_URL,
    RETRY_CONFIG,
    API_RETRY_MAP,
    sendAssistantQuery,
    getUsers,
    createUser,
    deleteUserByEmail,
    updateUserByEmail,
    buildUserPayloadFromForm,
    getUserAccess,
    updateUserFeatures,
    updateUserModelAccess,
    getCycles,
    createCycle,
    updateCycle,
    getSubmissionTracking,
    getRecentActivity,
    getChartData,
    updateFavourites,
    getFavourites,
    getForecasterNotes,
    getKnowledgeHubData,
    fetchAndProcessKHData,
    generateReport,
    getReportHistory,
    getReportFiles,
    fetchModels,
    getModelDownloadUrl,
    clearModelLibraryCache,
    fetchAssets,
    createAsset,
    submitContactForm,
    checkModelCreationStatus,
    createNewModel,
    downloadPresignedFile,
    extractReportSlides,
    fetchJsonFromUrl,
};
