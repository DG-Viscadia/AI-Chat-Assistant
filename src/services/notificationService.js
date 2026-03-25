/**
 * ============================================================
 * NOTIFICATION SERVICE
 * ============================================================
 * @file   notificationService.js
 * @path   src/services/notificationService.js
 * @desc   Drop-in replacement for browser alert() calls.
 *         Uses a pub/sub pattern so the <Toast/> component can
 *         subscribe to notifications from anywhere (including
 *         non-React code).
 *
 * RULES / LOGIC DEFINED IN THIS FILE:
 * ──────────────────────────────────────
 *  1. Pub/Sub Pattern      – subscribe()/emit(): listener registration and broadcast
 *  2. Toast Type Rules     – 4 types: error (7s), success (4s), warning (5s), info (4s)
 *  3. Duration Defaults    – Each type has a sensible default auto-dismiss time
 *  4. ID Generation Rule   – Auto-incrementing _idCounter for unique toast IDs
 *
 * EXPORTS:
 *   subscribe – For <Toast/> component to register its listener
 *   notify    – Public API: notify.error(), notify.success(), notify.warning(), notify.info()
 *
 * CONSUMED BY: Toast.jsx (subscriber), ReportAutomation.jsx, CycleManagement.jsx (emitters)
 * 
 * Usage:
 *   import { notify } from ".../notificationService";
 *   notify.error("Something went wrong");
 *   notify.success("Report generated!");
 *   notify.warning("No comparator found");
 *   notify.info("Processing...");
 * 
 * The <Toast/> component (mounted once at root level)
 * listens for these events and renders the toasts.
 * ============================================================
 */

// ── Internal State ──
// Array of listener callbacks. The <Toast/> component subscribes on mount.
// Multiple listeners are supported (e.g. if multiple Toast instances exist).
let _listeners = [];

// Auto-incrementing counter for unique toast IDs.
// Each toast gets a unique ID so the Toast component can dismiss specific ones.
let _idCounter = 0;

/**
 * Subscribe to toast notifications.
 * The <Toast/> component calls this in its useEffect on mount.
 * Returns an unsubscribe function that the component calls on unmount.
 *
 * @param {Function} listener - Callback receiving toast objects: { id, type, message, duration }
 * @returns {Function} Unsubscribe function — call to stop receiving notifications
 */
export function subscribe(listener) {
  _listeners.push(listener);
  return () => {
    _listeners = _listeners.filter(l => l !== listener);
  };
}

/**
 * Broadcast a toast object to all subscribed listeners.
 * This is an internal function – not exported. Consumers use notify.error() etc.
 *
 * @param {{ id: number, type: string, message: string, duration: number }} toast
 */
function emit(toast) {
  _listeners.forEach(fn => fn(toast));
}

/**
 * Create and broadcast a toast notification.
 * Internal function called by the notify.* methods below.
 *
 * @param {string} message                         - Text to display in the toast
 * @param {"error"|"success"|"warning"|"info"} type - Determines colour / icon
 * @param {number} [duration=5000]                  - Auto-dismiss after this many ms (0 = sticky)
 */
function show(message, type = "info", duration = 5000) {
  _idCounter += 1;
  emit({ id: _idCounter, type, message, duration });
}

/**
 * Public API — drop-in replacement for browser alert() calls.
 *
 * Instead of:  alert(`Error: ${err.message}`);
 * Use:          notify.error(`Error: ${err.message}`);
 *
 * Each method maps to a toast type with sensible default durations:
 *   notify.error()   → red toast,    7 seconds  (errors need more reading time)
 *   notify.success() → green toast,  4 seconds
 *   notify.warning() → orange toast, 5 seconds
 *   notify.info()    → blue toast,   4 seconds
 *
 * All methods accept an optional second argument to override the duration in ms.
 *
 * The 5 alert() calls in ReportAutomation.jsx should be replaced with these:
 *   Line 2373: notify.error(`API Error: ${apiError.message || '...'}`)
 *   Line 2393: notify.error(`Error generating report: ${error.message}`)
 *   Line 2848: notify.error("Internal Error: Missing Request ID...")
 *   Line 2936: notify.warning("Slides processed but download link could not be retrieved...")
 *   Line 2941: notify.error(`Failed to download slides: ${error.message}`)
 */
export const notify = {
  error:   (msg, duration = 7000) => show(msg, "error", duration),
  success: (msg, duration = 4000) => show(msg, "success", duration),
  warning: (msg, duration = 5000) => show(msg, "warning", duration),
  info:    (msg, duration = 4000) => show(msg, "info", duration),
};
