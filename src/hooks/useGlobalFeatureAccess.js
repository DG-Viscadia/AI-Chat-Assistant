// src/hooks/useGlobalFeatureAccess.js
/**
 * Custom hook that reads the currentUserAccess slice directly from the
 * GLOBAL Redux store (appStore), bypassing any local Redux <Provider>.
 *
 * Why: Home.jsx wraps its content in a local Redux Provider, so any
 * useSelector() inside Header (rendered via LoggedInParent inside Home)
 * would read from the local store — which doesn't contain currentUserAccess.
 *
 * This hook uses React.useSyncExternalStore to subscribe to the global
 * store, so it works correctly regardless of which Provider is closest.
 */
import { useSyncExternalStore, useCallback } from "react";
import appStore from "../store";

// ─── Snapshot selectors (run against global state) ───

const getSnapshot = () => appStore.getState().currentUserAccess;

/**
 * Returns the full currentUserAccess slice from the global store.
 * { isAdmin, featuresByKey, loaded }
 */
export function useGlobalFeatureAccess() {
  const slice = useSyncExternalStore(
    appStore.subscribe,
    getSnapshot
  );

  // Defensive: slice may be undefined if store hasn't initialised yet
  const s = slice || { isAdmin: false, featuresByKey: {}, loaded: false };

  return s;
}

/**
 * Returns true if the current user has a specific feature key granted.
 * Admin always returns true.  Not-loaded returns FALSE (deny by default).
 */
export function useHasFeature(featureKey) {
  const { isAdmin, featuresByKey, loaded } = useGlobalFeatureAccess();
  if (!loaded) return false; // deny until loaded — secure by default
  if (isAdmin) return true;
  return !!featuresByKey[String(featureKey)];
}

/**
 * Returns true if the current user has ANY of the given feature keys.
 */
export function useHasAnyFeature(featureKeys) {
  const { isAdmin, featuresByKey, loaded } = useGlobalFeatureAccess();
  if (!loaded) return false; // deny until loaded — secure by default
  if (isAdmin) return true;
  return (featureKeys || []).some((k) => !!featuresByKey[String(k)]);
}
