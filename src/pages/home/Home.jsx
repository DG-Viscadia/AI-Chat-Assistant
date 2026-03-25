/**
 * Home.jsx — Homepage dashboard container (page-scoped Redux store)
 *
 * Purpose
 * - Render the signed-in landing experience composed of 5 cards:
 *   Welcome, Cycle Summary, Favourites, Recent Activity, and Chart.
 * - Keep the UI responsive by using per-card loaders and optimistic hydration
 *   from localStorage while API calls run in the background.
 *
 * Key Concepts
 * - Page-scoped Redux: The Home page has its own local Redux store to keep
 *   navigation lightweight and reset state when leaving/returning.
 * - Per-card caching: Each card hydrates from localStorage first (ignore TTL),
 *   then refreshes from APIs and writes back to cache with a timestamp.
 * - Isolation: No global blocking overlays. Each card shows its own loader.
 * - Refresh cadence: Data auto-refreshes every REFRESH_INTERVAL_MS (5 minutes),
 *   guarded by a fetch lock to prevent overlap.
 *
 * Data Sources
 * - Auth attributes: Redux store `auth.userAttributes` mirrored into local
 *   state `userAttrs` for rendering and cache scoping.
 * - APIs used (see apiService):
 *   • getRecentActivity(token, email)
 *   • getFavourites(token, email)
 *   • updateFavourites(token, email, favouritesPayload)
 *   • getSubmissionTracking(token, email)
 *   • getUsers(token) — background prefetch for User Management
 *   • getUserAccess(token) — background prefetch for Access Management
 *
 * LocalStorage Caching (global keys; TTL applied only when fetching)
 * - `home_cache:welcome` — last resolved Welcome card data
 * - `home_cache:user_profile` — normalized profile (name/title/org/avatar)
 * - `home_cache:recent` — Recent Activity items [{ id, text, date }]
 * - `home_cache:favourites` — Home strip fav keys ["um","am","fg",...]
 * - `home_cache:cycles` — Cycle Summary array for UI (from submission tracking)
 * - `home_cache:submission_tracking_raw` — raw getSubmissionTracking output
 * - `home_cache:submission_tracking_full` — normalized submission payload
 * - `home_cache:users_list_raw` — normalized users list for UM table
 * - `home_cache:user_access_list_raw` — raw access list for local features/assets
 *
 * Data Flow (high level)
 * 1) Ensure auth attributes (email, etc.). If missing/stale, fetch users and
 *    derive attributes matching the current session. Clear caches for other
 *    accounts on switch.
 * 2) Hydrate each card from cache immediately (ignore TTL to avoid blanks).
 * 3) In idle time or on interval, fetch APIs:
 *    - getRecentActivity → transform → cache → update card
 *    - getFavourites (race 6s) → cache or defaults → update card
 *    - getSubmissionTracking → transformSubmissionToCycles → cache → update card
 * 4) Background: Fetch users + access and cache for other pages; derive
 *    feature/asset access maps locally (no network dependency on Home render).
 *
 * Accessibility & Performance
 * - Per-card `CardLoader` with `aria-busy` and `role="status"` for screen readers.
 * - Use `requestIdleCallback` when available to defer non-critical work.
 * - perfMonitor/apiMonitor/storageMonitor instrument key operations.
 */
// src/pages/Home.jsx
import React, { useEffect, useLayoutEffect } from "react";
import AppCompression from "../../lib/AppCompression";
import useLocalStorageRefresh from "../../hooks/useLocalStorageRefresh";
import { createPortal } from "react-dom";
import LoggedInParent from "../../components/LoggedInParent";
/* Performance Monitoring */


// Local flag to control monitoring logs for Home page only


/* Utilities */
import { formatISODate } from '../../lib/transforms/dateUtils';
import { transformSubmissionToCycles } from '../../lib/transforms/cycleTransforms';

/* Local Redux store (scoped to Home only) */
import { Provider, useDispatch, useSelector } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
// Externalized subcomponents
import Welcome from "./Welcome";
import CycleSummary from "./CycleSummary";
import Favourites from "./Favourites";
import RecentActivity from "./RecentActivity";
import Chart from "./Chart";
// Home page slice moved to a separate module to avoid circular deps
import { homeReducer, setCycleId, setFavKeys } from "./slice";

/** Local, page-scoped store: create per mount so navigating back resets */
// Moved store creation inside the default exported Home() component below

/* Global store + auth utilities (to read/rehydrate user attributes) */
import { store as appStore } from "../../store";
import { fetchUsers } from "../../store/users.store";
import { setUserAttributes, markAttributesRefreshNeeded } from "../../store/authSlice";
import { setCurrentUserAccess } from "../../store/currentUserAccessSlice";
import { currentUser } from "../../api/auth";
import { getAccessToken } from "../../api/auth";
import {
  getRecentActivity,
  getSubmissionTracking,
  getFavourites,
  updateFavourites,
  getUsers, getUserAccess, API_BASE_URL
} from "../../api/apiService";
import { getUserAttributes as fetchAuthAttributes } from "../../api/auth";
import { CACHE_KEYS, fetchAndCacheSubmissionTracking } from "../../services/homeCacheService";
// Access maps (same format as Access Management)
import { ASSET_INDI_MAP } from "../../data/usersSeed";
import { MODEL_IDS } from "../../data/modelIds";
import { FEATURE_KEYS, buildDefaultFeatureMapForUser } from "../../data/featuresConfig";
import profile from "../../assets/profilepictures/Vipul Picture.jpg";
import wave from "../../assets/Flow1.png";

/* Styles */
// Removed global blocking overlay in favor of per-card loaders
// import LoadingOverlay from "../components/LoadingOverlay";
import "../../styles/HomeCombined.css";
import { getCachedData } from "../../services/homeCacheService";
import { useProfilePicture } from "../../hooks/useProfilePicture";
import { REFRESH_CONFIG } from "../../config/refreshConfig";

/**
 * CardLoader — Minimal, reusable placeholder while a card fetches/hydrates.
 * - Accessibility: `aria-busy`, live region via `role="status"`.
 * - Usage: Shown per card until either cache is read or API completes.
 */
function CardLoader({ label = "Loading" }) {
  return (
    <div className="card-loading" aria-busy="true" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

const logApiMetrics = (name, { start, responseVal, transformVal, storageVal, status }) => {
  const tStart = new Date(start).getTime();
  const tResp = responseVal && responseVal !== 'N/A' ? new Date(responseVal).getTime() : Date.now();
  const apiDur = responseVal && responseVal !== 'N/A' ? tResp - tStart : 0;

  // Metrics logging removed
};

/**
 * clearHomeCaches — Remove Home-related caches to prevent cross-account leakage.
 * - If `exceptEmail` is provided, preserve caches whose key encodes that email.
 * - Keys considered: those starting with `home_cache:` (global Home namespace).
 */
function clearHomeCaches(exceptEmail = null) {
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || "";
      // Clean up both legacy home_cache and api_cache
      if (k.startsWith("home_cache:") || k.startsWith("api_cache:")) {
        if (exceptEmail) {
          // Preserve caches for the current email
          if (k.includes(exceptEmail)) continue;
          // Preserve generic keys (no email in key) - assume they belong to current session or will be overwritten
          // Heuristic: if key does NOT contain '@', keep it. If it contains '@' but not our email, delete it.
          if (!k.includes('@')) continue;
        }
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => {
      try { localStorage.removeItem(k); } catch { }
    });
    if (keysToRemove.length) {
    }
  } catch { }
}

// Recent activity is API-driven only; no static fallback
const PROFILE_NAME = "Vipul Vaid";
const PROFILE_TITLE = "Associate Principal, Viscadia";
const HOME_DEMO_CYCLES = [
  // Order required by user: FY25 Plan, CY25 AF1, FY25 Jul LE, FY25 Oct LE, CY25 AF2, FY25 Jan LE
  // Keep `id` as the internal key used by charts; add `uid` (1..n) for sorting/ordering if needed.
  {
    uid: 1,
    id: "FY25_Plan",
    label: "FY25 Plan",
    due: "2025-04-30",
    submitted: 17,
    total: 17,
    rows: [
      { asset: "Enhertu", sub: "9/9" },
      { asset: "Datroway", sub: "4/4" },
      { asset: "I-DXd", sub: "1/1" },
    ],
  },
  {
    uid: 2,
    id: "CY25_AF1",
    label: "CY25 AF1",
    due: "2025-04-30",
    submitted: 17,
    total: 17,
    rows: [
      { asset: "Enhertu", sub: "9/9" },
      { asset: "Datroway", sub: "4/4" },
      { asset: "I-DXd", sub: "1/1" },
    ],
  },
  {
    uid: 3,
    id: "FY25_Jul_LE",
    label: "FY25 Jul LE",
    due: "2025-07-31",
    submitted: 17,
    total: 17,
    rows: [
      { asset: "Enhertu", sub: "9/9" },
      { asset: "Datroway", sub: "4/4" },
      { asset: "I-DXd", sub: "1/1" },
      // { asset: "Asset 1", sub: "1/1" },
      // { asset: "Asset 2", sub: "1/1" },
    ],
  },
  {
    uid: 4,
    id: "FY25_Oct_LE",
    label: "FY25 Oct LE",
    due: "2025-10-31",
    submitted: 9,
    total: 15,
    rows: [
      { asset: "Enhertu", sub: "9/9" },
      { asset: "Datroway", sub: "0/5" },
      { asset: "I-DXd", sub: "0/1" },
    ],
  },
  {
    uid: 5,
    id: "CY25_AF2",
    label: "CY25 AF2",
    due: "2025-10-31",
    submitted: 0,
    total: 15,
    rows: [
      { asset: "Enhertu", sub: "0/9" },
      { asset: "Datroway", sub: "0/5" },
      { asset: "I-DXd", sub: "0/1" },
    ],
  },
  {
    uid: 6,
    id: "FY25_Jan_LE",
    label: "FY25 Jan LE",
    due: "2026-01-31",
    submitted: 0,
    total: 15,
    rows: [
      { asset: "Enhertu", sub: "0/9" },
      { asset: "Datroway", sub: "0/5" },
      { asset: "I-DXd", sub: "0/1" },
    ],
  },
];
/**
 * HomePageBody — Main page logic and rendering of the 5-card grid.
 *
 * Responsibilities
 * - Resolve current user attributes (email/name/etc.) and keep them fresh.
 * - Eagerly hydrate cards from cache, then refresh data in the background.
 * - Manage per-card loading states and selection state (`cycleId`).
 * - Persist normalized data back to localStorage for future visits.
 */
function HomePageBody() {
  const dispatch = useDispatch();
  const cycleId = useSelector((s) => s.home.cycleId);

  const [ready, setReady] = React.useState(false);
  // Read auth state directly from global appStore instead of local homeStore
  const [globalAttrs, setGlobalAttrs] = React.useState(() => appStore.getState()?.auth?.userAttributes || {});
  const [userAttrs, setUserAttrs] = React.useState(globalAttrs);
  // If we have global attributes, we are "resolved" enough to start
  const [attrsLoading, setAttrsLoading] = React.useState(!Object.keys(globalAttrs).length);
  const [userResolved, setUserResolved] = React.useState(!!Object.keys(globalAttrs).length);

  // Subscribe to global auth state changes (since we're in a local Redux Provider)
  React.useEffect(() => {
    const updateGlobalAttrs = () => {
      const attrs = appStore.getState()?.auth?.userAttributes || {};
      setGlobalAttrs(attrs);
      if (Object.keys(attrs).length > 0) {
        setUserAttrs(attrs);
        setAttrsLoading(false);
        setUserResolved(true);
      }
    };

    // Initial update
    updateGlobalAttrs();

    // Subscribe to changes
    const unsubscribe = appStore.subscribe(updateGlobalAttrs);
    return () => unsubscribe();
  }, []);

  // Initialize welcome data directly from global Redux state
  const [welcomeData, _setWelcomeData] = React.useState(() => {
    const attrs = appStore.getState()?.auth?.userAttributes || {};
    const profileUrl = appStore.getState()?.auth?.profilePicUrl || null;
    return {
      avatar: profileUrl || attrs.picture || null,
      name: attrs.name || 'User',
      title: attrs['custom:title'] || attrs.title || '',
      organization: attrs['custom:organization'] || attrs.organization || ''
    };
  });

  // Wrapper to set welcome data
  const setWelcomeData = React.useCallback((newData) => {
    _setWelcomeData(newData);
  }, []);

  const [welcomeHasCache, setWelcomeHasCache] = React.useState(true);
  const [recentActivityData, setRecentActivityData] = React.useState(
    []
  );
  // Start with loaders on; we'll turn them off per-card if cache exists
  // Use lazy initialization to check cache synchronously and prevent flash
  // We use generic keys (matching homeCacheService) so we don't need to wait for email
  const [activityLoading, setActivityLoading] = React.useState(true);

  /* Derived Cycle Data from Submissions Cache */
  const [cyclesApiData, setCyclesApiData] = React.useState([]);

  const [cyclesLoading, setCyclesLoading] = React.useState(true);

  const [favouritesLoading, setFavouritesLoading] = React.useState(true);
  // Default fallback if config missing, though config now drives this
  const REFRESH_INTERVAL_MS = REFRESH_CONFIG.home.intervalMs || 5 * 60 * 1000;
  const CACHE_TTL_MS = 5 * 60 * 1000; // cache validity for homepage cards
  const userAttributes = useSelector((state) => state.auth?.userAttributes);
  const userEmail = userAttributes?.email || "";
  // Map backend page_key slugs -> internal fav keys used by UI
  const PAGE_KEY_SLUG_TO_KEY = React.useMemo(() => ({
    'user-management': 'um',
    'access-management': 'am',
    'cycle-management': 'fg',
    'submission-tracking': 'st',
    'model-management': 'ml',
    'create-new-model': 'cnm',
    'knowledge-hub': 'kh',
    'powerbi-storyboards': 'pbi',
    'report-automation': 'ppt',
  }), []);

  // Fetch profile picture from S3
  const { profilePicUrl } = useProfilePicture();
  // Centralized LocalStorage refresher for Home page
  useLocalStorageRefresh({
    accessToken: undefined,
    email: userEmail,
    ...REFRESH_CONFIG.home
  });

  // Local-only access maps (same format as Access Management)
  const [featureAccessMap, setFeatureAccessMap] = React.useState(null);
  const [assetAccessMap, setAssetAccessMap] = React.useState(null);

  // 1) Mark page as ready after first layout to enable transitions.
  useLayoutEffect(() => {
    const raf = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // 2) Example hook point to log attributes on (re)visit.
  useEffect(() => {
    const attrs = appStore.getState()?.auth?.userAttributes || {};
    try {
    } catch {
    }
  }, [userAttrs?.email, attrsLoading]);

  // 3) Refactored Welcome Card Data Flow
  useEffect(() => {
    // Helper to normalize attributes into Welcome Card format
    const formatWelcomeData = (attrs, picUrl) => {
      const baseAttrs = attrs || {};

      const formatted = {
        avatar: picUrl || baseAttrs.picture || baseAttrs.avatar || null,
        name: (() => {
          const composed = (
            baseAttrs?.name || [baseAttrs?.given_name, baseAttrs?.family_name].filter(Boolean).join(' ')
          );
          return String(composed || '').trim() || 'User';
        })(),
        title: baseAttrs?.['custom:title'] || baseAttrs?.title || '',
        organization: baseAttrs?.['custom:organization'] || baseAttrs?.organization || '',
        email: baseAttrs?.email || '',
      };

      return formatted;
    };

    const runWelcomeFlow = () => {
      const CACHE_KEY = `api_cache:local:welcome`;
      let prioritizedRedux = false;

      // 1. Priority: Hydrate from Global User Attributes (Redux/API)
      // This ensures immediate updates after Edit Profile interactions.
      if (userAttrs && (userAttrs['custom:title'] || userAttrs.title || userAttrs.email)) {
        const newData = formatWelcomeData(userAttrs, profilePicUrl);

        // Only update if we have meaningful data (title/org) OR if we are empty
        if (newData.title || newData.organization) {
          setWelcomeData(newData);
          setWelcomeHasCache(true);
          prioritizedRedux = true;

          // Self-heal/Write-through cache with this fresh data
          try {
            const payload = { timestamp: Date.now(), data: newData };
            const compressed = AppCompression.compress(JSON.stringify(payload));
            localStorage.setItem(CACHE_KEY, compressed);
            localStorage.setItem(`api_cache:local:user_profile`, compressed);
          } catch { }
        }
      }



      sessionStorage.setItem('has_visited_home_session', 'true');
    };

    runWelcomeFlow();
  }, [userAttrs, profilePicUrl, welcomeHasCache]);

  // Subscribe to profile picture changes from global store
  useEffect(() => {
    let lastProfilePicUrl = appStore.getState()?.auth?.profilePicUrl || null;

    const updateProfilePic = () => {
      const currentProfilePicUrl = appStore.getState()?.auth?.profilePicUrl || null;
      // Only update if the URL actually changed
      if (currentProfilePicUrl !== lastProfilePicUrl) {
        lastProfilePicUrl = currentProfilePicUrl;
        setWelcomeData(prev => ({
          ...prev,
          avatar: currentProfilePicUrl || prev.avatar
        }));
      }
    };

    const unsubscribe = appStore.subscribe(updateProfilePic);
    return () => unsubscribe();
  }, []);


  // 4) Track API fetch intervals per email; lock prevents overlapping fetches.
  const intervalRef = React.useRef(null);
  const lastFetchRef = React.useRef({});
  const fetchLockRef = React.useRef(false);
  // removed single-run cache gate; we will read cache on every visit

  // 5) Immediate hydration cache cleanup removed to support Login-cache-first strategy.


  // 6) Optional cache snapshot diagnostics when attributes are ready.
  useEffect(() => {
    // Diagnostics block removed for cleanup
  }, [attrsLoading, userAttrs?.email]);

  // 7) Derive feature and asset access maps purely from localStorage.
  useEffect(() => {
    // Wait for a stable identity
    const uid = userAttrs?.sub || appStore.getState()?.auth?.userAttributes?.sub || null;
    const email = userAttrs?.email || appStore.getState()?.auth?.userAttributes?.email || null;
    if (!uid || !email) return;

    // Do not persist feature/assets maps to localStorage; keep in-memory only
    const buildEmptyAssetPairs = () => {
      const m = {};
      try {
        Object.keys(ASSET_INDI_MAP).forEach(asset => {
          ASSET_INDI_MAP[asset].forEach(ind => { m[`${asset}|${ind}`] = false; });
        });
      } catch { }
      return m;
    };

    // 1) Start with empty maps (in-memory only)
    let feat = null;
    let assets = null;
    let item = null; // hoisted so dispatch block below can access it

    // 2) If missing, derive from cached user_access_list_raw (localStorage-only)
    if (!feat || !assets) {
      let cachedAccess = null;
      try {
        // Read from apiService cache (canonical key is user_access_list_raw)
        const raw = localStorage.getItem('api_cache:user_access_list_raw');
        if (raw) {
          let parsed;
          try {
            const decompressed = AppCompression.decompress(raw);
            if (decompressed) {
              parsed = JSON.parse(decompressed);
            }
          } catch { }
          if (!parsed) {
            parsed = JSON.parse(raw);
          }
          cachedAccess = parsed?.data || null;
        }
      } catch { /* ignore */ }
      if (cachedAccess) {
        const items = Array.isArray(cachedAccess?.items)
          ? cachedAccess.items
          : (Array.isArray(cachedAccess?.data) ? cachedAccess.data : (Array.isArray(cachedAccess) ? cachedAccess : []));
        if (Array.isArray(items)) {
          const given = (userAttrs?.given_name || '').trim();
          const family = (userAttrs?.family_name || '').trim();
          const fullLower = `${given} ${family}`.trim().toLowerCase();
          item = items.find(it => {
            const itEmail = (it?.email || '').toString().toLowerCase();
            if (itEmail && email && itEmail === String(email).toLowerCase()) return true;
            const itFull = `${(it?.first_name || '').trim()} ${(it?.last_name || '').trim()}`.trim().toLowerCase();
            return !!fullLower && itFull === fullLower;
          }) || null;
        }
      }

      // Build feature map
      if (!feat) {
        // Default from BU/Access, then overlay any granted flags from cached item
        const accessLevel = (() => {
          const v = userAttrs?.['custom:access_level'] || userAttrs?.access || '';
          return /admin/i.test(String(v)) ? 'Admin User' : String(v || 'Other');
        })();
        const bu = userAttrs?.['custom:business_unit'] || userAttrs?.business_unit || userAttrs?.bu || '';
        const base = buildDefaultFeatureMapForUser(accessLevel, bu);
        const next = { ...base };
        if (item && Array.isArray(item.features)) {
          item.features.forEach(f => {
            const idx = parseInt(f?.feature_key, 10) - 1;
            if (idx >= 0 && idx < FEATURE_KEYS.length) {
              const key = FEATURE_KEYS[idx];
              const g = (typeof f?.granted === 'string') ? f.granted.toLowerCase() : f?.granted;
              next[key] = g === true || g === 'yes';
            }
          });
        }
        feat = next;
      }

      // Build asset pairs map
      if (!assets) {
        const basePairs = buildEmptyAssetPairs();
        if (item && Array.isArray(item.models)) {
          // Reverse map MODEL_IDS id -> key
          const ID_TO_KEY = (() => {
            try { return Object.fromEntries(Object.entries(MODEL_IDS).map(([k, v]) => [String(v), String(k)])); } catch { return {}; }
          })();
          item.models.forEach(m => {
            const id = String(m?.model_id || m?.id || '').trim();
            const grantedVal = (typeof m?.granted === 'string') ? m.granted.toLowerCase() : m?.granted;
            let key = ID_TO_KEY[id];
            if (!key) {
              const asset = String(m?.asset || '').trim();
              const sub = String(m?.sub_indication || m?.indication || '').trim();
              if (asset && sub) key = `${asset}|${sub}`;
            }
            if (key && Object.prototype.hasOwnProperty.call(basePairs, key)) {
              basePairs[key] = grantedVal === true || grantedVal === 'yes';
            }
          });
        }
        assets = basePairs;
      }
    }

    // Finalize state for potential Home usage
    if (feat && typeof feat === 'object') setFeatureAccessMap(feat);
    if (assets && typeof assets === 'object') setAssetAccessMap(assets);

    // --- Dispatch current user's features to global store for Header gating ---
    if (item && Array.isArray(item.features)) {
      const accessLevel = userAttrs?.['custom:access_level'] || userAttrs?.access || '';
      const isAdmin = /admin/i.test(String(accessLevel));
      const featuresByKey = {};
      item.features.forEach(f => {
        const fk = String(f?.feature_key || '').trim();
        const g = (typeof f?.granted === 'string') ? f.granted.toLowerCase() : f?.granted;
        if (fk) featuresByKey[fk] = g === true || g === 'yes';
      });
      appStore.dispatch(setCurrentUserAccess({ isAdmin, featuresByKey }));
    } else {
      // No cached item found — check if admin and grant all
      const accessLevel = userAttrs?.['custom:access_level'] || userAttrs?.access || '';
      const isAdmin = /admin/i.test(String(accessLevel));
      if (isAdmin) {
        appStore.dispatch(setCurrentUserAccess({ isAdmin: true, featuresByKey: {} }));
      }
    }

    try {
    } catch { }
  }, [userAttrs?.sub, userAttrs?.email, userAttrs?.given_name, userAttrs?.family_name]);

  // 4) Cycle Card Data Flow - Same pattern as Welcome
  useEffect(() => {
    const email = userAttrs?.email;
    if (attrsLoading || !email) return;

    const runCycleFlow = async () => {
      const CACHE_KEY = 'api_cache:submission_tracking_raw';
      const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
      const hasVisited = sessionStorage.getItem('has_visited_home_session');

      const getLocalCache = () => {
        try {
          // Try to read transformed cache first (most efficient)
          const transformedRaw = localStorage.getItem('api_cache:cycles');
          if (transformedRaw) {
            let transformedParsed;
            try {
              const decompressed = AppCompression.decompress(transformedRaw);
              if (decompressed) {
                transformedParsed = JSON.parse(decompressed);
              }
            } catch { }
            if (!transformedParsed) {
              transformedParsed = JSON.parse(transformedRaw);
            }
            if (transformedParsed?.data && Array.isArray(transformedParsed.data)) {
              return { timestamp: transformedParsed.timestamp, data: transformedParsed.data, isTransformed: true };
            }
          }

          // Fallback: read raw cache and mark for transformation
          const raw = localStorage.getItem('api_cache:submission_tracking_raw');
          if (!raw) return null;
          let parsed;
          try {
            const decompressed = AppCompression.decompress(raw);
            if (decompressed) {
              parsed = JSON.parse(decompressed);
            }
          } catch { }
          if (!parsed) {
            parsed = JSON.parse(raw);
          }
          return { timestamp: parsed.timestamp, data: parsed.data, isTransformed: false };
        } catch (err) {
          return null;
        }

      };

      const fetchAndCache = async () => {
        const metrics = { start: new Date().toISOString(), status: 'Pending', responseVal: 'N/A', transformVal: 0, storageVal: 'N/A' };
        try {
          const token = await getAccessToken();
          if (!token) {
            metrics.status = 'Skipped (No Token)';
            return;
          }

          const payload = await fetchAndCacheSubmissionTracking(token, email);
          metrics.responseVal = new Date().toISOString();
          metrics.status = '200 OK';

          const t2 = performance.now();
          const meta = Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : [];
          const cycleMeta = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];
          const cycles = transformSubmissionToCycles({ submission_metadata: meta }, cycleMeta);
          const t3 = performance.now();
          metrics.transformVal = Math.round(t3 - t2);
          setCyclesApiData(Array.isArray(cycles) ? cycles : []);

          metrics.storageVal = new Date().toISOString();

          if (!cycleId && cycles.length > 0) {
            const nextId = cycles.reduce((max, c) => {
              const parse = (d) => (d ? new Date(d).getTime() : 0) || 0;
              return parse(c.startDate) > parse(max.startDate) ? c : max;
            }, cycles[0]).id;
            if (nextId && nextId !== cycleId) dispatch(setCycleId(nextId));
          }

          setCyclesLoading(false);
        } catch (err) {
          metrics.status = `Failed: ${err.message}`;
          setCyclesApiData([]);
          setCyclesLoading(false);
        } finally {
          logApiMetrics('Cycle Card API', metrics);
        }
      };

      const cached = getLocalCache();
      const now = Date.now();
      const isCacheValid = cached && (now - (cached.timestamp || 0) < CACHE_TTL);

      if (!hasVisited) {
        // Login / First Load
        sessionStorage.setItem('has_visited_home_session', 'true');

        if (cached && cached.data) {
          // Use local data
          try {
            let cycles;
            if (cached.isTransformed) {
              // Already transformed, use directly
              cycles = cached.data;
            } else {
              // Need to transform raw data
              const payload = (cached.data && typeof cached.data === 'object' && 'value' in cached.data) ? (cached.data.value || {}) : (cached.data || {});
              const meta = Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : [];
              const cycleMeta = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];
              cycles = transformSubmissionToCycles({ submission_metadata: meta }, cycleMeta);
            }

            setCyclesApiData(cycles);

            if (!cycleId && cycles.length > 0) {
              const nextId = cycles.reduce((max, c) => {
                const parse = (d) => (d ? new Date(d).getTime() : 0) || 0;
                return parse(c.startDate) > parse(max.startDate) ? c : max;
              }, cycles[0]).id;
              if (nextId && nextId !== cycleId) dispatch(setCycleId(nextId));
            }

            setCyclesLoading(false);
          } catch (err) {
            await fetchAndCache();
          }
        } else {
          await fetchAndCache();
        }
      } else {
        // Navigating Back
        if (isCacheValid && cached.data) {
          // Use cached data
          try {
            let cycles;
            if (cached.isTransformed) {
              // Already transformed, use directly
              cycles = cached.data;
            } else {
              // Need to transform raw data
              const payload = (cached.data && typeof cached.data === 'object' && 'value' in cached.data) ? (cached.data.value || {}) : (cached.data || {});
              const meta = Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : [];
              const cycleMeta = Array.isArray(payload?.cycle_metadata) ? payload.cycle_metadata : [];
              cycles = transformSubmissionToCycles({ submission_metadata: meta }, cycleMeta);
            }

            setCyclesApiData(cycles);

            if (!cycleId && cycles.length > 0) {
              const nextId = cycles.reduce((max, c) => {
                const parse = (d) => (d ? new Date(d).getTime() : 0) || 0;
                return parse(c.startDate) > parse(max.startDate) ? c : max;
              }, cycles[0]).id;
              if (nextId && nextId !== cycleId) dispatch(setCycleId(nextId));
            }

            setCyclesLoading(false);
          } catch {
            await fetchAndCache();
          }
        } else {
          await fetchAndCache();
        }
      }
    };

    runCycleFlow();
  }, [attrsLoading, userAttrs?.email, cycleId, dispatch]);

  // 5) Recent Activity Data Flow - Same pattern as Welcome and Cycle
  useEffect(() => {
    const email = userAttrs?.email;
    if (attrsLoading || !email) return;

    const runRecentActivityFlow = async () => {
      const CACHE_KEY = `api_cache:recentActivity:${email}`;
      const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
      const hasVisited = sessionStorage.getItem('has_visited_home_session');

      const getLocalCache = () => {
        try {
          const raw = localStorage.getItem(CACHE_KEY);
          if (!raw) return null;
          let parsed;
          try {
            const decompressed = AppCompression.decompress(raw);
            if (decompressed) {
              parsed = JSON.parse(decompressed);
            }
          } catch { }
          if (!parsed) {
            parsed = JSON.parse(raw);
          }
          return parsed; // { timestamp, data }
        } catch { return null; }
      };

      const fetchAndCache = async () => {
        const metrics = { start: new Date().toISOString(), status: 'Pending', responseVal: 'N/A', transformVal: 0, storageVal: 'N/A' };
        try {
          const token = await getAccessToken();
          if (!token) {
            metrics.status = 'Skipped (No Token)';
            return;
          }

          const transformedData = await getRecentActivity(token, email);
          metrics.responseVal = new Date().toISOString();
          metrics.status = '200 OK';

          // API service does transform, so tracking distinct transform time locally is 0 or part of API time
          // We can assume getRecentActivity result is ready to use

          // mimic storage write for consistency in logs, or actually re-save if our flow demands it
          try {
            const compressed = AppCompression.compress(JSON.stringify({ timestamp: Date.now(), data: transformedData }));
            localStorage.setItem(CACHE_KEY, compressed);
          } catch { }
          metrics.storageVal = new Date().toISOString();

          setRecentActivityData(Array.isArray(transformedData) ? transformedData : []);
          setActivityLoading(false);
        } catch (err) {
          console.warn('[RecentActivity] Fetch error:', err);
          metrics.status = `Failed: ${err.message}`;
          setRecentActivityData([]);
          setActivityLoading(false);
        } finally {
          logApiMetrics('Recent Activity API', metrics);
        }
      };

      const cached = getLocalCache();
      const now = Date.now();
      const isCacheValid = cached && (now - (cached.timestamp || 0) < CACHE_TTL);

      if (!hasVisited) {
        // Scenario 1: Login / First Load ("while logging in")
        // "If in my local i do have the data then i will use the local... else call api"
        sessionStorage.setItem('has_visited_home_session', 'true');

        if (cached && cached.data) {
          // Use local (ignore freshness on login as per instruction "if i do have the data...")
          setRecentActivityData(cached.data);
          setActivityLoading(false);
        } else {
          // Call API
          await fetchAndCache();
        }
      } else {
        // Scenario 2: Navigating Back 
        // "If local < 5 mins -> show local... else call api"
        if (isCacheValid && cached.data) {
          setRecentActivityData(cached.data);
          setActivityLoading(false);
        } else {
          // Call API
          await fetchAndCache();
        }
      }
    };

    runRecentActivityFlow();
  }, [attrsLoading, userAttrs?.email]);

  // 6) Favourites Data Flow - Refactored to match Cycle pattern
  useEffect(() => {
    const email = userAttrs?.email;
    if (attrsLoading || !email) return;

    const runFavouritesFlow = async () => {
      const TRANSFORMED_CACHE_KEY = `api_cache:favourites_transformed:${email}`;
      const RAW_CACHE_KEY = `api_cache:favourites:${email}`;
      const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
      const hasVisited = sessionStorage.getItem('has_visited_home_session');

      const getLocalCache = () => {
        try {
          // 1. Try transformed cache first
          const tfRaw = localStorage.getItem(TRANSFORMED_CACHE_KEY);
          if (tfRaw) {
            let tf;
            try {
              const decompressed = AppCompression.decompress(tfRaw);
              if (decompressed) {
                tf = JSON.parse(decompressed);
              }
            } catch { }
            if (!tf) {
              tf = JSON.parse(tfRaw);
            }
            if (tf && Array.isArray(tf.data)) {
              return { timestamp: tf.timestamp, data: tf.data, isTransformed: true };
            }
          }

          // 2. Fallback to raw cache
          const raw = localStorage.getItem(RAW_CACHE_KEY);
          if (raw) {
            let parsed;
            try {
              const decompressed = AppCompression.decompress(raw);
              if (decompressed) {
                parsed = JSON.parse(decompressed);
              }
            } catch { }
            if (!parsed) {
              parsed = JSON.parse(raw);
            }
            return { timestamp: parsed.timestamp, data: parsed.data, isTransformed: false };
          }
        } catch { return null; }
        return null;
      };

      const transformAndSave = (rawItems) => {
        const items = Array.isArray(rawItems) ? rawItems : [];
        const sorted = items.slice().sort((a, b) => (Number(a?.sort_order || 0) - Number(b?.sort_order || 0)));
        const keys = [];
        for (const item of sorted) {
          const slug = (item?.page_key || item?.key || item?.page || '').toString();
          const internalKey = PAGE_KEY_SLUG_TO_KEY[slug];
          if (internalKey && !keys.includes(internalKey)) {
            keys.push(internalKey);
          }
          if (keys.length === 3) break;
        }

        // Save transformed
        try {
          const compressed = AppCompression.compress(JSON.stringify({
            timestamp: Date.now(),
            data: keys
          }));
          localStorage.setItem(TRANSFORMED_CACHE_KEY, compressed);
        } catch { }

        return keys;
      };

      const fetchAndCache = async () => {
        const metrics = { start: new Date().toISOString(), status: 'Pending', responseVal: 'N/A', transformVal: 0, storageVal: 'N/A' };
        try {
          const token = await getAccessToken();
          if (!token) {
            metrics.status = 'Skipped (No Token)';
            return;
          }

          const favVal = await getFavourites(token, email);
          metrics.responseVal = new Date().toISOString();
          metrics.status = '200 OK';

          // API returns value: [...] or directly [...]
          const rawItems = Array.isArray(favVal?.value) ? favVal.value : Array.isArray(favVal) ? favVal : [];

          // Allow homeCacheService or similar to handle RAW cache, or do it manually here if needed.
          // But to be safe, we save raw here too to keep parity
          try {
            const compressed = AppCompression.compress(JSON.stringify({
              timestamp: Date.now(),
              data: rawItems
            }));
            localStorage.setItem(RAW_CACHE_KEY, compressed);
          } catch { }

          const t2 = performance.now();
          const keys = transformAndSave(rawItems);
          const t3 = performance.now();
          metrics.transformVal = Math.round(t3 - t2);
          metrics.storageVal = new Date().toISOString();

          dispatch(setFavKeys(keys.length > 0 ? keys : ['um', 'am', 'fg']));
          setFavouritesLoading(false);
        } catch (err) {
          console.warn('⭐ [Favourites] Fetch error:', err);
          metrics.status = `Failed: ${err.message}`;
          dispatch(setFavKeys(['um', 'am', 'fg']));
          setFavouritesLoading(false);
        } finally {
          logApiMetrics('Favourites API', metrics);
        }
      };

      const cached = getLocalCache();
      const now = Date.now();
      const isCacheValid = cached && (now - (cached.timestamp || 0) < CACHE_TTL);

      if (!hasVisited) {
        // Login / First Load
        sessionStorage.setItem('has_visited_home_session', 'true');
        if (cached && cached.data) {
          let keys = [];
          if (cached.isTransformed) {
            keys = cached.data;
          } else {
            // On-the-fly transform of raw logic
            const rawItems = Array.isArray(cached.data) ? cached.data :
              (Array.isArray(cached.data?.value) ? cached.data.value : []);
            keys = transformAndSave(rawItems);
          }
          dispatch(setFavKeys(keys.length > 0 ? keys : ['um', 'am', 'fg']));
          setFavouritesLoading(false);
        } else {
          await fetchAndCache();
        }
      } else {
        // Navigation
        if (isCacheValid && cached.data) {
          let keys = [];
          if (cached.isTransformed) keys = cached.data;
          else {
            const rawItems = Array.isArray(cached.data) ? cached.data :
              (Array.isArray(cached.data?.value) ? cached.data.value : []);
            keys = transformAndSave(rawItems);
          }
          dispatch(setFavKeys(keys.length > 0 ? keys : ['um', 'am', 'fg']));
          setFavouritesLoading(false);
        } else {
          await fetchAndCache();
        }
      }
    };

    runFavouritesFlow();
  }, [attrsLoading, userAttrs?.email, dispatch, PAGE_KEY_SLUG_TO_KEY]);

  // 7) Background refresh for Favourites
  useEffect(() => {
    const email = userAttrs?.email;
    if (attrsLoading || !email) return;

    const readCacheIgnoreTTL = (key) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        let parsed;
        try {
          const decompressed = AppCompression.decompress(raw);
          if (decompressed) {
            parsed = JSON.parse(decompressed);
          }
        } catch { }
        if (!parsed) {
          parsed = JSON.parse(raw);
        }
        if (!parsed || typeof parsed !== 'object') return null;
        return parsed.data ?? null;
      } catch { return null; }
    };

    /**
     * fetchHomeData — Refresh Recent Activity and Favourites in the background.
     * - Cycle card now has its own flow (runCycleFlow).
     * - Guards with `fetchLockRef` to avoid overlapping fetches.
     */
    const fetchHomeData = async (isInitial = false) => {
      if (fetchLockRef.current) {
        return;
      }
      fetchLockRef.current = true;

      try {
        const token = await getAccessToken();
        if (!token) {
          setRecentActivityData([]);
          return;
        }

        const encodedEmail = encodeURIComponent(email);      // Fire each API independently and render card upon completion
        // Recent Activity — handled by apiService (fetched, transformed, cached)
        try {
          // apiService.getRecentActivity now returns the transformed list [{id, text, date}]
          const tStart = new Date().toISOString();
          const transformedData = await getRecentActivity(token, email);
          const tResp = new Date().toISOString();
          const tStorage = new Date().toISOString();

          logApiMetrics('Recent Activity (Background)', { start: tStart, status: '200 OK', responseVal: tResp, transformVal: 0, storageVal: tStorage });

          setRecentActivityData(transformedData || []);
          setActivityLoading(false);
        } catch (err) {
          const tEnd = new Date().toISOString();
          logApiMetrics('Recent Activity (Background)', { start: new Date().toISOString(), status: `Failed: ${err.message}`, responseVal: tEnd, transformVal: 0, storageVal: 'N/A' });
          setRecentActivityData([]);
          setActivityLoading(false);
        }

        // Favourites logic moved to independent flow (runFavouritesFlow)
        /* 
         * Favourites — removed from here to separate concern and match Cycle/Welcome pattern
         */


        lastFetchRef.current[email] = Date.now();
      } catch (error) {
        setRecentActivityData([]);
      } finally {
        const readCacheIgnoreTTL = (key) => {
          try {
            const raw = localStorage.getItem(key);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return null;
            return parsed.data ?? null;
          } catch { return null; }
        };

        const postRecent = readCacheIgnoreTTL(`api_cache:${CACHE_KEYS.RECENT_ACTIVITY}`);
        if (postRecent) setActivityLoading(false);
        // Favourites loading handled by independent flow now

        fetchLockRef.current = false;
      }
    };

    // Only fetch if cache is stale (> 5 minutes old) or initial mount
    const now = Date.now();
    const lastFetch = lastFetchRef.current[email] || 0;
    const hasRecentCache = !!readCacheIgnoreTTL(`api_cache:${CACHE_KEYS.RECENT_ACTIVITY}`);
    const hasFavCache = true; // Favourites now handled independently, don't trigger this fetch
    const shouldFetchNow = (now - lastFetch > REFRESH_INTERVAL_MS) || !hasRecentCache || !hasFavCache; if (shouldFetchNow) {
      // Defer non-essential API fetch to idle time so navigation feels snappier
      const runFetch = () => fetchHomeData(true);
      if (typeof window.requestIdleCallback === 'function') {
        requestIdleCallback(runFetch, { timeout: 1200 });
      } else {
        setTimeout(runFetch, 0);
      }
    }

    // Set up auto-refresh every 5 minutes, independent of tab visibility
    // Clear any existing interval first
    if (!intervalRef.current) {
      intervalRef.current = setInterval(() => {
        // Refresh only if we still have the same user email
        if (appStore.getState()?.auth?.userAttributes?.email === email) {
          if (!fetchLockRef.current) fetchHomeData(false);
        }
      }, REFRESH_INTERVAL_MS);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      // keep cache; do not reset anything here
    };
  }, [attrsLoading, userAttrs?.email, dispatch, PAGE_KEY_SLUG_TO_KEY, CACHE_TTL_MS, REFRESH_INTERVAL_MS]);

  // 9) Background prefetch for User Management and Access Management lists.
  useEffect(() => {
    const email = userAttrs?.email || appStore.getState()?.auth?.userAttributes?.email || null;
    if (!email || attrsLoading) return;

    const run = async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;

        // apiService functions now handle caching and transformation internally
        await Promise.allSettled([
          getUsers(token),
          getUserAccess(token),
        ]);
      } catch (e) {
        // Silent catch
      }
    };

    // Defer to idle to keep UI snappy
    if (typeof window.requestIdleCallback === 'function') {
      requestIdleCallback(run, { timeout: 1500 });
    } else {
      setTimeout(run, 0);
    }
  }, [attrsLoading, userAttrs?.email]);



  // Note: Favourites is handled together with Recent Activity in fetchHomeData.

  // 10) Ensure/refresh user attributes, respond to store updates, and clear caches on logout/switch.
  useEffect(() => {
    // Users API base URL is now configured globally via VITE_API_BASE_URL in apiService.
    const getAttrs = () => appStore.getState()?.auth?.userAttributes || null;
    const prevRef = { current: undefined };
    const prevEmailRef = { current: undefined };
    const print = (attrs) => {
      try {
      } catch {
      }
    };

    // Debounce ensureAttributes calls to avoid multiple overlapping refreshes
    const ensureAttributes = async () => {
      if (ensureAttributes.busy) return;
      ensureAttributes.busy = true;
      setAttrsLoading(true);
      const authState = appStore.getState()?.auth || {};
      const current = authState.userAttributes || {};
      const now = Date.now();
      const last = authState.lastAttributesFetch || 0;
      // Extend TTL to reduce frequent refreshes on navigation
      const ttl = authState.attributesStaleAfterMs || (15 * 60 * 1000);
      const isStale = now - last > ttl;
      const needsRefresh = authState.needsAttributesRefresh === true;
      const hasValidAttributes = current && Object.keys(current).length > 0 && current.email;

      // If we have valid attributes and not explicitly marked for refresh or stale, skip fetch
      const shouldFetch = needsRefresh || (isStale && !hasValidAttributes) || !hasValidAttributes;

      // Early Hydration from store if available
      if (hasValidAttributes && !needsRefresh) {
        if (prevRef.current !== current) {
          print(current);
          prevRef.current = current;
          setUserAttrs(current);
          setUserResolved(true); // Resolve immediately
        }
        // If we have data, we can stop loading now, unless we are strictly stale
        if (!isStale) {
          setAttrsLoading(false);
          ensureAttributes.busy = false;
          return;
        }
      }
      // Do not eagerly set from store, as it may belong to a previous user
      // Wait for verification/refresh below to avoid stale render flicker
      try {
        if (shouldFetch) {
          // Always derive attributes from API using current session's email to avoid hard refresh dependency
          const token = await getAccessToken();
          if (token) {
            const fetchResult = await appStore.dispatch(fetchUsers(token));
            const userList = fetchResult?.raw || [];
            // Try to get email from Amplify session tokens for reliable match
            let sessionEmail = null;
            try {
              const sess = await import("../../api/auth").then(m => m).then(m => m.currentUser());
              {/**
                       * Welcome — derived from user attributes; cached under `home_cache:welcome`.
                       * Falls back to initials if avatar is unavailable or S3 returns 403.
                       */}
              sessionEmail = sess?.attributes?.email || null;
            } catch { }
            // Fallback: attempt to read from idToken payload
            if (!sessionEmail) {
              try {
                const { fetchAuthSession } = await import("aws-amplify/auth");
                const s = await fetchAuthSession();
                sessionEmail = s?.tokens?.idToken?.payload?.email || null;
              } catch { }
            }
            let foundUser = null;
            if (sessionEmail) {
              const target = String(sessionEmail).toLowerCase();
              {/**
                       * Cycle Summary — based on transformed submission tracking cycles.
                       * Hydrates from `home_cache:cycles`; updates selection via `cycleId`.
                       */}
              foundUser = userList.find((u) => {
                const attrs = Array.isArray(u.Attributes) ? u.Attributes : [];
                const em = attrs.find(a => a.Name === 'email')?.Value;
                return em && String(em).toLowerCase() === target;
              });
            }
            // Final fallback: match by Username if email not available
            if (!foundUser) {
              try {
                const sess = await import("../../api/auth").then(m => m).then(m => m.currentUser());
                const uname = sess?.username;
                foundUser = userList.find((u) => u.Username === uname);
              } catch { }
              {/**
                       * Favourites — user-defined quick links. API updates persisted via
                       * updateFavourites(token, email, payload). Cached under `home_cache:favourites`.
                       * On timeout/error with no cache, defaults to ['um','am','fg'].
                       */}
            }
            if (foundUser && foundUser.Attributes) {
              const attributes = {};
              foundUser.Attributes.forEach((a) => {
                if (a.Name) attributes[a.Name] = a.Value;
              });
              appStore.dispatch(setUserAttributes(attributes));
              setUserAttrs(attributes);
              // On login (fresh attributes), clear caches for other accounts
              const emailNow = attributes?.email || null;
              if (emailNow) clearHomeCaches(emailNow);
              // Mark user as resolved for this session
              if (emailNow) setUserResolved(true);
            }
          }
        } else {
          // No fetch needed; mark refresh flag consumed if it existed
          if (needsRefresh) appStore.dispatch(markAttributesRefreshNeeded());
          // If we already have attributes that match the current session, use them
          try {
            const sess = await import("../../api/auth").then(m => m).then(m => m.currentUser());
            const sessionEmail = sess?.attributes?.email || null;
            const currentAttrs = appStore.getState()?.auth?.userAttributes || {};
            if (sessionEmail && currentAttrs?.email && String(currentAttrs.email).toLowerCase() === String(sessionEmail).toLowerCase()) {
              setUserAttrs(currentAttrs);
              setUserResolved(true);
            }
          } catch { }
        }
      } catch (e) {
      } finally {
        setAttrsLoading(false);
        ensureAttributes.busy = false;
      }
      {/**
                       * Recent Activity — list of latest events for the user.
                       * Cached under `home_cache:recent`; empty array on auth/token failure.
                       */}
    };

    // Initial attempt after first paint/idle to avoid blocking render
    const runEnsure = () => ensureAttributes();
    // Trigger immediately to populate Redux before other Home data loads
    runEnsure();

    // Visibility/focus based refresh (stale-only) for cross-user edits
    {/**
                       * Chart — visual summary based on current `cycleId` and cycle rows.
                       * Shows completed assets only; uses `cyclesApiData` for labels and flags.
                       */}
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        const auth = appStore.getState()?.auth || {};
        const now = Date.now();
        const last = auth.lastAttributesFetch || 0;
        const ttl = auth.attributesStaleAfterMs || (5 * 60 * 1000);
        const isStale = now - last > ttl;
        if (isStale || auth.needsAttributesRefresh) ensureAttributes();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // Subscribe for attribute or refresh flag changes
    const unsubscribe = appStore.subscribe(() => {
      const auth = appStore.getState()?.auth || {};
      const next = auth.userAttributes || {};
      if (prevRef.current !== next) {
        print(next);
        prevRef.current = next;
        setUserAttrs(next || {});
        if (next && Object.keys(next || {}).length > 0) setAttrsLoading(false);
        // Detect account switch: if email changed, purge caches for other accounts
        const nextEmail = next?.email || null;
        const prevEmail = prevEmailRef.current || null;
        if (nextEmail && prevEmail && String(nextEmail).toLowerCase() !== String(prevEmail).toLowerCase()) {
          clearHomeCaches(nextEmail);
        }
        prevEmailRef.current = nextEmail || null;
        if (nextEmail) setUserResolved(true);
      }
      // If another part of the app flagged refresh, perform it (debounced by loading flag)
      if (auth.needsAttributesRefresh && !auth.loadingAttributes) {
        ensureAttributes();
      }
      // If logged out (no attributes/email), clear all home caches
      if (!auth.userAttributes || !auth.userAttributes.email) {
        clearHomeCaches(null);
        prevEmailRef.current = null;
        setUserResolved(false);
      }
    });
    return () => unsubscribe && unsubscribe();
  }, []);

  return (
    <LoggedInParent active="home">
      <main className="home-page">
        <div className="home-shell">
          <div className={`home-grid ${ready ? "is-ready" : ""}`}>
            <section className="home-col home-col--welcome">
              {(attrsLoading && !welcomeHasCache) ? (
                <CardLoader label="Loading welcome" />
              ) : (
                <Welcome
                  avatar={welcomeData.avatar}
                  name={welcomeData.name}
                  title={welcomeData.title}
                  organization={welcomeData.organization}
                />
              )}
            </section>

            <section className="home-col home-col--cycle">
              {cyclesLoading ? (
                <CardLoader label="Loading cycle summary" />
              ) : (
                <CycleSummary
                  cycles={cyclesApiData}
                  value={cycleId}
                  onChange={(id) => dispatch(setCycleId(id))}
                  pageSize={3}
                />
              )}
            </section>

            <section className="home-col home-col--favstrip">
              {favouritesLoading ? (
                <CardLoader label="Loading favourites" />
              ) : (
                <Favourites onUpdateFavourites={async (favouritesPayload) => {
                  try {
                    const token = await getAccessToken();
                    const rawEmail = (appStore.getState()?.auth?.userAttributes?.email || "").trim();
                    if (token && rawEmail) {
                      // 1. Update server
                      await updateFavourites(token, rawEmail, favouritesPayload);

                      // 2. Fetch updated raw data
                      const updatedFavs = await getFavourites(token, rawEmail);
                      const items = Array.isArray(updatedFavs?.value) ? updatedFavs.value : Array.isArray(updatedFavs) ? updatedFavs : [];

                      // 3. Transform locally
                      const sorted = items.slice().sort((a, b) => (Number(a?.sort_order || 0) - Number(b?.sort_order || 0)));
                      const favKeys = [];
                      for (const item of sorted) {
                        const slug = (item?.page_key || item?.key || item?.page || '').toString();
                        const internalKey = PAGE_KEY_SLUG_TO_KEY[slug];
                        if (internalKey && !favKeys.includes(internalKey)) {
                          favKeys.push(internalKey);
                        }
                        if (favKeys.length === 3) break;
                      }

                      // 4. Update Redux (Instant UI update)
                      if (favKeys.length > 0) {
                        dispatch(setFavKeys(favKeys));
                      }

                      // 5. Update BOTH Caches immediately so navigation back preserves this edit
                      const TRANSFORMED_CACHE_KEY = `api_cache:favourites_transformed:${rawEmail}`;
                      const RAW_CACHE_KEY = `api_cache:favourites:${rawEmail}`;
                      const now = Date.now();

                      const transformedCompressed = AppCompression.compress(JSON.stringify({
                        timestamp: now,
                        data: favKeys
                      }));
                      const rawCompressed = AppCompression.compress(JSON.stringify({
                        timestamp: now,
                        data: items
                      }));
                      localStorage.setItem(TRANSFORMED_CACHE_KEY, transformedCompressed);
                      localStorage.setItem(RAW_CACHE_KEY, rawCompressed);
                    }
                  } catch (e) {
                    console.error(e);
                  }
                }} />
              )}
            </section>

            <section className="home-col home-col--recent">
              {activityLoading ? (
                <CardLoader label="Loading recent activity" />
              ) : (
                <RecentActivity items={recentActivityData} />
              )}
            </section>

            <section className="home-col home-col--chart">
              {cyclesLoading ? (
                <CardLoader label="Loading chart" />
              ) : (
                <Chart
                  cycleId={cycleId}
                  cycleLabel={(Array.isArray(cyclesApiData) && cyclesApiData.find(c => c.id === cycleId)?.label) || String(cycleId || "")}
                  noSubmission={((Array.isArray(cyclesApiData) && cyclesApiData.find(c => c.id === cycleId)?.submitted) ?? 0) === 0}
                  allowedAssets={((Array.isArray(cyclesApiData) && cyclesApiData.find(c => c.id === cycleId)?.rows) || [])
                    .filter(r => {
                      const [a, b] = String(r?.sub || "0/0").split("/").map(n => parseInt(n, 10) || 0);
                      return b > 0 && a >= b; // complete only
                    })
                    .map(r => r.asset)}
                />
              )}
            </section>
          </div>
          {/* <TestAssistant /> */}
        </div>
        <div
          className="home-wave"
          style={{ backgroundImage: `url(${wave})` }}
          aria-hidden="true"
        />
      </main>
    </LoggedInParent>
  );
}

/* Default export: same route (/home), now with a local Provider */
export default function Home() {
  // Control monitoring logs for this page only using ENABLE_HOME_MONITORING variable
  // Control monitoring logs for this page only using ENABLE_HOME_MONITORING variable
  // Removed monitoring useEffect

  // Create a fresh local store each time Home mounts (navigating back resets state)
  const homeStore = React.useMemo(
    () => configureStore({ reducer: { home: homeReducer } }),
    []
  );
  return (
    <Provider store={homeStore}>
      <HomePageBody />
    </Provider>
  );
}
