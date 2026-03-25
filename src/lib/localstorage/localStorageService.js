// src/lib/localstorage/localStorageService.js
// Centralized LocalStorage Refresh & Registry
// -----------------------------------------------------------------------------
// Purpose
// - Provide a single, composable place to define how LocalStorage-backed caches
//   are refreshed (every 5 minutes by default) across the app.
// - Let each page opt-in to which caches to refresh and how (upfront vs background).
// - Reuse existing API functions and existing LocalStorage keys wherever possible.
// - Avoid duplicate refresh work via internal deduping and per-key cooldowns.
//
// Concepts
// - Registry: Map of cache keys -> refresh handlers that know how to fetch and
//   persist into LocalStorage.
// - Policies per page: { all: boolean, upfront: string[], background: string[] }
// - Scheduler: A single interval (default 5m) that triggers refresh cycles.
// - Upfront vs Background:
//   * upfront: run immediately when the page attaches to the scheduler
//   * background: run after upfront completes (non-blocking for UI)
// - Each handler returns a Promise and is expected to set LocalStorage itself
//   in a normalized shape: { timestamp, data }
// -----------------------------------------------------------------------------

import { getRecentActivity, getFavourites, getCycles, getSubmissionTracking, getChartData, getUsers, getUserAccess } from '../../api/apiService';
import { storageMonitor } from '../monitoring/storageMonitor';
import { getAccessToken } from '../../api/auth';

/**
 * Default refresh cadence (ms). 5 minutes by default.
 */
export const DEFAULT_REFRESH_INTERVAL_MS = 5 * 60 * 1000;


/**
 * Simple cooldown map so the same key isn't hammered within a small window
 * even if multiple pages request refreshes.
 * Aligned with cache TTL to prevent unnecessary refreshes on navigation.
 */
const lastRefreshAt = new Map();
const MIN_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes - matches cache TTL

function shouldRefresh(key) {
  const now = Date.now();
  const last = lastRefreshAt.get(key) || 0;
  return now - last >= MIN_COOLDOWN_MS;
}

function markRefreshed(key) {
  lastRefreshAt.set(key, Date.now());
}

/**
 * Registry of known refreshers.
 * Each entry must implement: async (ctx) => void
 * - ctx contains: { accessToken, email, extra }
 *
 * NOTE: We purposely reuse existing API service functions and LocalStorage
 * keys that already exist in the app to minimize refactors.
 */
export const refreshRegistry = {
  // Recent Activity list
  'recent': async ({ accessToken, email }) => {
    if (!email) return;
    // apiService handles caching internally
    await getRecentActivity(accessToken, email);
  },

  // Favourites list for homepage
  'favourites': async ({ accessToken, email }) => {
    if (!email) return;
    await getFavourites(accessToken, email);
  },

  // Cycle list for homepage and cycle management
  'cycles': async ({ accessToken }) => {
    await getCycles(accessToken);
  },

  // Submission tracking for homepage card
  'submission_tracking': async ({ accessToken, email }) => {
    if (!email) return;
    const { fetchAndCacheSubmissionTracking } = await import('../../services/homeCacheService');
    await fetchAndCacheSubmissionTracking(accessToken, email);
  },

  // Charts by cycle name (requires extra.cycleName)
  'charts': async ({ accessToken, email, extra }) => {
    const cycleName = extra?.cycleName;
    if (!cycleName) return;
    await getChartData(accessToken, cycleName);
  },

  // Users list for User Management
  'users_list_raw': async ({ accessToken }) => {
    const { fetchAndCacheUsers, fetchAndCacheUserAccess } = await import('../../services/homeCacheService');
    await fetchAndCacheUsers(accessToken);
    // Also fetch user access to keep both caches in sync
    await fetchAndCacheUserAccess(accessToken);
  },

  // User access list for Access Management
  'user_access_list_raw': async ({ accessToken }) => {
    const { fetchAndCacheUsers, fetchAndCacheUserAccess } = await import('../../services/homeCacheService');
    // Fetch both to keep caches in sync
    await fetchAndCacheUsers(accessToken);
    await fetchAndCacheUserAccess(accessToken);
  },
  // Archived Cycles list
  'archived_cycles': async ({ accessToken }) => {
    const { fetchAndCacheArchivedCycles } = await import('../../services/homeCacheService');
    await fetchAndCacheArchivedCycles(accessToken);
  },
};

/**
 * Attach per-page refresh with a policy and one global scheduler.
 *
 * Example usage in a page/component:
 *
 * const detach = localStorageService.attach({
 *   accessToken,
 *   email,
 *   intervalMs: 5 * 60 * 1000,
 *   policy: {
 *     all: false,
 *     upfront: ['recent', 'favourites'],
 *     background: ['cycles'],
 *   },
 *   extra: { cycleName: 'FY2026' }, // optional, passed to handlers needing params
 * });
 *
 * // Call detach() during unmount to stop page-specific refreshes
 * useEffect(() => detach, []);
 */
export const localStorageService = (() => {
  let globalTimer = null;
  let globalIntervalMs = DEFAULT_REFRESH_INTERVAL_MS;
  // Last run summary for logging/inspection
  let lastRun = { reason: null, upfront: [], background: [], when: 0 };

  // Active page attachments
  const consumers = new Set();

  function startTimer() {
    if (globalTimer) return;
    globalTimer = setInterval(() => {
      tickAll('interval');
    }, globalIntervalMs);
  }

  function stopTimerIfNoConsumers() {
    if (consumers.size === 0 && globalTimer) {
      clearInterval(globalTimer);
      globalTimer = null;
    }
  }

  async function runHandlers(keys, ctx) {
    let token = ctx.accessToken;
    if (!token) {
      try { token = await getAccessToken(); } catch { }
    }
    const effectiveCtx = { ...ctx, accessToken: token };

    for (const key of keys) {
      const handler = refreshRegistry[key];
      if (!handler) continue;
      // Cooldown to prevent overlapping work
      if (!shouldRefresh(key)) continue;
      markRefreshed(key);
      try { await handler(effectiveCtx); } catch (err) { console.warn(`[LocalStorageService] Refresh failed for ${key}`, err); }
    }
  }

  async function tickAll(reason) {
    // Aggregate policies from all consumers
    const upfrontKeys = new Set();
    const backgroundKeys = new Set();

    consumers.forEach(c => {
      const p = c.policy || {};
      if (p.all) {
        Object.keys(refreshRegistry).forEach(k => upfrontKeys.add(k)); // refresh all as upfront when all=true
      } else {
        (p.upfront || []).forEach(k => upfrontKeys.add(k));
        (p.background || []).forEach(k => backgroundKeys.add(k));
      }
    });

    const ctxAggregate = consumers.size === 1 ? [...consumers][0] : {};

    // Run upfront first, then background (non-blocking order)
    const upfrontArr = [...upfrontKeys];
    const backgroundArr = [...backgroundKeys];
    await runHandlers(upfrontArr, ctxAggregate);
    // Fire and forget background handlers
    runHandlers(backgroundArr, ctxAggregate);

    lastRun = { reason, upfront: upfrontArr, background: backgroundArr, when: Date.now() };
    try {
      // console.debug('[LocalStorageService] Tick reason:', reason, 'upfront:', upfrontArr, 'background:', backgroundArr);
    } catch { }
  }

  /**
   * Attach a page to the scheduler.
   * - Triggers an immediate upfront refresh once attached (respects 5-min cooldown).
   * - Starts global timer if this is the first consumer.
   * - Cooldown ensures APIs only refresh every 5 minutes, even on navigation.
   */
  function attach({ accessToken, email, policy, intervalMs, extra }) {
    const consumer = { accessToken, email, policy: policy || {}, extra: extra || {} };
    consumers.add(consumer);

    // Align global interval if provided (affects all pages). If differing intervals
    // are desired per-page, that can be achieved by background setTimeouts at the
    // component level; here we keep one global cadence.
    if (intervalMs && typeof intervalMs === 'number') {
      globalIntervalMs = intervalMs;
      if (globalTimer) { clearInterval(globalTimer); globalTimer = null; }
    }

    startTimer();

    // Immediate upfront refresh on attach
    (async () => {
      const upfront = consumer.policy?.all
        ? Object.keys(refreshRegistry)
        : (consumer.policy?.upfront || []);
      await runHandlers(upfront, consumer);
      // kick background after upfront
      runHandlers(consumer.policy?.background || [], consumer);
    })();

    // Return detach function
    return () => {
      consumers.delete(consumer);
      stopTimerIfNoConsumers();
    };
  }

  /** Force a one-off refresh (useful for manual triggers) */
  async function refreshNow(policy, ctx) {
    const upfront = policy?.all ? Object.keys(refreshRegistry) : (policy?.upfront || []);
    const background = policy?.background || [];
    await runHandlers(upfront, ctx || {});
    runHandlers(background, ctx || {});
    lastRun = { reason: 'manual', upfront, background, when: Date.now() };
  }

  /** Register or override a handler at runtime */
  function register(key, handler) {
    if (typeof handler !== 'function') throw new Error('Handler must be a function');
    refreshRegistry[key] = handler;
  }

  function getLastRunSummary() { return { ...lastRun }; }

  return { attach, refreshNow, register, getLastRunSummary };
})();

export default localStorageService;

/**
 * Utility: Prune unused LocalStorage keys seen in older builds.
 * Safe to call at app start; only removes keys by known prefixes.
 */
export function pruneUnusedLocalStorage() {
  const prefixesToRemove = [
    // Legacy/unused asset pair caches
    'assetpairs',
    'assetpairsseed',
    'assetpairsseedv1',
    'assetpairsseedv2',
    // Legacy feature-access caches (older formats)
    'feature-accessuser',
    'feature-accessuser_profile',
    'feature-accessuser_access_list_raw',
    'feature-accessuser_access_list',
    'feature-accessuser_profile_raw',
    'facaccess', // generic legacy prefix
    'home_cache', // legacy Home keys (migrated to api_cache)
    // Any other clearly legacy prefixes can be added here safely
  ];

  try {
    const keys = Object.keys(localStorage);
    for (const key of keys) {
      if (prefixesToRemove.some((p) => key.startsWith(p))) {
        try { localStorage.removeItem(key); } catch { }
      }
    }
  } catch { }
}

/**
 * Convenience: Refresh all Home caches regardless of current page consumers.
 * Useful to trigger on app startup or hard reload (F5).
 */
export async function refreshAllHomeCaches(ctx = {}) {
  const policy = { all: true, upfront: [], background: [] };
  try {
    await localStorageService.refreshNow(policy, ctx);
    const summary = localStorageService.getLastRunSummary();
    const path = (typeof window !== 'undefined' && window.location && window.location.pathname) ? window.location.pathname : '(unknown)';
    // console.log('[LocalStorageService] Refreshed on reload', {
    //   path,
    //   when: new Date(summary.when).toISOString(),
    //   upfront: summary.upfront,
    //   background: summary.background,
    // });
  } catch (err) {
    console.warn('[LocalStorageService] refreshAllHomeCaches failed', err);
  }
}
