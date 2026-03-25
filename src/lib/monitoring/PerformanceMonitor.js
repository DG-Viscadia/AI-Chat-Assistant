// src/lib/monitoring/performanceMonitor.js
/**
 * Performance Monitoring System
 * Tracks API calls, localStorage operations, and data processing times
 * 
 * Usage:
 * import { perfMonitor } from '@/lib/monitoring/performanceMonitor';
 * 
 * const opId = perfMonitor.startOperation('API', 'getUserData');
 * // ... do work
 * perfMonitor.endOperation(opId, { recordCount: 100 });
 */

class PerformanceMonitor {
  constructor() {
    this.operations = new Map();
    this.completedOps = [];
    this.maxHistory = 1000; // Keep last 1000 operations
    // Single switch to control all monitoring console logs
    // Prefer env: VITE_DEBUG_LOGS=true; fallback to window.DEBUG_LOGS
    const envFlag = (typeof import.meta !== 'undefined' && import.meta.env && String(import.meta.env.VITE_DEBUG_LOGS || '').toLowerCase() === 'true');
    const winFlag = (typeof window !== 'undefined' && typeof window.DEBUG_LOGS === 'boolean' ? window.DEBUG_LOGS : false);
    // Global debug switch: needDebug
    const initial = (typeof window !== 'undefined' && typeof window.needDebug === 'boolean')
      ? window.needDebug
      : (envFlag || winFlag);
    this.enabled = !!initial;

    // Patch console methods to respect needDebug
    this._originalConsole = {
      log: console.log,
      warn: console.warn,
      error: console.error,
      debug: console.debug,
      info: console.info,
      group: console.group,
      groupEnd: console.groupEnd,
      table: console.table,
    };

    this._applyConsolePatch();
  }

  /**
   * Start timing an operation
   * @param {string} category - 'API' | 'LocalStorage' | 'DataProcessing' | 'Rendering'
   * @param {string} name - Operation name (e.g., 'getUsers', 'transformCycles')
   * @param {object} metadata - Additional context
   * @returns {string} operationId
   */
  startOperation(category, name, metadata = {}) {
    const opId = `${category}_${name}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    this.operations.set(opId, {
      id: opId,
      category,
      name,
      startTime: performance.now(),
      startTimestamp: new Date().toISOString(),
      metadata,
      phases: []
    });

    if (this.enabled) {
      console.log(`🟢 [${category}] START: ${name}`, metadata);
    }

    return opId;
  }

  /**
   * Record a phase within an operation
   * @param {string} opId - Operation ID
   * @param {string} phaseName - Phase description
   * @param {object} data - Phase-specific data
   */
  recordPhase(opId, phaseName, data = {}) {
    const op = this.operations.get(opId);
    if (!op) return;

    const phaseTime = performance.now() - op.startTime;
    op.phases.push({
      name: phaseName,
      timestamp: phaseTime,
      data
    });

    if (this.enabled) {
      console.log(`  ⏱️  [${op.category}] PHASE: ${phaseName} (${Math.round(phaseTime)}ms)`, data);
    }
  }

  /**
   * End timing and log results
   * @param {string} opId - Operation ID
   * @param {object} result - Operation result data
   * @returns {object} Performance summary
   */
  endOperation(opId, result = {}) {
    const op = this.operations.get(opId);
    if (!op) return null;

    const totalDuration = performance.now() - op.startTime;

    // Calculate phase durations
    const phaseDurations = op.phases.map((phase, idx) => {
      const prevTime = idx > 0 ? op.phases[idx - 1].timestamp : 0;
      return {
        name: phase.name,
        duration: Math.round((phase.timestamp - prevTime) * 100) / 100,
        data: phase.data
      };
    });

    const summary = {
      id: op.id,
      category: op.category,
      name: op.name,
      totalDuration: Math.round(totalDuration * 100) / 100,
      phases: phaseDurations,
      metadata: op.metadata,
      result,
      timestamp: op.startTimestamp,
      success: !result.error
    };

    // Store in history
    this.completedOps.push(summary);
    if (this.completedOps.length > this.maxHistory) {
      this.completedOps.shift();
    }

    // Log structured output
    if (this.enabled) {
      const emoji = totalDuration < 100 ? '🟢' : totalDuration < 500 ? '🟡' : totalDuration < 1000 ? '🟠' : '🔴';
      console.group(`${emoji} [${op.category}] END: ${op.name} — ${summary.totalDuration}ms`);

      if (phaseDurations.length > 0) {
        console.table(phaseDurations);
      }

      if (Object.keys(op.metadata).length > 0) {
        console.log('Metadata:', op.metadata);
      }

      if (Object.keys(result).length > 0) {
        console.log('Result:', result);
      }

      if (result.error) {
        console.error('❌ Error:', result.error);
      }

      console.groupEnd();
    }

    // Cleanup
    this.operations.delete(opId);

    return summary;
  }

  /**
   * Get performance report by category
   * @param {string} category - Filter by category (optional)
   * @returns {object} Performance statistics
   */
  getReport(category = null) {
    const ops = category
      ? this.completedOps.filter(op => op.category === category)
      : this.completedOps;

    if (ops.length === 0) {
      return { count: 0, avgDuration: 0, minDuration: 0, maxDuration: 0, totalDuration: 0 };
    }

    const durations = ops.map(op => op.totalDuration);
    const total = durations.reduce((sum, d) => sum + d, 0);
    const sorted = [...durations].sort((a, b) => a - b);

    return {
      count: ops.length,
      avgDuration: Math.round((total / ops.length) * 100) / 100,
      minDuration: Math.round(sorted[0] * 100) / 100,
      maxDuration: Math.round(sorted[sorted.length - 1] * 100) / 100,
      p50: Math.round(sorted[Math.floor(sorted.length * 0.5)] * 100) / 100,
      p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 100) / 100,
      p99: Math.round(sorted[Math.floor(sorted.length * 0.99)] * 100) / 100,
      totalDuration: Math.round(total * 100) / 100,
      operations: ops
    };
  }

  /**
   * Get all operations grouped by category
   */
  getSummary() {
    const categories = ['API', 'LocalStorage', 'DataProcessing', 'Rendering'];
    const summary = {};

    categories.forEach(cat => {
      summary[cat] = this.getReport(cat);
    });

    // Overall stats
    summary.overall = this.getReport();

    return summary;
  }

  /**
   * Print detailed report to console
   */
  printReport() {
    const summary = this.getSummary();

    console.group('📊 PERFORMANCE REPORT');
    console.log('Generated:', new Date().toISOString());
    console.log('Total Operations:', summary.overall.count);
    console.log('Total Time:', summary.overall.totalDuration + 'ms');
    console.log('');

    Object.entries(summary).forEach(([category, stats]) => {
      if (category === 'overall' || stats.count === 0) return;

      console.group(`📈 ${category} (${stats.count} operations)`);
      console.log(`  Average: ${stats.avgDuration}ms`);
      console.log(`  Min: ${stats.minDuration}ms`);
      console.log(`  Max: ${stats.maxDuration}ms`);
      console.log(`  P50: ${stats.p50}ms`);
      console.log(`  P95: ${stats.p95}ms`);
      console.log(`  P99: ${stats.p99}ms`);
      console.log(`  Total: ${stats.totalDuration}ms`);
      console.groupEnd();
    });

    console.groupEnd();

    return summary;
  }

  /**
   * Export data to JSON
   */
  exportData() {
    return {
      timestamp: new Date().toISOString(),
      summary: this.getSummary(),
      operations: this.completedOps
    };
  }

  /**
   * Clear all history
   */
  clear() {
    this.completedOps = [];
    this.operations.clear();
  }

  /**
   * Enable/disable monitoring
   */
  setEnabled(enabled) {
    this.enabled = !!enabled;
    if (typeof window !== 'undefined') {
      window.needDebug = !!enabled;
    }
    this._applyConsolePatch();
  }

  /**
   * Replace console methods with no-ops when disabled, restore when enabled
   */
  _applyConsolePatch() {
    // Intentionally disabled to prevent silencing standard console logs
    // The debug flag should only control the *extra* perf logs, not standard app logs.
    /*
    const noop = () => {};
    const c = console;
    const o = this._originalConsole;
    if (this.enabled) {
      c.log = o.log;
      c.warn = o.warn;
      c.error = o.error;
      c.debug = o.debug;
      c.info = o.info;
      c.group = o.group;
      c.groupEnd = o.groupEnd;
      c.table = o.table;
    } else {
      c.log = noop;
      c.warn = noop;
      c.error = o.error; // keep errors visible
      c.debug = noop;
      c.info = noop;
      c.group = noop;
      c.groupEnd = noop;
      c.table = noop;
    }
    */
  }
}

// Singleton instance
export const perfMonitor = new PerformanceMonitor();

// Expose globally for console access
if (typeof window !== 'undefined') {
  window.perfMonitor = perfMonitor;
}

// Single toggle API for homepage-related logs and monitoring
export function setDebugLogs(enabled) {
  try {
    perfMonitor.setEnabled(!!enabled);
    if (typeof window !== 'undefined') {
      window.DEBUG_LOGS = !!enabled;
      window.needDebug = !!enabled;
    }
  } catch { }
}

// Convenience getter
export function isDebugLogsEnabled() {
  return !!perfMonitor.enabled;
}

// Aliases for unified naming
export const setNeedDebug = setDebugLogs;
export const isNeedDebugEnabled = isDebugLogsEnabled;

// Helper function for measuring async operations
export async function measureAsync(category, name, asyncFn, metadata = {}) {
  const opId = perfMonitor.startOperation(category, name, metadata);
  try {
    const result = await asyncFn();
    perfMonitor.endOperation(opId, { success: true, result });
    return result;
  } catch (error) {
    perfMonitor.endOperation(opId, { success: false, error: error.message });
    throw error;
  }
}

// Helper function for measuring sync operations
export function measureSync(category, name, syncFn, metadata = {}) {
  const opId = perfMonitor.startOperation(category, name, metadata);
  try {
    const result = syncFn();
    perfMonitor.endOperation(opId, { success: true, result });
    return result;
  } catch (error) {
    perfMonitor.endOperation(opId, { success: false, error: error.message });
    throw error;
  }
}
