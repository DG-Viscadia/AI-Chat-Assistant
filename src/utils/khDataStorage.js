/**
 * Knowledge Hub Data Storage Utility
 * Handles localStorage operations for Knowledge Hub forecast data
 * Uses LZ-string compression for large datasets
 */

import AppLogger from '../lib/AppLogger';
import AppCompression from '../lib/AppCompression';

const KH_DATA_PREFIX = 'api_cache:khdetailed_';
const KH_DATA_TTL = 5 * 60 * 1000; // 5 minutes (matches homeCacheService)

/**
 * Generate storage key from filters
 * @param {object} filters - { forecastId } or empty for Mega Local
 * @returns {string} Storage key
 */
function generateStorageKey(filters) {
    const { forecastId } = filters;

    // Check for Mega Local request (empty filters)
    if (!forecastId) {
        return 'api_cache:khdetailed';
    }

    // Format: api_cache:khdetailed_forecastId
    return `${KH_DATA_PREFIX}${forecastId}`;
}

/**
 * Save Knowledge Hub data to localStorage
 * Matches behavior of writeCache in homeCacheService
 * @param {object} filters - Filter parameters { forecastId } or empty for Mega Local
 * @param {Array} transformedData - Normalized data array
 * @param {object} aggregatedResults - Processed KPI results
 */
export function saveKHData(filters, transformedData, aggregatedResults) {
    try {
        const key = generateStorageKey(filters);
        AppLogger.log('[KH Storage] Saving data with filters:', filters);
        AppLogger.log('[KH Storage] Storage key:', key);

        // Match homeCacheService structure: { timestamp, data: { ... } }
        let dataPayload;

        // Check for Mega Local request (empty filters - no forecastId)
        if (!filters || !filters.forecastId) {
            // For Mega Local, save each scenario individually to avoid quota issues
            // The second arg (transformedData) is actually the storageData object with all scenarios keyed by forecastId
            const storageData = transformedData;
            AppLogger.log('[KH Storage] Mega Local mode - saving scenarios individually to avoid quota issues');
            AppLogger.log('[KH Storage] Scenario count:', Object.keys(storageData).length);

            let savedCount = 0;
            for (const [forecastId, scenarioData] of Object.entries(storageData)) {
                const individualKey = `api_cache:khdetailed_${forecastId}`;
                const payload = {
                    timestamp: Date.now(),
                    data: scenarioData
                };

                try {
                    const serialized = JSON.stringify(payload);
                    const originalSize = serialized.length;
                    const compressed = AppCompression.compress(serialized);
                    const compressedSize = compressed.length;
                    const compressionRatio = ((1 - compressedSize / originalSize) * 100).toFixed(1);

                    localStorage.setItem(individualKey, compressed);
                    savedCount++;
                    AppLogger.log(`[KH Storage] ✅ Saved forecast: ${forecastId}`);
                    AppLogger.log(`[KH Storage]    Original: ${(originalSize / 1024).toFixed(2)} KB, Compressed: ${(compressedSize / 1024).toFixed(2)} KB (${compressionRatio}% reduction)`);
                } catch (err) {
                    AppLogger.error(`[KH Storage] ❌ Failed to save forecast ${forecastId}:`, err.message);
                }
            }

            AppLogger.log(`[KH Storage] ✅ Saved ${savedCount}/${Object.keys(storageData).length} scenarios individually`);
            return savedCount > 0;
        } else {
            // Standard single scenario save
            dataPayload = {
                filters, // includes scenarioName
                transformedData,
                aggregatedResults,
                version: 'v2' // matches CACHE_VERSION in homeCacheService
            };
            AppLogger.log('[KH Storage] Single scenario save:', filters.scenarioName);


            const payload = {
                timestamp: Date.now(),
                data: dataPayload
            };

            AppLogger.log('[KH Storage] About to stringify payload...');
            const serialized = JSON.stringify(payload);
            const originalSize = serialized.length;
            AppLogger.log('[KH Storage] Payload serialized, size:', (originalSize / 1024).toFixed(2), 'KB');

            AppLogger.log('[KH Storage] Compressing data...');
            const compressed = AppCompression.compress(serialized);
            const compressedSize = compressed.length;
            const compressionRatio = ((1 - compressedSize / originalSize) * 100).toFixed(1);
            AppLogger.log('[KH Storage] Compressed size:', (compressedSize / 1024).toFixed(2), 'KB', `(${compressionRatio}% reduction)`);

            AppLogger.log('[KH Storage] About to save to localStorage...');
            localStorage.setItem(key, compressed);
            AppLogger.log('[KH Storage] ✅ localStorage.setItem completed');

            AppLogger.log('[KH Storage] ✅ Data saved to localStorage');
            AppLogger.log('[KH Storage] Key:', key);

            return true;
        }
    } catch (error) {
        AppLogger.error('[KH Storage] ❌ Failed to save data:', error);
        AppLogger.error('[KH Storage] Error name:', error.name);
        AppLogger.error('[KH Storage] Error message:', error.message);

        // Handle quota exceeded error (similar to writeCache)
        if (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
            AppLogger.warn('[KH Storage] localStorage quota exceeded, performing cleanup...');
            clearOldKHData();

            // Retry once
            try {
                const key = generateStorageKey(filters);
                const payload = {
                    timestamp: Date.now(),
                    data: {
                        filters,
                        transformedData,
                        aggregatedResults,
                        version: 'v2'
                    }
                };
                AppLogger.log('[KH Storage] Retrying save after cleanup...');
                const retrySerialized = JSON.stringify(payload);
                const retryCompressed = AppCompression.compress(retrySerialized);
                localStorage.setItem(key, retryCompressed);
                AppLogger.log('[KH Storage] ✅ Retry successful');
                return true;
            } catch (retryError) {
                AppLogger.error('[KH Storage] ❌ Retry also failed:', retryError);
                return false;
            }
        }

        AppLogger.error('[KH Storage] Returning false due to error');
        return false;
    }
}

/**
 * Get Knowledge Hub data from localStorage
 * Matches behavior of readCache in homeCacheService
 * @param {object} filters - Filter parameters { forecastId } or empty for Mega Local
 * @returns {object|null} The data property of the cached object or null
 */
export function getKHData(filters) {
    try {
        AppLogger.log('[KH Storage] Getting data with filters:', filters);

        // Try direct lookup by forecastId or Mega Local key
        const key = generateStorageKey(filters);
        AppLogger.log('[KH Storage] Looking up key:', key);
        let raw = localStorage.getItem(key);
        AppLogger.log('[KH Storage] Data exists at key:', !!raw);

        if (!raw) {
            AppLogger.warn('[KH Storage] No data found in localStorage');
            return null;
        }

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
                AppLogger.warn('[KH Storage] Failed to parse data');
                return null;
            }
        }

        if (!parsed || typeof parsed !== 'object') {
            AppLogger.warn('[KH Storage] Invalid data format');
            return null;
        }

        const ts = Number(parsed.timestamp || 0);
        const age = Date.now() - ts;

        // Check TTL (5 mins)
        if (age > KH_DATA_TTL) {
            AppLogger.log('[KH Storage] ⏰ Cached data expired:', key);
            localStorage.removeItem(key);
            return null;
        }

        AppLogger.log('[KH Storage] ✅ Retrieved cached data from:', key);
        // Return exactly what's in the .data field to match getCachedData/readCache behavior
        return parsed.data || null;
    } catch (error) {
        AppLogger.error('[KH Storage] ❌ Failed to retrieve data:', error);
        return null;
    }
}

/**
 * Clear specific Knowledge Hub data
 * @param {object} filters - Filter parameters (optional)
 */
export function clearKHData(filters = null) {
    try {
        if (filters) {
            const key = generateStorageKey(filters);
            localStorage.removeItem(key);
            // console.log('[KH Storage] 🗑️ Cleared data for key:', key);
        } else {
            // Clear all KH data
            const keysToRemove = [];
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && key.startsWith(KH_DATA_PREFIX)) {
                    keysToRemove.push(key);
                }
            }

            keysToRemove.forEach(key => localStorage.removeItem(key));
            // console.log('[KH Storage] 🗑️ Cleared all KH data:', keysToRemove.length, 'items');
        }

        return true;
    } catch (error) {
        // console.error('[KH Storage] ❌ Failed to clear data:', error);
        return false;
    }
}

/**
 * Clear old/expired Knowledge Hub data
 * Used to free up space when quota is exceeded
 */
export function clearOldKHData() {
    try {
        const now = Date.now();
        const keysToRemove = [];

        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(KH_DATA_PREFIX)) {
                try {
                    const raw = localStorage.getItem(key);
                    const parsed = JSON.parse(raw);
                    const age = now - parsed.timestamp;

                    // Remove if expired or older than 15 minutes
                    if (age > KH_DATA_TTL || age > 15 * 60 * 1000) {
                        keysToRemove.push(key);
                    }
                } catch (e) {
                    // If parsing fails, remove the corrupted entry
                    keysToRemove.push(key);
                }
            }
        }

        keysToRemove.forEach(key => localStorage.removeItem(key));
        // console.log('[KH Storage] 🧹 Cleaned up', keysToRemove.length, 'old entries');

        return keysToRemove.length;
    } catch (error) {
        // console.error('[KH Storage] ❌ Failed to clear old data:', error);
        return 0;
    }
}

/**
 * Get all cached Knowledge Hub data keys
 * @returns {Array} Array of storage keys
 */
export function getAllKHDataKeys() {
    const keys = [];
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(KH_DATA_PREFIX)) {
                keys.push(key);
            }
        }
    } catch (error) {
        console.error('[KH Storage] ❌ Failed to get keys:', error);
    }
    return keys;
}

/**
 * Get storage statistics
 * @returns {object} Storage stats
 */
export function getKHStorageStats() {
    try {
        const keys = getAllKHDataKeys();
        let totalSize = 0;
        let totalRows = 0;
        const entries = [];

        keys.forEach(key => {
            try {
                const raw = localStorage.getItem(key);
                const parsed = JSON.parse(raw);
                const size = raw.length;
                const age = Date.now() - parsed.timestamp;

                totalSize += size;
                totalRows += parsed.transformedData?.length || 0;

                entries.push({
                    key,
                    filters: parsed.filters,
                    size,
                    rows: parsed.transformedData?.length || 0,
                    age,
                    expired: age > KH_DATA_TTL
                });
            } catch (e) {
                // Skip corrupted entries
            }
        });

        return {
            totalEntries: entries.length,
            totalSize,
            totalSizeKB: (totalSize / 1024).toFixed(2),
            totalRows,
            entries
        };
    } catch (error) {
        console.error('[KH Storage] ❌ Failed to get stats:', error);
        return null;
    }
}

export default {
    saveKHData,
    getKHData,
    clearKHData,
    clearOldKHData,
    getAllKHDataKeys,
    getKHStorageStats
};
