// src/utils/userUtils.js
/**
 * Centralized user utility functions
 * Provides efficient access to user information from cache
 */

import { getUserAttributes, getAccessToken } from '../api/auth';
import { fetchAndCacheUserAccess } from '../services/homeCacheService';
import AppCompression from '../lib/AppCompression';

/**
 * Safe decompress and parse - handles both compressed and uncompressed data
 */
function safeDecompressAndParse(raw) {
    if (!raw) return null;
    try {
        const decompressed = AppCompression.decompress(raw);
        if (decompressed) {
            const trimmed = decompressed.trim();
            if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
                return JSON.parse(decompressed);
            }
        }
    } catch (e) {
        // Decompression failed, will try uncompressed below
    }
    try {
        return JSON.parse(raw);
    } catch (e) {
        return null;
    }
}

/**
 * Get the current user's ID from the cached user access list
 * This is a fast, synchronous read from localStorage cache
 * If cache is not available, triggers the API to fetch and cache the data
 * 
 * @returns {Promise<number|null>} The user ID or null if not found
 */
export async function getUserIdFromCache() {
    try {
        // Get current user's email from Cognito
        const userAttrs = await getUserAttributes();
        const currentEmail = userAttrs?.email;

        if (!currentEmail) {
            console.warn('[userUtils] No email found in user attributes');
            return null;
        }

        // Read from cache
        const cacheKey = 'api_cache:user_access_list_raw';
        let rawCache = localStorage.getItem(cacheKey);

        // If cache is not available, trigger the API
        if (!rawCache) {
            console.warn('[userUtils] No user access cache found, fetching from API...');
            try {
                const accessToken = await getAccessToken();
                if (!accessToken) {
                    console.error('[userUtils] No access token available');
                    return null;
                }

                // Fetch and cache user access data
                await fetchAndCacheUserAccess(accessToken);
                console.log('[userUtils] Successfully fetched and cached user access data');

                // Re-read from cache after API call
                rawCache = localStorage.getItem(cacheKey);

                if (!rawCache) {
                    console.error('[userUtils] Cache still empty after API call');
                    return null;
                }
            } catch (apiError) {
                console.error('[userUtils] Failed to fetch user access from API:', apiError);
                return null;
            }
        }

        const parsed = safeDecompressAndParse(rawCache);
        if (!parsed) {
            console.warn('[userUtils] Failed to decompress/parse cache');
            return null;
        }
        const innerData = parsed?.data || {};
        const userList = innerData.users || innerData.items || (Array.isArray(innerData) ? innerData : (parsed?.users || parsed?.items || (Array.isArray(parsed) ? parsed : [])));

        if (!Array.isArray(userList)) {
            console.warn('[userUtils] Invalid user list structure in cache');
            return null;
        }

        // Find user by email (case-insensitive)
        const normalizedEmail = currentEmail.toLowerCase();
        const user = userList.find(u => {
            const userEmail = u.email || u.Email || u.email_id;
            return userEmail && userEmail.toLowerCase() === normalizedEmail;
        });

        if (user) {
            const userId = user.user_id || user.id;
            console.log('[userUtils] Found user ID:', userId, 'for email:', currentEmail);
            return userId;
        }

        console.warn('[userUtils] User not found in cache for email:', currentEmail);
        return null;
    } catch (error) {
        console.error('[userUtils] Error fetching user ID from cache:', error);
        return null;
    }
}

/**
 * Get user ID synchronously from cache (no API fallback)
 * This is instant but returns null if cache doesn't exist
 * Use this when you know the cache should already be populated (e.g., after login)
 * 
 * @returns {number|null} The user ID or null if not found
 */
export function getUserIdSync() {
    try {
        const cacheKey = 'api_cache:user_access_list_raw';
        const rawCache = localStorage.getItem(cacheKey);

        if (!rawCache) {
            return null;
        }

        const parsed = safeDecompressAndParse(rawCache);
        if (!parsed) return null;
        const innerData = parsed?.data || {};
        const userList = innerData.users || innerData.items || (Array.isArray(innerData) ? innerData : (parsed?.users || parsed?.items || (Array.isArray(parsed) ? parsed : [])));

        if (!Array.isArray(userList) || userList.length === 0) {
            return null;
        }

        // Return the first user's ID (assuming single user session)
        const user = userList[0];
        return user.user_id || user.id || null;
    } catch (error) {
        console.error('[userUtils] Error reading user ID from cache:', error);
        return null;
    }
}
