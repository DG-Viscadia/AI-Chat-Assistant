import { signIn, signOut, getCurrentUser, fetchAuthSession, fetchUserAttributes, updateUserAttributes } from 'aws-amplify/auth';
import { clearModelLibraryCache } from './apiService';

/** SRP login */
export async function login(username, password) {
  // signIn returns details incl. nextStep if challenges are required
  return await signIn({ username, password });
}

export async function logout() {
  try {
    // Clear Model Library cache
    clearModelLibraryCache();

    // Clear other app-specific caches
    const cachePrefixes = ['api_cache:', 'home_cache:'];
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && cachePrefixes.some(prefix => key.startsWith(prefix))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));

    // Sign out from Cognito
    await signOut();
  } catch (e) {
    console.warn('[Auth] Logout error:', e);
  }
}

export async function currentUser() {
  try {
    return await getCurrentUser(); // { username, userId, signInDetails }
  } catch {
    return null;
  }
}

/**
 * Obtain current Cognito access token (JWT) to call protected APIs.
 * Preferred approach: ask Amplify for the current authenticated session.
 * Fallback: scan localStorage for Amplify's internal token keys
 *   CognitoIdentityServiceProvider.<userPoolId>.<username>.accessToken
 */
export async function getAccessToken() {
  // Primary: fetch from Amplify session (works if user is signed in via Amplify)
  try {
    const session = await fetchAuthSession();
    const access = session?.tokens?.accessToken?.toString?.();
    if (access) return access;
  } catch (e) {
    // swallow; we'll try fallbacks
  }

  // Secondary: legacy manual key scan (in case session retrieval fails)
  try {
    const keys = Object.keys(window.localStorage || {});
    // Amplify stores tokens under keys beginning with CognitoIdentityServiceProvider
    // Example: CognitoIdentityServiceProvider.<poolId>.<username>.accessToken
    for (const k of keys) {
      if (/CognitoIdentityServiceProvider\..+\.accessToken$/.test(k)) {
        const raw = window.localStorage.getItem(k);
        if (raw) return raw.replace(/^"|"$/g, '');
      }
    }
  } catch {/* ignore */ }

  // Tertiary: generic key list (custom app-specific storage
  const POSSIBLE_KEYS = [
    'accessToken', 'ACCESS_TOKEN', 'authToken', 'jwtToken', 'idToken', 'amplify-accessToken'
  ];
  try {
    for (const k of POSSIBLE_KEYS) {
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      try {
        if (/^[\[{]/.test(raw)) {
          const parsed = JSON.parse(raw);
          if (typeof parsed === 'string') return parsed;
          if (parsed?.token) return parsed.token;
          if (parsed?.accessToken) return parsed.accessToken;
        }
      } catch {/* ignore JSON parse errors */ }
      return raw.replace(/^"|"$/g, '');
    }
  } catch {/* ignore */ }
  return null; // No token found
}

/**
 * Obtain current Cognito ID token (JWT) for specific APIs that require it.
 * Scans localStorage for Amplify's internal token keys
 *   CognitoIdentityServiceProvider.<userPoolId>.<username>.idToken
 */
export async function getIdToken() {
  // Primary: fetch from Amplify session
  try {
    const session = await fetchAuthSession();
    const idToken = session?.tokens?.idToken?.toString?.();
    if (idToken) return idToken;
  } catch (e) {
    // swallow; we'll try fallbacks
  }

  // Secondary: manual key scan in localStorage
  try {
    const keys = Object.keys(window.localStorage || {});
    // Amplify stores ID tokens under keys like: CognitoIdentityServiceProvider.<poolId>.<username>.idToken
    for (const k of keys) {
      if (/CognitoIdentityServiceProvider\..+\.idToken$/.test(k)) {
        const raw = window.localStorage.getItem(k);
        if (raw) return raw.replace(/^"|"$/g, '');
      }
    }
  } catch {/* ignore */ }

  return null; // No ID token found
}

/**
 * Get the current user's Cognito 'sub' (unique user ID) from the ID token.
 * Useful for S3 paths (profile pictures) and cross-user guards.
 */
export async function getUserSub() {
  try {
    const session = await fetchAuthSession();
    return session?.tokens?.idToken?.payload?.sub || null;
  } catch {
    return null;
  }
}

export async function getUserAttributes() {
  try {
    const attributes = await fetchUserAttributes();
    return attributes;
  } catch (e) {
    console.error("Error fetching user attributes:", e);
    return null;
  }
}

/**
 * Update the current user's Cognito attributes.
 * Input should be a flat object of { attributeName: value } including custom: keys.
 */
export async function setCognitoUserAttributes(attrs) {
  try {
    if (!attrs || typeof attrs !== 'object') return { success: false, error: 'Invalid attributes' };
    const result = await updateUserAttributes({ userAttributes: attrs });
    return { success: true, result };
  } catch (e) {
    console.error('Error updating user attributes:', e);
    return { success: false, error: e?.message || 'Update failed' };
  }
}
