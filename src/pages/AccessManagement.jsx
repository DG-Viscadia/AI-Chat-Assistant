// src/pages/AccessManagement.jsx
import React, { useMemo, useState, useEffect } from "react";
import { Search, Pencil, Trash2, SlidersHorizontal } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import AppCompression from '../lib/AppCompression';
import {
  updateUserFeatures as apiUpdateUserFeatures,
  updateUserModelAccess as apiUpdateUserModelAccess,
  deleteUserByEmail as apiDeleteUser
} from "../api/apiService";

import LoggedInParent from "../components/LoggedInParent";
import LoadingOverlay from "../components/LoadingOverlay";
import "../styles/UserManagement.css";
import "../styles/FeatureAccess.css";
import "../styles/PageFX.css";

import ExpandableTable from "../components/ExpandableTable";
import FeatureAccess from "../components/FeatureAccess";

import { getAccessToken, getUserAttributes } from "../api/auth";
import { fetchAndCacheUsers, fetchAndCacheUserAccess, fetchAndCacheSubmissionTracking } from "../services/homeCacheService";
import { FEATURE_KEYS } from "../data/featuresConfig";
import { MODEL_IDS } from "../data/modelIds";
import useLocalStorageRefresh from "../hooks/useLocalStorageRefresh";
import { REFRESH_CONFIG } from "../config/refreshConfig";

/**
 * Safe decompression helper - handles both compressed and uncompressed data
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

// Helper functions for asset filtering
const isHer3Asset = (asset) => asset === "HER3-DXd";
const isEnhertu = (asset) => asset === "Enhertu";
const isDatroway = (asset) => asset === "Datroway";

/* ========= Build Dynamic Asset Groups from API ========= */
/**
 * Builds asset groups dynamically from models_catalog in API cache
 * Format: "Indication | Sub-Indication | Model Type"
 * Handles duplicates by adding (1), (2), (3) etc.
 */
function buildDynamicAssetGroups() {
  try {
    const cacheRaw = localStorage.getItem('api_cache:user_access_list_raw');
    if (!cacheRaw) return [];

    const cached = safeDecompressAndParse(cacheRaw);
    if (!cached) return [];

    const catalog = cached?.data?.models_catalog || [];

    // Group models by asset
    const assetModels = new Map();
    catalog.forEach(model => {
      const asset = model.asset;
      if (!asset) return;
      if (!assetModels.has(asset)) {
        assetModels.set(asset, []);
      }
      assetModels.get(asset).push(model);
    });

    // Build groups with duplicate tracking
    const groups = [];
    let groupIndex = 0;

    assetModels.forEach((models, asset) => {
      // First pass: count occurrences of each combination
      const comboCounts = new Map();
      models.forEach(model => {
        const comboKey = `${model.indication}|${model.sub_indication}|${model.model_type}`;
        comboCounts.set(comboKey, (comboCounts.get(comboKey) || 0) + 1);
      });

      // Second pass: build items with numbering for duplicates
      const comboCurrentIndex = new Map();

      const items = models.map(model => {
        const indication = model.indication || '';
        const subIndication = model.sub_indication || '';
        const modelType = model.model_type || '';

        // Create base display label
        const baseLabel = `${indication} | ${subIndication} | ${modelType}`;

        // Track this combination's current index
        const comboKey = `${indication}|${subIndication}|${modelType}`;
        const totalCount = comboCounts.get(comboKey) || 1;
        const currentIndex = (comboCurrentIndex.get(comboKey) || 0) + 1;
        comboCurrentIndex.set(comboKey, currentIndex);

        // Add number suffix if there are duplicates (more than 1 occurrence)
        const displayLabel = totalCount > 1
          ? `${baseLabel} (${currentIndex})`
          : baseLabel;

        return {
          key: model.model_id, // Use model_id as unique key
          label: displayLabel,
          metadata: {
            indication: indication,
            sub_indication: subIndication,
            model_type: modelType,
            region: model.region
          }
        };
      });

      groups.push({
        id: String.fromCharCode(65 + groupIndex),
        title: asset,
        items: items
      });

      groupIndex++;
    });

    return groups;
  } catch (error) {
    console.error('[AccessManagement] Error building dynamic asset groups:', error);
    return [];
  }
}

/* ========= Segmented tabs (same as UM) ========= */
function SegTabs() {
  const location = useLocation();
  const navigate = useNavigate();
  const [pos, setPos] = useState(/\/access-management/.test(location.pathname) ? 1 : 0);
  useEffect(
    () => setPos(/\/access-management/.test(location.pathname) ? 1 : 0),
    [location.pathname]
  );
  const go = (path, index) => (e) => {
    e.preventDefault();
    const isActive = (index === 1 && /\/access-management/.test(location.pathname)) ||
      (index === 0 && /\/user-management/.test(location.pathname)) ||
      location.pathname === path;
    if (isActive) {
      // If clicking the already active tab, simply refresh the page
      window.location.reload();
      return;
    }
    setPos(index);
    // Add exit animation to right pane before navigating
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
    <div
      className={`segpill ${pos === 1 ? "is-right" : "is-left"}`}
      role="tablist"
      aria-label="Switch views"
    >
      <a
        href="/user-management"
        onClick={go("/user-management", 0)}
        className={`segpill__tab ${pos === 0 ? "is-active" : ""}`}
        role="tab"
        aria-selected={pos === 0}
      >
        User Management
      </a>
      <a
        href="/access-management"
        onClick={go("/access-management", 1)}
        className={`segpill__tab ${pos === 1 ? "is-active" : ""}`}
        role="tab"
        aria-selected={pos === 1}
      >
        Access Management
      </a>
      <span className="segpill__thumb" aria-hidden="true" />
    </div>
  );
}

/* ===== Simple confirm modal (portal) ===== */
function ConfirmModal({ open, body, onYes, onNo }) {
  if (!open) return null;
  return createPortal(
    <div className="um-modal">
      <div className="um-modal__backdrop" onClick={onNo} />
      <div
        className="um-modal__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="am-modal-title"
      >
        <div id="am-modal-title" className="um-modal__title">
          Please Confirm
        </div>
        <div className="um-modal__body">{body}</div>
        <div className="um-modal__actions">
          <button className="um-btn um-btn--primary" onClick={onYes}>
            Yes
          </button>
          <button className="um-btn" onClick={onNo}>
            No
          </button>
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

// Helper to read data from local storage cache synchronously
// Helper to read data from local storage cache synchronously
function getInitialAccessData() {
  try {
    const uRaw = localStorage.getItem('api_cache:users_list_raw');
    let users = [];
    if (uRaw) {
      const p = safeDecompressAndParse(uRaw);
      if (p?.data?.users) {
        users = p.data.users.map(u => ({
          ...u,
          id: u.id || u.user_id,
          // Normalize email to be the single source of truth
          email: u.email || u.Email || u.email_id
        }));
      }
    }

    // Build map for correlation (Email -> ID)
    const emailToId = {};
    users.forEach(u => {
      const e = u.email;
      if (e) emailToId[String(e).toLowerCase()] = u.id;
    });

    const aRaw = localStorage.getItem('api_cache:user_access_list_raw');
    let features = {};
    let assets = {};

    if (aRaw) {
      const p = safeDecompressAndParse(aRaw);
      if (!p) return { users, features, assets };
      // Robustly find the array: try data.users, data.items, data itself if array, or root properties
      const innerData = p?.data || {};
      const list = innerData.users || innerData.items || (Array.isArray(innerData) ? innerData : (p?.users || p?.items || (Array.isArray(p) ? p : [])));

      if (Array.isArray(list)) {
        list.forEach(u => {
          // Resolve ID: Solely by Email match
          let uid = null;
          const e = u.email || u.Email || u.email_id;
          if (e) uid = emailToId[String(e).toLowerCase()];

          // Features
          const fObj = {};
          const fList = Array.isArray(u.features) ? u.features : [];
          fList.forEach(f => {
            const idx = parseInt(f.feature_key, 10);
            if (!isNaN(idx) && idx > 0 && idx <= FEATURE_KEYS.length) {
              const k = FEATURE_KEYS[idx - 1];
              const g = f.granted;
              fObj[k] = (g === 'Yes' || g === true);
            }
          });
          if (uid) features[uid] = fObj;

          // Assets - Use model_id as key
          const aObj = {};
          const models = Array.isArray(u.models) ? u.models : [];
          models.forEach(m => {
            const modelId = m.model_id;
            const g = m.granted;
            if (modelId && (g === 'Yes' || g === true)) {
              aObj[modelId] = true;
            }
          });
          if (uid) assets[uid] = aObj;
        });
      }
    }
    return { users, features, assets };
  } catch (e) {
    console.error('[AccessManagement] Failed to read cached init data:', e);
    return { users: [], features: {}, assets: {} };
  }
}

export default function AccessManagement() {
  // Canonicalize path (strip trailing slash on non-root to prevent /access-management/ duplicates)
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

  // Local state replacing Redux - Lazy Initialized
  const [initialData] = useState(getInitialAccessData);
  const [users, setUsers] = useState(initialData.users);
  const [featureAccessByUserId, setFeatureAccessByUserId] = useState(initialData.features);
  const [assetAccessByUserId, setAssetAccessByUserId] = useState(initialData.assets);

  // Dynamic asset groups from API
  const [assetGroups, setAssetGroups] = useState([]);

  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState(null);

  // Warning popup content
  const [warnMsg, setWarnMsg] = useState("");
  const [warnTitle, setWarnTitle] = useState("Msg");
  const [warnSeverity, setWarnSeverity] = useState('validation');

  // Friendly API error mapping
  const getFriendlyError = (e) => {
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
    // Fallback to provided message or generic
    if (rawMsg) return { title: 'Error', message: rawMsg, severity: 'error' };
    return { title: 'Error', message: 'Something went wrong. Please try again later.', severity: 'error' };
  };

  // function to re-read cache (used by effect or other updates if needed)
  const readCacheData = () => {
    const data = getInitialAccessData();
    setUsers(data.users);
    setFeatureAccessByUserId(data.features);
    setAssetAccessByUserId(data.assets);

    // Rebuild dynamic asset groups whenever cache is re-read
    const groups = buildDynamicAssetGroups();
    setAssetGroups(groups);
  };

  // Build dynamic asset groups on mount
  useEffect(() => {
    const groups = buildDynamicAssetGroups();
    setAssetGroups(groups);
  }, []);

  // No initial useEffect required as we hydrated state synchronously
  // Users endpoint (same logic as UserManagement)
  // Users endpoint is now handled in apiService.js
  // Enter animation for right pane
  useEffect(() => {
    const right = document.querySelector('.um-right');
    if (!right) return;
    right.classList.remove('page-fx-exit');
    right.classList.add('page-fx-enter');
    const t = setTimeout(() => right.classList.remove('page-fx-enter'), 320);
    return () => clearTimeout(t);
  }, []);

  // Centralized LocalStorage refresher for Access Management page
  useLocalStorageRefresh({
    accessToken: undefined,
    email: undefined,
    ...REFRESH_CONFIG.accessManagement
  });

  // Smart cache management: fetch only on page refresh or if cache is stale (>5 minutes)
  const [initialLoadComplete, setInitialLoadComplete] = useState(false);
  const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
  const SESSION_KEY = 'access_mgmt_navigated';

  // Helper function to refetch data (used after CRUD operations)
  const refetchAccessData = async () => {
    try {
      console.log('[AccessManagement] Refetching data after operation...');
      const token = await getAccessToken();
      if (token) {
        // Clear all potential keys to ensure fresh fetch
        localStorage.removeItem('api_cache:users_list_raw');

        await Promise.all([
          fetchAndCacheUsers(token),
          fetchAndCacheUserAccess(token)
        ]);

        // Refresh submission tracking as well
        try {
          const attrs = await getUserAttributes();
          const currentEmail = attrs?.email;
          if (currentEmail) {
            await fetchAndCacheSubmissionTracking(token, currentEmail);
          }
        } catch (e) {
          console.warn('[AccessManagement] Failed to refresh submission tracking:', e);
        }
        console.log('[AccessManagement] Refetch complete');
        // Update local state
        readCacheData();
      }
    } catch (e) {
      console.error('[AccessManagement] Failed to refetch data:', e);
    }
  };

  // Fetch users on mount / navigation to this page
  useEffect(() => {
    let cancelled = false;

    const navEntry = performance.getEntriesByType("navigation")[0];
    const isPageRefresh = navEntry?.type === 'reload';
    const isNavigation = !isPageRefresh;

    console.log('[AccessManagement] Mount detected:', isPageRefresh ? 'PAGE REFRESH' : 'NAVIGATION');

    // INSTANT FALLBACK: If either cache doesn't exist, fetch immediately
    const usersCache = localStorage.getItem('api_cache:users_list_raw');
    const accessCache = localStorage.getItem('api_cache:user_access_list_raw');

    if (!usersCache || !accessCache) {
      console.warn('[AccessManagement] Missing cache - triggering instant fallback');
      setLoadingUsers(true);

      (async () => {
        try {
          const token = await getAccessToken();
          if (token && !cancelled) {
            console.log('[AccessManagement] Instant fallback fetch starting...');
            await Promise.all([
              fetchAndCacheUsers(token),
              fetchAndCacheUserAccess(token)
            ]);
            console.log('[AccessManagement] Instant fallback fetch complete');

            if (!cancelled) {
              readCacheData();
            }
          }
        } catch (err) {
          if (!cancelled) {
            console.error('[AccessManagement] Instant fallback fetch failed:', err);
            setUsersError('Failed to load user data');
          }
        } finally {
          if (!cancelled) {
            setLoadingUsers(false);
            setInitialLoadComplete(true);
          }
        }
      })();

      return () => {
        cancelled = true;
      };
    }

    // Check cache existence synchronously (support both key types)
    let hasValidCache = false;
    let hasAnyCache = false;

    try {
      const rawUsers = localStorage.getItem('api_cache:users_list_raw');
      const rawAccess = localStorage.getItem('api_cache:user_access_list_raw');

      hasAnyCache = !!(rawUsers && rawAccess);

      if (hasAnyCache) {
        // Approximate age check - just check one
        const obj = safeDecompressAndParse(rawUsers);
        if (obj) {
          const ts = Number(obj?.timestamp || 0);
          const cacheAge = Date.now() - ts;
          hasValidCache = cacheAge < CACHE_TTL_MS;
          console.log('[AccessManagement] Cache age:', Math.floor(cacheAge / 1000), 'seconds, valid:', hasValidCache);
        }
      } else {
        console.log('[AccessManagement] No cache found');
      }
    } catch (e) {
      hasValidCache = false;
    }

    // CRITICAL: On navigation, ALWAYS render from cache immediately (no overlay)
    // Only show overlay on page refresh when there's NO cache at all
    if (isNavigation) {
      // Navigation: always render immediately from cache, refresh silently in background
      console.log('[AccessManagement] Navigation - rendering from cache immediately');
      readCacheData();
      setInitialLoadComplete(true);
      setLoadingUsers(false);
      // Never set isFetchingFresh on navigation - background refresh is silent
    } else if (isPageRefresh) {
      // Page refresh: only show overlay if no cache exists
      if (hasAnyCache) {
        console.log('[AccessManagement] Page refresh with cache - rendering immediately');
        readCacheData();
        setInitialLoadComplete(true);
        setLoadingUsers(false);
        // Don't show overlay even on refresh if we have cache
      } else {
        console.log('[AccessManagement] Page refresh with NO cache - showing overlay');
        setLoadingUsers(true);
      }
    }

    // Background fetch logic (runs silently if cache exists)
    (async () => {
      const shouldFetch = isPageRefresh || !hasValidCache;

      if (shouldFetch) {
        try {
          console.log('[AccessManagement] Background fetch starting...');
          const token = await getAccessToken();
          if (token && !cancelled) {
            await Promise.all([
              fetchAndCacheUsers(token),
              fetchAndCacheUserAccess(token)
            ]);
            console.log('[AccessManagement] Background fetch complete');

            if (!cancelled) {
              readCacheData(); // Update UI with fresh data
            }
          }
        } catch (err) {
          if (!cancelled) {
            console.error('[AccessManagement] Fetch error:', err);
            setUsersError("Failed to load user data");
          }
        } finally {
          if (!cancelled) {
            setLoadingUsers(false);
            setInitialLoadComplete(true);
          }
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);



  /* ===== Platform Feature Access (moved from UM) ===== */
  const PLATFORM_FEATURE_GROUPS = useMemo(() => ([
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
  ]), []);

  // Platform access maps now come from Redux

  // table sort
  // Default active sort: Name ascending
  const [sortBy, setSortBy] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const onSort = (k, d) => {
    setSortBy(k);
    setSortDir(d);
  };

  const [query, setQuery] = useState("");

  // dialog state
  const [dlgOpen, setDlgOpen] = useState(false);
  const [dlgUser, setDlgUser] = useState(null);
  const [dlgMap, setDlgMap] = useState({});

  // Platform features dialog state
  const [pfOpen, setPfOpen] = useState(false);
  const [pfUser, setPfUser] = useState(null);
  const [pfMap, setPfMap] = useState({});
  const [pfSaving, setPfSaving] = useState(false);

  const openEditor = (user) => {
    const current = assetAccessByUserId[user.id] || {};
    setDlgUser({ ...user, geography: user.geo || user.geography });
    setDlgMap(current);
    setDlgOpen(true);
  };
  const saveEditor = async (nextMap) => {
    if (!dlgUser) return;
    try {
      setPfSaving(true);
      const token = await getAccessToken();
      if (!token) throw new Error('Missing access token');

      const encoded = encodeURIComponent(String(dlgUser.email || '').trim());

      // Build payload for models from the models_catalog
      const raw = localStorage.getItem('api_cache:user_access_list_raw');
      if (!raw) {
        console.error('[saveEditor] No models_catalog in cache');
        return;
      }

      const parsed = safeDecompressAndParse(raw);
      if (!parsed) {
        console.error('[saveEditor] Failed to parse models_catalog');
        return;
      }
      const catalog = parsed.data?.models_catalog || [];

      // Map model_id keys from nextMap to API format
      const models = catalog.map((model) => {
        const granted = !!nextMap[model.model_id];
        return {
          model_id: model.model_id,
          granted: granted ? "Yes" : "No"
        };
      });

      const payload = { models };

      await apiUpdateUserModelAccess(token, encoded, payload);

      // update local
      setAssetAccessByUserId(prev => ({ ...prev, [dlgUser.id]: nextMap }));

      // Refetch fresh data after successful update
      await refetchAccessData();
    } catch (e) {
      console.error('Update asset access failed', e);
      const f = getFriendlyError(e);
      setWarnTitle(f.title);
      setWarnMsg(f.message);
      setWarnSeverity(f.severity || 'error');
    } finally {
      setPfSaving(false);
    }
  };

  // Open Platform Feature Access editor
  const openPlatformAccess = (user) => {
    const current = featureAccessByUserId[user.id] || {};
    setPfUser({ ...user, geography: user.geo || user.geography });
    setPfMap(current);
    setPfOpen(true);
  };

  /* ===== Delete with confirmation (transient) ===== */
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [pendingDeleteUser, setPendingDeleteUser] = useState(null);

  const askDelete = (user) => {
    setPendingDeleteUser(user);
    setConfirmDeleteOpen(true);
  };
  const doDelete = async () => {
    if (pendingDeleteUser) {
      try {
        const token = await getAccessToken();
        if (token) {
          const encoded = encodeURIComponent(String(pendingDeleteUser.email || '').trim());
          await apiDeleteUser(token, encoded);
          await refetchAccessData();
        }
      } catch (e) {
        console.error("Delete failed", e);
        const f = getFriendlyError(e);
        setWarnTitle(f.title);
        setWarnMsg(f.message);
        setWarnSeverity(f.severity || 'error');
      }
    }
    setPendingDeleteUser(null);
    setConfirmDeleteOpen(false);
  };
  const cancelDelete = () => {
    setPendingDeleteUser(null);
    setConfirmDeleteOpen(false);
  };

  // compute rows + children + “# models”
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();

    // Apply same visibility filter as User Management: exclude disabled or UNCONFIRMED users
    const visibleUsers = users.filter(u => {
      const status = String(u.userStatus || '').toUpperCase();
      const enabled = u.enabled;
      if (enabled === false) return false;
      if (status === 'UNCONFIRMED') return false;
      return true;
    });

    // Enrich ALL users first so filtering can include asset/indication too
    const enriched = visibleUsers.map((u) => {
      const map = assetAccessByUserId[u.id] || {};

      // Read models_catalog from cache
      const raw = localStorage.getItem('api_cache:user_access_list_raw');
      let catalog = [];
      if (raw) {
        try {
          const parsed = safeDecompressAndParse(raw);
          if (parsed) {
            catalog = parsed.data?.models_catalog || [];
          }
        } catch (e) {
          console.error('[AccessManagement] Failed to parse catalog:', e);
        }
      }

      // Map model_id keys to actual model data with duplicate tracking
      const selectedModels = Object.entries(map)
        .filter(([, v]) => !!v)
        .map(([modelId]) => {
          const model = catalog.find(m => m.model_id === modelId);
          if (!model) return null;
          return model;
        })
        .filter(Boolean); // Remove nulls

      // Group by asset and track duplicates for numbering
      const byAsset = new Map();
      selectedModels.forEach(model => {
        const asset = model.asset;
        if (!byAsset.has(asset)) {
          byAsset.set(asset, []);
        }
        byAsset.get(asset).push(model);
      });

      // Build formatted labels with duplicate tracking per asset
      const selected = [];
      byAsset.forEach((models, asset) => {
        // First pass: count occurrences of each combination
        const comboCounts = new Map();
        models.forEach(model => {
          const comboKey = `${model.indication}|${model.sub_indication}|${model.model_type}`;
          comboCounts.set(comboKey, (comboCounts.get(comboKey) || 0) + 1);
        });

        // Second pass: build items with numbering for duplicates
        const comboCurrentIndex = new Map();

        models.forEach(model => {
          const indication = model.indication || '';
          const subIndication = model.sub_indication || '';
          const modelType = model.model_type || '';

          // Create formatted display label
          const baseLabel = `${indication} | ${subIndication} | ${modelType}`;

          // Track this combination's current index
          const comboKey = `${indication}|${subIndication}|${modelType}`;
          const totalCount = comboCounts.get(comboKey) || 1;
          const currentIndex = (comboCurrentIndex.get(comboKey) || 0) + 1;
          comboCurrentIndex.set(comboKey, currentIndex);

          // Add number suffix if there are duplicates
          const displayLabel = totalCount > 1
            ? `${baseLabel} (${currentIndex})`
            : baseLabel;

          selected.push({
            asset: model.asset,
            indication: displayLabel, // Use formatted label in indication field
            sub_indication: model.sub_indication,
            model_type: model.model_type,
            raw_indication: model.indication // Keep original for filtering if needed
          });
        });
      });

      const visibleSelected = selected.filter((s) => !isHer3Asset(s.asset));
      return {
        ...u,
        geography: u.geo || u.geography || "",
        models: visibleSelected.map((s, i) => ({ id: `${u.id}:${i + 1}`, ...s })),
      };
    });

    // sorting (name | org | access | bu | asset(#))
    const getField = (g, k) =>
      k === "org"
        ? g.org
        : k === "access"
          ? g.access
          : k === "bu"
            ? g.bu
            : k === "asset"
              ? String(g.models?.length ?? 0)
              : g.name;

    if (sortBy && sortDir) {
      enriched.sort((a, b) => {
        const va = getField(a, sortBy)?.toString().toLowerCase() ?? "";
        const vb = getField(b, sortBy)?.toString().toLowerCase() ?? "";
        if (va < vb) return sortDir === "asc" ? -1 : 1;
        if (va > vb) return sortDir === "asc" ? 1 : -1;
        return 0;
      });
    } else {
      // Default ordering: Name ascending (case-insensitive)
      enriched.sort((a, b) => {
        const va = String(a.name || "").toLowerCase();
        const vb = String(b.name || "").toLowerCase();
        if (va < vb) return -1;
        if (va > vb) return 1;
        return 0;
      });
    }

    // shape expected by ExpandableUserModelsTable (flatten rows)
    const flatRows = enriched.flatMap((u) =>
      u.models.length
        ? u.models.map((m, idx) => {
          // Replace "ALL" with "-" in the indication display
          const displayIndication = m.indication.replace(/\bALL\b/gi, '-');

          return {
            id: m.id,
            uid: u.id,
            name: u.name,
            given_name: u.given_name,
            family_name: u.family_name,
            email: u.email,
            org: u.org,
            access: u.access,
            geography: u.geography,
            bu: u.bu,
            asset: m.asset,
            indication: displayIndication,
          };
        })
        : [
          {
            id: `${u.id}:0`,
            uid: u.id,
            name: u.name,
            given_name: u.given_name,
            family_name: u.family_name,
            email: u.email,
            org: u.org,
            access: u.access,
            geography: u.geography,
            bu: u.bu,
            asset: "",
            indication: "",
          },
        ]
    );

    // Limit matching to visible columns: Name, Organization, Business Function, Admin User
    const matches = (row, qText) => {
      if (!qText) return true;
      const displayName = (row.name || `${row.given_name || ""} ${row.family_name || ""}`).trim();
      const org = row.org || "";
      const bu = row.bu || "";
      const isAdmin = String(row.access || "").toLowerCase() === "admin user";
      const adminStr = isAdmin ? "Yes" : "No";
      const haystack = `${displayName} ${org} ${bu} ${adminStr}`.toLowerCase();
      return haystack.includes(qText);
    };

    return flatRows.filter((r) => matches(r, q));
  }, [users, query, sortBy, sortDir, assetAccessByUserId]);

  // Hard loading states: only while saving, keep page interactive during fetch
  const hardLoading = pfSaving;

  return (
    <LoggedInParent active="user">
      {!hardLoading && (
        <div className="um-shell am-page um-no-left fill-app-viewport" aria-busy={hardLoading} aria-hidden={hardLoading}>
          <section className={`um-right ${(dlgOpen || pfOpen || confirmDeleteOpen || warnMsg) ? "um-blur" : ""}`}>
            <div className="um-toolbar">
              <SegTabs />
              <div className="um-search">
                <Search size={16} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by Keyword"
                />
              </div>
            </div>

            <div className="um-table-wrap">
              {usersError && !loadingUsers && <div className="um-error" role="alert">{usersError}</div>}
              <ExpandableTable
                data={rows}
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={onSort}
                actions={(g) => {
                  // Match by stable user id instead of name/email
                  const user = users.find((u) => u.id === g.uid);
                  if (!user) return null;
                  return (
                    <>
                      <button
                        className="ut-icon"
                        title="Edit Asset Access"
                        onClick={() => openEditor(user)}
                      >
                        <Pencil size={18} />
                      </button>
                    </>
                  );
                }}
              />
            </div>
          </section>
        </div>
      )}

      {!hardLoading && (
        <>
          {/* Delete confirmation popup (UM styles) */}
          <ConfirmModal
            open={confirmDeleteOpen}
            body={
              pendingDeleteUser
                ? `Are you sure you want to delete data for ${pendingDeleteUser.name}?`
                : ""
            }
            onYes={doDelete}
            onNo={cancelDelete}
          />

          {/* Asset/Indication dialog (session-only) */}
          {dlgOpen && dlgUser && (
            <FeatureAccess
              open={dlgOpen}
              user={dlgUser}
              groups={assetGroups}
              values={dlgMap}
              defaultOn={false}
              mode="asset"
              onSwitch={() => {
                setDlgOpen(false);
                if (dlgUser) openPlatformAccess(dlgUser);
              }}
              onSave={(next) => {
                saveEditor(next); // keep in memory
              }}
              onClose={() => {
                setDlgOpen(false);
                setDlgUser(null);
              }}
            />
          )}

          {/* Platform Feature Access dialog (persisted) */}
          {pfOpen && pfUser && (
            <FeatureAccess
              open={pfOpen}
              user={pfUser}
              groups={PLATFORM_FEATURE_GROUPS}
              values={pfMap}
              defaultOn={true}
              persistKey={`features:${pfUser.id}`}
              mode="feature"
              onSwitch={() => {
                setPfOpen(false);
                if (pfUser) openEditor(pfUser);
              }}
              onSave={async (next) => {
                // Persist to backend first, then update local state
                try {
                  setPfSaving(true);
                  const token = await getAccessToken();
                  if (!token) throw new Error('Missing access token');

                  const encoded = encodeURIComponent(String(pfUser.email).trim());
                  const features = FEATURE_KEYS.map((k, i) => ({
                    feature_key: i + 1,
                    granted: next[k] ? 'Yes' : 'No',
                  }));
                  const payload = {
                    request_id: `FEATURE_UPDATE_ui_${Date.now()}`,
                    features,
                  };

                  await apiUpdateUserFeatures(token, encoded, payload);

                  // Update local state
                  setFeatureAccessByUserId(prev => ({ ...prev, [pfUser.id]: next }));

                  // Refetch fresh data after successful update
                  await refetchAccessData();
                } catch (e) {
                  // Minimal error surfacing; keep console detail in dev
                  try { console.error('Update features failed', e); } catch { }
                  const f = getFriendlyError(e);
                  setWarnTitle(f.title);
                  setWarnMsg(f.message);
                  setWarnSeverity(f.severity || 'error');
                } finally {
                  setPfSaving(false);
                }
              }}
              onClose={() => {
                setPfOpen(false);
                setPfUser(null);
              }}
            />
          )}

          <WarningModal
            title={warnTitle}
            message={warnMsg}
            severity={warnSeverity}
            onClose={() => setWarnMsg("")}
          />
        </>
      )}

      {/* Loading overlay only for saving (not for fetching) */}
      {pfSaving && createPortal(
        <LoadingOverlay message='Saving access…' />,
        document.body
      )}
    </LoggedInParent>
  );
}
