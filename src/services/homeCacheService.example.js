```javascript
// Example: How to use homeCacheService in Home.jsx
// This is a reference file showing the refactored approach

import { useEffect } from 'react';
import { 
  startAutoRefresh,
  stopAutoRefresh,
  getCachedData,
  invalidateAllCaches,
  CACHE_KEYS,
} from '../services/homeCacheService';
import { getAccessToken } from '../api/auth';
import { store as appStore } from '../store';

// Example usage in Home.jsx component
function HomePageExample() {
  const PAGE_KEY_SLUG_TO_KEY = {
    'user-management': 'um',
    'access-management': 'am',
    'cycle-management': 'fg',
    'submission-tracking': 'st',
    'model-management': 'ml',
    'create-new-model': 'cnm',
    'knowledge-hub': 'kh',
    'powerbi-storyboards': 'pbi',
    'report-automation': 'ppt',
  };

  // Set up auto-refresh on component mount
  useEffect(() => {
    // Helper functions to get token and email
    const getToken = async () => {
      return await getAccessToken();
    };
    
    const getEmail = async () => {
      const attrs = appStore.getState()?.auth?.userAttributes || {};
      return attrs.email || null;
    };
    
    // Start auto-refresh (refreshes every 5 minutes)
    const cleanup = startAutoRefresh(getToken, getEmail, PAGE_KEY_SLUG_TO_KEY);
    
    // Cleanup on unmount
    return () => {
      cleanup();
      stopAutoRefresh();
    };
  }, []);

  // Load cached data immediately on mount (for instant rendering)
  useEffect(() => {
    const cachedRecent = getCachedData(CACHE_KEYS.RECENT_ACTIVITY, true); // ignore TTL for instant load
    const cachedCycles = getCachedData(CACHE_KEYS.CYCLES, true);
    const cachedFavs = getCachedData(CACHE_KEYS.FAVOURITES, true);
    
    if (cachedRecent) {
      console.log('Using cached recent activity');
      // setRecentActivityData(cachedRecent);
    }
    
    if (cachedCycles) {
      console.log('Using cached cycles');
      // setCyclesApiData(cachedCycles);
    }
    
    if (cachedFavs) {
      console.log('Using cached favourites');
      // dispatch(setFavKeys(cachedFavs));
    }
  }, []);

  // Clear caches on account switch
  useEffect(() => {
    const currentEmail = 'user@example.com'; // Get from auth state
    invalidateAllCaches(currentEmail);
  }, [/* email dependency */]);

  return null; // Your component JSX
}

export default HomePageExample;
```
