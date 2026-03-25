/**
 * Centralized Refresh Configuration
 * -----------------------------------------------------------------------------
 * This file acts as the single source of truth for caching strategies per page.
 * Each entry defines which data keys (from localStorageService's refreshRegistry)
 * should be refreshed when a user visits that page.
 *
 * Structure:
 *   intervalMs: How often to auto-refresh while on the page (default 5 min).
 *   policy: {
 *     upfront: ['key1', 'key2'],   // Refreshed immediately on mount
 *     background: ['key3', 'key4'] // Refreshed after upfront completes (idle)
 *   }
 *
 * Available Keys (from refreshRegistry):
 * - 'recent'
 * - 'favourites'
 * - 'cycles'
 * - 'submission_tracking'
 * - 'charts'
 * - 'users_list'
 * - 'user_access_list'
 */

export const REFRESH_CONFIG = {
    // Homepage: Needs recent activity & favourites fast; heavier data in background
    home: {
        intervalMs: 5 * 60 * 1000,
        policy: {
            all: false,
            upfront: ['users_list_raw', 'user_access_list_raw'], // Fetch user data immediately for UM/AM pages
            background: ['recent', 'favourites', 'charts', 'submission_tracking', 'cycles']
        }
    },

    // User Management: Needs the users list
    // Note: Uses background-only to avoid duplicate fetches on navigation
    // The page handles its own initial load with smart cache management
    userManagement: {
        intervalMs: 5 * 60 * 1000,
        policy: {
            all: false,
            upfront: ['users_list_raw', 'user_access_list_raw'], // Empty - page handles its own initial load
            background: ['cycles', 'recent', 'favourites', 'charts', 'submission_tracking']
        }
    },

    // Access Management: Needs user access rights list
    // Note: Uses background-only to avoid duplicate fetches on navigation
    // The page handles its own initial load with smart cache management
    accessManagement: {
        intervalMs: 5 * 60 * 1000,
        policy: {
            all: false,
            upfront: ['user_access_list_raw', 'users_list_raw'], // Empty - page handles its own initial load
            background: ['cycles', 'recent', 'favourites', 'charts', 'submission_tracking']
        }
    },

    // Cycle Management: Needs the list of cycles
    // Note: Uses background-only to avoid duplicate fetches on navigation
    // The page handles its own initial load with smart cache management
    cycleManagement: {
        intervalMs: 5 * 60 * 1000,
        policy: {
            all: false,
            upfront: ['submission_tracking'], // Empty - page handles its own initial load
            background: ['cycles', 'recent', 'favourites', 'charts', 'user_access_list_raw', 'users_list_raw']
        }
    },

    // Submission Tracking: Needs tracking data
    // Note: Uses background-only to avoid duplicate fetches on navigation
    // The page handles its own initial load with smart cache management
    submissionTracking: {
        intervalMs: 5 * 60 * 1000,
        policy: {
            all: false,
            upfront: ['submission_tracking'], // Empty - page handles its own initial load
            background: ['cycles', 'recent', 'favourites', 'charts', 'user_access_list_raw', 'users_list_raw']
        }
    },

    // Archived Cycles: Needs archived cycles list
    archivedCycles: {
        intervalMs: 5 * 60 * 1000,
        policy: {
            all: false,
            upfront: [], // Handled by page's loadData()
            background: ['archived_cycles', 'submission_tracking', 'cycles', 'recent', 'favourites']
        }
    }
};
