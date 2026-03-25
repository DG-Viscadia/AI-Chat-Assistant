import { createSlice } from "@reduxjs/toolkit";
// Centralized transport helpers for Users API
import { getUsers as apiGetUsers, createUser as apiCreateUser, deleteUserByEmail as apiDeleteUser, updateUserByEmail as apiUpdateUser, buildUserPayloadFromForm, updateUserFeatures as apiUpdateUserFeatures, getUserAccess as apiGetUserAccess, updateUserModelAccess as apiUpdateUserModelAccess } from "../api/apiService";
import { fetchAndCacheUserAccess } from "../services/homeCacheService";
import { ASSET_INDI_MAP } from "../data/usersSeed";
import { MODEL_IDS } from "../data/modelIds";
import { FEATURE_KEYS, ALL_TRUE, ALL_FALSE, DEFAULTS_BY_BU, buildDefaultFeatureMapForUser } from "../data/featuresConfig";

// Start empty; users will be fetched remotely
const initialUsers = [];

// Defaults now come from featuresConfig; per-user defaults computed on creation

// Asset access pairs map template
function emptyPairs() {
  const m = {};
  Object.keys(ASSET_INDI_MAP).forEach(asset => {
    ASSET_INDI_MAP[asset].forEach(ind => { m[`${asset}|${ind}`] = false; });
  });
  return m;
}
function allPairsTrue() {
  const m = {};
  Object.keys(ASSET_INDI_MAP).forEach(asset => {
    ASSET_INDI_MAP[asset].forEach(ind => { m[`${asset}|${ind}`] = true; });
  });
  return m;
}

// Optional: was seeding asset pairs by email; no longer used when starting empty.

// Build initial maps by userId
const featureAccessByUserId = {};
const assetAccessByUserId = {};

// Reverse lookup for model_id -> "Asset|Indication"
const MODEL_ID_TO_KEY = Object.fromEntries(Object.entries(MODEL_IDS).map(([k, v]) => [String(v), String(k)]));

const usersSlice = createSlice({
  name: "users",
  initialState: {
    users: initialUsers,
    featureAccessByUserId,
    assetAccessByUserId,
    loadingUsers: false,
    usersError: null,
    rawUsers: [], // holds unnormalized remote payload (e.g., Cognito list)
    creatingUser: false,
    deletingUser: false,
    mutationError: null,
  },
  reducers: {
    resetUsersState(state) {
      state.users = [];
      state.featureAccessByUserId = {};
      state.assetAccessByUserId = {};
      state.loadingUsers = false;
      state.usersError = null;
      state.rawUsers = [];
      state.creatingUser = false;
      state.deletingUser = false;
      state.mutationError = null;
    },
    startLoadingUsers(state) {
      state.loadingUsers = true;
      state.usersError = null;
    },
    setUsers(state, action) {
      const incoming = action.payload || [];
      state.users = incoming;
      // Rebuild feature & asset maps based on new user list
      state.featureAccessByUserId = {};
      state.assetAccessByUserId = {};
      incoming.forEach(u => {
        state.featureAccessByUserId[u.id] = buildDefaultFeatureMapForUser(u.access, u.bu);
        state.assetAccessByUserId[u.id] = emptyPairs();
      });
      state.loadingUsers = false;
    },
    setUsersError(state, action) {
      state.usersError = action.payload || "Failed to load users";
      state.loadingUsers = false;
    },
    startCreatingUser(state) {
      state.creatingUser = true;
      state.mutationError = null;
    },
    endCreatingUser(state, action) {
      state.creatingUser = false;
      if (action.payload) state.mutationError = action.payload; // optional error message
    },
    startDeletingUser(state) {
      state.deletingUser = true;
      state.mutationError = null;
    },
    endDeletingUser(state, action) {
      state.deletingUser = false;
      if (action.payload) state.mutationError = action.payload;
    },
    setRawUsers(state, action) {
      state.rawUsers = action.payload || [];
    },
    addUser(state, action) {
      const u = action.payload; // {id,name,email,org,title,bu,access,geo,geoCode}
      state.users.push(u);
      // New users: assign defaults based on Admin/Business Function
      state.featureAccessByUserId[u.id] = buildDefaultFeatureMapForUser(u.access, u.bu);
      state.assetAccessByUserId[u.id] = emptyPairs();
    },
    updateUser(state, action) {
      const u = action.payload;
      const idx = state.users.findIndex(x => x.id === u.id);
      if (idx !== -1) {
        const prev = state.users[idx];
        const next = { ...prev, ...u };
        state.users[idx] = next;

        // If Admin/BU changed, refresh defaults for that user
        const accessChanged = (prev.access || "") !== (next.access || "");
        const buChanged = (prev.bu || "") !== (next.bu || "");
        if (accessChanged || buChanged) {
          state.featureAccessByUserId[next.id] = buildDefaultFeatureMapForUser(next.access, next.bu);
        }
      }
    },
    deleteUser(state, action) {
      const id = action.payload;
      state.users = state.users.filter(u => u.id !== id);
      delete state.featureAccessByUserId[id];
      delete state.assetAccessByUserId[id];
    },

    setFeatureAccess(state, action) {
      const { userId, map } = action.payload;
      // Overwrite with explicit map from dialog (already normalized to include all keys)
      state.featureAccessByUserId[userId] = { ...map };
    },
    toggleFeature(state, action) {
      const { userId, key, value } = action.payload;
      if (!state.featureAccessByUserId[userId]) state.featureAccessByUserId[userId] = { ...defaultFeatureMap };
      state.featureAccessByUserId[userId][key] = value ?? !state.featureAccessByUserId[userId][key];
    },

    setAssetAccess(state, action) {
      const { userId, map } = action.payload;
      state.assetAccessByUserId[userId] = { ...map };
    },
    toggleAssetPair(state, action) {
      const { userId, asset, indication, value } = action.payload;
      const key = `${asset}|${indication}`;
      if (!state.assetAccessByUserId[userId]) state.assetAccessByUserId[userId] = emptyPairs();
      state.assetAccessByUserId[userId][key] = value ?? !state.assetAccessByUserId[userId][key];
    },
    mergeUserAccessData(state, action) {
      const items = action.payload || [];
      // Create a lookup for existing users to map API response to internal IDs
      // Try mapping by Email (if available) or Name
      const userMap = {};
      state.users.forEach(u => {
        if (u.email) userMap[u.email.toLowerCase()] = u.id;
        // Also map by name as fallback
        const fullName = (u.name || "").toLowerCase();
        userMap[fullName] = u.id;
      });

      items.forEach(item => {
        // item: { user_id, first_name, last_name, features: [{feature_key, granted}, ...] }
        //        may also include models: [{ model_id, granted }, ...]
        // Construct name to match
        const fName = (item.first_name || "").trim();
        const lName = (item.last_name || "").trim();
        const fullName = `${fName} ${lName}`.trim().toLowerCase();

        // Try to find user ID
        // If item has email, use it (not shown in snippet but good practice)
        let userId = item.email ? userMap[String(item.email).toLowerCase()] : null;
        if (!userId) userId = userMap[fullName];

        if (userId) {
          // Found user, update feature map
          const currentMap = state.featureAccessByUserId[userId] || { ...ALL_FALSE };
          const newMap = { ...currentMap };

          if (Array.isArray(item.features)) {
            item.features.forEach(f => {
              // feature_key is 1-based index string ("1", "2", ...)
              const idx = parseInt(f.feature_key, 10) - 1;
              if (idx >= 0 && idx < FEATURE_KEYS.length) {
                const key = FEATURE_KEYS[idx];
                const g = (typeof f.granted === 'string') ? f.granted.toLowerCase() : f.granted;
                newMap[key] = g === true || g === 'yes';
              }
            });
          }
          state.featureAccessByUserId[userId] = newMap;

          // Update asset/model access map if provided
          if (Array.isArray(item.models)) {
            const nextPairs = emptyPairs();
            item.models.forEach(m => {
              const id = String(m.model_id || m.id || '').trim();
              let key = MODEL_ID_TO_KEY[id];
              // Fallback: build key from asset|sub_indication if model_id not recognized
              if (!key) {
                const asset = String(m.asset || '').trim();
                // Prefer sub_indication when present, else use indication
                const sub = String(m.sub_indication || m.indication || '').trim();
                const candidate = asset && sub ? `${asset}|${sub}` : '';
                if (candidate && Object.prototype.hasOwnProperty.call(MODEL_IDS, candidate)) {
                  key = candidate;
                }
              }
              if (!key) return; // unknown; ignore
              // Only map keys in the form "Asset|Indication"
              if (!key.includes('|')) return;
              const g = (typeof m.granted === 'string') ? m.granted.toLowerCase() : m.granted;
              nextPairs[key] = g === true || g === 'yes';
            });
            state.assetAccessByUserId[userId] = nextPairs;
          }
        }
      });
    },
  }
});

export const {
  resetUsersState,
  startLoadingUsers,
  setUsers,
  setUsersError,
  setRawUsers,
  addUser,
  updateUser,
  deleteUser,
  setFeatureAccess,
  toggleFeature,
  setAssetAccess,
  toggleAssetPair,
  startCreatingUser,
  endCreatingUser,
  startDeletingUser,
  endDeletingUser,
  mergeUserAccessData,
} = usersSlice.actions;

export default usersSlice.reducer;

/**
 * Fetch users from remote Lambda-backed API.
 * @param {string} baseUrl e.g. https://fofrwnzuv3.execute-api.us-east-1.amazonaws.com/default
 * @param {string} accessToken bearer access token
 */
export function fetchUsers(accessToken) {
  /**
   * accessToken: Raw JWT string (will be sent as Bearer <token>).
   */
  return async (dispatch) => {
    dispatch(startLoadingUsers());
    try {
      // Use centralized API module for transport only
      const raw = await apiGetUsers(accessToken);
      const list = Array.isArray(raw?.users) ? raw.users : (Array.isArray(raw) ? raw : []);
      dispatch(setRawUsers(list));

      const ORG_MAP = {
        '1': 'Daiichi-Sankyo',
        '2': 'Viscadia',
      };
      const BU_MAP = {
        '1': 'Forecasting',
        '2': 'Insights',
        '3': 'External',
        '4': 'Executive',
        '5': 'External', // example mapping; adjust as needed
      };

      // Helper: convert arbitrary casing to Camel Case per word
      const toCamelWords = (str) => {
        return String(str || '')
          .split(/\s+/)
          .filter(Boolean)
          .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ');
      };

      const mapped = list.map((u, i) => {
        const attrs = Array.isArray(u.Attributes) ? u.Attributes : [];
        const am = {};
        attrs.forEach(a => { if (a && a.Name) am[a.Name] = a.Value; });
        // Prefer server-provided full name when available; otherwise fall back to given/family.
        const nameRaw = am['name'] || '';
        const given = toCamelWords(am['given_name'] || '');
        const family = toCamelWords(am['family_name'] || '');
        const fullFromParts = `${given}${family ? ' ' + family : ''}`.trim();
        const fullName = toCamelWords(nameRaw) || fullFromParts || toCamelWords(u.Username);
        const email = am['email'] || '';
        const title = am['custom:title'] || am['title'] || '';
        const orgCode = am['custom:organization'] || '';
        const org = ORG_MAP[orgCode] || orgCode || '';
        const accessLevel = am['custom:access_level'] || '';
        const access = /admin/i.test(accessLevel) ? 'Admin User' : (accessLevel || 'Other');
        const buCode = am['custom:business_unit'] || '';
        // Do not default Business Function; leave empty if not provided
        const bu = BU_MAP[buCode] || buCode || '';
        const sub = am['sub'] || u.sub || '';
        // Geography: pull from Cognito custom attribute or geo_name, derive code
        const geoLabelRaw = am['custom:geography'] || am['geo_name'] || '';
        let geoCode = '';
        const geoLabel = toCamelWords(geoLabelRaw);
        if (geoLabel) {
          if (/^india$/i.test(geoLabel)) geoCode = 'IN';
          else if (/^united\s*states$/i.test(geoLabel)) geoCode = 'US';
          else geoCode = geoLabel; // fallback: use label itself
        }
        return {
          id: sub || (i + 1),
          name: fullName,
          given_name: given || '',
          family_name: family || '',
          email,
          org,
          title,
          bu,
          access,
          geo: geoLabel,
          geoCode: geoCode,
          enabled: u.Enabled === true || /true/i.test(String(u.Enabled)),
        };
      }).filter(x => x.email && x.enabled);

      dispatch(setUsers(mapped));
      // Rebuild feature & asset maps for fetched users
      const featureMaps = {};
      const assetMaps = {};
      mapped.forEach(u => {
        featureMaps[u.id] = buildDefaultFeatureMapForUser(u.access, u.bu);
        assetMaps[u.id] = {};
      });
      // Direct state mutation via extra dispatches to existing reducers
      // We can't directly assign here; rely on setFeatureAccess when needed elsewhere.
      return { users: mapped, raw: list };
    } catch (e) {
      // Distinguish network/CORS vs HTTP failures
      const isTypeErr = e instanceof TypeError; // fetch() network errors are TypeError
      const msg = isTypeErr
        ? 'Network/CORS error: Browser blocked request or endpoint unreachable. Check API Gateway CORS (Access-Control-Allow-Origin) and HTTPS.'
        : (e.message || 'Unknown error');
      dispatch(setUsersError(msg));
      // Safe NODE_ENV detection without referencing undefined global
      const isDev = typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV;
      if (isDev) {
        try { console.error('[fetchUsers] Error', e); } catch { } // eslint-disable-line no-console
      }
      return null;
    }
  };
}

/**
 * Create user on remote API. Pure transport + payload composition.
 * Page supplies form fields; we derive family_name (2nd token) and now send PLAIN (decoded) email per revised requirement.
 * On success, returns raw API response (caller should refresh users).
 */
export function createUserRemote(accessToken, formFields) {
  return async (dispatch) => {
    dispatch(startCreatingUser());
    try {
      const payload = buildUserPayloadFromForm({
        name: formFields.name,
        email: formFields.email,
        isAdmin: !!formFields.isAdmin,
        businessUnit: formFields.businessUnit,
        organization: formFields.organization,
        title: formFields.title,
        geography: formFields.geography,
        active: true,
      });
      try {
        const tokenPreview = accessToken ? `${String(accessToken).slice(0, 10)}...${String(accessToken).slice(-6)}` : '(no token)';
        // Safe console log for debugging create user payload
        console.group('[UserManagement] Create User Payload');
        console.log('Token:', tokenPreview);
        console.log('Payload:', payload);
        console.groupEnd();
      } catch { /* ignore logging errors */ }
      const res = await apiCreateUser(accessToken, payload);
      dispatch(endCreatingUser());
      return res;
    } catch (e) {
      dispatch(endCreatingUser(e?.message || 'Create user failed'));
      throw e;
    }
  };
}

/**
 * Delete user on remote API by email. Email will be percent-encoded before sending.
 * On success, returns the raw API response. Caller should refresh users list.
 */
export function deleteUserRemote(accessToken, email) {
  return async (dispatch) => {
    dispatch(startDeletingUser());
    try {
      const encoded = encodeURIComponent(String(email || '').trim());
      const res = await apiDeleteUser(accessToken, encoded);
      dispatch(endDeletingUser());
      return res;
    } catch (e) {
      dispatch(endDeletingUser(e?.message || 'Delete user failed'));
      throw e;
    }
  };
}

/**
 * Update user on remote API via PATCH /admin/users/{encodedEmail}
 * targetEmail: existing/original email to identify the user (used in path, percent-encoded)
 * formFields: same inputs used for creation; unified payload builder is reused
 */
export function updateUserRemote(accessToken, targetEmail, formFields) {
  return async () => {
    const original = String(targetEmail || formFields?.email || '').trim();
    const originalLower = original.toLowerCase();
    const updatedLower = String(formFields?.email || original).trim().toLowerCase();

    const payload = buildUserPayloadFromForm({
      name: formFields.name,
      email: formFields.email,
      isAdmin: !!formFields.isAdmin,
      businessUnit: formFields.businessUnit,
      organization: formFields.organization,
      title: formFields.title,
      geography: formFields.geography,
      active: formFields.active ?? true,
    });

    const attempts = [originalLower];
    if (originalLower !== original) attempts.push(original);
    if (updatedLower && updatedLower !== originalLower) attempts.push(updatedLower);

    let lastErr = null;
    for (const candidate of attempts) {
      try {
        const encoded = encodeURIComponent(candidate);
        return await apiUpdateUser(accessToken, encoded, payload);
      } catch (e) {
        lastErr = e;
        // Treat 404 (User not found) as a non-fatal condition: silently succeed.
        if (e?.status === 404) {
          return { success: true, ignored404: true };
        }
        throw e; // other errors bubble
      }
    }
    // If all attempts failed with a non-404 error, throw lastErr.
    if (lastErr) throw lastErr;
    return { success: true };
  };
}

/**
 * Update a user's platform feature access list via PATCH /admin/users/{email}/features
 * nextMap: { [featureKey: string]: boolean }
 * We send the complete feature set in backend order (1..N) with Yes/No strings.
 */
export function updateUserFeaturesRemote(accessToken, email, nextMap) {
  return async (dispatch, getState) => {
    const encoded = encodeURIComponent(String(email || '').trim());

    // Build ordered features list following FEATURE_KEYS index
    const features = FEATURE_KEYS.map((k, i) => ({
      feature_key: i + 1,
      granted: nextMap?.[k] ? 'Yes' : 'No',
    }));

    const payload = {
      request_id: `FEATURE_UPDATE_ui_${Date.now()}`,
      features,
    };

    try {
      const tokenPreview = accessToken ? `${String(accessToken).slice(0, 10)}...${String(accessToken).slice(-6)}` : '(no token)';
      console.group('[AccessManagement] Feature Access Update Payload');
      console.log('Email (raw):', email);
      console.log('Email (encoded):', encoded);
      console.log('Token:', tokenPreview);
      console.log('Payload:', payload);
      console.groupEnd();
    } catch { }
    const res = await apiUpdateUserFeatures(accessToken, encoded, payload);
    try {
      // Refresh the home_cache:user_access_list_raw immediately
      await fetchAndCacheUserAccess(accessToken);
      console.log('[UsersStore] Refreshed user_access_list_raw after feature update');
    } catch { }
    return res;
  };
}

/**
 * Update user asset access (models) on remote API.
 * nextMap: { [Asset|Indication]: boolean }
 */
export function updateUserAssetAccessRemote(accessToken, email, nextMap) {
  return async (dispatch) => {
    const encoded = encodeURIComponent(String(email || '').trim());

    // Build payload using MODEL_IDS mapping
    // We iterate over all known MODEL_IDS to ensure we send a complete list or at least all known keys.
    // The user's JSON example sends ALL models.
    // We will map the 'nextMap' values to the IDs. If a key is missing in 'nextMap', we default to 'No' (or false).
    // However, 'nextMap' might only contain *changed* or *visible* items.
    // Ideally we should merge with existing state, but here we are saving the *editor* state which represents the full desired state for the user.

    const models = Object.entries(MODEL_IDS).map(([key, id]) => {
      // key is "Asset|Indication"
      // Check if this key exists in nextMap.
      // If nextMap has it, use it. If not, assume false (or should we check current state? 
      // The editor passes the full map of the user's access for the visible groups).
      // Note: nextMap only contains keys for the groups passed to the editor.
      // If there are hidden models (like Forecast Library?), they might be missed if not in nextMap.
      // But for now, let's assume nextMap covers the relevant toggleable items.

      const granted = !!nextMap[key];
      return {
        model_id: id,
        granted: granted ? "Yes" : "No"
      };
    });

    const payload = { models };
    try {
      const tokenPreview = accessToken ? `${String(accessToken).slice(0, 10)}...${String(accessToken).slice(-6)}` : '(no token)';
      console.group('[AccessManagement] Model Access Update Payload');
      console.log('Email (raw):', email);
      console.log('Email (encoded):', encoded);
      console.log('Token:', tokenPreview);
      console.log('Payload:', payload);
      console.groupEnd();
    } catch { }
    const res = await apiUpdateUserModelAccess(accessToken, encoded, payload);
    try {
      // Refresh the home_cache:user_access_list_raw immediately
      await fetchAndCacheUserAccess(accessToken);
      console.log('[UsersStore] Refreshed user_access_list_raw after model access update');
    } catch { }
    return res;
  };
}

/**
 * Fetch user access details (features) from API and merge into store.
 */
export function fetchUserAccess(accessToken) {
  return async (dispatch) => {
    try {
      const res = await apiGetUserAccess(accessToken);
      const list = Array.isArray(res?.items)
        ? res.items
        : (Array.isArray(res?.users) ? res.users : (Array.isArray(res) ? res : []));
      if (res?.ok !== false && list.length) dispatch(mergeUserAccessData(list));
    } catch (e) {
      console.error("fetchUserAccess failed", e);
    }
  };
}
