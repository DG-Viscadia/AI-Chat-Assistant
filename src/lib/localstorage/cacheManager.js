/**
 * Centralized localStorage cache manager with automatic compression
 * 
 * This is the ONLY way to read/write API caches in the application.
 * All API cache keys MUST use the 'api_cache:' prefix.
 * 
 * Benefits:
 * - Automatic compression/decompression (96% size reduction)
 * - Backward compatibility with uncompressed caches
 * - Built-in error handling
 * - Consistent TTL management
 * - Type safety
 * 
 * Usage:
 *   import { cacheGet, cacheSet } from '@/lib/localstorage/cacheManager';
 *   
 *   // Write
 *   cacheSet('api_cache:users', userData);
 *   
 *   // Read
 *   const users = cacheGet('api_cache:users');
 */

import AppCompression from '../AppCompression';

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Safely decompress and parse localStorage data
 * Handles both compressed and uncompressed data (backward compatibility)
 * 
 * @param {string} raw - Raw string from localStorage
 * @returns {any|null} - Parsed data or null if invalid
 */
export function safeDecompressAndParse(raw) {
  if (!raw) return null;

  try {
    const decompressed = AppCompression.decompress(raw);
    if (decompressed) {
      // Validate it looks like JSON before parsing
      const trimmed = decompressed.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        return JSON.parse(decompressed);
      }
    }
  } catch (e) {
    // Decompression/parsing failed, will try raw below
  }

  // Fallback: try parsing as uncompressed JSON (backward compatibility)
  try {
    return JSON.parse(raw);
  } catch (e) {
    console.warn('[CacheManager] Failed to parse cache data:', e.message);
    return null;
  }
}

/**
 * Get data from localStorage cache
 * 
 * @param {string} key - Cache key (should start with 'api_cache:')
 * @param {Object} options - Options
 * @param {boolean} options.ignoreTTL - Skip TTL check, return even stale data
 * @param {boolean} options.parseData - Return parsed.data instead of full object
 * @returns {any|null} - Cached data or null
 */
export function cacheGet(key, options = {}) {
  const { ignoreTTL = false, parseData = false } = options;

  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;

    const parsed = safeDecompressAndParse(raw);
    if (!parsed) return null;

    // Check TTL unless ignored
    if (!ignoreTTL && parsed.timestamp) {
      const age = Date.now() - parsed.timestamp;
      if (age >= CACHE_TTL_MS) {
        return null; // Expired
      }
    }

    // Return just the data if requested
    if (parseData && parsed.data !== undefined) {
      return parsed.data;
    }

    return parsed;
  } catch (e) {
    console.error('[CacheManager] Error reading cache:', key, e);
    return null;
  }
}

/**
 * Set data in localStorage cache with automatic compression
 * 
 * @param {string} key - Cache key (should start with 'api_cache:')
 * @param {any} data - Data to cache (will be JSON stringified)
 * @param {Object} options - Options
 * @param {boolean} options.includeTimestamp - Add timestamp (default: true)
 * @param {boolean} options.wrapInData - Wrap as {data, timestamp} (default: false)
 * @returns {boolean} - Success
 */
export function cacheSet(key, data, options = {}) {
  const { includeTimestamp = true, wrapInData = false } = options;

  try {
    let toCache = data;

    // Add timestamp if requested
    if (includeTimestamp && typeof data === 'object' && data !== null) {
      if (wrapInData) {
        toCache = {
          data: data,
          timestamp: Date.now()
        };
      } else if (!data.timestamp) {
        toCache = {
          ...data,
          timestamp: Date.now()
        };
      }
    }

    const jsonString = JSON.stringify(toCache);

    // Compress using centralized utility
    const toStore = AppCompression.compress(jsonString);

    localStorage.setItem(key, toStore);
    return true;
  } catch (e) {
    console.error('[CacheManager] Error writing cache:', key, e);
    return false;
  }
}

/**
 * Remove cache entry
 * 
 * @param {string} key - Cache key
 * @returns {boolean} - Success
 */
export function cacheRemove(key) {
  try {
    localStorage.removeItem(key);
    return true;
  } catch (e) {
    console.error('[CacheManager] Error removing cache:', key, e);
    return false;
  }
}

/**
 * Check if cache exists
 * 
 * @param {string} key - Cache key
 * @returns {boolean}
 */
export function cacheExists(key) {
  try {
    return !!localStorage.getItem(key);
  } catch (e) {
    return false;
  }
}

/**
 * Get cache age in milliseconds
 * 
 * @param {string} key - Cache key
 * @returns {number|null} - Age in ms or null if not found
 */
export function cacheAge(key) {
  try {
    const cached = cacheGet(key, { ignoreTTL: true });
    if (!cached || !cached.timestamp) return null;
    return Date.now() - cached.timestamp;
  } catch (e) {
    return null;
  }
}

/**
 * Check if cache is fresh (within TTL)
 * 
 * @param {string} key - Cache key
 * @returns {boolean}
 */
export function cacheIsFresh(key) {
  const age = cacheAge(key);
  return age !== null && age < CACHE_TTL_MS;
}

/**
 * Clear all API caches (keys starting with 'api_cache:')
 * 
 * @returns {number} - Number of entries cleared
 */
export function clearAllApiCaches() {
  let cleared = 0;
  try {
    const keys = Object.keys(localStorage);
    keys.forEach(key => {
      if (key.startsWith('api_cache:')) {
        localStorage.removeItem(key);
        cleared++;
      }
    });
    console.log(`[CacheManager] Cleared ${cleared} API caches`);
  } catch (e) {
    console.error('[CacheManager] Error clearing caches:', e);
  }
  return cleared;
}

// Export TTL for external use
export const CACHE_TTL = CACHE_TTL_MS;
