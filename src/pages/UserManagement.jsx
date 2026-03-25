// src/pages/UserManagement.jsx
import React, { useMemo, useRef, useState, useLayoutEffect, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Search, ChevronDown, Pencil, Trash2, UserPlus } from "lucide-react";
import { useNavigate, useLocation } from "react-router-dom";
import AppCompression from '../lib/AppCompression';

/**
 * Safe decompress and parse - handles both compressed and uncompressed data
 */
function safeDecompressAndParse(raw) {
  if (!raw) return null;
  try {
    const decompressed = AppCompression.decompress(raw);
    if (decompressed) {
      const trimmed = decompressed.trim();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        return JSON.parse(decompressed);
      }
    }
  } catch (e) { }
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

import LoggedInParent from "../components/LoggedInParent";
import UserTable from "../components/UserTable";
import FeatureAccess from "../components/FeatureAccess";
import "../styles/UserManagement.css";
import "../styles/FeatureAccess.css";
import "../styles/PageFX.css";
import Avatar from "../components/Avatar";
import LoadingOverlay from "../components/LoadingOverlay";
import {
  createUser as apiCreateUser,
  deleteUserByEmail as apiDeleteUser,
  updateUserByEmail as apiUpdateUser,
  updateUserFeatures as apiUpdateUserFeatures,
  buildUserPayloadFromForm
} from "../api/apiService";
import { markAttributesRefreshNeeded, setUserAttributes } from "../store/authSlice";
import { getAccessToken, getUserAttributes } from "../api/auth";
import { invalidateCache, CACHE_KEYS, fetchAndCacheUsers, fetchAndCacheUserAccess, fetchAndCacheSubmissionTracking } from "../services/homeCacheService";
import useLocalStorageRefresh from "../hooks/useLocalStorageRefresh";
import { REFRESH_CONFIG } from "../config/refreshConfig";
import { FEATURE_KEYS } from "../data/featuresConfig";
import { useGlobalFeatureAccess } from "../hooks/useGlobalFeatureAccess";

/* No external country data; Geography is a simple dropdown */

/* Users are now sourced from Redux store */

const SORT_KEYS = { user: "name", email: "email", org: "org", title: "title", bu: "bu", access: "access" };

/* ---------- small helpers ---------- */
function useAnchorRect(open, ref) {
  const [rect, setRect] = useState(null);
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const update = () => setRect(ref.current.getBoundingClientRect());
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, ref]);
  return rect;
}
function placePopup(anchorRect, optionCount) {
  if (!anchorRect) return { top: 0, left: 0, width: 0, maxH: 0 };
  const vw = window.innerWidth, vh = window.innerHeight;
  const margin = 8, gap = 6;
  const width = Math.min(anchorRect.width, vw - margin * 2);
  const estH = optionCount * 40 + 8;
  const maxCap = 320;
  const below = vh - margin - (anchorRect.bottom + gap);
  const above = anchorRect.top - margin;
  if (below >= Math.min(estH, maxCap)) {
    return { top: anchorRect.bottom + gap, left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin), width, maxH: Math.min(below, maxCap) };
  }
  if (above > below) {
    const maxH = Math.min(above, maxCap);
    const desired = Math.min(estH, maxH);
    return { top: Math.max(margin, anchorRect.top - gap - desired), left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin), width, maxH };
  }
  return { top: anchorRect.bottom + gap, left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin), width, maxH: Math.max(120, Math.min(below, maxCap)) };
}

// Format a string to Camel Case per word (First Last)
function toCamelWords(str) {
  return String(str || "")
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

/* Confirm modal reused */
function ConfirmModal({ type, name, onYes, onNo }) {
  if (!type) return null;
  let body;
  if (type === "update" && name) body = `Are you sure you want to update data for ${name}?`;
  else if (type === "delete" && name) body = `Are you sure you want to delete data for ${name}?`;
  else body = `Are you sure you want to ${type === "add" ? "add" : "update"} this user?`;
  return createPortal(
    <div className="um-modal">
      <div className="um-modal__backdrop" onClick={onNo} />
      <div className="um-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="um-modal-title">
        <div id="um-modal-title" className="um-modal__title">Please Confirm</div>
        <div className="um-modal__body">{body}</div>
        <div className="um-modal__actions">
          <button className="um-btn um-btn--primary" onClick={onYes}>Yes</button>
          <button className="um-btn" onClick={onNo}>No</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* Simple warning / error modal (severity highlights error titles in red) */
function WarningModal({ title = "Missing Required Fields", message, severity = 'validation', onClose }) {
  if (!message) return null;
  const isError = severity === 'error';
  return createPortal(
    <div className="um-modal">
      <div className="um-modal__backdrop" onClick={onClose} />
      <div className="um-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="warn-modal-title">
        <div id="warn-modal-title" className="um-modal__title" style={{ color: isError ? "var(--badge-red-bg)" : undefined }}>{title}</div>
        <div className="um-modal__body">{message}</div>
        <div className="um-modal__actions">
          <button className="um-btn um-btn--primary" onClick={onClose}>OK</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* Email + org helpers */
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
function detectOrgFromEmail(email) {
  const val = (email || "").trim().toLowerCase();
  const m = val.match(/@([^@\s>]+)$/);
  if (!m) return "";
  const domain = m[1];
  if (domain.endsWith("daiichisankyo.com")) return "Daiichi-Sankyo";
  if (domain.endsWith("viscadia.com")) return "Viscadia";
  return "";
}

/* Seg tabs */
function SegTabs() {
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin: isTabAdmin } = useGlobalFeatureAccess();
  const isAccess = /\/access-management/.test(location.pathname);
  const [pos, setPos] = useState(isAccess ? 1 : 0);
  useEffect(() => setPos(/\/access-management/.test(location.pathname) ? 1 : 0), [location.pathname]);
  const go = (path, i) => (e) => {
    e.preventDefault();
    const isActive = (i === 1 && /\/access-management/.test(location.pathname)) ||
      (i === 0 && /\/user-management/.test(location.pathname)) ||
      location.pathname === path;
    if (isActive) {
      window.location.reload();
      return;
    }
    setPos(i);
    // Exit animation on right pane before navigate
    try {
      const shell = e.currentTarget.closest('.um-shell');
      const right = shell?.querySelector('.um-right');
      if (right) {
        right.classList.remove('page-fx-enter');
        right.classList.add('page-fx-exit');
      }
    } catch { }
    setTimeout(() => navigate(path), 200);
  };
  return (
    <div className={`segpill ${pos === 1 ? "is-right" : "is-left"}`} role="tablist" aria-label="Switch views">
      <a href="/user-management" onClick={go("/user-management", 0)} className={`segpill__tab ${pos === 0 ? "is-active" : ""}`} role="tab" aria-selected={pos === 0}>User Management</a>
      <a href="/access-management" onClick={isTabAdmin ? go("/access-management", 1) : (e) => e.preventDefault()} className={`segpill__tab ${pos === 1 ? "is-active" : ""}${!isTabAdmin ? " is-disabled" : ""}`} role="tab" aria-selected={pos === 1} aria-disabled={!isTabAdmin}>Access Management</a>
      <span className="segpill__thumb" aria-hidden="true" />
    </div>
  );
}

/* ======= Feature groups (A/B/C) updated ======= */
const FEATURE_GROUPS = [
  // A: Forecast Management (group-level toggle controls save/load/lock)
  {
    id: "A",
    title: "Forecast Management",
    items: [],
    emptyMessage: "All Model Operations are covered i.e., Save Forecast, Save Interim Forecast, Lock Forecast.",
    bulkKeys: [
      "model.save_scenario",
      "model.load_scenario",
      "model.lock_scenario",
    ]
  },
  // B: Reporting Module
  {
    id: "B", title: "Reporting Module", items: [
      { key: "model.forecast_library", label: "Forecast Library" },
      { key: "pbi.storyboards_locked", label: "Locked Dashboards" },
      { key: "pbi.storyboards_interim", label: "Interim Dashboards" },
      { key: "pbi.what_if", label: "What-if Analysis" },
    ]
  },
  // C: Web Portal Features
  {
    id: "C", title: "Web Portal Features", items: [
      { key: "platform.submission_tracking", label: "Platform Governance" },
      { key: "platform.model_builder", label: "Model Builder" },
      { key: "platform.knowledge_hub", label: "Knowledge Hub" },
      { key: "platform.ppt_automation", label: "PowerPoint Storyboards" },
    ]
  },
];

function allKeys(groups) {
  const ks = [];
  for (const g of groups) for (const it of g.items) ks.push(it.key);
  return ks;
}
function defaultAccess(groups, v = true) {
  const o = {};
  for (const k of allKeys(groups)) o[k] = v;
  return o;
}
const featureKey = (userId) => `feature-access:user:${userId}`;
function loadAccess(userId, groups = FEATURE_GROUPS) {
  try {
    const raw = localStorage.getItem(featureKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...defaultAccess(groups, true), ...parsed };
    }
  } catch { }
  return defaultAccess(groups, true);
}
function saveAccess(userId, obj) {
  localStorage.setItem(featureKey(userId), JSON.stringify(obj));
}
function deleteFeatureMap(userId) {
  try { localStorage.removeItem(featureKey(userId)); } catch { }
}

export default function UserManagement() {
  // Canonicalize path (strip trailing slash on non-root paths to avoid /user-management/ duplicates in prod)
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    try {
      const p = location.pathname;
      if (p.length > 1 && /\/+$/.test(p)) {
        const clean = p.replace(/\/+$/, '');
        if (clean !== p) navigate(clean + location.search + location.hash, { replace: true });
      }
    } catch { }
  }, [location, navigate]);

  // --- Admin check for edit/delete/create gating ---
  const { isAdmin: isCurrentUserAdmin } = useGlobalFeatureAccess();

  // Local state (replacing Redux)
  const [baseUsers, setBaseUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [deletingUser, setDeletingUser] = useState(false);
  const [usersError, setUsersError] = useState(null);
  const [featureAccessByUserId, setFeatureAccessByUserId] = useState({});

  // Exact users endpoint (NO automatic /users appending anymore). Provide via env var VITE_USERS_ENDPOINT when possible.
  // Exact users endpoint is now handled in apiService.js
  // TEMP: Static access token override for debugging remote users fetch.
  // IMPORTANT: Do NOT commit long-lived secrets. Remove before pushing to shared branches.
  const STATIC_ACCESS_TOKEN = "eyJraWQiOiJyZDVNUWFOVWlhYzFhSUIrOEtEbDZKd1IxOUExWWJaeXo0Vjd0VThBbkhZPSIsImFsZyI6IlJTMjU2In0.eyJzdWIiOiIwNDI4NjQ3OC1lMDYxLTcwZTItN2Q4ZS01MGY3M2RjYWUzZTYiLCJjb2duaXRvOmdyb3VwcyI6WyJBZG1pblVzZXIiXSwiaXNzIjoiaHR0cHM6XC9cL2NvZ25pdG8taWRwLnVzLWVhc3QtMS5hbWF6b25hd3MuY29tXC91cy1lYXN0LTFfN043YlQxTXd2IiwiY2xpZW50X2lkIjoiNDdodDdiYWtraGYzazg5ZW5qMjM1ODF2Y2QiLCJvcmlnaW5fanRpIjoiOGUzZDdlMDEtNWI1MC00NzZkLTk1MDktMWIzZTY3MzliNjBlIiwiZXZlbnRfaWQiOiJlZTY0ZGRhMy1jYzI0LTQwOTAtYmRkZC1iNmU0NTU3ZjI1YTIiLCJ0b2tlbl91c2UiOiJhY2Nlc3MiLCJzY29wZSI6ImF3cy5jb2duaXRvLnNpZ25pbi51c2VyLmFkbWluIiwiYXV0aF90aW1lIjoxNzYzNDY4OTAxLCJleHAiOjE3NjM0NzI1MDEsImlhdCI6MTc2MzQ2ODkwMSwianRpIjoiMmIxMzM0MDYtZTkxYy00NzA3LWI1MzMtMmFkNmYyY2M2ZTVjIiwidXNlcm5hbWUiOiJyaXNoYWJoX3lhZGF2In0.bSuJFWFK_1Yo3QoyKCIJWH9zW3cpott3KDQ7egrfUedHua9vSNyaa8bnANw4sFzunhfEFm4qYqN7OufRQAe5T9YLimaBs4eT6x1dg3Woepg2SG8uBbpD6dL4gJRy7NZg5NrWQzgRr-lzQi9lXgIsdMdVIofVXv46jPyD0iTvhvpXNeUbtt114QYcpo7BHEQtQk2awJ2qak_ucNUgljOBEEMzQhFRZdQvdIQ40NaZvzjAh36dyYEokKya3SrsdRNQx0U3VOL9yi3OWJph3GIr9WMT7_wJka9zK5eyX3kPw1NcrYkKXR4mY14OyMZrjSRBeY7v2wnh1uZiduQ2J7GwHw"; // EXPIRING JWT - for local test only.
  // Enter animation for right pane
  useEffect(() => {
    const right = document.querySelector('.um-right');
    if (!right) return;
    right.classList.remove('page-fx-exit');
    right.classList.add('page-fx-enter');
    const t = setTimeout(() => right.classList.remove('page-fx-enter'), 320);
    return () => clearTimeout(t);
  }, []);

  // Helper: Load users from cache
  const loadUsersFromCache = useCallback(() => {
    try {
      const cached = localStorage.getItem('api_cache:users_list_raw');
      if (cached) {
        let parsed;
        try {
          const decompressed = AppCompression.decompress(cached);
          if (decompressed) {
            parsed = JSON.parse(decompressed);
          }
        } catch { }
        if (!parsed) {
          parsed = JSON.parse(cached);
        }
        if (parsed?.data?.users) {
          // Process users using the same transformation logic if needed, 
          // but usually cached data is already normalized by homeCacheService.
          // However, homeCacheService saves normalized data.
          // transformCognitoUser is for raw Cognito data.
          // Let's rely on readCacheData which handles all formats.
          readCacheData();
        }
      }
    } catch (e) {
      console.error('Failed to load users from cache:', e);
    }
  }, []);

  // Centralized LocalStorage refresher for User Management page
  useLocalStorageRefresh({
    accessToken: undefined,
    email: undefined,
    ...REFRESH_CONFIG.userManagement
  });

  // On-demand user refresh (mount + after add/edit/delete)
  const refreshUsers = useCallback(async (afterOwnMutation = false, mutatedEmail = null) => {
    try {
      setLoadingUsers(true);
      const token = await getAccessToken();
      if (token) {
        // Fetch fresh data and update cache
        const result = await fetchAndCacheUsers(token);

        // Also ensure access data is fresh (for features)
        try {
          await fetchAndCacheUserAccess(token);
        } catch (e) {
          console.warn('[UserManagement] Failed to refresh user access in background:', e);
        }

        // Refresh submission tracking as well
        try {
          const attrs = await getUserAttributes();
          const currentEmail = attrs?.email;
          if (currentEmail) {
            await fetchAndCacheSubmissionTracking(token, currentEmail);
          }
        } catch (e) {
          console.warn('[UserManagement] Failed to refresh submission tracking:', e);
        }

        // Update local state from cache
        readCacheData();

        // If we mutated the signed-in user's record, flag attribute refresh so Home can rehydrate
        if (afterOwnMutation && mutatedEmail) {
          try {
            const { currentUser } = await import("../api/auth");
            const session = await currentUser();
            const username = session?.username;
            // Raw list from result might be normalized.
            // fetchAndCacheUsers returns normalized users.
            // We need to check if the current user's email matches.
            const me = result.find(u => u.Username === username || u.username === username);
            const myEmail = me?.email;

            if (myEmail && myEmail.toLowerCase() === mutatedEmail.toLowerCase()) {
              // Mark attributes as needing refresh
              // We can't dispatch to auth store since we removed useDispatch.
              // But we can update it if we import store, OR we can just rely on the next page refresh.
              // For now, let's just log it. The header might not update until refresh.
              console.log('[UserManagement] Current user updated, attributes might be stale until refresh.');

              // If we really need to update auth state without hooks, we would need to import the store directly.
              // But requirements said "no redux".
            }
          } catch {/* ignore */ }
        }
      }
    } catch (e) {
      console.error('[UserManagement] refreshUsers failed', e);
      setUsersError(e.message || "Failed to refresh users");
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  // Smart cache management: fetch only on page refresh or if cache is stale (>5 minutes)
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const [isFetchingFresh, setIsFetchingFresh] = useState(false);
  const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
  const SESSION_KEY = 'user_mgmt_navigated';
  const LS_USERS_KEY = 'api_cache:users_list_raw';

  // Helper function to transform Cognito user format to app format
  const transformCognitoUser = useCallback((cognitoUser, idx) => {
    // Extract attributes from Attributes array
    const attrs = {};
    if (Array.isArray(cognitoUser.Attributes)) {
      cognitoUser.Attributes.forEach(attr => {
        if (attr.Name && attr.Value !== undefined) {
          attrs[attr.Name] = attr.Value;
        }
      });
    }

    // Build user object with proper mapping
    const user = {
      id: cognitoUser.sub || attrs.sub || cognitoUser.Username || String(idx + 1),
      Username: cognitoUser.Username,
      name: attrs.name || `${attrs.given_name || ''} ${attrs.family_name || ''}`.trim(),
      given_name: attrs.given_name,
      family_name: attrs.family_name,
      email: attrs.email || '',
      org: attrs['custom:organization'] || detectOrgFromEmail(attrs.email || ''),
      title: attrs['custom:title'] || '',
      bu: attrs['custom:business_unit'] || '',  // Fixed: business_unit with underscore
      // Admin User: Yes if access_level is 'AdminUser', else No
      access: attrs['custom:access_level'] === 'AdminUser' ? 'Yes' : 'No',
      enabled: cognitoUser.Enabled !== undefined ? cognitoUser.Enabled : true,
      userStatus: cognitoUser.UserStatus,
      geo: attrs['custom:geography'],
      geoCode: attrs['custom:geography'], // Can be enhanced if needed
    };



    return user;
  }, []);

  // State for cache data
  const [cacheUsers, setCacheUsers] = useState(null);

  // Helper to read and process cache data
  const readCacheData = useCallback(() => {

    try {
      const raw = localStorage.getItem(LS_USERS_KEY);

      if (!raw) {

        setCacheUsers([]);
        setIsFetchingFresh(false);
        return;
      }

      const parsed = safeDecompressAndParse(raw);
      if (!parsed) {
        setCacheUsers([]);
        setIsFetchingFresh(false);
        return;
      }


      // Helper: filter out disabled and unconfirmed users
      const filterEnabled = (users) => {
        return users.filter(u => {
          const status = String(u.userStatus || '').toUpperCase();
          const enabledVal = u.enabled !== undefined ? u.enabled : u.Enabled;
          const isDisabled = enabledVal === false || String(enabledVal || '').toLowerCase() === 'false';
          if (isDisabled) return false;
          if (status === 'UNCONFIRMED') return false;
          return true;
        });
      };

      // Helper: normalize access field to Yes/No for consistent display and filtering
      const normalizeAccess = (users) => {
        return users.map(u => ({
          ...u,
          access: (u.access === 'AdminUser' || u.access === 'Admin User' || u.access === 'Admin' || u.access === 'Yes') ? 'Yes' : 'No',
        }));
      };

      // Check for schema v2 format (saved by homeCacheService)
      if (parsed?.data?.schema === 'v2' && Array.isArray(parsed?.data?.users)) {

        // Transform Cognito users to app format
        // Optimization: homeCacheService already normalizes data to app format -> no need to transformCognitoUser again
        const transformed = normalizeAccess(parsed.data.users);
        const filtered = filterEnabled(transformed);

        setCacheUsers(filtered);
        setIsFetchingFresh(false);
        return;
      }

      // Legacy check for old user-table-v2 format
      if (parsed?.data?.schema === 'user-table-v2' && Array.isArray(parsed?.data?.users)) {

        const transformed = normalizeAccess(parsed.data.users.map((u, idx) => transformCognitoUser(u, idx)));
        const filtered = filterEnabled(transformed);
        setCacheUsers(filtered);
        setIsFetchingFresh(false);
        return;
      }

      // If we have an old v1 schema, clear it
      if (parsed?.data?.schema === 'user-table-v1' || parsed?.data?.schema === 'v1') {

        localStorage.removeItem(LS_USERS_KEY);
        setCacheUsers([]);
        setIsFetchingFresh(false);
        return;
      }

      // Fallback: try to normalize data (handles raw Cognito format)
      const list = parsed?.users || parsed?.data || [];
      if (Array.isArray(list) && list.length) {
        // Check if it's Cognito format (has Attributes array) or already normalized
        const isCognitoFormat = list[0]?.Attributes && Array.isArray(list[0].Attributes);

        const normalized = isCognitoFormat
          ? list.map((u, idx) => transformCognitoUser(u, idx))
          : list.map((u, idx) => ({
            id: u.id || u.sub || u.Username || u.username || String(idx + 1),
            Username: u.Username || u.username,
            name: u.name || `${u.given_name || ''} ${u.family_name || ''}`.trim(),
            given_name: u.given_name,
            family_name: u.family_name,
            email: u.email || u.Email || '',
            org: u.org || u.organization || detectOrgFromEmail(u.email || ''),
            title: u.title || '',
            bu: u.bu || u.businessUnit || '',
            access: (u.access === 'AdminUser' || u.access === 'Yes' || u.isAdmin) ? 'Yes' : 'No',
            enabled: typeof u.enabled === 'boolean' ? u.enabled : (typeof u.Enabled === 'boolean' ? u.Enabled : undefined),
            userStatus: u.UserStatus || undefined,
            geo: u.geo || u.geography,
            geoCode: u.geoCode || (u.geography?.value || undefined),
          }));

        const filtered = filterEnabled(normalized);
        setCacheUsers(filtered);
        setIsFetchingFresh(false);
      } else {
        setCacheUsers([]);
        setIsFetchingFresh(false);
      }
    } catch (e) {
      console.warn('[UserManagement] Cache read error:', e);
      setCacheUsers([]);
      setIsFetchingFresh(false);
    }
  }, []);

  // Helper function to refetch users data (used after CRUD operations)
  const refetchUsersData = async () => {
    try {

      const token = await getAccessToken();
      if (token) {
        localStorage.removeItem(LS_USERS_KEY);
        const result = await fetchAndCacheUsers(token);


        // Also fetch user access data to keep both caches in sync
        try {
          await fetchAndCacheUserAccess(token);

        } catch (e) {
          console.warn('[UserManagement] Failed to refresh user access:', e);
        }

        // Directly read and update cache
        readCacheData();
      }
    } catch (e) {
      console.error('[UserManagement] Failed to refetch users:', e);
    }
  };

  useEffect(() => {


    // INSTANT FALLBACK: If cache doesn't exist at all, fetch immediately
    const cacheExists = !!localStorage.getItem(LS_USERS_KEY);

    if (!cacheExists) {

      setIsFetchingFresh(true);

      (async () => {
        try {
          const token = await getAccessToken();
          if (token) {

            await Promise.all([
              fetchAndCacheUsers(token),
              fetchAndCacheUserAccess(token)
            ]);

            readCacheData();
          }
        } catch (err) {
          console.error('[UserManagement] Instant fallback fetch failed:', err);
          setUsersError('Failed to load user data');
        } finally {
          setIsFetchingFresh(false);
          setInitialLoadComplete(true);
        }
      })();

      return () => {
        sessionStorage.setItem(SESSION_KEY, 'true');
      };
    }

    // Check cache validity synchronously
    let hasValidCache = false;
    try {
      const raw = localStorage.getItem(LS_USERS_KEY);
      if (raw) {
        const parsed = safeDecompressAndParse(raw);
        const timestamp = parsed?.timestamp || 0;
        const cacheAge = Date.now() - timestamp;
        hasValidCache = cacheAge < CACHE_TTL_MS;

      }
    } catch (e) {
      hasValidCache = false;
    }

    // If we have valid cache, use it immediately
    if (hasValidCache) {

      readCacheData();
      setInitialLoadComplete(true);
      setIsFetchingFresh(false);
      return;
    }

    // No valid cache - rely on hook's upfront refresh

    setIsFetchingFresh(true);
    readCacheData(); // Try to read any existing cache (even if stale)

    // The hook's upfront refresh will populate cache automatically
    // No polling needed - the hook handles everything

    return () => {
      // Set flag when component unmounts (user navigates away)
      sessionStorage.setItem(SESSION_KEY, 'true');
    };
  }, []); // Run once on mount

  const users = useMemo(() => {
    if (cacheUsers === null) return [];
    return Array.isArray(cacheUsers) ? cacheUsers : [];
  }, [cacheUsers]);

  // Update localStorage users cache after add/update to keep UI in sync
  const updateUsersLocalCache = useCallback((updated) => {
    try {
      const raw = localStorage.getItem(LS_USERS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      // Normalize potential wrapped structure
      const list = Array.isArray(arr?.data?.users) ? arr.data.users : (Array.isArray(arr?.users) ? arr.users : (Array.isArray(arr) ? arr : []));
      const idx = list.findIndex(u => String(u.id || u.sub || u.Username || u.email).toLowerCase() === String(updated.id || updated.email).toLowerCase());
      const nextEntry = {
        ...(idx >= 0 ? list[idx] : {}),
        id: updated.id ?? (idx >= 0 ? list[idx]?.id : undefined),
        Username: updated.Username ?? (idx >= 0 ? list[idx]?.Username : undefined),
        name: updated.name,
        given_name: updated.given_name ?? (idx >= 0 ? list[idx]?.given_name : undefined),
        family_name: updated.family_name ?? (idx >= 0 ? list[idx]?.family_name : undefined),
        email: updated.email,
        org: updated.org || updated.organization || "",
        title: updated.title || updated.jobTitle || "",
        bu: updated.bu || updated.businessUnit || "",
        access: (updated.isAdmin || updated.access === 'Yes') ? "Yes" : "No",
        enabled: typeof updated.enabled === 'boolean' ? updated.enabled : (idx >= 0 ? list[idx]?.enabled : undefined),
        userStatus: updated.userStatus ?? (idx >= 0 ? list[idx]?.userStatus : undefined),
        geo: updated.geo || updated.geography?.label || (idx >= 0 ? list[idx]?.geo : undefined),
        geoCode: updated.geoCode || updated.geography?.value || (idx >= 0 ? list[idx]?.geoCode : undefined),
      };
      const next = Array.isArray(list) ? [...list] : [];
      if (idx >= 0) next[idx] = nextEntry; else next.push(nextEntry);
      // If original had schema wrapper, preserve it
      let toStore;
      if (arr?.data?.schema === 'user-table-v1') {
        toStore = { ...arr, data: { ...arr.data, users: next } };
      } else if (Array.isArray(arr?.users)) {
        toStore = { ...arr, users: next };
      } else {
        toStore = next;
      }
      localStorage.setItem(LS_USERS_KEY, AppCompression.compress(JSON.stringify(toStore)));
      setCacheUsers(next);
    } catch (e) { }
  }, [LS_USERS_KEY]);

  const [query, setQuery] = useState("");
  // No raw view anymore

  // left form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [orgTouched, setOrgTouched] = useState(false);
  const [jobTitle, setJobTitle] = useState("");
  const [businessUnit, setBusinessUnit] = useState("");
  // Admin User flag (Yes/No); default No
  const [isAdmin, setIsAdmin] = useState(false);
  const [editId, setEditId] = useState(null);
  const [editOriginalEmail, setEditOriginalEmail] = useState("");

  // === Geography: simple dropdown (like Business Unit) with two options ===
  const geoOptions = useMemo(() => ([
    { value: "IN", label: "India" },
    { value: "US", label: "United States" },
  ]), []);

  const [geography, setGeography] = useState(null); // { value, label }
  const [geoOpen, setGeoOpen] = useState(false);
  const geoBtnRef = useRef(null);
  const geoRect = useAnchorRect(geoOpen, geoBtnRef);
  // No type-to-search; simple open/select behavior

  // === Organization: dropdown like Geography with two options ===
  const orgOptions = useMemo(() => (['Viscadia', 'Daiichi Sankyo']), []);
  const [orgOpen, setOrgOpen] = useState(false);
  const orgBtnRef = useRef(null);
  const orgRect = useAnchorRect(orgOpen, orgBtnRef);

  const [errs, setErrs] = useState({
    name: false, email: false, emailExists: false, adminExists: false, emailEmpty: false,
    organization: false, jobTitle: false, businessUnit: false, geography: false
  });

  // Warning popup content
  const [warnMsg, setWarnMsg] = useState("");
  const [warnTitle, setWarnTitle] = useState("Missing Required Fields");
  const [warnSeverity, setWarnSeverity] = useState('validation');
  // Success confirmation popup after add
  const [successOpen, setSuccessOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const successTimerRef = useRef(null);

  // Friendly API error mapping
  const getFriendlyError = useCallback((e) => {
    const status = e?.status;
    const code = String(e?.code || '').toLowerCase();
    const rawMsg = String(e?.message || '').trim();
    // Duplicate checks from server
    if (status === 409 || /exist/.test(code) || /already exists/i.test(rawMsg)) {
      return { title: 'A user with this email already exists.', message: 'A user with this email already exists.', duplicate: true, severity: 'error' };
    }
    if (status === 401 || status === 403) {
      return { title: 'Not Authorized', message: 'You are not authorized to perform this action.', severity: 'error' };
    }
    if (/no available username/i.test(rawMsg)) {
      return { title: 'Name Unavailable', message: 'The system could not generate a unique name for this email. Please try a different email.', severity: 'error' };
    }
    if (/cannot deactivate.*own account/i.test(rawMsg) || /self-deactivation/i.test(rawMsg)) {
      return { title: 'Action Not Allowed', message: rawMsg, severity: 'error' };
    }
    if (status === 400) {
      return { title: 'Invalid Request', message: rawMsg || 'Some inputs are invalid. Please review the form and try again.', severity: 'error' };
    }
    if (status === 429) {
      return { title: 'Too Many Requests', message: 'Please wait a moment and try again.', severity: 'warning' };
    }
    // Network / CORS failures (fetch TypeError) often surface with message 'Failed to fetch' and no status.
    if (!status && /failed to fetch/i.test(rawMsg)) {
      return { title: 'Network Error', message: 'Failed to reach API. Check the USERS_ENDPOINT value, stage path, and CORS (Access-Control-Allow-Origin).', severity: 'error' };
    }
    // Suppress explicit 'User not found' messaging entirely.
    // if (/user not found/i.test(rawMsg)) {
    //   return null; // caller should treat as silent / ignored condition
    // }
    // Fallback to provided message or generic
    if (rawMsg) return { title: 'Error', message: rawMsg, severity: 'error' };
    return { title: 'Error', message: 'Something went wrong. Please try again later.', severity: 'error' };
  }, []);

  const missingFields = () => {
    const ms = [];
    if (!name.trim()) ms.push("Name");
    if (!email.trim()) ms.push("Email");
    else if (!emailRegex.test(email.trim())) ms.push("Valid Email");
    if (!organization.trim()) ms.push("Organization");
    if (!geography || !geography.value) ms.push("Geography");
    if (!jobTitle.trim()) ms.push("Title");
    if (!businessUnit) ms.push("Business Function");
    return ms;
  };
  const validateForm = () => missingFields().length === 0;

  const resetForm = () => {
    setEditId(null);
    setEditOriginalEmail("");
    setName(""); setEmail(""); setOrganization(""); setOrgTouched(false);
    setJobTitle(""); setBusinessUnit("");
    setIsAdmin(false);
    setGeography(null); setGeoOpen(false);
    setOrgOpen(false);
    setQuery(""); setSort({ key: 'user', dir: 'asc' }); setBuOpen(false);
    setErrs({ name: false, email: false, emailExists: false, adminExists: false, emailEmpty: false, organization: false, jobTitle: false, businessUnit: false, geography: false });
    setWarnMsg("");
  };

  const emailExists = (val, ignoreId = null) =>
    users.some(d => d.email.toLowerCase() === val.trim().toLowerCase() && d.id !== ignoreId);
  const isAdminEmail = (val) =>
    users.some(d => d.email.toLowerCase() === val.trim().toLowerCase() && d.access === "Yes");

  const buBtnRef = useRef(null);
  const rowBtnRef = useRef(null);
  const emailRef = useRef(null);
  const [buOpen, setBuOpen] = useState(false);
  const [rowOpen, setRowOpen] = useState(false);
  const buRect = useAnchorRect(buOpen, buBtnRef);
  const rowRect = useAnchorRect(rowOpen, rowBtnRef);

  // sort/search (default active sort: Name ascending)
  const [sort, setSort] = useState({ key: 'user', dir: 'asc' });
  const handleSort = (key, dir) => setSort({ key, dir });

  const rows = useMemo(() => {
    console.log('[UserManagement] rows memo - users.length:', users.length);
    const q = query.trim().toLowerCase();
    const byStatus = (row) => {
      const status = String(row.userStatus || '').toUpperCase();
      const enabled = row.enabled;
      // Default condition: exclude disabled or UNCONFIRMED
      if (enabled === false) return false;
      if (status === 'UNCONFIRMED') return false;
      return true;
    };
    const matches = (row, queryText) => {
      if (!queryText) return true;
      const parts = [];
      const visit = (val, depth = 0) => {
        if (val == null || depth > 2) return;
        const t = typeof val;
        if (t === "string" || t === "number" || t === "boolean") {
          parts.push(String(val));
          return;
        }
        if (Array.isArray(val)) {
          for (const v of val) visit(v, depth + 1);
          return;
        }
        if (t === "object") {
          for (const k in val) {
            // Guard against prototype pollution keys
            if (Object.prototype.hasOwnProperty.call(val, k)) visit(val[k], depth + 1);
          }
        }
      };
      visit(row, 0);
      const haystack = parts.join(" ").toLowerCase();
      return haystack.includes(queryText);
    };
    const before = users.length;
    // Track filtered users for debugging
    const filtered = users.filter((row) => !byStatus(row));
    const disabledUsers = filtered.filter(row => row.enabled === false);
    const unconfirmedUsers = filtered.filter(row => String(row.userStatus || '').toUpperCase() === 'UNCONFIRMED');

    let arr = users.filter(byStatus).filter((r) => matches(r, q));
    if (sort.key && sort.dir) {
      const field = SORT_KEYS[sort.key];
      arr = [...arr].sort((a, b) => {
        const va = String(a[field] ?? "").toLowerCase();
        const vb = String(b[field] ?? "").toLowerCase();
        if (va < vb) return sort.dir === "asc" ? -1 : 1;
        if (va > vb) return sort.dir === "asc" ? 1 : -1;
        return 0;
      });
    } else {
      // Default sort: Name ascending (case-insensitive)
      arr = [...arr].sort((a, b) => {
        const va = String(a.name || "").toLowerCase();
        const vb = String(b.name || "").toLowerCase();
        if (va < vb) return -1;
        if (va > vb) return 1;
        return 0;
      });
    }

    return arr;
  }, [query, sort, users]);

  // confirm modal (add/update/delete)
  const [confirmType, setConfirmType] = useState(null);
  const [confirmName, setConfirmName] = useState("");
  const [deleteId, setDeleteId] = useState(null);
  const [deleteEmail, setDeleteEmail] = useState("");
  // Local loading only for update operations; create/delete use Redux flags
  const [yesLoading, setYesLoading] = useState(false); // update only
  // Local loading for reactivation attempt during Add flow
  const [reactivating, setReactivating] = useState(false);

  const closeModal = () => { setConfirmType(null); setConfirmName(""); setDeleteId(null); };

  const handleConfirmClick = () => {
    const missing = missingFields();
    if (missing.length) {
      setErrs((p) => ({
        ...p,
        name: !name.trim() || p.name,
        email: (!!email && !emailRegex.test(email.trim())) || p.email,
        emailEmpty: (!email.trim()) || p.emailEmpty,
        organization: !organization.trim() || p.organization,
        jobTitle: !jobTitle.trim() || p.jobTitle,
        businessUnit: !businessUnit || p.businessUnit,
        geography: !(geography && geography.value) || p.geography,
      }));
      setWarnMsg(`Please fill: ${missing.join(", ")}.`);
      return;
    }

    const val = email.trim();
    if ((!editId && emailExists(val)) || (editId && emailExists(val, editId))) {
      setErrs((p) => ({ ...p, emailExists: true, adminExists: false })); emailRef.current?.focus(); return;
    }
    if (!editId && isAdminEmail(val)) {
      setErrs((p) => ({ ...p, adminExists: true, emailExists: false })); emailRef.current?.focus(); return;
    }
    setErrs((p) => ({ ...p, email: false, emailExists: false, adminExists: false }));
    const isUpdate = Boolean(editId);
    setConfirmType(isUpdate ? "update" : "add");
    if (isUpdate) setConfirmName(name.trim());
  };

  // Confirm modal positive action: performs delete or add/update.
  // For add: now calls remote API to create user, with percent-encoded email and derived family_name.
  const doModalYes = async () => {
    // Delete branch: encoded email required
    if (confirmType === "delete") {
      setDeletingUser(true);
      try {
        const token = await getAccessToken();
        if (!token) throw new Error("No access token available");

        // Pass plain email; deleteUserRemote will encode it once.
        // We use apiDeleteUser directly now
        const encoded = encodeURIComponent(String(deleteEmail || '').trim());
        await apiDeleteUser(token, encoded);

        closeModal();
        if (editId && editId === deleteId) resetForm();
        // Refetch fresh data and update UI
        await refetchUsersData();
        await refreshUsers();
      } catch (e) {
        closeModal();
        const f = getFriendlyError(e);
        setWarnTitle(f.title);
        setWarnMsg(f.message);
        setWarnSeverity(f.severity || 'error');
      } finally {
        setDeletingUser(false);
      }
      return;
    }
    // Validate before triggering loading overlay for add/update
    if (!validateForm()) { const ms = missingFields(); closeModal(); setWarnMsg(ms.length ? `Please fill: ${ms.join(", ")}.` : "Please fill all required fields."); return; }

    const val = email.trim();
    if ((confirmType === "add" && emailExists(val)) || (confirmType === "update" && emailExists(val, editId))) {
      closeModal(); setErrs((p) => ({ ...p, emailExists: true, adminExists: false })); emailRef.current?.focus(); return;
    }
    if (confirmType === "add" && isAdminEmail(val)) {
      closeModal(); setErrs((p) => ({ ...p, adminExists: true, emailExists: false })); emailRef.current?.focus(); return;
    }

    if (confirmType === "add") {
      try {
        const token = await getAccessToken();
        if (!token) throw new Error("No access token available");
        // Reactivation-first strategy: attempt an update (PATCH) before create.

        let performedUpdate = false;
        setReactivating(true);
        const payload = buildUserPayloadFromForm({
          name: name.trim(),
          email: email.trim(),
          isAdmin,
          businessUnit,
          organization: organization.trim(),
          title: jobTitle.trim(),
          geography, // { value, label }
          active: true, // ensure activation
        });

        try {
          const encodedEmail = encodeURIComponent(email.trim());
          console.log('User Reactivation Payload:', payload);
          const updateRes = await apiUpdateUser(token, encodedEmail, payload);

          // If update did not throw, treat as successful reactivation/update.
          // Note: apiUpdateUser might throw 404 which we catch.
          // If it returns success, we proceed.

          performedUpdate = true;
          const mutatedEmail = email.trim();
          resetForm();
          closeModal();
          // Refetch fresh data and update UI
          await refetchUsersData();
          await refreshUsers(true, mutatedEmail);
          setReactivating(false);
          return; // Done.
        } catch (updErr) {
          if (updErr?.status !== 404) {
            // Non-404 error while attempting reactivation; surface error.
            setReactivating(false);
            throw updErr;
          }
          // 404 -> proceed to create path below.
        }

        if (!performedUpdate) {
          console.log('User Creation Payload:', payload);
          await apiCreateUser(token, payload);

          // Optimistically update local users cache so the table reflects the new user immediately
          updateUsersLocalCache({
            id: email.trim(),
            name: toCamelWords(name.trim()),
            email: email.trim(),
            organization: organization.trim(),
            title: jobTitle.trim(),
            businessUnit,
            isAdmin,
            access: isAdmin ? 'Yes' : 'No',
            geography,
            geo: geography?.label,
            geoCode: geography?.value,
            enabled: true,
            userStatus: 'CONFIRMED',
          });
          const mutatedEmail = email.trim();
          resetForm();
          closeModal();
          // Show success confirmation popup
          setSuccessMessage(`User ${mutatedEmail} has been added successfully.`);
          setSuccessOpen(true);
          try { if (successTimerRef.current) clearTimeout(successTimerRef.current); } catch { }
          successTimerRef.current = setTimeout(() => setSuccessOpen(false), 10000);
          // Refetch fresh data and update UI
          await refetchUsersData();
          await refreshUsers(true, mutatedEmail);
        }
        setReactivating(false);
      } catch (e) {
        closeModal();
        const f = getFriendlyError(e);
        // Duplicate conflict on create likely means user exists but maybe disabled; attempt reactivation PATCH now.
        if (f?.duplicate) {
          try {
            const token = await getAccessToken();
            if (token) {
              setReactivating(true);
              const payload = buildUserPayloadFromForm({
                name: name.trim(),
                email: email.trim(),
                isAdmin,
                businessUnit,
                organization: organization.trim(),
                title: jobTitle.trim(),
                geography,
                active: true,
              });
              const encodedEmail = encodeURIComponent(email.trim());
              console.log('User Duplicate Reactivation Payload:', payload);
              await apiUpdateUser(token, encodedEmail, payload);

              const mutatedEmail = email.trim();
              resetForm();
              setErrs((p) => ({ ...p, emailExists: false }));
              // Refetch fresh data and update UI
              await refetchUsersData();
              await refreshUsers(true, mutatedEmail);

              // Show success confirmation popup for reactivation path
              setSuccessMessage(`User ${mutatedEmail} has been added successfully.`);
              setSuccessOpen(true);
              try { if (successTimerRef.current) clearTimeout(successTimerRef.current); } catch { }
              successTimerRef.current = setTimeout(() => setSuccessOpen(false), 10000);
              setReactivating(false);
              return; // treat as successful reactivation
            }
          } catch (reactErr) {
            // If reactivation fails with non-404, show original duplicate message.
            setReactivating(false);
            setErrs((p) => ({ ...p, emailExists: true }));
            emailRef.current?.focus();
            if (f) {
              setWarnTitle(f.title);
              setWarnMsg(f.message);
              setWarnSeverity(f.severity || 'error');
            }
            return;
          }
        }
        // Non-duplicate or fallback error handling
        if (f) {
          setWarnTitle(f.title);
          setWarnMsg(f.message);
          setWarnSeverity(f.severity || 'error');
        }
      }
      return;
    }
    if (confirmType === "update") {
      setYesLoading(true);
      try {
        const token = await getAccessToken();
        if (!token) throw new Error("No access token available");

        const payload = buildUserPayloadFromForm({
          name: name.trim(),
          email: email.trim(),
          isAdmin,
          businessUnit,
          organization: organization.trim(),
          title: jobTitle.trim(),
          geography,
          active: true,
        });

        const originalEmail = editOriginalEmail || email.trim();
        const encodedEmail = encodeURIComponent(originalEmail);

        await apiUpdateUser(token, encodedEmail, payload);

        // Immediately update local cache to reflect changes in UI
        updateUsersLocalCache({
          id: editId,
          name: toCamelWords(name.trim()),
          email: email.trim(),
          organization: organization.trim(),
          title: jobTitle.trim(),
          businessUnit,
          isAdmin,
          access: isAdmin ? 'Yes' : 'No',
          geography,
          geo: geography?.label,
          geoCode: geography?.value,
        });
        const mutatedEmail = email.trim();
        resetForm();
        closeModal();
        // Refetch fresh data and update UI
        await refetchUsersData();
        await refreshUsers(true, mutatedEmail);
      } catch (e) {
        closeModal();
        const f = getFriendlyError(e);
        if (f.duplicate) {
          setErrs((p) => ({ ...p, emailExists: true }));
          emailRef.current?.focus();
        }
        setWarnTitle(f.title);
        setWarnMsg(f.message);
        setWarnSeverity(f.severity || 'error');
      } finally {
        setYesLoading(false);
      }
    }
  };

  const handleEdit = useCallback((id) => {
    const row = users.find((d) => d.id === id);
    if (!row) return;
    setEditId(id);
    setEditOriginalEmail(row.email || "");
    setName(row.name); setEmail(row.email); setOrganization(row.org);
    setOrgTouched(false); setJobTitle(row.title); setBusinessUnit(row.bu);
    // Prefill Admin flag: derive solely from access field
    const level = row.access === "Yes";
    setIsAdmin(Boolean(level));

    // hydrate geography if present
    if (row.geo && row.geoCode) setGeography({ value: row.geoCode, label: row.geo });
    else if (row.geo) setGeography({ value: row.geo, label: row.geo });
    else setGeography(null);
  }, [users]);

  const handleDelete = useCallback((id) => {
    const row = users.find((d) => d.id === id);
    setDeleteId(id);
    setDeleteEmail(row?.email || "");
    setConfirmName(row?.name || "");
    setConfirmType("delete");
  }, [users]);

  const handleFeatureSave = useCallback(async (userId, userEmail, nextMap) => {
    // Update local state immediately (optimistic UI)
    setFeatureAccessByUserId(prev => ({ ...prev, [userId]: nextMap }));

    try {
      const token = await getAccessToken();
      if (token && userEmail) {
        const encoded = encodeURIComponent(userEmail);
        // Build payload matching API expectation
        const payload = {
          features: FEATURE_KEYS.map((k, i) => ({
            feature_key: i + 1,
            granted: nextMap[k] ? 'Yes' : 'No'
          }))
        };
        await apiUpdateUserFeatures(token, encoded, payload);
        // Refresh access cache in background
        fetchAndCacheUserAccess(token).catch(e => console.warn(e));

        // Refresh submission tracking as well
        getUserAttributes().then(attrs => {
          const currentEmail = attrs?.email;
          if (currentEmail) {
            fetchAndCacheSubmissionTracking(token, currentEmail).catch(e => console.warn(e));
          }
        }).catch(e => console.warn(e));
      }
    } catch (e) {
      console.error("Failed to save feature access", e);
      // Could show a toast/error here if desired
    }
  }, []);

  const renderActions = useCallback((r) => {
    return (
      <>
        <button className="ut-icon" title="Edit" disabled={!isCurrentUserAdmin} onClick={() => handleEdit(r.id)}><Pencil size={18} /></button>
        <button className="ut-icon" title="Delete" disabled={!isCurrentUserAdmin} onClick={() => handleDelete(r.id)}><Trash2 size={18} /></button>
      </>
    );
  }, [handleEdit, handleDelete, isCurrentUserAdmin]);

  const handleCancel = () => resetForm();

  // BU popup
  const [businessUnitOptions] = useState(["Forecasting", "Insights", "External", "Executive"]);
  const [rowLevelOptions] = useState(["Yes", "No"]);

  // ===== FeatureAccess (reusable) modal state =====
  const [faOpen, setFaOpen] = useState(false);
  const [faUser, setFaUser] = useState(null);
  const [faMap, setFaMap] = useState({});

  const openFeature = (row) => {
    const current = featureAccessByUserId[row.id] || {};
    setFaUser({ ...row, geography: row.geo || row.geography });
    setFaMap(current);
    setFaOpen(true);
  };

  const isOverlayOpen = Boolean(confirmType) || faOpen || Boolean(warnMsg);

  const ACCESS_TONE = {
    "Yes": "blue",
    "No": "gray",
    "AdminUser": "blue",
    "Forecaster": "gray",
    "Business User": "green",
    "Other": "green",
  };

  const columns = useMemo(() => ([
    {
      key: "user",
      header: "Name",
      sortable: true,
      field: "name",
      sortField: "name",          // <-- IMPORTANT: filter/sort on row.name
      className: "ut-nowrap",
      noShrink: true,
      render: (r) => {
        // Prefer raw Cognito "name" attribute if present; fallback to given/family combination; final fallback to username/email.
        const rawName = toCamelWords(r.name || '').trim();
        const given = toCamelWords(r.given_name || '').trim();
        const family = toCamelWords(r.family_name || '').trim();
        const combined = (given + (family ? ' ' + family : '')).trim();
        const displayName = rawName || combined || toCamelWords(r.Username || r.email || '');
        return (
          <div className="ut-user">
            <div className="ut-avatar"><Avatar userId={r.id} name={displayName} email={r.email} style={{ width: "100%", height: "100%" }} /></div>
            <span>{displayName}</span>
          </div>
        );
      },
    },
    { key: "email", header: "Email", sortable: true },
    { key: "org", header: "Organization", sortable: true },
    { key: "title", header: "Title", sortable: true },
    {
      key: "bu",
      header: "Business Function",
      sortable: true,
      render: (r) => {
        const val = r.bu;
        const tone = val === "Forecasting" ? "blue" : (val === "Insights" ? "green" : (val === "Executive" ? "brand" : "gray"));
        return <span className={`ut-txt ut-txt-${tone}`}>{val}</span>;
      },
    },
    {
      key: "access",
      header: "Admin User",
      sortable: true,
      field: "access",
      className: "ut-col-access",
      render: (r) => {
        const isA = r.access === "Yes";
        return (
          <span
            className={isA ? "ut-txt ut-txt-green" : "ut-txt"}
            style={isA ? undefined : { color: "var(--badge-red-bg)" }}
          >
            {r.access}
          </span>
        );
      },
    },

    // eslint-disable-next-line react-hooks/exhaustive-deps
  ]), [users.length]);

  // Hard loading states: while true, hide (do not mount) main shell content
  // Do not block UI for fetching users; exclude loadingUsers from hardLoading
  const hardLoading = isFetchingFresh || /* loadingUsers || */ creatingUser || deletingUser || (yesLoading && confirmType === 'update') || (reactivating && confirmType === 'add');

  return (
    <LoggedInParent active="user">
      {!hardLoading && (
        <div className="um-shell fill-app-viewport" aria-busy={hardLoading} aria-hidden={hardLoading}>
          {/* LEFT FORM — disabled for non-admin */}
          <aside className={`um-left ${isOverlayOpen ? "um-blur" : ""}${!isCurrentUserAdmin ? " um-left--disabled" : ""}`}>
            <div className="um-left__hdr um-left__hdr--center">
              {editId ? <Pencil className="um-left__glyph" size={20} aria-label="Editing user" /> : <UserPlus className="um-left__glyph" size={20} aria-label="Add user" />}
              <span className="um-left__title">{editId ? "Edit User" : "Add User"}</span>
            </div>

            <div className="um-field">
              <input className={`um-input ${errs.name ? "is-invalid" : ""}`} placeholder="Name" value={name}
                disabled={!isCurrentUserAdmin}
                aria-invalid={errs.name ? "true" : "false"}
                onChange={(e) => { setName(e.target.value); if (errs.name) setErrs((p) => ({ ...p, name: false })); }} />
            </div>

            <div className="um-field">
              <input
                ref={emailRef}
                className={`um-input ${(errs.emailEmpty || errs.email || errs.emailExists || errs.adminExists) ? "is-invalid" : ""}`}
                placeholder="Email"
                value={email}
                disabled={!isCurrentUserAdmin}
                onChange={(e) => {
                  const next = e.target.value; setEmail(next);
                  if (!orgTouched) {
                    const auto = detectOrgFromEmail(next);
                    if (auto) setOrganization(auto);
                  }
                  if (errs.email || errs.emailExists || errs.adminExists || errs.emailEmpty)
                    setErrs((p) => ({ ...p, email: false, emailExists: false, adminExists: false, emailEmpty: false }));
                }}
                onBlur={() => {
                  const val = email.trim();
                  if (val && !emailRegex.test(val)) setErrs((p) => ({ ...p, email: true }));
                  if (!orgTouched && !organization.trim()) {
                    const auto = detectOrgFromEmail(val); if (auto) setOrganization(auto);
                  }
                }}
                aria-invalid={errs.emailEmpty || errs.email || errs.emailExists || errs.adminExists ? "true" : "false"}
              />
              {errs.email && <small className="um-hint">Please enter a valid email address.</small>}
              {errs.emailExists && <small className="um-hint">User already exists.</small>}
              {errs.adminExists && <small className="um-hint">This email is already registered as an Admin.</small>}
            </div>

            {/* Organization: dropdown like Geography */}
            <div className="um-field um-advselect">
              <button
                type="button"
                ref={orgBtnRef}
                className={`um-advselect__head ${!organization ? "is-placeholder" : ""} ${errs.organization ? "is-invalid" : ""}`}
                aria-invalid={errs.organization ? "true" : "false"}
                disabled={!isCurrentUserAdmin}
                onClick={() => setOrgOpen(v => !v)}
              >
                <span>{organization || "Organization"}</span>
                <ChevronDown size={16} />
              </button>
            </div>

            {/* Geography: BU-look head (button), type-to-filter via keydown */}
            <div className="um-field um-advselect">
              <button
                type="button"
                ref={geoBtnRef}
                className={`um-advselect__head ${(!geography) ? "is-placeholder" : ""} ${errs.geography ? "is-invalid" : ""}`}
                aria-invalid={errs.geography ? "true" : "false"}
                disabled={!isCurrentUserAdmin}
                onClick={() => setGeoOpen(v => !v)}
              >
                <span>{geography?.label || "Geography"}</span>
                <ChevronDown size={16} />
              </button>
            </div>

            <div className="um-field">
              <input className={`um-input ${errs.jobTitle ? "is-invalid" : ""}`} placeholder="Title" value={jobTitle}
                disabled={!isCurrentUserAdmin}
                aria-invalid={errs.jobTitle ? "true" : "false"}
                onChange={(e) => { setJobTitle(e.target.value); if (errs.jobTitle) setErrs((p) => ({ ...p, jobTitle: false })); }} />
            </div>

            {/* Business Function (popup) */}
            <div className="um-field um-advselect">
              <button type="button" ref={buBtnRef}
                className={`um-advselect__head ${!businessUnit ? "is-placeholder" : ""} ${errs.businessUnit ? "is-invalid" : ""}`}
                aria-invalid={errs.businessUnit ? "true" : "false"}
                disabled={!isCurrentUserAdmin}
                onClick={() => setBuOpen((v) => !v)}>
                <span>{businessUnit || "Business Function"}</span>
                <ChevronDown size={16} />
              </button>
            </div>

            {/* Admin User (popup) */}
            <div className="um-field um-advselect">
              <button
                type="button"
                ref={rowBtnRef}
                className={`um-advselect__head`}
                disabled={!isCurrentUserAdmin}
                onClick={() => setRowOpen((v) => !v)}
              >
                <span>Admin User: {isAdmin ? "Yes" : "No"}</span>
                <ChevronDown size={16} />
              </button>
            </div>

            <div className="um-cta-row">
              <button className="um-confirm" type="button" disabled={!isCurrentUserAdmin} onClick={handleConfirmClick}>Confirm</button>
              {editId && <button className="um-cancel" type="button" disabled={!isCurrentUserAdmin} onClick={handleCancel}>Cancel</button>}
            </div>
          </aside>

          <div className="um-divider" aria-hidden="true" />

          {/* RIGHT TABLE */}
          <section className={`um-right ${editId ? "is-dimmed" : ""} ${isOverlayOpen ? "um-blur" : ""}`}>
            <div className="um-toolbar">
              <SegTabs />
              <div className="um-search">
                <Search size={16} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by Keyword" />
              </div>
              {/* Raw view removed */}
            </div>

            <div className="um-table-wrap">
              {/* Suppress remote fetch errors when using localStorage-only */}
              {false && usersError && <div className="um-error" role="alert">{usersError}</div>}
              <UserTable
                columns={columns}
                data={rows}
                sortBy={sort.key}
                sortDir={sort.dir}
                onSort={handleSort}
                noRowsText="No Data Available"
                actions={renderActions}
              />
            </div>
          </section>
        </div>
      )}

      {/* BU popup */}
      {buOpen && buRect && createPortal(
        <div className="popup-layer">
          <button className="popup-backdrop" aria-label="Close" onClick={() => setBuOpen(false)} />
          <div
            className="popup-menu"
            style={{
              top: placePopup(buRect, businessUnitOptions.length).top,
              left: placePopup(buRect, businessUnitOptions.length).left,
              width: placePopup(buRect, businessUnitOptions.length).width,
              maxHeight: placePopup(buRect, businessUnitOptions.length).maxH
            }}>
            {businessUnitOptions.map((opt) => (
              <button
                key={opt}
                className="popup-option"
                aria-selected={businessUnit === opt}
                onClick={() => {
                  setBusinessUnit((prev) => (prev === opt ? "" : opt));
                  setErrs((p) => ({ ...p, businessUnit: false }));
                  setBuOpen(false);
                }}>
                {opt}
              </button>
            ))}
          </div>
        </div>, document.body)}

      {/* Admin User popup (Yes/No as checkbox-style options) */}
      {rowOpen && rowRect && createPortal(
        <div className="popup-layer">
          <button className="popup-backdrop" aria-label="Close" onClick={() => setRowOpen(false)} />
          <div
            className="popup-menu"
            style={{
              top: placePopup(rowRect, rowLevelOptions.length).top,
              left: placePopup(rowRect, rowLevelOptions.length).left,
              width: placePopup(rowRect, rowLevelOptions.length).width,
              maxHeight: placePopup(rowRect, rowLevelOptions.length).maxH
            }}>
            {rowLevelOptions.map((opt) => {
              const selected = (isAdmin && opt === "Yes") || (!isAdmin && opt === "No");
              return (
                <label
                  key={opt}
                  className="popup-option"
                  role="menuitemradio"
                  aria-checked={selected}
                  aria-selected={selected}
                  style={{ cursor: "pointer", display: "flex", alignItems: "center" }}
                >
                  <input
                    type="radio"
                    name="um-admin-radio"
                    checked={selected}
                    onChange={() => {
                      setIsAdmin(opt === "Yes");
                      setRowOpen(false);
                    }}
                    style={{ marginRight: 8, accentColor: selected ? "#bd302b" : undefined }}
                  />
                  <span>{opt}</span>
                </label>
              );
            })}
          </div>
        </div>, document.body)}

      {/* Geography popup (identical styling/behavior to BU, list filtered by typed text) */}
      {geoOpen && geoRect && createPortal(
        <div className="popup-layer">
          <button className="popup-backdrop" aria-label="Close" onClick={() => setGeoOpen(false)} />
          <div
            className="popup-menu"
            style={{
              top: placePopup(geoRect, Math.max(1, geoOptions.length)).top,
              left: placePopup(geoRect, Math.max(1, geoOptions.length)).left,
              width: placePopup(geoRect, Math.max(1, geoOptions.length)).width,
              maxHeight: placePopup(geoRect, Math.max(1, geoOptions.length)).maxH
            }}
          >
            {geoOptions.map(opt => (
              <button
                key={opt.value}
                className="popup-option"
                aria-selected={geography?.value === opt.value}
                onClick={() => {
                  setGeography((prev) => (prev && prev.value === opt.value ? null : opt));
                  setErrs((p) => ({ ...p, geography: false }));
                  setGeoOpen(false);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>,
        document.body
      )}

      {/* Organization popup */}
      {orgOpen && orgRect && createPortal(
        <div className="popup-layer">
          <button className="popup-backdrop" aria-label="Close" onClick={() => setOrgOpen(false)} />
          <div
            className="popup-menu"
            style={{
              top: placePopup(orgRect, Math.max(1, orgOptions.length)).top,
              left: placePopup(orgRect, Math.max(1, orgOptions.length)).left,
              width: placePopup(orgRect, Math.max(1, orgOptions.length)).width,
              maxHeight: placePopup(orgRect, Math.max(1, orgOptions.length)).maxH
            }}
          >
            {orgOptions.map(opt => (
              <button
                key={opt}
                className="popup-option"
                aria-selected={organization === opt}
                onClick={() => {
                  setOrganization(prev => (prev === opt ? "" : opt));
                  setOrgTouched(true);
                  setErrs((p) => ({ ...p, organization: false }));
                  setOrgOpen(false);
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>,
        document.body
      )}

      {!hardLoading && (
        <>
          {/* Confirm modal */}
          <ConfirmModal type={confirmType} name={confirmName} onYes={doModalYes} onNo={closeModal} />

          {/* Warning modal for validation */}
          <WarningModal title={warnTitle} message={warnMsg} severity={warnSeverity} onClose={() => { setWarnMsg(""); setWarnTitle("Missing Required Fields"); setWarnSeverity('validation'); }} />

          {/* Feature Access modal */}
          {faOpen && faUser && (
            <FeatureAccess
              open={faOpen}
              user={faUser}
              groups={FEATURE_GROUPS}
              values={faMap}
              defaultOn={true}
              persistKey={`features:${faUser.id}`}
              onSave={(next) => handleFeatureSave(faUser.id, faUser.email, next)}
              onClose={() => { setFaOpen(false); setFaUser(null); }}
            />
          )}
          {/* Success confirmation popup (auto-close in 10s) */}
          {successOpen && createPortal(
            <div className="um-modal">
              <div className="um-modal__backdrop" onClick={() => setSuccessOpen(false)} />
              <div className="um-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="success-modal-title">
                <div id="success-modal-title" className="um-modal__title" style={{ color: "var(--badge-blue-bg)" }}>Success</div>
                <div className="um-modal__body">{successMessage || "User has been added successfully."}</div>
                <div className="um-modal__actions">
                  <button className="um-btn um-btn--primary" onClick={() => setSuccessOpen(false)}>Close</button>
                </div>
              </div>
            </div>,
            document.body
          )}
        </>
      )}

      {/* Loading overlays: fetch (store), create/delete (store), update (local) */}
      {/* Disabled: fetching users overlay, since we use localStorage and avoid remote fetch */}
      {false && loadingUsers && createPortal(<LoadingOverlay message="Fetching users…" />, document.body)}
      {(isFetchingFresh || creatingUser || deletingUser) && createPortal(<LoadingOverlay message={isFetchingFresh ? 'Loading users…' : (creatingUser ? 'Creating user…' : 'Deleting user…')} />, document.body)}
      {yesLoading && confirmType === 'update' && createPortal(<LoadingOverlay message="Updating user…" />, document.body)}
      {reactivating && confirmType === 'add' && createPortal(<LoadingOverlay message="Creating user…" />, document.body)}
    </LoggedInParent>
  );
}
