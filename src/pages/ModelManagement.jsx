// src/pages/ModelManagement.jsx
import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useHasFeature } from "../hooks/useGlobalFeatureAccess";
import { Home, ChevronRight, ChevronDown, Download, Folder, FileText, Loader2, Plus, AlertCircle, Clock } from "lucide-react";
import { RiFileExcel2Fill } from "react-icons/ri";
import LoggedInParent from "../components/LoggedInParent";
import { fetchModels, getModelDownloadUrl, checkModelCreationStatus, downloadPresignedFile, clearModelLibraryCache } from "../api/apiService";
import { getAccessToken, getUserAttributes } from "../api/auth";
import { fetchAndCacheUserAccess } from "../services/homeCacheService";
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
import RequestHistoryTable from "../components/RequestHistoryTable";
import "../styles/ModelManagement.css";

// ============================================================================
// CONSTANTS
// ============================================================================

// Hardcoded asset colors - random color generated for unknown assets
const ASSET_COLORS = {
  "Enhertu": "#0081C5",
  "Datroway": "#E07855",
  "I-DXd": "#00A19B",
  "I-DxD": "#00A19B", // Handle case variations
  "Forecast Library": "#7C3AED", // Purple for Forecast Library folder
};

// Generate a consistent random color for unknown assets based on asset name
function generateColorFromString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const h = hash % 360;
  return `hsl(${h}, 65%, 45%)`;
}

function getAssetColor(asset) {
  return ASSET_COLORS[asset] || generateColorFromString(asset);
}

const IN_FLIGHT_REQUEST_STATUSES = new Set(['IN_PROGRESS', 'PROCESSING', 'PENDING']);
const TERMINAL_REQUEST_STATUSES = new Set(['COMPLETED', 'SUCCESS', 'FAILED', 'ERROR']);

function normalizeRequestStatus(status) {
  return String(status || '').trim().toUpperCase();
}

// ============================================================================
// DATA TRANSFORMATION
// ============================================================================

/**
 * Format date to MMM-DD-YYYY (e.g., "Feb-04-2026")
 * @param {string|null} dateString - ISO date string or null
 * @returns {string} Formatted date or "-" if null/invalid
 */
function formatUploadDate(dateString) {
  if (!dateString) return '-';

  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '-';

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[date.getMonth()];
    const day = String(date.getDate()).padStart(2, '0');
    const year = date.getFullYear();

    return `${month}-${day}-${year}`;
  } catch {
    return '-';
  }
}

/**
 * Transform API response to folder/file structure
 * - Skip ACTUALS model_type
 * - AGGREGATOR: display as "{asset} | Aggregator"
 * - FORECAST: display as "{sub_indication} | FORECAST"
 */
const FORECAST_LIBRARY_TYPE = 'FORECAST_LIBRARY';
const FORECAST_LIBRARY_FOLDER = 'Forecast Library';

function transformModelsToFolders(models) {
  // Filter out ACTUALS
  const filteredModels = models.filter(m => m.model_type !== 'ACTUALS');

  // Group by asset; FORECAST_LIBRARY models always go into the "Forecast Library" folder
  const assetGroups = {};

  filteredModels.forEach(model => {
    const isForecastLibrary = model.model_type === FORECAST_LIBRARY_TYPE;
    const asset = isForecastLibrary ? FORECAST_LIBRARY_FOLDER : (model.asset || 'Unknown');

    if (!assetGroups[asset]) {
      assetGroups[asset] = {
        id: asset,
        asset: asset,
        color: getAssetColor(asset),
        models: []
      };
    }

    // FORECAST_LIBRARY files are labelled "Forecast Library"; others use "Sub-indication | Model_Type"
    const subIndication = model.sub_indication || model.indication || 'Unknown';
    const modelType = model.model_type || 'FORECAST';
    const modelPhase = model.model_phase || 'N/A';
    const displayName = isForecastLibrary
      ? FORECAST_LIBRARY_FOLDER
      : `${subIndication} | ${modelType}`;

    assetGroups[asset].models.push({
      id: model.model_id,
      name: displayName,
      asset: asset,
      subIndication: subIndication,
      modelType: modelType,
      model_uuid: model.model_id,
      uploadDate: formatUploadDate(model.upload_date),
      modelPhase: modelPhase,
      fileName: model.file_name || null, // Actual S3 filename with extension
      rawModel: model, // Debug: keep full model to inspect
    });
  });

  // Convert to array and sort by asset name
  return Object.values(assetGroups).sort((a, b) => a.asset.localeCompare(b.asset));
}

// ============================================================================
// HELPER: Get User ID from Cache (same pattern as ReportAutomation.jsx)
// ============================================================================



/**
 * Get the current user's ID from the cached user access list
 * If cache is not available, triggers the API to fetch and cache the data
 * @returns {Promise<number|null>} The user ID or null if not found
 */
async function getUserIdFromCache() {
  try {
    // Get current user's email from Cognito
    const userAttrs = await getUserAttributes();
    const currentEmail = userAttrs?.email;

    if (!currentEmail) {
      console.warn('[ModelManagement] No email found in user attributes');
      return null;
    }

    // Read from cache
    const cacheKey = 'api_cache:user_access_list_raw';
    let rawCache = localStorage.getItem(cacheKey);

    // If cache is not available, trigger the API
    if (!rawCache) {
      console.warn('[ModelManagement] No user access cache found, fetching from API...');
      try {
        const accessToken = await getAccessToken();
        if (!accessToken) {
          console.error('[ModelManagement] No access token available');
          return null;
        }

        // Fetch and cache user access data
        await fetchAndCacheUserAccess(accessToken);
        console.log('[ModelManagement] Successfully fetched and cached user access data');

        // Re-read from cache after API call
        rawCache = localStorage.getItem(cacheKey);

        if (!rawCache) {
          console.error('[ModelManagement] Cache still empty after API call');
          return null;
        }
      } catch (apiError) {
        console.error('[ModelManagement] Failed to fetch user access from API:', apiError);
        return null;
      }
    }


    // Parse cache and find user ID (handles both compressed and uncompressed)
    try {
      const accessData = safeDecompressAndParse(rawCache);
      // Handle various cache structures:
      // 1. Direct array: [...]
      // 2. Wrapped object: { value: [...] }
      // 3. API response structure: { data: { users: [...] } }
      let users = [];

      if (Array.isArray(accessData)) {
        users = accessData;
      } else if (Array.isArray(accessData.value)) {
        users = accessData.value;
      } else if (accessData.data && Array.isArray(accessData.data.users)) {
        users = accessData.data.users;
      } else if (accessData.data && Array.isArray(accessData.data.items)) {
        users = accessData.data.items;
      } else if (Array.isArray(accessData.items)) {
        users = accessData.items;
      }

      if (!users || users.length === 0) {
        console.warn('[ModelManagement] No users found in parsed cache structure:', accessData);
        // Force re-fetch if cache seems invalid but exists
        if (rawCache) {
          localStorage.removeItem(cacheKey);
          // Recursive call (one-time) or return null to trigger API in outer loop?
          // Ideally we should just return null here and let the caller handle or re-trigger.
          // But for now, returning null is safe as loadModels handles it.
          return null;
        }
        return null;
      }

      // Normalized email for comparison
      const normalizedEmail = currentEmail.toLowerCase().trim();

      const currentUser = users.find(u => {
        const uEmail = (u.email || u.Email || u.email_id || '').toLowerCase().trim();
        return uEmail === normalizedEmail;
      });

      if (currentUser) {
        return currentUser.user_id;
      } else {
        console.warn(`[ModelManagement] User email ${currentEmail} not found in user list (size: ${users.length})`);
        return null;
      }
    } catch (e) {
      console.error('[ModelManagement] Failed to parse user access cache:', e);
      return null;
    }
  } catch (error) {
    console.error('[ModelManagement] Error in getUserIdFromCache:', error);
    return null;
  }
}

// ============================================================================
// COMPONENTS
// ============================================================================


// Breadcrumb component
function Breadcrumb({ path, onNavigate }) {
  return (
    <div className="mm-breadcrumb">
      <button className="mm-breadcrumb-item" onClick={() => onNavigate(null)}>
        <Home size={16} />
        <span>My Models</span>
      </button>
      {path && (
        <>
          <ChevronRight size={16} className="mm-breadcrumb-separator" />
          <button className="mm-breadcrumb-item mm-breadcrumb-item--active">
            <span>{path.asset}</span>
          </button>
        </>
      )}
    </div>
  );
}

// Folder Card component
function FolderCard({ folder, onClick }) {
  return (
    <div className="mm-card mm-folder-card-item" onClick={() => onClick(folder)}>
      <div className="mm-card-icon" style={{ backgroundColor: `${folder.color}15`, color: folder.color }}>
        <Folder size={24} />
      </div>
      <div className="mm-card-content">
        <h3 className="mm-card-title">{folder.asset}</h3>
        <p className="mm-card-meta">{folder.models.length} {folder.models.length === 1 ? 'model' : 'models'}</p>
      </div>
    </div>
  );
}

// File Card component
function FileCard({ file, assetColor, onDownload, isDownloading }) {
  return (
    <div className="mm-card mm-file-card-item">
      <div className="mm-card-icon" style={{ backgroundColor: `${assetColor}15` }}>
        <RiFileExcel2Fill size={24} color="#10B981" />
      </div>
      <div className="mm-card-content">
        <h3 className="mm-card-title">{file.name}</h3>
        <p className="mm-card-meta">
          {file.modelPhase && <span style={{ fontWeight: 600, marginRight: '8px' }}>{file.modelPhase}</span>}
          <span style={{ color: '#9ca3af' }}>• Upload Date: {file.uploadDate}</span>
        </p>
      </div>
      <button
        className="mm-card-download"
        onClick={(e) => {
          e.stopPropagation();
          onDownload(file);
        }}
        aria-label={`Download ${file.name}`}
        disabled={isDownloading}
      >
        {isDownloading ? (
          <div className="mm-download-spinner">
            <Loader2 size={18} className="animate-spin" />
          </div>
        ) : (
          <Download size={14} />
        )}
      </button>
    </div>
  );
}

// Loading State component
function LoadingState() {
  return (
    <div className="mm-loading-state">
      <Loader2 size={48} className="animate-spin" style={{ color: '#0081C5' }} />
      <p>Loading models...</p>
    </div>
  );
}

// Error State component
function ErrorState({ message, onRetry }) {
  return (
    <div className="mm-error-state">
      <FileText size={48} className="mm-empty-icon" />
      <h3>Failed to load models</h3>
      <p>{message}</p>
      <button className="mm-retry-button" onClick={onRetry}>
        Try Again
      </button>
    </div>
  );
}

// ============================================================================
// PENDING REQUEST CARD (shared by In-Progress & Failed sections)
// ============================================================================

function PendingRequestCard({ request }) {
  const metadata = request.model_details || {};

  const displayName = metadata.model_name ||
    [metadata.asset, metadata.indication, metadata.sub_indication]
      .filter(Boolean)
      .join(' | ') ||
    'Untitled Model';

  const statusConfig = {
    IN_PROGRESS: {
      label: 'In Progress',
      color: '#3b82f6',
      bgColor: '#dbeafe',
      icon: <Loader2 className="animate-spin" size={14} />
    },
    FAILED: {
      label: 'Failed',
      color: '#ef4444',
      bgColor: '#fee2e2',
      icon: <AlertCircle size={14} />
    }
  };

  const status = statusConfig[request.status] || statusConfig.IN_PROGRESS;

  return (
    <div className="mm-pending-card">
      <div className="mm-pending-main">
        <div className="mm-pending-info">
          <div className="mm-pending-name">
            <FileText size={20} style={{ color: '#6b7280', flexShrink: 0 }} />
            <span style={{ fontSize: '15px', fontWeight: 600 }}>{displayName}</span>
          </div>
          <div className="mm-pending-details">
            {metadata.asset && metadata.indication && metadata.sub_indication && (
              <div className="mm-pending-path">
                <span style={{ color: '#9ca3af' }}>Asset:</span>
                <span style={{ color: '#6b7280', fontWeight: 500 }}>{metadata.asset}</span>
                <span style={{ color: '#d1d5db' }}>→</span>
                <span style={{ color: '#9ca3af' }}>Tumor:</span>
                <span style={{ color: '#6b7280', fontWeight: 500 }}>{metadata.indication}</span>
                <span style={{ color: '#d1d5db' }}>→</span>
                <span style={{ color: '#9ca3af' }}>Indication:</span>
                <span style={{ color: '#6b7280', fontWeight: 500 }}>{metadata.sub_indication}</span>
              </div>
            )}
            <div className="mm-pending-extra">
              {metadata.model_phase && (
                <span className="mm-pending-tag">
                  {metadata.model_phase}
                </span>
              )}
              {request.current_step && (
                <span className="mm-pending-tag" style={{ backgroundColor: '#f3f4f6', color: '#6b7280' }}>
                  {request.current_step.replace(/_/g, ' ')}
                </span>
              )}
              {request.file_generation_timestamp && (
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#9ca3af', fontSize: '13px' }}>
                  <Clock size={13} />
                  {new Date(request.file_generation_timestamp).toLocaleString()}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="mm-pending-status">
          <div
            className="mm-pending-badge"
            style={{
              color: status.color,
              backgroundColor: status.bgColor
            }}
          >
            {status.icon}
            <span>{status.label}</span>
          </div>
        </div>
      </div>
      {request.status === 'FAILED' && (
        <div className="mm-pending-error">
          <AlertCircle size={14} />
          <span>Request failed. Please try creating the model again.</span>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export default function ModelManagement() {
  const navigate = useNavigate();
  const canCreateModel = useHasFeature(9); // Feature 9 = Model Builder
  const [folders, setFolders] = useState([]);
  const [currentFolder, setCurrentFolder] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [downloadingFiles, setDownloadingFiles] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [userId, setUserId] = useState(null);
  const [allRequests, setAllRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const previousRequestStatesRef = useRef(new Map());
  const isAutoRefreshingModelsRef = useRef(false);

  // Fetch models on mount
  useEffect(() => {
    loadModels();
  }, []);

  // Check for pending requests and refresh models periodically
  useEffect(() => {
    if (userId) {
      checkRequestStatus();
      // Poll every 10 seconds for status updates
      const statusInterval = setInterval(checkRequestStatus, 10000);

      return () => {
        clearInterval(statusInterval);
      };
    }
  }, [userId]);

  async function loadModels({ showLoadingSpinner = true, forceRefresh = false } = {}) {
    if (showLoadingSpinner) {
      setLoading(true);
      setError(null);
    }

    try {
      // Get user ID from cache (async - fetches from API if needed)
      const cachedUserId = await getUserIdFromCache();
      if (!cachedUserId) {
        throw new Error('User ID not found. Please refresh the page.');
      }
      setUserId(cachedUserId);

      // Get access token
      const accessToken = await getAccessToken();
      if (!accessToken) {
        throw new Error('Authentication required. Please log in again.');
      }

      // Force bypass of cached model-library data when a request reaches terminal state.
      if (forceRefresh) {
        clearModelLibraryCache();
      }

      // Fetch models from API (uses 5-min cache)
      const models = await fetchModels(accessToken, cachedUserId);

      // Transform to folder structure
      const folderStructure = transformModelsToFolders(models);
      setFolders(folderStructure);

    } catch (err) {
      console.error('[ModelManagement] Failed to load models:', err);
      if (showLoadingSpinner) {
        setError(err.message || 'Failed to load models');
      }
    } finally {
      if (showLoadingSpinner) {
        setLoading(false);
      }
    }
  }

  async function checkRequestStatus() {
    if (!userId) return;

    console.log('[ModelManagement] Checking request status for user:', userId);
    setLoadingRequests(true);
    try {
      const accessToken = await getAccessToken();
      if (!accessToken) return;

      const data = await checkModelCreationStatus(accessToken, userId);
      console.log('[ModelManagement] Status check response:', data);

      if (data.success && data.requests) {
        const currentRequests = data.requests;

        const previousStates = previousRequestStatesRef.current;
        // Check for status changes from in-flight to terminal states
        let shouldRefreshModels = false;

        currentRequests.forEach(req => {
          const reqId = req.model_uuid || req.request_id;
          const previousState = previousStates.get(reqId);
          const currentState = normalizeRequestStatus(req.status);

          if (IN_FLIGHT_REQUEST_STATUSES.has(previousState) &&
            TERMINAL_REQUEST_STATUSES.has(currentState)) {
            console.log(`[ModelManagement] Request ${reqId} changed from ${previousState} to ${currentState}`);
            shouldRefreshModels = true;
          }
        });

        // Update all requests for display
        setAllRequests(currentRequests);

        // Update previous states map for next polling cycle
        const newStates = new Map();
        currentRequests.forEach(req => {
          const reqId = req.model_uuid || req.request_id;
          newStates.set(reqId, normalizeRequestStatus(req.status));
        });
        previousRequestStatesRef.current = newStates;

        // Refresh model library if any request moved from in-flight to terminal state
        if (shouldRefreshModels && !isAutoRefreshingModelsRef.current) {
          isAutoRefreshingModelsRef.current = true;
          console.log('[ModelManagement] Terminal status transition detected, force-refreshing model library...');
          try {
            await loadModels({ showLoadingSpinner: false, forceRefresh: true });
          } finally {
            isAutoRefreshingModelsRef.current = false;
          }
        }
      }
    } catch (err) {
      console.error('[ModelManagement] Failed to check request status:', err);
    } finally {
      setLoadingRequests(false);
    }
  }

  const handleFolderClick = (folder) => {
    setCurrentFolder(folder);
  };

  const handleNavigate = (folder) => {
    setCurrentFolder(folder);
  };

  const handleDownload = async (file) => {
    if (!userId) {
      console.error('[ModelManagement] No user ID available');
      return;
    }

    // Set loading state
    setDownloadingFiles(prev => new Set(prev).add(file.id));

    try {
      // Get access token
      const accessToken = await getAccessToken();
      if (!accessToken) {
        throw new Error('Authentication required');
      }

      // Get presigned download URL from API (always fresh request)
      const response = await getModelDownloadUrl(accessToken, userId, file.model_uuid);

      if (!response?.ok || !response?.download_url) {
        throw new Error('Failed to get download URL');
      }

      const downloadUrl = response.download_url;

      // Debug: Log file object to inspect fileName
      console.log('[ModelManagement] Download file object:', {
        name: file.name,
        fileName: file.fileName,
        model_uuid: file.model_uuid,
        rawModel: file.rawModel
      });

      // Fetch file as blob (no timeout to prevent corruption)
      const blob = await downloadPresignedFile(downloadUrl);
      const blobUrl = window.URL.createObjectURL(blob);

      // Build download filename
      let finalFileName;

      // Extract extension from the original S3 filename or URL
      let fileExtension = '.xlsx';
      if (file.fileName) {
        const lastDot = file.fileName.lastIndexOf('.');
        if (lastDot > 0) fileExtension = file.fileName.substring(lastDot);
      } else {
        try {
          const urlObj = new URL(downloadUrl);
          const pathname = urlObj.pathname;
          const lastDot = pathname.lastIndexOf('.');
          if (lastDot > 0 && lastDot < pathname.length - 1) {
            fileExtension = pathname.substring(lastDot);
          }
        } catch (e) { }
      }

      // Helper: Title Case each word in a string
      const toTitleCase = (str) =>
        String(str || '')
          .replace(/[|\\/:*?"<>]/g, '')
          .trim()
          .replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

      // Construct filename
      if (file.modelType === FORECAST_LIBRARY_TYPE) {
        // Forecast Library files: simple "Forecast_Library" name
        finalFileName = `Forecast_Library${fileExtension}`;
      } else {
        // All other files: Asset_Sub-Indication_Model_Type (Title Case each part)
        const dlAsset = toTitleCase(file.asset || 'Unknown');
        const dlSubInd = toTitleCase(file.subIndication || 'Unknown');
        const dlType = toTitleCase(file.modelType || 'Forecast');
        finalFileName = `${dlAsset}_${dlSubInd}_${dlType}${fileExtension}`
          .replace(/\s+/g, '_')
          .replace(/_+/g, '_');
      }

      console.log('[ModelManagement] Download filename:', finalFileName);

      // Trigger download with custom filename
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = finalFileName;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Clean up blob URL
      window.URL.revokeObjectURL(blobUrl);

      console.log('[ModelManagement] Download completed:', file.name);

    } catch (err) {
      console.error('[ModelManagement] Download failed:', err);
      // Could show a toast notification here
    } finally {
      // Remove loading state
      setDownloadingFiles(prev => {
        const newSet = new Set(prev);
        newSet.delete(file.id);
        return newSet;
      });
    }
  };

  // Filter logic
  const getFilteredData = () => {
    if (!searchQuery.trim()) {
      return currentFolder ? currentFolder.models : folders;
    }

    const query = searchQuery.toLowerCase();

    if (currentFolder) {
      // Filter files in current folder
      return currentFolder.models.filter(model =>
        model.name.toLowerCase().includes(query)
      );
    } else {
      // Filter folders
      return folders.filter(folder =>
        folder.asset.toLowerCase().includes(query) ||
        folder.models.some(model =>
          model.name.toLowerCase().includes(query)
        )
      );
    }
  };

  const filteredData = getFilteredData();

  // Calculate total models count
  const totalModels = folders.reduce((acc, f) => acc + f.models.length, 0);

  return (
    <LoggedInParent active="model">
      <div className="mm-container">
        {/* Header */}
        <div className="mm-header">
          <div className="mm-header-left">
            <h1 className="mm-page-title">Model Library</h1>
            <p className="mm-page-subtitle">
              {loading ? 'Loading...' :
                currentFolder
                  ? `${currentFolder.models.length} ${currentFolder.models.length === 1 ? 'model' : 'models'} in ${currentFolder.asset}`
                  : `${totalModels} models across ${folders.length} assets`
              }
            </p>
          </div>
          <div className="mm-header-actions">
            {canCreateModel && (
              <button
                className="mm-new-model-btn"
                onClick={() => navigate("/models/create-wizard")}
                title="Create New Model"
                aria-label="Create New Model"
              >
                <Plus size={18} />
                <span>Create New Model</span>
              </button>
            )}
            <input
              type="text"
              className="mm-search-input"
              placeholder={currentFolder ? "Search models..." : "Search folders and models..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              disabled={loading}
            />
          </div>
        </div>

        {/* Breadcrumb */}
        <Breadcrumb path={currentFolder} onNavigate={handleNavigate} />

        {/* Main Content */}
        <div className="mm-content">
          {loading ? (
            <LoadingState />
          ) : error ? (
            <ErrorState message={error} onRetry={loadModels} />
          ) : currentFolder ? (
            // File Grid View
            <div className="mm-grid">
              {filteredData.length === 0 ? (
                <div className="mm-empty-state">
                  <FileText size={48} className="mm-empty-icon" />
                  <h3>No models found</h3>
                  <p>{searchQuery ? 'Try a different search term' : 'This folder is empty'}</p>
                </div>
              ) : (
                filteredData.map((file) => (
                  <FileCard
                    key={file.id}
                    file={file}
                    assetColor={currentFolder.color}
                    onDownload={handleDownload}
                    isDownloading={downloadingFiles.has(file.id)}
                  />
                ))
              )}
            </div>
          ) : (
            // Folder Grid View
            <div className="mm-grid">
              {filteredData.length === 0 ? (
                <div className="mm-empty-state">
                  <Folder size={48} className="mm-empty-icon" />
                  <h3>No folders found</h3>
                  <p>{searchQuery ? 'Try a different search term' : 'No models available'}</p>
                </div>
              ) : (
                filteredData.map((folder) => (
                  <FolderCard
                    key={folder.id}
                    folder={folder}
                    onClick={handleFolderClick}
                  />
                ))
              )}
            </div>
          )}
        </div>

        {/* Request History Table */}
        <RequestHistoryTable
          requests={allRequests}
          isLoading={loadingRequests}
          onRefresh={checkRequestStatus}
        />
      </div>
    </LoggedInParent >
  );
}
