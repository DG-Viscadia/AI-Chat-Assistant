// src/lib/monitoring/storageMonitor.js
/**
 * LocalStorage Performance Monitor
 * Wraps localStorage operations to measure performance
 */

import { perfMonitor } from './PerformanceMonitor';

class StorageMonitor {
  constructor() {
    this.enabled = true;
    this.bannedPrefixes = [
      'assetpairs',
      'assetpairsseed',
      'assetpairsseedv1',
      'assetpairsseedv2',
      'feature-accessuser',
      'feature-accessuser_profile',
      'feature-accessuser_access_list_raw',
      'feature-accessuser_access_list',
      'feature-accessuser_profile_raw',
      'facaccess'
    ];
  }

  /**
   * Monitored getItem
   * @param {string} key
   * @returns {string|null}
   */
  getItem(key) {
    if (!this.enabled) {
      return localStorage.getItem(key);
    }

    const opId = perfMonitor.startOperation('LocalStorage', 'getItem', { key, keyLength: key.length });

    try {
      perfMonitor.recordPhase(opId, 'read_start');
      const value = localStorage.getItem(key);
      
      perfMonitor.recordPhase(opId, 'read_complete', { 
        found: value !== null,
        valueLength: value ? value.length : 0
      });

      if (value) {
        perfMonitor.recordPhase(opId, 'parse_start');
        try {
          const parsed = JSON.parse(value);
          perfMonitor.recordPhase(opId, 'parse_complete', { 
            type: typeof parsed,
            isArray: Array.isArray(parsed),
            keys: typeof parsed === 'object' ? Object.keys(parsed).length : 0
          });
        } catch (e) {
          // Not JSON, that's fine
          perfMonitor.recordPhase(opId, 'parse_skipped', { reason: 'not_json' });
        }
      }

      perfMonitor.endOperation(opId, { 
        success: true, 
        found: value !== null,
        size: value ? value.length : 0 
      });

      return value;
    } catch (error) {
      perfMonitor.endOperation(opId, { success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Monitored setItem
   * @param {string} key
   * @param {string} value
   */
  setItem(key, value) {
    if (!this.enabled) {
      localStorage.setItem(key, value);
      return;
    }

    // Deny writes to banned/ununsed prefixes so they never reappear
    if (this.bannedPrefixes.some(p => key.startsWith(p))) {
      const opIdBlocked = perfMonitor.startOperation('LocalStorage', 'setItem_blocked', { key });
      perfMonitor.endOperation(opIdBlocked, { success: true, blocked: true });
      return;
    }

    const opId = perfMonitor.startOperation('LocalStorage', 'setItem', { 
      key, 
      keyLength: key.length,
      valueLength: value ? value.length : 0,
      valueType: typeof value
    });

    try {
      // Check if value is stringified JSON
      let isJSON = false;
      let dataSize = 0;
      try {
        const parsed = JSON.parse(value);
        isJSON = true;
        dataSize = typeof parsed === 'object' ? Object.keys(parsed).length : 0;
        perfMonitor.recordPhase(opId, 'json_detected', { 
          type: typeof parsed,
          isArray: Array.isArray(parsed),
          dataSize
        });
      } catch (e) {
        perfMonitor.recordPhase(opId, 'raw_string', { length: value.length });
      }

      perfMonitor.recordPhase(opId, 'write_start');
      localStorage.setItem(key, value);
      perfMonitor.recordPhase(opId, 'write_complete');

      perfMonitor.endOperation(opId, { 
        success: true,
        size: value ? value.length : 0,
        isJSON
      });
    } catch (error) {
      perfMonitor.endOperation(opId, { success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Monitored removeItem
   * @param {string} key
   */
  removeItem(key) {
    if (!this.enabled) {
      localStorage.removeItem(key);
      return;
    }

    const opId = perfMonitor.startOperation('LocalStorage', 'removeItem', { key });

    try {
      localStorage.removeItem(key);
      perfMonitor.endOperation(opId, { success: true });
    } catch (error) {
      perfMonitor.endOperation(opId, { success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Monitored clear
   */
  clear() {
    if (!this.enabled) {
      localStorage.clear();
      return;
    }

    const opId = perfMonitor.startOperation('LocalStorage', 'clear', {});

    try {
      const beforeCount = localStorage.length;
      localStorage.clear();
      perfMonitor.endOperation(opId, { success: true, clearedItems: beforeCount });
    } catch (error) {
      perfMonitor.endOperation(opId, { success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Batch read with monitoring
   * @param {string[]} keys
   * @returns {object}
   */
  batchGet(keys) {
    const opId = perfMonitor.startOperation('LocalStorage', 'batchGet', { keyCount: keys.length });

    try {
      const results = {};
      let successCount = 0;
      let totalSize = 0;

      keys.forEach(key => {
        const value = localStorage.getItem(key);
        if (value !== null) {
          results[key] = value;
          successCount++;
          totalSize += value.length;
        }
      });

      perfMonitor.endOperation(opId, { 
        success: true,
        requested: keys.length,
        found: successCount,
        totalSize
      });

      return results;
    } catch (error) {
      perfMonitor.endOperation(opId, { success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Batch write with monitoring
   * @param {object} items - key-value pairs
   */
  batchSet(items) {
    const keys = Object.keys(items);
    const opId = perfMonitor.startOperation('LocalStorage', 'batchSet', { keyCount: keys.length });

    try {
      let totalSize = 0;

      keys.forEach(key => {
        const value = items[key];
        localStorage.setItem(key, value);
        totalSize += value.length;
      });

      perfMonitor.endOperation(opId, { 
        success: true,
        written: keys.length,
        totalSize
      });
    } catch (error) {
      perfMonitor.endOperation(opId, { success: false, error: error.message });
      throw error;
    }
  }

  /**
   * Get storage usage statistics
   */
  getStats() {
    const stats = {
      totalKeys: localStorage.length,
      totalSize: 0,
      keys: []
    };

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const value = localStorage.getItem(key);
      const size = value ? value.length : 0;

      stats.keys.push({
        key,
        size,
        sizeKB: Math.round(size / 1024 * 100) / 100
      });

      stats.totalSize += size;
    }

    stats.totalSizeKB = Math.round(stats.totalSize / 1024 * 100) / 100;
    stats.totalSizeMB = Math.round(stats.totalSize / (1024 * 1024) * 100) / 100;

    // Sort by size
    stats.keys.sort((a, b) => b.size - a.size);

    return stats;
  }

  /**
   * Enable/disable monitoring
   */
  setEnabled(enabled) {
    this.enabled = enabled;
  }

  /**
   * Update the banned prefixes list at runtime.
   */
  setBannedPrefixes(prefixes) {
    if (Array.isArray(prefixes)) this.bannedPrefixes = prefixes;
  }
}

// Singleton instance
export const storageMonitor = new StorageMonitor();

// Expose globally for console access
if (typeof window !== 'undefined') {
  window.storageMonitor = storageMonitor;
}
