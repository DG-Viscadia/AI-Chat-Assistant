// src/lib/logging/logger.js
// Centralized logger with a single enable flag.
// Toggle via environment `import.meta.env.VITE_DEBUG_LOGS` or window.__DEBUG_LOGS__.

const envEnabled = typeof import.meta !== 'undefined' && import.meta?.env?.VITE_DEBUG_LOGS;
const winEnabled = typeof window !== 'undefined' && (window.__DEBUG_LOGS__ === true);
const ENABLED = true; // Set to true to enable all logs

function noop() {}

export const logger = {
  enabled: ENABLED,
  setEnabled(val) {
    try { if (typeof window !== 'undefined') window.__DEBUG_LOGS__ = !!val; } catch {}
  },
  debug: ENABLED ? console.debug.bind(console) : noop,
  info: ENABLED ? console.info.bind(console) : noop,
  warn: ENABLED ? console.warn.bind(console) : noop,
  error: ENABLED ? console.error.bind(console) : noop,
  group: ENABLED ? console.group.bind(console) : noop,
  groupEnd: ENABLED ? console.groupEnd.bind(console) : noop,
};

export default logger;
