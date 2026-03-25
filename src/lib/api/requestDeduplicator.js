// Request Deduplicator - Prevents duplicate API calls
// Usage: Wrap API calls to ensure only one request per unique key is in-flight

class RequestDeduplicator {
  constructor() {
    this.pending = new Map(); // key -> Promise
    this.lastResults = new Map(); // key -> { result, timestamp }
    this.cacheDuration = 1000; // 1 second - prevent rapid duplicates
  }

  /**
   * Deduplicate API calls by key
   * @param {string} key - Unique identifier for the request (e.g., 'submissions:user@example.com')
   * @param {Function} apiCall - Async function that makes the API call
   * @param {Object} options - { forceRefresh: boolean }
   * @returns {Promise} Result of the API call
   */
  async dedupe(key, apiCall, options = {}) {
    const now = Date.now();

    // Check if we have a very recent result (< 1s old) and can return it immediately
    if (!options.forceRefresh && this.lastResults.has(key)) {
      const { result, timestamp } = this.lastResults.get(key);
      if (now - timestamp < this.cacheDuration) {

        return result;
      }
    }

    // Check if request is already in-flight
    if (this.pending.has(key)) {

      return this.pending.get(key);
    }

    // Make new request

    const promise = apiCall()
      .then(result => {
        // Cache the result briefly
        this.lastResults.set(key, { result, timestamp: Date.now() });
        return result;
      })
      .finally(() => {
        // Remove from pending map
        this.pending.delete(key);
      });

    this.pending.set(key, promise);
    return promise;
  }

  /**
   * Clear all pending requests and cached results
   */
  clear() {
    this.pending.clear();
    this.lastResults.clear();
  }

  /**
   * Clear a specific key from pending and cache
   * @param {string} key - Key to clear
   */
  clearKey(key) {
    this.pending.delete(key);
    this.lastResults.delete(key);
  }

  /**
   * Get statistics about current state
   */
  getStats() {
    return {
      pendingRequests: this.pending.size,
      cachedResults: this.lastResults.size,
      pendingKeys: Array.from(this.pending.keys()),
      cachedKeys: Array.from(this.lastResults.keys())
    };
  }
}

// Singleton instance
export const apiDeduplicator = new RequestDeduplicator();
