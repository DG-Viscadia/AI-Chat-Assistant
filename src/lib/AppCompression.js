// src/lib/AppCompression.js
// Centralized control for LZString compression
import LZString from 'lz-string';

class AppCompression {
    /**
     * Global toggle for compression
     * When true: LZString compression is active for all cache operations
     * When false: Data is stored as plain JSON strings
     */
    static enabled = false;

    /**
     * Compress data if compression is enabled
     * @param {string} data - JSON string to compress
     * @returns {string} - Compressed string OR original string if disabled
     */
    static compress(data) {
        if (!this.enabled) return data;
        try {
            return LZString.compress(data) || data;
        } catch (e) {
            console.warn('[AppCompression] Compression failed, returning raw data', e);
            return data;
        }
    }

    /**
     * Decompress data if compression is enabled OR if data appears compressed
     * Note: This method is designed to be safe even if toggled off, 
     * as it helps handle data that was already compressed.
     * 
     * @param {string} data - String to decompress
     * @returns {string} - Decompressed string OR original string if disabled/failed
     */
    static decompress(data) {
        if (!data) return data;

        // Attempt decompression
        try {
            const decompressed = LZString.decompress(data);
            // If decompression succeeded and returned a value, use it
            if (decompressed !== null && decompressed !== undefined) {
                return decompressed;
            }
        } catch (e) {
            // Fall through to returning raw data
        }

        return data;
    }
}

export default AppCompression;
