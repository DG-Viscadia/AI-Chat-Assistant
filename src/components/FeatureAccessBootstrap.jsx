// src/components/FeatureAccessBootstrap.jsx
/**
 * Invisible component that hydrates the global currentUserAccess Redux slice.
 *
 * Self-sufficient: if user attributes (email) aren't in the Redux store yet
 * (common on non-Home page refresh), it fetches them from Cognito directly.
 *
 * Admin detection: Cognito client-side fetchUserAttributes() does NOT return
 * custom:access_level. So we derive admin status from the Cognito user list
 * cache (api_cache:users_list_raw) which is populated by the admin ListUsers
 * API and contains an "access" field per user (e.g. "Admin User").
 *
 * Flow:
 *   1. Ensure auth email exists in global store (fetch from Cognito if needed)
 *   2. Determine admin status from users_list_raw cache
 *   3. Try hydrating feature flags from user_access_list_raw cache
 *   4. If no cache, call API to fetch + cache, then hydrate
 *   5. Dispatch loaded=true so FeatureGatedRoute unblocks
 */
import { useEffect, useRef, useState } from "react";
import { useSyncExternalStore } from "react";
import AppCompression from "../lib/AppCompression";
import { store as appStore } from "../store";
import { setCurrentUserAccess } from "../store/currentUserAccessSlice";
import { setUserAttributes } from "../store/authSlice";
import { getAccessToken, getUserAttributes } from "../api/auth";
import { fetchAndCacheUserAccess, fetchAndCacheUsers } from "../services/homeCacheService";

/** Subscribe to the global store's auth email — re-renders when it changes */
function useGlobalAuthEmail() {
  return useSyncExternalStore(
    appStore.subscribe,
    () => appStore.getState().auth?.userAttributes?.email || ""
  );
}

/** Subscribe to loaded state so component re-renders once loaded */
function useAccessLoaded() {
  return useSyncExternalStore(
    appStore.subscribe,
    () => appStore.getState().currentUserAccess?.loaded || false
  );
}

/**
 * Determine admin status from the Cognito user list cache (api_cache:users_list_raw).
 * This cache is populated by the admin ListUsers API and contains an "access" field
 * per user (e.g. "Admin User", "AdminUser"). Client-side fetchUserAttributes() does
 * NOT return custom:access_level, so this is the only reliable local source.
 */
function resolveAdminFromUsersCache(email) {
  if (!email) return false;

  const raw = localStorage.getItem("api_cache:users_list_raw");
  if (!raw) return false;

  let parsed = null;
  try {
    const decompressed = AppCompression.decompress(raw);
    if (decompressed) parsed = JSON.parse(decompressed);
  } catch { /* fallback */ }
  if (!parsed) {
    try { parsed = JSON.parse(raw); } catch { return false; }
  }

  const data = parsed?.data || parsed;
  const users = Array.isArray(data?.users)
    ? data.users
    : Array.isArray(data) ? data : [];

  const match = users.find((u) => {
    const e = (u?.email || "").toString().toLowerCase().trim();
    return e === email;
  });

  if (!match) return false;

  // The access field is "Admin User" or "AdminUser" for admins
  const access = match?.access || "";
  return /admin/i.test(String(access));
}

/**
 * Parse the user-access cache from localStorage and dispatch to Redux.
 * Returns true if successfully dispatched, false if cache missing or failed.
 *
 * Admin status is resolved from the separate users_list_raw cache (Cognito
 * ListUsers), NOT from auth.userAttributes which lacks custom:access_level.
 */
function hydrateFromCache(email) {
  if (!email) return false;

  // Resolve admin status from the Cognito user list cache — the only reliable
  // local source since fetchUserAttributes() omits custom:access_level.
  const isAdmin = resolveAdminFromUsersCache(email);

  const raw = localStorage.getItem("api_cache:user_access_list_raw");
  if (!raw) {

    return false;
  }

  let parsed = null;
  try {
    const decompressed = AppCompression.decompress(raw);
    if (decompressed) parsed = JSON.parse(decompressed);
  } catch { /* fallback */ }
  if (!parsed) {
    try { parsed = JSON.parse(raw); } catch { return false; }
  }



  // API returns { ok, users, models_catalog }
  const data = parsed?.data || parsed;
  const items = Array.isArray(data?.users)
    ? data.users
    : Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.data)
        ? data.data
        : Array.isArray(data)
          ? data
          : [];



  // email_id is the field name in the API response
  const item = items.find((it) => {
    const itEmail = (it?.email_id || it?.email || "").toString().toLowerCase().trim();
    return itEmail === email;
  }) || null;



  if (item && Array.isArray(item.features)) {
    const featuresByKey = {};
    item.features.forEach((f) => {
      const fk = String(f?.feature_key || "").trim();
      const g = typeof f?.granted === "string" ? f.granted.toLowerCase() : f?.granted;
      if (fk) featuresByKey[fk] = g === true || g === "yes";
    });
    appStore.dispatch(setCurrentUserAccess({ isAdmin, featuresByKey }));

  } else if (isAdmin) {
    appStore.dispatch(setCurrentUserAccess({ isAdmin: true, featuresByKey: {} }));

  } else {
    appStore.dispatch(setCurrentUserAccess({ isAdmin: false, featuresByKey: {} }));

  }
  return true;
}

/**
 * Full self-sufficient bootstrap:
 *   1. Ensure we have the email (fetch from Cognito if missing)
 *   2. Try cache (admin status is derived from users_list_raw cache)
 *   3. If no cache, fetch API, then hydrate
 */
async function runBootstrap() {
  // Already done?
  if (appStore.getState().currentUserAccess?.loaded) return;

  // --- Step 1: Ensure email is in the global store ---
  let email = (appStore.getState().auth?.userAttributes?.email || "").toLowerCase().trim();

  if (!email) {

    try {
      const attrs = await getUserAttributes();
      if (attrs?.email) {
        const merged = { ...(appStore.getState().auth?.userAttributes || {}), ...attrs };
        appStore.dispatch(setUserAttributes(merged));
        email = attrs.email.toLowerCase().trim();

      }
    } catch (err) {
      console.warn("[FeatureBootstrap] Failed to fetch user attributes:", err.message);
    }
  }

  if (!email) {
    console.warn("[FeatureBootstrap] Still no email after Cognito fetch — dispatching empty (deny all)");
    appStore.dispatch(setCurrentUserAccess({ isAdmin: false, featuresByKey: {} }));
    return;
  }

  // --- Step 2: Try hydrating from existing cache ---
  if (hydrateFromCache(email)) return;

  // --- Step 3: No cache — fetch from API, write cache, then hydrate ---
  try {
    const token = await getAccessToken();
    if (!token) {
      console.warn("[FeatureBootstrap] No access token — deny all");
      appStore.dispatch(setCurrentUserAccess({ isAdmin: false, featuresByKey: {} }));
      return;
    }


    // Fetch both caches in parallel: user_access (features) AND users_list (admin status)
    const usersListMissing = !localStorage.getItem("api_cache:users_list_raw");
    await Promise.all([
      fetchAndCacheUserAccess(token),
      usersListMissing ? fetchAndCacheUsers(token) : Promise.resolve(),
    ]);


    if (!hydrateFromCache(email)) {
      // Cache written but still can't find user — use users_list_raw for admin
      const isAdmin = resolveAdminFromUsersCache(email);
      appStore.dispatch(setCurrentUserAccess({ isAdmin, featuresByKey: {} }));

    }
  } catch (err) {
    console.warn("[FeatureBootstrap] API fetch failed:", err.message, "— deny all");
    const isAdmin = resolveAdminFromUsersCache(email);
    appStore.dispatch(setCurrentUserAccess({ isAdmin, featuresByKey: {} }));
  }
}

export default function FeatureAccessBootstrap() {
  const email = useGlobalAuthEmail();
  const loaded = useAccessLoaded();
  const runningRef = useRef(false);

  useEffect(() => {
    if (loaded) return;
    if (runningRef.current) return;

    runningRef.current = true;
    runBootstrap().finally(() => { runningRef.current = false; });
  }, [email, loaded]);

  return null;
}
