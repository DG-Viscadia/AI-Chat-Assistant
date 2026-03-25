// src/store/currentUserAccessSlice.js
/**
 * Redux slice for the CURRENT logged-in user's feature access and admin status.
 * Populated once at bootstrap (Home.jsx) from the LZ-string compressed
 * api_cache:user_access_list_raw localStorage cache.
 *
 * Consumed by Header.jsx and FeatureGatedRoute to gate navigation.
 */
import { createSlice } from "@reduxjs/toolkit";

const currentUserAccessSlice = createSlice({
  name: "currentUserAccess",
  initialState: {
    /** true when the user's Cognito custom:access_level is 'AdminUser' */
    isAdmin: false,
    /**
     * Feature map keyed by API feature_key (number as string).
     * e.g. { "1": true, "2": false, ... "12": true }
     * Using API keys directly so the Header config can reference them by number.
     */
    featuresByKey: {},
    /** Whether the slice has been populated at least once */
    loaded: false,
  },
  reducers: {
    setCurrentUserAccess(state, action) {
      const { isAdmin, featuresByKey } = action.payload;
      state.isAdmin = !!isAdmin;
      state.featuresByKey = featuresByKey || {};
      state.loaded = true;
    },
    clearCurrentUserAccess(state) {
      state.isAdmin = false;
      state.featuresByKey = {};
      state.loaded = false;
    },
  },
});

export const { setCurrentUserAccess, clearCurrentUserAccess } =
  currentUserAccessSlice.actions;

// ---- Selectors ----
// NOTE: Header renders inside Home's local Redux Provider, so
// state.currentUserAccess may be undefined.  Every selector must
// guard against that and fall back to safe defaults.
const _slice = (state) => state.currentUserAccess;

export const selectIsAdmin = (state) => _slice(state)?.isAdmin ?? false;
export const selectCurrentUserLoaded = (state) => _slice(state)?.loaded ?? false;
export const selectFeaturesByKey = (state) => _slice(state)?.featuresByKey ?? {};

/**
 * Returns true if the user has a specific feature_key granted.
 * Admin users always return true.
 * If the slice hasn't loaded yet (or is missing), returns true (graceful degradation).
 */
export const selectHasFeature = (featureKey) => (state) => {
  const s = _slice(state);
  if (!s || !s.loaded) return true; // not loaded yet / wrong store – don't lock out
  if (s.isAdmin) return true;
  return !!s.featuresByKey[String(featureKey)];
};

/**
 * Returns true if the user has ANY of the given feature keys.
 * Admin users always return true.
 */
export const selectHasAnyFeature = (featureKeys) => (state) => {
  const s = _slice(state);
  if (!s || !s.loaded) return true;
  if (s.isAdmin) return true;
  return featureKeys.some(
    (k) => !!s.featuresByKey[String(k)]
  );
};

export default currentUserAccessSlice.reducer;
