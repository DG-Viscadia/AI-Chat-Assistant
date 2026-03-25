// src/hooks/useLocalStorageRefresh.js
// React hook to attach/detach LocalStorage refresh per page
// Usage:
// const detach = useLocalStorageRefresh({ accessToken, email, policy, extra });
// Automatically attaches on mount and detaches on unmount.

import { useEffect, useRef } from 'react';
import localStorageService from '../lib/localstorage/localStorageService';

export default function useLocalStorageRefresh({ accessToken, email, policy, extra, intervalMs }) {
  const detachRef = useRef(null);

  useEffect(() => {
    detachRef.current = localStorageService.attach({ accessToken, email, policy, extra, intervalMs });
    return () => { try { detachRef.current?.(); } catch {} };
  }, [accessToken, email, JSON.stringify(policy), JSON.stringify(extra), intervalMs]);

  return detachRef.current;
}
