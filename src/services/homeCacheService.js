// src/services/homeCacheService.js
/**
 * Centralized cache management service for Home page data
 * Handles localStorage operations, cache versioning, and API integration
 */

import { cacheGet, cacheSet, cacheRemove, cacheExists, safeDecompressAndParse } from '../lib/localstorage/cacheManager';
import AppCompression from '../lib/AppCompression';
import { getAccessToken } from '../api/auth';
import {
    getRecentActivity,
    getSubmissionTracking,
    getFavourites,
    getUsers,
    getUserAccess,
    getForecasterNotes,
    getArchivedCycles
} from '../api/apiService';

// Cache configuration
const CACHE_VERSION = 'v2';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const CACHE_PREFIX = 'api_cache:';

const CACHE_KEYS = {
    USERS_LIST: 'users_list_raw',
    USER_ACCESS: 'user_access_list_raw',
    RECENT_ACTIVITY: 'recent',
    CYCLES: 'cycles',
    FAVOURITES: 'favourites',
    SUBMISSION_TRACKING: 'submission_tracking_raw',
    WELCOME: 'welcome',
    USER_PROFILE: 'user_profile',
    FORECASTER_NOTES: 'forecaster_notes',
    ARCHIVED_CYCLES: 'archived_cycles',
};

// ... (skipping unchanged lines)



/**
 * Helper: Build full cache key with prefix
 */
const getCacheKey = (suffix) => `${CACHE_PREFIX}${suffix}`;

/**
 * Helper: Remove specific cache entry
 */
const clearCache = (key) => {
    try {
        localStorage.removeItem(getCacheKey(key));
        console.log(`[HomeCache] Cleared cache: ${key}`);
        return true;
    } catch (e) {
        console.warn(`[HomeCache] Failed to clear cache: ${key}`, e);
        return false;
    }
};

/**
 * Clean up legacy storage keys
 */
const cleanupLegacyStorage = () => {
    try {
        const patternsToRemove = [
            'home_cache:',       // Old cache prefix (replaced by api_cache:)
            'assetpairs:user:',
            'feature-access:user:',
            'fa:collapsed:',
            'cycleMetaOverrides',
            'demo_',
        ];
        const exactKeysToRemove = [
            'api_cache:cycles_list', // Old cycles key (now using 'cycles')
            'api_cache:users_list',  // Old non-raw version
            'api_cache:user_access', // Old non-raw version
        ];

        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key) continue;

            if (exactKeysToRemove.includes(key)) {
                keysToRemove.push(key);
            } else if (patternsToRemove.some(pattern => key.startsWith(pattern))) {
                keysToRemove.push(key);
            }
        }

        if (keysToRemove.length > 0) {
            console.log(`[HomeCache] Cleaning up ${keysToRemove.length} legacy storage entries...`);
            keysToRemove.forEach(key => localStorage.removeItem(key));
        }
    } catch (e) {
        console.warn('[HomeCache] Legacy cleanup failed', e);
    }
};

// Run legacy cleanup on module load to ensure old keys are removed
cleanupLegacyStorage();

/**
 * Prune low-priority caches to free up space
 */
const pruneStorage = (preserveKey) => {
    const LOW_PRIORITY = [
        CACHE_KEYS.RECENT_ACTIVITY,
        CACHE_KEYS.CYCLES,
        CACHE_KEYS.FAVOURITES,
        CACHE_KEYS.WELCOME
    ];

    let cleared = 0;
    for (const key of LOW_PRIORITY) {
        if (key === preserveKey) continue;
        // Check if exists before clearing to log accurate count
        if (localStorage.getItem(getCacheKey(key))) {
            clearCache(key);
            cleared++;
        }
    }
    return cleared;
};

/**
 * Safe decompress and parse helper - handles both compressed and uncompressed data
 */
// Local safeDecompressAndParse removed to use centralized version from cacheManager

/**
 * Helper: Write data to localStorage with timestamp and LZ-string compression
 */
const writeCache = (key, data, schema = null, retry = true) => {
    try {
        const payload = {
            timestamp: Date.now(),
            data
        };
        if (schema) {
            payload.data = { ...data, schema };
        }
        const compressed = AppCompression.compress(JSON.stringify(payload));
        localStorage.setItem(getCacheKey(key), compressed);
        return true;
    } catch (e) {
        if (retry && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
            console.warn(`[HomeCache] Quota exceeded writing ${key}, attempting cleanup...`);

            // 1. Legacy cleanup
            cleanupLegacyStorage();

            // 2. Prune low priority items
            pruneStorage(key);

            // 3. Retry (no infinite recursion)
            return writeCache(key, data, schema, false);
        }

        console.warn(`[HomeCache] Failed to write cache: ${key}`, e);
        if (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
            console.error('[HomeCache] Storage Quota Exceeded! content length:', JSON.stringify(data).length);
        }
        return false;
    }
};

/**
 * Helper: Read data from localStorage (with TTL check and auto-decompression)
 */
const readCache = (key, ignoreTTL = false) => {
    try {
        const raw = localStorage.getItem(getCacheKey(key));
        if (!raw) return null;

        const parsed = safeDecompressAndParse(raw);
        if (!parsed || typeof parsed !== 'object') return null;

        const ts = Number(parsed.timestamp || 0);
        const isFresh = Date.now() - ts < CACHE_TTL_MS;

        if (!ignoreTTL && !isFresh) return null;

        return parsed.data ?? null;
    } catch (e) {
        console.warn(`[HomeCache] Failed to read cache: ${key}`, e);
        return null;
    }
};



/**
 * Clear all home caches except for a specific email (for account switching)
 */
const clearAllCaches = (exceptEmail = null) => {
    try {
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i) || '';
            if (k.startsWith(CACHE_PREFIX)) {
                if (exceptEmail) {
                    // Preserve caches for the current email only (if email-specific keys exist)
                    const parts = k.split(':');
                    const emailFromKey = parts.length >= 3 ? parts[1] : null;
                    if (emailFromKey && emailFromKey === exceptEmail) continue;
                }
                keysToRemove.push(k);
            }
        }
        keysToRemove.forEach((k) => {
            try { localStorage.removeItem(k); } catch { }
        });
        if (keysToRemove.length) {
            console.log('[HomeCache] Cleared all caches', {
                removed: keysToRemove.length,
                preservedFor: exceptEmail || null
            });
        }
        return true;
    } catch (e) {
        console.warn('[HomeCache] Failed to clear all caches', e);
        return false;
    }
};

/**
 * Detect organization from email domain
 */
const detectOrgFromEmail = (email) => {
    const val = String(email || '').trim().toLowerCase();
    const m = val.match(/@([^@\s>]+)$/);
    if (!m) return '';
    const domain = m[1];
    if (domain.endsWith('daiichisankyo.com')) return 'Daiichi-Sankyo';
    if (domain.endsWith('viscadia.com')) return 'Viscadia';
    return '';
};

/**
 * Normalize raw Cognito user data to table-friendly format
 */
const normalizeUsers = (rawUsers) => {
    if (!Array.isArray(rawUsers)) return [];

    return rawUsers.map((u, idx) => {
        const attrsArr = Array.isArray(u.Attributes) ? u.Attributes : [];
        const attrs = {};
        for (const a of attrsArr) {
            if (a && a.Name) attrs[a.Name] = a.Value;
        }

        const email = attrs.email || attrs.Email || '';
        const given = attrs.given_name || '';
        const family = attrs.family_name || '';
        const name = attrs.name || `${given} ${family}`.trim();
        const org = attrs['custom:organization'] || attrs.organization || detectOrgFromEmail(email);
        const title = attrs['custom:title'] || attrs.title || '';
        const bu = attrs['custom:business_unit'] || attrs.business_unit || attrs.businessUnit || '';
        const access = attrs['custom:access_level'] || u.access || '';
        const id = u.id || attrs.sub || u.sub || u.Username || u.username || String(idx + 1);

        // Extract and map geography
        const rawGeo = attrs['custom:geography'] || attrs['custom:country'] || '';
        let geo = null;
        let geoCode = null;
        if (rawGeo) {
            const geoStr = String(rawGeo).trim();
            if (geoStr === 'India' || geoStr === 'IN') {
                geo = 'India';
                geoCode = 'IN';
            } else if (geoStr === 'United States' || geoStr === 'US') {
                geo = 'United States';
                geoCode = 'US';
            } else {
                geo = geoStr;
                geoCode = geoStr;
            }
        }

        return {
            id,
            Username: u.Username || u.username || '',
            name,
            given_name: given,
            family_name: family,
            email,
            org,
            title,
            bu,
            access,
            access,
            enabled: (typeof u.Enabled === 'boolean' ? u.Enabled : (String(u.Enabled || '').toLowerCase() === 'false' ? false : undefined)),
            userStatus: u.UserStatus || undefined,
            geo,
            geoCode,
        };
    });
};

const logMetrics = (apiName, metrics) => {
    // console.log(`[Metrics] ${apiName}: ...`);
};

/**
 * Fetch and cache users list
 */
export const fetchAndCacheUsers = async (token) => {
    const metrics = { startTime: new Date().toISOString(), status: 'Pending', apiDuration: 0, transformDuration: 0, storageEndTime: 'N/A' };
    const t0 = performance.now();

    try {
        const response = await getUsers(token);
        const t1 = performance.now();
        metrics.responseLimit = new Date().toISOString();
        metrics.apiDuration = Math.round(t1 - t0);
        metrics.status = '200 OK';

        const t2 = performance.now();
        const rawList = Array.isArray(response?.users)
            ? response.users
            : (Array.isArray(response) ? response : []);

        const normalized = normalizeUsers(rawList);
        const t3 = performance.now();
        metrics.transformDuration = Math.round(t3 - t2);

        const t4 = performance.now();
        writeCache(CACHE_KEYS.USERS_LIST, { users: normalized, schema: CACHE_VERSION });
        const t5 = performance.now();
        metrics.storageEndTime = new Date().toISOString();


        return normalized;
    } catch (e) {
        metrics.status = `Failed: ${e.message}`;
        metrics.responseLimit = metrics.responseLimit || new Date().toISOString();
        console.error('[HomeCache] Failed to fetch users', e);
        throw e;
    } finally {
        logMetrics('fetchAndCacheUsers', metrics);
    }
};

/**
 * Fetch and cache user access list
 */
export const fetchAndCacheUserAccess = async (token) => {
    const metrics = { startTime: new Date().toISOString(), status: 'Pending', apiDuration: 0, transformDuration: 0, storageEndTime: 'N/A' };
    const t0 = performance.now();

    try {
        const response = await getUserAccess(token);
        const t1 = performance.now();
        metrics.responseLimit = new Date().toISOString();
        metrics.apiDuration = Math.round(t1 - t0);
        metrics.status = '200 OK';

        // No heavy transformation here, but we'll measure the "prep" time if any
        const t2 = performance.now();
        const t3 = performance.now();
        metrics.transformDuration = Math.round(t3 - t2);

        const t4 = performance.now();
        writeCache(CACHE_KEYS.USER_ACCESS, response);
        const t5 = performance.now();
        metrics.storageEndTime = new Date().toISOString();

        const items = response?.items || response?.data || response;
        const count = Array.isArray(items) ? items.length : undefined;


        return response;
    } catch (e) {
        metrics.status = `Failed: ${e.message}`;
        metrics.responseLimit = metrics.responseLimit || new Date().toISOString();
        console.error('[HomeCache] Failed to fetch user access', e);
        throw e;
    } finally {
        logMetrics('fetchAndCacheUserAccess', metrics);
    }
};

/**
 * Fetch and cache recent activity
 */
export const fetchAndCacheRecentActivity = async (token, email) => {
    const metrics = { startTime: new Date().toISOString(), status: 'Pending', apiDuration: 0, transformDuration: 0, storageEndTime: 'N/A' };
    const t0 = performance.now();

    try {
        const response = await getRecentActivity(token, email);
        const t1 = performance.now();
        metrics.responseLimit = new Date().toISOString();
        metrics.apiDuration = Math.round(t1 - t0);
        metrics.status = '200 OK';

        const t2 = performance.now();
        const normalized = Array.isArray(response?.value) ? response.value : Array.isArray(response) ? response : [];

        // Transform API response to component format
        const transformed = normalized.map(item => ({
            id: item.activity_id || item.id,
            text: item.description || item.text || '',
            date: item.timestamp || item.date || ''
        }));
        const t3 = performance.now();
        metrics.transformDuration = Math.round(t3 - t2);

        const t4 = performance.now();
        writeCache(CACHE_KEYS.RECENT_ACTIVITY, transformed);
        const t5 = performance.now();
        metrics.storageEndTime = new Date().toISOString();


        return transformed;
    } catch (e) {
        metrics.status = `Failed: ${e.message}`;
        metrics.responseLimit = metrics.responseLimit || new Date().toISOString();
        console.error('[HomeCache] Failed to fetch recent activity', e);
        throw e;
    } finally {
        logMetrics('fetchAndCacheRecentActivity', metrics);
    }
};

/**
 * Fetch and cache submission tracking (cycles)
 */
export const fetchAndCacheSubmissionTracking = async (token, email, retry = true) => {
    const metrics = { startTime: new Date().toISOString(), status: 'Pending', apiDuration: 0, transformDuration: 0, storageEndTime: 'N/A' };
    const t0 = performance.now();

    try {
        const [response] = await Promise.all([
            getSubmissionTracking(token, email),
            getArchivedCycles(token).catch(e => console.warn('[HomeCache] Background fetch of archived cycles failed:', e))
        ]);
        const t1 = performance.now();
        metrics.responseLimit = new Date().toISOString();
        metrics.apiDuration = Math.round(t1 - t0);
        metrics.status = '200 OK';

        const t2 = performance.now();
        const payload = (response && typeof response === 'object' && 'value' in response)
            ? (response.value || {})
            : (response || {});

        const meta = Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : [];
        const cycleMeta = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];

        // Store raw detailed output
        // Store raw detailed output
        const writeSuccess = writeCache(CACHE_KEYS.SUBMISSION_TRACKING, response);

        if (!writeSuccess && retry) {
            console.warn('[HomeCache] Submission tracking write failed. Clearing cache and retrying API call...');
            clearCache(CACHE_KEYS.SUBMISSION_TRACKING);
            return fetchAndCacheSubmissionTracking(token, email, false);
        }

        // Format date helper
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

        // Transform to cycles format
        const transformedCycles = meta.map((cycle) => {
            const cycleName = cycle?.cycle_name || cycle?.cycle || '';
            const assets = Array.isArray(cycle?.assets) ? cycle.assets : [];
            const gcmId = cycle?.gcm_id;

            let dueIso = cycle?.cycle_end_time || '';
            let startIso = cycle?.cycle_start_time || '';

            if (cycleMeta.length) {
                const match = cycleMeta.find(cm =>
                    (cm?.gcm_id && gcmId && cm.gcm_id === gcmId) ||
                    (cm?.cycle_name && cm.cycle_name === cycleName)
                );
                if (match) {
                    if (match.cycle_end_time) dueIso = match.cycle_end_time;
                    if (match.cycle_start_time) startIso = match.cycle_start_time;
                }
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
                startDate: startIso,
                submitted,
                total,
                rows,
            };
        });
        const t3 = performance.now();
        metrics.transformDuration = Math.round(t3 - t2);

        const t4 = performance.now();
        writeCache(CACHE_KEYS.CYCLES, transformedCycles);
        const t5 = performance.now();
        metrics.storageEndTime = new Date().toISOString();



        // Return the raw payload so calling code can access cycle_metadata and submission_metadata
        return payload;
    } catch (e) {
        metrics.status = `Failed: ${e.message}`;
        metrics.responseLimit = metrics.responseLimit || new Date().toISOString();
        console.error('[HomeCache] Failed to fetch submission tracking', e);
        throw e;
    } finally {
        logMetrics('fetchAndCacheSubmissionTracking', metrics);
    }
};

/**
 * Fetch and cache forecaster notes
 */
export const fetchAndCacheForecasterNotes = async (token, userId, forecastIds, nameMap = {}) => {
    const metrics = { startTime: new Date().toISOString(), status: 'Pending', apiDuration: 0, transformDuration: 0, storageEndTime: 'N/A' };
    const t0 = performance.now();

    try {
        const response = await getForecasterNotes(token, userId, forecastIds);
        const t1 = performance.now();
        metrics.responseLimit = new Date().toISOString();
        metrics.apiDuration = Math.round(t1 - t0);
        metrics.status = '200 OK';

        const t2 = performance.now();
        const data = response?.data || {};

        // Inject scenario names and map Overall Notes -> forecaster_notes
        Object.keys(data).forEach(id => {
            if (data[id]) {
                const updates = {};

                // Inject scenario name if available in map
                if (nameMap && nameMap[id]) {
                    const info = nameMap[id];
                    updates.scenario_name = typeof info === 'object' ? info.scenario : info;
                }

                // Map Overall Notes to forecaster_notes
                const categoryNotes = data[id].categoryNotes || {};
                const overall = data[id]["Overall Notes"] || data[id]["Overall"] || categoryNotes["Overall Notes"] || categoryNotes["Overall"];
                if (overall) {
                    updates.forecaster_notes = overall;
                }

                if (Object.keys(updates).length > 0) {
                    data[id] = { ...data[id], ...updates };
                }
            }
        });

        const t3 = performance.now();
        metrics.transformDuration = Math.round(t3 - t2);

        const t4 = performance.now();
        writeCache(CACHE_KEYS.FORECASTER_NOTES, data);
        const t5 = performance.now();
        metrics.storageEndTime = new Date().toISOString();

        return data;
    } catch (e) {
        metrics.status = `Failed: ${e.message}`;
        metrics.responseLimit = metrics.responseLimit || new Date().toISOString();
        console.error('[HomeCache] Failed to fetch forecaster notes', e);
        throw e;
    } finally {
        logMetrics('fetchAndCacheForecasterNotes', metrics);
    }
};


/**
 * Fetch and cache archived cycles
 */
export const fetchAndCacheArchivedCycles = async (token) => {
    try {
        const response = await getArchivedCycles(token);
        // getArchivedCycles already handles caching via fetchWithCache internally in apiService.js
        return response;
    } catch (e) {
        console.error('[HomeCache] Failed to fetch archived cycles', e);
        throw e;
    }
};

/**
 * Fetch and cache favourites
 */
export const fetchAndCacheFavourites = async (token, email, pageKeyMapping) => {
    const metrics = { startTime: new Date().toISOString(), status: 'Pending', apiDuration: 0, transformDuration: 0, storageEndTime: 'N/A' };
    const t0 = performance.now();

    try {
        const response = await getFavourites(token, email);
        const t1 = performance.now();
        metrics.responseLimit = new Date().toISOString();
        metrics.apiDuration = Math.round(t1 - t0);
        metrics.status = '200 OK';

        const t2 = performance.now();
        const items = Array.isArray(response?.value) ? response.value : Array.isArray(response) ? response : [];

        // Normalize to internal fav keys in sort_order
        const arr = items.slice().sort((a, b) => (Number(a?.sort_order || 0) - Number(b?.sort_order || 0)));
        const keys = [];

        for (const it of arr) {
            const slug = (it?.page_key || it?.key || it?.page || '').toString();
            const k = pageKeyMapping[slug];
            if (k && !keys.includes(k)) keys.push(k);
            if (keys.length === 3) break;
        }
        const t3 = performance.now();
        metrics.transformDuration = Math.round(t3 - t2);

        if (keys.length) {
            const t4 = performance.now();
            writeCache(CACHE_KEYS.FAVOURITES, keys);
            const t5 = performance.now();
            metrics.storageEndTime = new Date().toISOString();

        } else {
            metrics.storageEndTime = "N/A (No keys)";
        }

        return keys;
    } catch (e) {
        metrics.status = `Failed: ${e.message}`;
        metrics.responseLimit = metrics.responseLimit || new Date().toISOString();
        console.error('[HomeCache] Failed to fetch favourites', e);
        throw e;
    } finally {
        logMetrics('fetchAndCacheFavourites', metrics);
    }
};

/**
 * Get cached data (with optional TTL check)
 */
export const getCachedData = (key, ignoreTTL = false) => {
    return readCache(key, ignoreTTL);
};

/**
 * Invalidate specific cache
 */
export const invalidateCache = (key) => {
    return clearCache(key);
};

/**
 * Invalidate all caches
 */
export const invalidateAllCaches = (exceptEmail = null) => {
    return clearAllCaches(exceptEmail);
};

/**
 * Check if cache exists and is fresh
 */
export const isCacheFresh = (key) => {
    const data = readCache(key, false);
    return data !== null;
};

/**
 * Get cache age in milliseconds
 */
export const getCacheAge = (key) => {
    try {
        const raw = localStorage.getItem(getCacheKey(key));
        if (!raw) return null;

        const parsed = safeDecompressAndParse(raw);
        if (!parsed) return null;
        const ts = Number(parsed.timestamp || 0);
        if (!ts) return null;

        return Date.now() - ts;
    } catch {
        return null;
    }
};

/**
 * Refresh all home page caches
 * @param {string} token - Access token
 * @param {string} email - User email
 * @param {object} pageKeyMapping - Mapping for favourites page keys
 * @returns {Promise<object>} Object containing all refreshed data
 */
export const refreshAllCaches = async (token, email, pageKeyMapping) => {

    const startTime = performance.now?.() || Date.now();

    try {
        // Fetch all data in parallel
        const results = await Promise.allSettled([
            fetchAndCacheRecentActivity(token, email),
            fetchAndCacheSubmissionTracking(token, email),
            fetchAndCacheArchivedCycles(token), // Added this line
            fetchAndCacheFavourites(token, email, pageKeyMapping),
            fetchAndCacheUsers(token),
            fetchAndCacheUserAccess(token),
        ]);

        const [recentRes, cyclesRes, archivedRes, favsRes, usersRes, accessRes] = results; // Modified this line

        const endTime = performance.now?.() || Date.now();
        const duration = Math.round(endTime - startTime);



        return {
            recentActivity: recentRes.status === 'fulfilled' ? recentRes.value : null,
            cycles: cyclesRes.status === 'fulfilled' ? cyclesRes.value : null,
            favourites: favsRes.status === 'fulfilled' ? favsRes.value : null,
            users: usersRes.status === 'fulfilled' ? usersRes.value : null,
            access: accessRes.status === 'fulfilled' ? accessRes.value : null,
        };
    } catch (error) {
        console.error('[HomeCache] Cache refresh failed', error);
        throw error;
    }
};

// Auto-refresh interval management
let refreshInterval = null;
let lastRefreshTime = 0;

/**
 * Start auto-refresh of caches every 5 minutes
 * @param {function} getToken - Function that returns access token
 * @param {function} getEmail - Function that returns user email
 * @param {object} pageKeyMapping - Mapping for favourites page keys
 * @returns {function} Cleanup function to stop auto-refresh
 */


export const startAutoRefresh = (getToken, getEmail, pageKeyMapping) => {
    // Clear any existing interval
    if (refreshInterval) {
        clearInterval(refreshInterval);
        refreshInterval = null;
    }

    const doRefresh = async () => {
        try {
            const now = Date.now();

            // Prevent multiple simultaneous refreshes
            if (now - lastRefreshTime < CACHE_TTL_MS) {

                return;
            }

            const token = await getToken();
            const email = await getEmail();

            if (!token || !email) {
                console.warn('[HomeCache] Auto-refresh skipped: missing token or email');
                return;
            }

            lastRefreshTime = now;
            await refreshAllCaches(token, email, pageKeyMapping);
        } catch (error) {
            console.error('[HomeCache] Auto-refresh error', error);
        }
    };

    // Initial refresh
    // Initial refresh
    cleanupLegacyStorage();
    doRefresh();

    // Set up interval (5 minutes)
    refreshInterval = setInterval(doRefresh, CACHE_TTL_MS);


    // Return cleanup function
    return () => {
        if (refreshInterval) {
            clearInterval(refreshInterval);
            refreshInterval = null;
            console.log('[HomeCache] Auto-refresh stopped');
        }
    };
};

/**
 * Stop auto-refresh
 */
export const stopAutoRefresh = () => {
    if (refreshInterval) {
        clearInterval(refreshInterval);
        refreshInterval = null;
        console.log('[HomeCache] Auto-refresh stopped');
    }
};

/**
 * Check if auto-refresh is currently active
 */
export const isAutoRefreshActive = () => {
    return refreshInterval !== null;
};

// Export cache keys for external use
export { CACHE_KEYS, CACHE_TTL_MS, CACHE_VERSION };
