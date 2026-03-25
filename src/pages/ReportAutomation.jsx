import React, { useState, useMemo, useLayoutEffect, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { Document, Page, pdfjs } from 'react-pdf';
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
import "../styles/ReportAutomation.css";

// Configure PDF.js worker - explicitly import the worker file
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
pdfjs.GlobalWorkerOptions.workerSrc = pdfjsWorker;

// Import the PDF files
import samplePDF from "../assets/11.17.25 DSI Deck Standardization - Enhertu Oct LE Template vF.pdf";
import leDeckPDF from "../assets/LE Deck.pdf";
import planDeckPDF from "../assets/Plan Deck.pdf";
import afDeckPDF from "../assets/AF Deck.pdf";
import mbrDeckPDF from "../assets/MBR Deck.pdf";

// Map each deck category to its template PDF
const TEMPLATE_PDF_MAP = {
  le: leDeckPDF,
  plan: planDeckPDF,
  af: afDeckPDF,
  mbr: mbrDeckPDF,
};
import { LuChartNoAxesCombined, LuChevronDown, LuChevronRight, LuMaximize, LuMinimize, LuChevronLeft, LuListChecks, LuChevronsUpDown, LuDownload, LuEye, LuClock, LuHistory, LuInfo, LuX, LuFileCheck, LuSquareCheck, LuFilter, LuFolderTree, LuFileDown, LuLightbulb, LuCheck, LuRefreshCw, LuStar } from "react-icons/lu";
import { CiCalendar } from "react-icons/ci";
import { PiPresentationChart, PiUsersThree, PiStarFill } from "react-icons/pi";
import { FaRegStar } from "react-icons/fa";
import { getUserAttributes, getAccessToken, getIdToken } from "../api/auth";
import { fetchAndCacheUserAccess, fetchAndCacheSubmissionTracking } from "../services/homeCacheService";
import { generateReport, getReportHistory, getReportFiles, sliceReportSlides, getSlicedReportDownloadLink, fetchJsonFromUrl, downloadPresignedFile, API_ACTIONS, API_SECRETS } from "../api/apiService";
import { generatePPTWithImages, convertPDFPageToImage, extractSlidesFromPPT, downloadFromUrl } from "../utils/pptGenerator";
import { getSystemTimezoneAbbreviation } from "../utils/timezoneMap";
import AppLogger from "../lib/AppLogger";
import { notify } from "../services/notificationService";

import { getDeckRule, getCycleFilterTerm } from "../config/reportAutomation/dropdownRules";

// --- Constants ---

/**
 * Mapping from frontend display values to API values
 * Used when building the API payload to transform indication names
 */
const INDICATION_DISPLAY_TO_API_MAP = {
  "HER2+ TAL": "HER2+ Pan Tumors"
  // Add more mappings here as needed
};

/**
 * Helper function to map frontend indication values to API values
 * @param {string} indication - The frontend display value
 * @returns {string} - The API value (mapped if found, otherwise original)
 */
const mapIndicationForAPI = (indication) => {
  return INDICATION_DISPLAY_TO_API_MAP[indication] || indication;
};

// --- Helper Functions for Backend Data ---

/**
 * Get submission tracking data from localStorage cache
 * This is the same cache used by Submission Tracking page
 */
const getSubmissionTrackingCache = () => {
  try {
    const rawFull = localStorage.getItem('api_cache:submission_tracking_raw');
    if (!rawFull) return null;

    const obj = safeDecompressAndParse(rawFull);
    if (!obj) return null;
    const rawData = obj?.data || {};
    const payload = (rawData && typeof rawData === 'object' && 'value' in rawData) ? rawData.value : rawData;

    return payload;
  } catch (e) {
    console.error('[ReportAutomation] Failed to read submission tracking cache:', e);
    return null;
  }
};

/**
 * Check whether a cycle has at least one submission with "Locked" status.
 * Comparator & Plan cycles always use Locked data in buildReviewTableData.
 * If no Locked data exists, the UI shows "-" (dash) instead of the cycle name.
 *
 * @param {string} cycleName - e.g. "FY25 Oct LE" or "FY25 Plan"
 * @returns {boolean} true if ≥1 Locked submission exists for this cycle
 */
const hasLockedSubmissionsForCycle = (cycleName) => {
  if (!cycleName || cycleName.trim() === "") return false;
  const cache = getSubmissionTrackingCache();
  if (!cache) return false;
  const submissions = cache?.submissions || [];
  return submissions.some(s => {
    const status = (s.status || "").trim();
    const cycle = (s.cycle_name || s.cycle || "").trim();
    return status === "Locked" && cycle === cycleName;
  });
};

/**
 * Extract unique forecast cycles from cache
 * Returns array of cycle names sorted by most recent first
 * Fiscal year month order: Jul → Oct → Jan
 */
const getCyclesFromCache = () => {
  const cache = getSubmissionTrackingCache();
  if (!cache) return [];

  const cycleMetadata = cache?.cycle_metadata || [];
  const cycles = cycleMetadata
    .map(c => c.cycle_name || c.cycle || "")
    .filter(name => name.trim() !== "");

  // Custom sort function for fiscal year cycles
  const sortCycles = (a, b) => {
    // Extract year and month/number from cycle names
    // Expected formats: "FY25 Jul LE", "FY24 Oct AF", "FY23 Jan Plan",
    //                   "CY25 AF1", "CY25 AF2", etc.
    const parseYear = (cycleName) => {
      // Match both FY (fiscal year) and CY (calendar year) prefixes
      const yearMatch = cycleName.match(/[FC]Y(\d{2})/i);
      return yearMatch ? parseInt(yearMatch[1], 10) : 0;
    };

    const parseMonth = (cycleName) => {
      // Fiscal year month order: Jul (1) → Oct (2) → Jan (3)
      const monthOrder = { 'jul': 1, 'oct': 2, 'jan': 3 };
      const monthMatch = cycleName.match(/\b(jul|oct|jan)\b/i);
      return monthMatch ? (monthOrder[monthMatch[1].toLowerCase()] || 0) : 0;
    };

    const parseAFNumber = (cycleName) => {
      // AF cycle numbering: "CY25 AF1" → 1, "CY25 AF2" → 2
      const afMatch = cycleName.match(/AF\s*(\d+)/i);
      return afMatch ? parseInt(afMatch[1], 10) : 0;
    };

    const yearA = parseYear(a);
    const yearB = parseYear(b);

    // Sort by year first (descending - most recent first)
    if (yearA !== yearB) {
      return yearB - yearA;
    }

    // For AF cycles with numbering (CY25 AF1, CY25 AF2), sort by AF number descending
    // CY25 AF2 → CY25 AF1 → CY24 AF2 → CY24 AF1
    const afNumA = parseAFNumber(a);
    const afNumB = parseAFNumber(b);
    if (afNumA > 0 && afNumB > 0) {
      return afNumB - afNumA;
    }

    // For LE/Plan cycles with month names, sort by fiscal month order (descending)
    // Jan (3) → Oct (2) → Jul (1)
    const monthA = parseMonth(a);
    const monthB = parseMonth(b);
    return monthB - monthA;
  };

  return cycles.sort(sortCycles);
};

/**
 * Get unique scenario status values from submissions
 * Excludes "Interim" status
 */
const getScenarioStatuses = () => {
  const cache = getSubmissionTrackingCache();
  if (!cache) return [];

  const submissions = cache?.submissions || [];
  const statuses = [...new Set(
    submissions
      .map(s => s.status || "")
      .filter(status => {
        const trimmed = status.trim();
        return trimmed !== "" && trimmed.toLowerCase() !== "interim";
      })
  )];

  return statuses.sort();
};

/**
 * Extract asset-indication mapping from a specific cycle and scenario status
 * Returns object: { assetName: [indication1, indication2, ...] }
 */
const getAssetIndicationsForCycle = (cycleName, scenarioStatus = null, asset = null) => {
  if (!cycleName) return {};

  const cache = getSubmissionTrackingCache();
  if (!cache) return {};

  const submissions = cache?.submissions || [];

  // Filter submissions for this cycle, scenario status, and optionally asset
  const cycleSubmissions = submissions.filter(s => {
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
    const matchesStatus = scenarioStatus ? (s.status || "") === scenarioStatus : true;
    const matchesAsset = asset ? (s.asset || "") === asset : true;
    return matchesCycle && matchesStatus && matchesAsset;
  });

  // Build asset -> indications map
  const assetIndiMap = {};
  cycleSubmissions.forEach(sub => {
    const assetName = sub.asset || "";
    const indication = sub.sub_indication || "";

    if (!assetName || !indication) return;

    if (!assetIndiMap[assetName]) {
      assetIndiMap[assetName] = new Set();
    }
    assetIndiMap[assetName].add(indication);
  });

  // Convert Sets to sorted arrays and add "ALL" option
  const result = {};
  Object.keys(assetIndiMap).sort().forEach(assetKey => {
    const indications = Array.from(assetIndiMap[assetKey])
      .filter(ind => ind !== "ALL") // Remove any existing "ALL" from backend data
      .sort();
    // Only add "ALL" if there are multiple indications
    result[assetKey] = indications.length > 1 ? ["ALL", ...indications] : indications;
  });

  return result;
};

/**
 * Get actuals scenarios for the selected asset
 * Filters submissions where cycle_name contains 'actuals' (case-insensitive)
 * @param {string} assetName - The selected asset name
 * @returns {Array<string>} Array of scenario names
 */
const getActualsScenarios = (assetName) => {
  if (!assetName) return [];

  const cache = getSubmissionTrackingCache();
  if (!cache) return [];

  const submissions = cache?.submissions || [];

  // Filter submissions for actuals cycle and selected asset
  const actualsSubmissions = submissions.filter(s => {
    const cycleName = (s.cycle_name || s.cycle || "").toLowerCase();
    const asset = s.asset || "";
    return cycleName.includes("actuals") && asset === assetName;
  });

  // Extract unique scenario names and their saved dates for sorting
  const scenarioSavedDateMap = new Map();

  actualsSubmissions.forEach(s => {
    const name = s.scenario_name || s.scenario || "";
    if (!name.trim()) return;

    // Use the same "Saved At" field logic as Submission Tracking
    // forecast_last_updated is the primary field for "Saved At"
    const savedDateStr = s.forecast_last_updated || s.saved_at || s.updated_at || "";

    // If multiple submissions exist for the same scenario (e.g. across indications),
    // pick the most recent saved date to represent the scenario.
    if (!scenarioSavedDateMap.has(name)) {
      scenarioSavedDateMap.set(name, savedDateStr);
    } else {
      const existingSavedDate = scenarioSavedDateMap.get(name);
      if (new Date(savedDateStr) > new Date(existingSavedDate)) {
        scenarioSavedDateMap.set(name, savedDateStr);
      }
    }
  });

  // Helper to parse date from scenario name (e.g. "Jan-26", "Sept 25 Actuals", "2025-07")
  // Convert to array and sort by Saved Date descending (newest first)
  const scenarios = Array.from(scenarioSavedDateMap.keys()).sort((a, b) => {
    const savedDateA = scenarioSavedDateMap.get(a);
    const savedDateB = scenarioSavedDateMap.get(b);

    const timeA = savedDateA ? new Date(savedDateA).getTime() : 0;
    const timeB = savedDateB ? new Date(savedDateB).getTime() : 0;

    if (timeA !== timeB) {
      return timeB - timeA;
    }

    // Fallback: String compare
    return a.localeCompare(b);
  });

  return scenarios;
};

/**
 * Get aggregator scenario names for specific status, cycle, and asset
 * @param {string} scenarioStatus - The scenario status
 * @param {string} cycleName - The cycle name
 * @param {string} assetName - The asset name
 * @returns {Array<string>} Array of scenario names from aggregators
 */
const getAggregatorScenarioNames = (scenarioStatus, cycleName, assetName) => {


  if (!scenarioStatus || !cycleName || !assetName) {

    return [];
  }

  // I-DXd EXCEPTION: No aggregator logic, get scenarios directly from submissions
  if (assetName === "I-DXd") {

    const cache = getSubmissionTrackingCache();
    if (!cache) {

      return [];
    }

    const submissions = cache?.submissions || [];
    const directSubmissions = submissions.filter(s => {
      const matchesStatus = (s.status || "") === scenarioStatus;
      const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
      const matchesAsset = (s.asset || "") === assetName;
      return matchesStatus && matchesCycle && matchesAsset;
    });

    const scenarios = [...new Set(
      directSubmissions
        .map(s => s.scenario_name || s.scenario || "")
        .filter(name => name.trim() !== "")
    )];


    return scenarios.sort();
  }

  const cache = getSubmissionTrackingCache();
  if (!cache) {

    return [];
  }

  const submissions = cache?.submissions || [];

  // Filter for AGGREGATOR submissions matching the filters
  const aggregatorSubmissions = submissions.filter(s => {
    const matchesStatus = (s.status || "") === scenarioStatus;
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
    const matchesAsset = (s.asset || "") === assetName;
    const isAggregator = (s.model_type || "").toUpperCase() === "AGGREGATOR";

    return matchesStatus && matchesCycle && matchesAsset && isAggregator;
  });



  // Extract unique scenario names
  const scenarios = [...new Set(
    aggregatorSubmissions
      .map(s => s.scenario_name || s.scenario || "")
      .filter(name => name.trim() !== "")
  )];


  return scenarios.sort();
};

/**
 * Custom hook to auto-select filtered slides
 */
const useAutoSelectFilteredSlides = (previewFilters, availableSlides, setSelectedSlideIds) => {
  useEffect(() => {
    // Check if any specific filter is applied
    const hasFilters =
      (previewFilters.slideType && previewFilters.slideType.length > 0) ||
      (previewFilters.indication && previewFilters.indication.length > 0 && !previewFilters.indication.includes("ALL")) ||
      (previewFilters.section && previewFilters.section.length > 0);

    if (hasFilters) {
      // Auto-select all filtered slides
      setSelectedSlideIds(new Set(availableSlides));
    } else {
      // Clear all selections when no filters are applied
      setSelectedSlideIds(new Set());
    }
  }, [previewFilters, availableSlides, setSelectedSlideIds]);
};

/**
 * Get forecast IDs for the latest locked scenarios
 * @param {string} cycleName - The forecast cycle name
 * @param {string} asset - The asset name
 * @param {Array<string>} indications - Array of indication names (or ["ALL"])
 * @returns {Array<number|string>} Array of forecast IDs for locked scenarios
 */
const getForecastIdsForLockedScenarios = (cycleName, asset, indications) => {
  if (!cycleName || !asset || !indications || indications.length === 0) {
    return [];
  }

  const cache = getSubmissionTrackingCache();
  if (!cache) return [];

  const submissions = cache?.submissions || [];

  // I-DXd EXCEPTION: No aggregator logic, get forecast IDs directly from submissions
  if (asset === "I-DXd") {


    const directSubmissions = submissions.filter(s => {
      const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
      const matchesAsset = (s.asset || "") === asset;
      const isLocked = (s.status || "").toLowerCase() === "locked";

      // Filter by indications if provided
      if (indications && indications.length > 0) {
        const subIndication = s.sub_indication || "";
        const matchesIndication = indications.includes(subIndication);
        return matchesCycle && matchesAsset && isLocked && matchesIndication;
      }

      return matchesCycle && matchesAsset && isLocked;
    });

    const forecastIds = directSubmissions
      .map(s => {
        let fId = s.forecast_id || s.id;
        // Remove "forecast_" prefix if present
        if (typeof fId === 'string' && fId.startsWith('forecast_')) {
          fId = fId.replace(/^forecast_/, '');
        }
        return fId;
      })
      .filter(id => id != null);


    return forecastIds;
  }

  // 1. Identify valid submissions: Match Cycle, Asset, and Locked status
  // CRITICAL: This base filter applies to ALL submissions, including the AGGREGATOR.
  // This ensures the Aggregator is also restricted to the selected Cycle, Asset, and is strictly "Locked".
  const validSubmissions = submissions.filter(s => {
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
    const matchesAsset = (s.asset || "") === asset;
    const isLocked = (s.status || "").toLowerCase() === "locked";
    return matchesCycle && matchesAsset && isLocked;
  });

  // 2. Identify target filtered indications (excluding aggregator for now)
  let targetIndications = [];
  if (indications.includes("ALL")) {
    const assetIndiMap = getAssetIndicationsForCycle(cycleName);
    // Get all indications except ALL
    targetIndications = (assetIndiMap[asset] || []).filter(ind => ind !== "ALL");
  } else {
    targetIndications = [...indications];
  }

  // 3. Filter submissions to match target indications AND the AGGREGATOR
  const filteredSubmissions = validSubmissions.filter(s => {
    const subIndication = s.sub_indication || "";
    const isTargetIndication = targetIndications.includes(subIndication);
    // Always include the AGGREGATOR if it exists in the valid (Locked) submissions
    const isAggregator = subIndication.toUpperCase() === "ALL";

    // Include if it matches a selected indication OR if it is the AGGREGATOR
    return isTargetIndication || isAggregator;
  });

  // 4. Group by indication and get the latest for each
  const latestByIndication = {};

  filteredSubmissions.forEach(sub => {
    const indication = sub.sub_indication || "";
    const forecastId = sub.forecast_id || sub.id;
    const updatedAt = sub.forecast_last_updated || sub.updated_at || sub.saved_at || "";

    if (!latestByIndication[indication]) {
      latestByIndication[indication] = { forecastId, updatedAt };
    } else {
      // Compare dates to find the latest
      const existingDate = new Date(latestByIndication[indication].updatedAt);
      const currentDate = new Date(updatedAt);

      if (currentDate > existingDate) {
        latestByIndication[indication] = { forecastId, updatedAt };
      }
    }
  });

  // 5. Extract forecast IDs and remove "forecast_" prefix if present
  const forecastIds = Object.values(latestByIndication)
    .map(item => {
      let id = item.forecastId;
      // Remove "forecast_" prefix if it exists
      if (typeof id === 'string' && id.startsWith('forecast_')) {
        id = id.replace(/^forecast_/, '');
      }
      return id;
    })
    .filter(id => id != null); // Remove null/undefined

  return forecastIds;
};

/**
 * Get AGGREGATOR submissions for selected filters
 * @param {string} scenarioStatus - Selected scenario status
 * @param {string} cycleName - Selected cycle name
 * @param {string} asset - Selected asset
 * @param {string} scenarioName - Selected scenario name (optional)
 * @returns {Array} Array of AGGREGATOR submission objects
 */
const getAggregatorSubmissions = (scenarioStatus, cycleName, asset, scenarioName = null) => {


  if (!scenarioStatus || !cycleName || !asset) {

    return [];
  }

  // I-DXd EXCEPTION: No aggregator for I-DXd
  if (asset === "I-DXd") {

    return [];
  }

  const cache = getSubmissionTrackingCache();
  if (!cache) {

    return [];
  }

  const submissions = cache?.submissions || [];


  const aggregators = submissions.filter(s => {
    const matchesStatus = (s.status || "") === scenarioStatus;
    const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
    const matchesAsset = (s.asset || "") === asset;
    const isAggregator = (s.model_type || "").toUpperCase() === "AGGREGATOR";

    // If scenarioName is provided, filter by it
    const matchesScenario = scenarioName ? (s.scenario_name || s.scenario || "") === scenarioName : true;

    return matchesStatus && matchesCycle && matchesAsset && isAggregator && matchesScenario;
  });



  return aggregators;
};

/**
 * Parse constituent forecast IDs from AGG_ForecastMapp
 * @param {Array<string>} aggregatorForecastIds - Array of aggregator forecast IDs
 * @returns {Array} Array of { indication, forecastId, aggregatorForecastId }
 */
const parseConstituentForecasts = (aggregatorForecastIds) => {


  if (!aggregatorForecastIds || aggregatorForecastIds.length === 0) {

    return [];
  }

  const cache = getSubmissionTrackingCache();
  if (!cache) {

    return [];
  }

  const aggForecastMapp = cache?.AGG_ForecastMapp || [];


  const results = [];

  aggregatorForecastIds.forEach(aggId => {
    // Strip "forecast_" prefix for AGG_ForecastMapp lookup
    const aggIdStripped = typeof aggId === 'string' && aggId.startsWith('forecast_')
      ? aggId.replace(/^forecast_/, '')
      : aggId;



    // Find all mappings for this aggregator forecast ID
    const mappings = aggForecastMapp.filter(m =>
      (m.aggregator_forecast_id || "") === aggIdStripped
    );


    if (mappings.length > 0) {

    }

    mappings.forEach(mapping => {
      const constituentStr = mapping.constituent_forecast_id || "";
      // Parse format: "HER2+ mBC - d553883f-57f1-48ab-a3ab-4819b40e963d"
      const parts = constituentStr.split(" - ");
      if (parts.length === 2) {
        const indication = parts[0].trim();
        const forecastId = parts[1].trim();
        results.push({
          indication,
          forecastId,
          aggregatorForecastId: aggId
        });
      } else {
        console.warn('[Review] Invalid constituent_forecast_id format:', constituentStr);
      }
    });
  });



  return results;
};

/**
 * Build review table data from selected filters
 * @param {Object} filters - Current filter values
 * @param {string} categoryId - Current deck category ID
 * @returns {Array} Array of { cycle, indication, scenarioName, actualsScenario }
 */
const buildReviewTableData = (filters, categoryId) => {


  const { scenarioStatus, cycle, comparator, planCycle, asset, scenarioName, actualsScenario, indication } = filters;
  // scenarioName is NOT required for MBR — MBR has no scenario dropdown (always uses all scenarios)
  if (!scenarioStatus || !cycle || !asset) {

    return { tableData: [], filteredData: null };
  }

  const cache = getSubmissionTrackingCache();
  if (!cache) {

    return { tableData: [], filteredData: null };
  }

  const submissions = cache?.submissions || [];

  // Collect all cycles to process
  // GUARD: Skip "-" (DASH_NO_DATA) — means cycle exists but has no Locked submissions
  const cyclesToProcess = [cycle];
  if (comparator && comparator.trim() !== "" && comparator.trim() !== "-") {
    cyclesToProcess.push(comparator);
  }
  if (planCycle && planCycle.trim() !== "" && planCycle.trim() !== "-") {
    cyclesToProcess.push(planCycle);
  }

  // Remove duplicates (e.g., when Plan cycle = forecast cycle in Plan deck)
  const uniqueCycles = [...new Set(cyclesToProcess)];



  const reviewData = [];
  const allConstituents = {}; // Store constituents by cycle for API body
  const allAggregators = {}; // Store aggregators by cycle

  // I-DXd EXCEPTION: Use direct submission logic (no aggregator)
  const isIDXd = asset === "I-DXd";

  // Process each selected cycle
  uniqueCycles.forEach(cycleName => {


    // For autopopulated cycles (Plan and Comparator in normal decks), always use 'Locked' status
    // For decks with custom comparator rules (like Cycle Comparison), use selection from comparator filters
    // For the main forecast cycle, use primary selection
    const deckRule = getDeckRule(categoryId);
    const hasCustomComparator = deckRule.hasCustomComparator;
    const isComparator = cycleName === comparator;
    const isPlan = cycleName === planCycle;

    let statusForThisCycle = scenarioStatus;
    let scenarioNameForThisCycle = scenarioName;

    if (hasCustomComparator) {
      if (isComparator) {
        statusForThisCycle = filters.comparatorScenarioStatus || "Locked";
        scenarioNameForThisCycle = filters.comparatorScenarioName || null;
      }
      // CC deck typically has planCycle empty/not used, but if present treat as locked
      if (isPlan) {
        statusForThisCycle = "Locked";
        scenarioNameForThisCycle = null;
      }
    } else {
      // Normal Decks (LE, Plan, AF, MBR)
      const isAutopopulatedCycle = isPlan || isComparator;
      if (isAutopopulatedCycle) {
        statusForThisCycle = "Locked";
        scenarioNameForThisCycle = null;
      }
    }



    // ========== I-DXd EXCEPTION: Use Direct Submission Logic ==========
    // I-DXd asset has NO aggregator submissions and NO AGG_ForecastMapp entries
    // Instead, search directly in submissions table filtering by:
    //   - Status, Cycle, Asset, Scenario Name, Indications
    // No constituent parsing required - use forecast IDs directly
    if (isIDXd) {


      // Filter submissions directly by all criteria
      const directSubmissions = submissions.filter(s => {
        const matchesStatus = (s.status || "") === statusForThisCycle;
        const matchesCycle = (s.cycle_name || s.cycle || "") === cycleName;
        const matchesAsset = (s.asset || "") === asset;
        const matchesScenario = scenarioNameForThisCycle ? (s.scenario_name || s.scenario || "") === scenarioNameForThisCycle : true;

        // Filter by indications if provided (for Brand/Indication subcategories)
        if (indication && indication.length > 0) {
          const subIndication = s.sub_indication || "";
          return matchesStatus && matchesCycle && matchesAsset && matchesScenario && indication.includes(subIndication);
        }

        return matchesStatus && matchesCycle && matchesAsset && matchesScenario;
      });



      // Store direct submissions (no constituents/aggregators for I-DXd)
      allConstituents[cycleName] = directSubmissions.map(s => {
        let fId = s.forecast_id || s.id;
        if (typeof fId === 'string' && fId.startsWith('forecast_')) {
          fId = fId.replace(/^forecast_/, '');
        }
        return {
          indication: s.sub_indication || "",
          forecastId: fId,
          aggregatorForecastId: null // No aggregator for I-DXd
        };
      });

      // Add to review table
      directSubmissions.forEach(s => {
        let fId = s.forecast_id || s.id;
        if (typeof fId === 'string' && fId.startsWith('forecast_')) {
          fId = fId.replace(/^forecast_/, '');
        }

        reviewData.push({
          cycle: cycleName,
          indication: s.sub_indication || "",
          scenarioName: s.scenario_name || s.scenario || "",
          actualsScenario: actualsScenario || "N/A",
          forecastId: fId,
          aggregatorForecastId: null, // No aggregator for I-DXd
          isAggregator: false
        });
      });

      return; // Skip aggregator logic for I-DXd
    }

    // NORMAL LOGIC: Step 1: Get AGGREGATOR submissions for this cycle
    const aggregators = getAggregatorSubmissions(statusForThisCycle, cycleName, asset, scenarioNameForThisCycle);
    if (aggregators.length === 0) {

      return;
    }

    // Store aggregators for this cycle
    allAggregators[cycleName] = aggregators;

    // Step 2: Extract aggregator forecast IDs
    const aggForecastIds = aggregators.map(agg => agg.forecast_id || agg.id).filter(Boolean);


    // Step 3: Parse constituent forecasts from AGG_ForecastMapp
    const constituents = parseConstituentForecasts(aggForecastIds);
    if (constituents.length === 0) {

      return;
    }

    // Store constituents for this cycle
    allConstituents[cycleName] = constituents;

    // Add aggregator row to review table
    aggregators.forEach(agg => {
      const aggForecastId = agg.forecast_id || agg.id;
      // Remove "forecast_" prefix if present
      const cleanAggForecastId = typeof aggForecastId === 'string' && aggForecastId.startsWith('forecast_')
        ? aggForecastId.replace(/^forecast_/, '')
        : aggForecastId;

      reviewData.push({
        cycle: cycleName,
        indication: "AGGREGATOR",
        scenarioName: agg.scenario_name || agg.scenario || "",
        actualsScenario: actualsScenario || "N/A",
        forecastId: cleanAggForecastId,
        aggregatorForecastId: cleanAggForecastId,
        isAggregator: true
      });
    });

    // Step 4: Match constituent forecast IDs back to submissions
    constituents.forEach(constituent => {
      // Add "forecast_" prefix for submission lookup
      const forecastIdWithPrefix = `forecast_${constituent.forecastId}`;

      // Find submission matching this forecast ID (with prefix)
      const submission = submissions.find(s => {
        const subForecastId = s.forecast_id || s.id || "";
        return subForecastId === forecastIdWithPrefix;
      });

      if (submission) {
        reviewData.push({
          cycle: cycleName,
          indication: constituent.indication,
          scenarioName: submission.scenario_name || submission.scenario || "",
          actualsScenario: actualsScenario || "N/A",
          forecastId: constituent.forecastId,
          aggregatorForecastId: constituent.aggregatorForecastId
        });
      }
    });
  });

  // Sort by cycle first, then by indication
  const sortedData = reviewData.sort((a, b) => {
    const cycleCompare = a.cycle.localeCompare(b.cycle);
    if (cycleCompare !== 0) return cycleCompare;
    return a.indication.localeCompare(b.indication);
  });

  // Prepare filtered data for API body generation
  const filteredData = {
    cycles: uniqueCycles,
    constituents: allConstituents,
    aggregators: allAggregators,
    reviewData: sortedData,
    filters: {
      scenarioStatus,
      cycle,
      comparator: comparator || null,
      planCycle: planCycle || null,
      asset,
      indication,
      actualsScenario
    }
  };



  return { tableData: sortedData, filteredData };
};

/**
 * Generate a UUID v4
 * @returns {string} UUID in format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
 */
const generateUUID = () => {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
};


const MOCK_START_YEARS = ["2023", "2024", "2025", "2026", "2027", "2028", "2029", "2030", "2031", "2032", "2033", "2034", "2035"];
const MOCK_END_YEARS = ["2023", "2024", "2025", "2026", "2027", "2028", "2029", "2030", "2031", "2032", "2033", "2034", "2035"];
const MOCK_DURATIONS = ["3 Years", "5 Years", "Full Timeline", "Custom"];

const MOCK_GROUPS = [
  { id: "introduction", title: "Introduction", pageStart: 1, pageEnd: 2 },
  { id: "leadership-summary", title: "Leadership Summary", pageStart: 3, pageEnd: 6 },
  { id: "brand-summary", title: "Brand Summary", pageStart: 7, pageEnd: 18 },
  { id: "indication", title: "Indication", pageStart: 19, pageEnd: 84 },
];
const DECK_CATEGORIES = [
  {
    id: "le",
    label: "LE Storyboards",
    description: "LE Review",
    icon: "LuChartNoAxesCombined",
    disabled: false, // Enabled
    subCategories: [
      { id: "leadership", label: "Leadership Deck", icon: "briefcase", disabled: false }, // Leadership first
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false }, // Brand second
      { id: "indication-summary", label: "Indication-Level Summary", icon: "layers", disabled: false } // Indication third
    ]
  },
  {
    id: "plan",
    label: "Plan Storyboards",
    description: "Plan Review",
    icon: "map",
    disabled: false, // Enabled
    subCategories: [
      { id: "leadership", label: "Leadership Deck", icon: "briefcase", disabled: false }, // Leadership first
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false }, // Brand second
      { id: "indication-summary", label: "Indication-Level Summary", icon: "layers", disabled: false } // Indication third
    ]
  },
  {
    id: "af",
    label: "AF Storyboards",
    description: "AF Review",
    icon: "PiUsersThree",
    disabled: false, // Enabled
    subCategories: [
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false }
    ]
  },
  {
    id: "mbr",
    label: "MBR Storyboards",
    description: "Monthly Business Review",
    icon: "CiCalendar",
    disabled: false, // Enabled
    subCategories: [
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false }
    ]
  },
  {
    id: "cycle-comparison",
    label: "Cycle Comparison",
    description: "Cycle Comparison Review",
    icon: "LuChevronsUpDown",
    disabled: false,
    subCategories: [
      { id: "brand-summary", label: "Brand Summary", icon: "PiPresentationChart", disabled: false }
    ]
  }
];

// Deck Type and Slide Group Mapping Configuration
const DECK_SLIDE_MAPPING = {
  le: {
    deckType: "LE_Deck",
    subCategories: {
      "brand-summary": "Brand",
      "indication-summary": "Indication",
      "leadership": "Leadership"
    }
  },
  plan: {
    deckType: "Plan_Deck",
    subCategories: {
      "brand-summary": "Brand",
      "indication-summary": "Indication",
      "leadership": "Leadership"
    }
  },
  af: {
    deckType: "AF_Deck",
    subCategories: {
      "brand-summary": "Brand"
    }
  },
  mbr: {
    deckType: "MBR_Deck",
    subCategories: {
      "brand-summary": "Brand"
    }
  },
  "cycle-comparison": {
    deckType: "Cycle_Comparison_Deck",
    subCategories: {
      "brand-summary": "Brand"
    }
  }
};

// --- Helper Functions ---

/**
 * Get the current user's ID from the cached user access list
 * If cache is not available, triggers the API to fetch and cache the data
 * @returns {Promise<number|null>} The user ID or null if not found
 */
async function getUserIdFromCache() {
  try {
    // Get current user's email from auth
    const userAttrs = await getUserAttributes();
    const currentEmail = userAttrs?.email;

    if (!currentEmail) {
      console.warn('[ReportAutomation] No email found in user attributes');
      return null;
    }

    // Read from cache
    const cacheKey = 'api_cache:user_access_list_raw';
    let rawCache = localStorage.getItem(cacheKey);

    // If cache is not available, trigger the API
    if (!rawCache) {
      console.warn('[ReportAutomation] No user access cache found, fetching from API...');
      try {
        const accessToken = await getAccessToken();
        if (!accessToken) {
          console.error('[ReportAutomation] No access token available');
          return null;
        }

        // Fetch and cache user access data
        await fetchAndCacheUserAccess(accessToken);
        console.log('[ReportAutomation] Successfully fetched and cached user access data');

        // Re-read from cache after API call
        rawCache = localStorage.getItem(cacheKey);

        if (!rawCache) {
          console.error('[ReportAutomation] Cache still empty after API call');
          return null;
        }
      } catch (apiError) {
        console.error('[ReportAutomation] Failed to fetch user access from API:', apiError);
        return null;
      }
    }

    const parsed = safeDecompressAndParse(rawCache);
    if (!parsed) {
      console.warn('[ReportAutomation] Failed to decompress/parse cache');
      return null;
    }
    const innerData = parsed?.data || {};
    const userList = innerData.users || innerData.items || (Array.isArray(innerData) ? innerData : (parsed?.users || parsed?.items || (Array.isArray(parsed) ? parsed : [])));

    if (!Array.isArray(userList)) {
      console.warn('[ReportAutomation] Invalid user list structure in cache');
      return null;
    }

    // Find user by email (case-insensitive)
    const normalizedEmail = currentEmail.toLowerCase();
    const user = userList.find(u => {
      const userEmail = u.email || u.Email || u.email_id;
      return userEmail && userEmail.toLowerCase() === normalizedEmail;
    });

    if (user) {
      const userId = user.user_id || user.id;

      return userId;
    }

    console.warn('[ReportAutomation] User not found in cache for email:', currentEmail);
    return null;
  } catch (error) {
    console.error('[ReportAutomation] Error fetching user ID from cache:', error);
    return null;
  }
}

// --- Helper Components ---

/**
 * LazyPdfPage
 * Renders a PDF page only when it comes into view.
 */
const LazyPdfPage = ({ pageNumber, scale, isSelected }) => {
  const [isVisible, setIsVisible] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect(); // Once visible, stay rendered
        }
      },
      {
        root: document.querySelector('.ra-filmstrip-scroll-container'),
        rootMargin: '200px', // Pre-load 200px before appearing
        threshold: 0.01
      }
    );

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }

    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="ra-filmstrip-preview">
      {isVisible ? (
        <Page
          pageNumber={pageNumber}
          scale={scale}
          renderTextLayer={false}
          renderAnnotationLayer={false}
          className="ra-filmstrip-page"
          loading={<div className="ra-filmstrip-loading-placeholder" />}
        />
      ) : (
        <div className="ra-filmstrip-placeholder" />
      )}
    </div>
  );
};

/**
 * FilmstripViewer
 * A floating, aesthetically pleasing filmstrip component for navigating PDF slides.
 */
const FilmstripViewer = ({
  pdfFile,
  slides = [],
  activeSlideId,
  selectedSlideIds = new Set(),
  onSlideClick,
  onToggleSlide,
  isVisible,
  isReadOnly,
  onMouseEnter
}) => {
  const scrollContainerRef = useRef(null);
  const [isPdfLoaded, setIsPdfLoaded] = useState(false);

  // Scroll active item into view when it changes, when visibility changes, or when PDF loads
  useEffect(() => {
    if (isVisible && activeSlideId && slides.length > 0) {
      // Delay to ensure rendering and layout are stable (especially after full screen transition)
      const timeoutId = setTimeout(() => {
        const activeItem = document.getElementById(`filmstrip-item-${activeSlideId}`);
        // Try ref first, then fallback to selector
        const container = scrollContainerRef.current || document.querySelector('.ra-filmstrip-scroll-container');

        if (activeItem && container) {
          // Calculate using offsetLeft which is relative to the scrolling container
          // This is more robust than getBoundingClientRect regarding transforms and animations
          const itemLeft = activeItem.offsetLeft;
          const itemWidth = activeItem.offsetWidth;
          const containerWidth = container.offsetWidth;

          // Calculate center position:
          // We want the center of the item to align with the center of the container
          const targetScroll = itemLeft - (containerWidth / 2) + (itemWidth / 2);

          container.scrollTo({
            left: Math.max(0, targetScroll),
            behavior: 'smooth'
          });
        }
      }, 300); // Increased timeout to 300ms to allow for CSS transitions (0.4s) to mostly complete or settle
      return () => clearTimeout(timeoutId);
    }
  }, [activeSlideId, isVisible, isPdfLoaded, slides.length]); // Added dependencies to ensure scroll triggers on load/update

  // Scroll handlers
  const handleScroll = (direction) => {
    if (scrollContainerRef.current) {
      const scrollAmount = 300; // Adjust scroll amount as needed
      scrollContainerRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
    }
  };

  if (!slides || slides.length === 0) return null;

  return (
    <div
      className={`ra-filmstrip-wrapper ${isVisible ? 'is-visible' : 'is-hidden'}`}
      onMouseEnter={onMouseEnter}
    >
      <button
        className="ra-filmstrip-btn ra-filmstrip-btn-left"
        onClick={(e) => { e.stopPropagation(); handleScroll('left'); }}
        aria-label="Scroll left"
      >
        <LuChevronLeft size={20} />
      </button>

      <Document
        file={pdfFile}
        className="ra-filmstrip-scroll-container"
        inputRef={scrollContainerRef}
        loading={null}
        error={<div>Error loading PDF</div>}
        onLoadSuccess={() => setIsPdfLoaded(true)}
      >
        {slides.map(pageNum => {
          const isSelected = selectedSlideIds.has(pageNum);
          const isActive = activeSlideId === pageNum;

          return (
            <div
              key={pageNum}
              id={`filmstrip-item-${pageNum}`}
              className={`ra-filmstrip-item ${isActive ? 'is-active' : ''} ${isSelected ? 'is-selected' : ''}`}
              onClick={() => onSlideClick && onSlideClick(pageNum)}
            >
              {!isReadOnly && (
                <div
                  className={`ra-filmstrip-checkbox-overlay ${isSelected ? 'is-checked' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSlide && onToggleSlide(pageNum);
                  }}
                  title={isSelected ? "Deselect slide" : "Select slide"}
                >
                  {isSelected && <LuCheck size={12} />}
                </div>
              )}

              <LazyPdfPage
                pageNumber={pageNum}
                scale={0.2}
                isSelected={isSelected}
              />

              <div className="ra-filmstrip-number-badge">
                {pageNum}
              </div>
            </div>
          );
        })}
      </Document>

      <button
        className="ra-filmstrip-btn ra-filmstrip-btn-right"
        onClick={(e) => { e.stopPropagation(); handleScroll('right'); }}
        aria-label="Scroll right"
      >
        <LuChevronRight size={20} />
      </button>
    </div>
  );
};

/**
 * ========== REPORT AUTOMATION COMPONENT ==========
 * Main component for automated report generation with comprehensive validation
 * 
 * VALIDATION & ERROR HANDLING:
 * --------------------------------
 * 1. Dropdown Population Validation:
 *    - Scenario Status: Check submissions exist
 *    - Forecast Cycle: Validate cycles exist for selected deck type (LE/AF/Plan/MBR)
 *    - Asset: Validate aggregator data exists (or direct data for I-DXd)
 *    - Scenario Name: Validate scenarios exist for status + cycle + asset
 *    - Indication: Validate indications exist for cycle + asset
 *    - Actuals: DISABLED for I-DXd (no actuals scenarios)
 * 
 * 2. Auto-Populated Field Validation:
 *    - Comparator Cycle: Warns if no previous cycle found
 *    - Plan Cycle: Warns if no matching FY Plan cycle exists (LE/AF only)
 *    - Base Year: Auto-extracted from cycle
 * 
 * 3. I-DXd ASSET EXCEPTIONS:
 *    - NO aggregator logic - uses direct submissions
 *    - NO AGG_ForecastMapp parsing
 *    - NO actuals scenarios
 *    - EXCLUDED from LE and MBR decks
 *    - ALLOWED in AF and Plan decks only
 * 
 * 4. MBR DECK SPECIAL RULES:
 *    - Status: Locked (enforced)
 *    - Forecast Cycle: LE cycles only
 *    - Indication: All auto-selected and disabled
 *    - Asset: I-DXd excluded
 * 
 * 5. Review Data Validation:
 *    - Validates aggregator submissions exist (or direct for I-DXd)
 *    - Validates constituent forecasts parsed
 *    - Checks minimum 1 row in review table
 * 
 * 6. API Payload Validation:
 *    - Validates forecast IDs exist (critical)
 *    - Actuals ID sent as empty string if not found
 *    - Deck type and slide group validated
 * 
 * ERROR DISPLAY:
 * --------------------------------
 * - Critical Errors (Red): Block progression
 * - Warnings (Orange): Allow progression with caution
 * - Info Messages (Blue): Informational only
 * 
 */
export default function ReportAutomation() {
  // --- State ---
  const [step, setStep] = useState(0); // 0 = Configuration, 1 = History, 2 = Preview
  const [configStep, setConfigStep] = useState(0); // 0 = Dropdowns, 1 = Review Table (within step 0)
  const [previousStep, setPreviousStep] = useState(0); // Track previous step for back navigation from preview
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedSubCategory, setSelectedSubCategory] = useState(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [indicationDropdownOpen, setIndicationDropdownOpen] = useState(false); // Track indication dropdown state

  // Preview filter dropdown states
  const [slideTypeDropdownOpen, setSlideTypeDropdownOpen] = useState(false);
  const [previewIndicationDropdownOpen, setPreviewIndicationDropdownOpen] = useState(false);
  const [sectionDropdownOpen, setSectionDropdownOpen] = useState(false);

  // Backend data state
  const [cacheData, setCacheData] = useState(null);
  const [isLoadingCache, setIsLoadingCache] = useState(true);
  const [cacheError, setCacheError] = useState(null);

  // History state
  const [expandedRows, setExpandedRows] = useState(new Set());
  const [currentReport, setCurrentReport] = useState(null); // Track which report is being previewed
  const [reportHistory, setReportHistory] = useState([]);
  const [lastHistoryUpdate, setLastHistoryUpdate] = useState(null); // Track when history was last updated
  const [nextUpdateCountdown, setNextUpdateCountdown] = useState(10); // Countdown to next update (in seconds)

  // ========== VALIDATION STATE ==========
  // Tracks validation errors and warnings for user feedback
  const [validationErrors, setValidationErrors] = useState({
    cache: null,           // Critical: No cache data available
    cycles: null,          // Warning: No cycles found for category
    assets: null,          // Warning: No assets found
    scenarios: null,       // Warning: No scenarios found
    indications: null,     // Warning: No indications found
    actuals: null,         // Info: No actuals found (optional)
    comparator: null,      // Info: No comparator cycle found
    planCycle: null,       // Info: No plan cycle found
    reviewData: null,      // Critical: No review data generated
    forecastIds: null      // Critical: No forecast IDs found
  });

  // ========== INITIAL FILTER STATE ==========
  // Single source of truth for a fully-reset filters object.
  // Every place that resets dropdowns MUST use this constant so that no
  // field silently survives across category / sub-category changes.
  const INITIAL_FILTERS = {
    scenarioStatus: "",   // Scenario Status — FIRST filter
    cycle: "",            // Forecast Cycle
    comparator: "",       // Comparator / previous cycle
    planCycle: "",        // Plan Cycle field
    asset: "",            // Asset
    scenarioName: "",     // Scenario Name (for aggregators)
    indication: [],       // Array for multi-select indications
    actualsScenario: "",  // Actuals scenario
    baseYear: "",         // Base year
    // ── Cycle Comparison only ──────────────────────
    comparatorScenarioStatus: "",  // Comparator Scenario Status (CC deck only)
    comparatorScenarioName: "",    // Comparator Scenario Name (CC deck only)
  };

  const [filters, setFilters] = useState(INITIAL_FILTERS);

  // Store filtered submissions and review data for API body generation
  const [filteredSubmissionsData, setFilteredSubmissionsData] = useState(null);

  const [numPages, setNumPages] = useState(null);
  const [selectedSlideIds, setSelectedSlideIds] = useState(new Set());
  const [activeSlideId, setActiveSlideId] = useState(1);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [loadingReportId, setLoadingReportId] = useState(null); // Track which report is being loaded for view
  const [downloadingReportId, setDownloadingReportId] = useState(null); // Track which report is being downloaded
  const [collapsedGroups, setCollapsedGroups] = useState(new Set(['introduction', 'leadership-summary', 'brand-summary', 'indication', 'other'])); // Start with all groups collapsed for better performance
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [showControls, setShowControls] = useState(true); // Auto-hide controls state
  const [windowHeight, setWindowHeight] = useState(window.innerHeight);
  const containerRef = useRef(null);
  const previewWrapperRef = useRef(null);
  const hideControlsTimeoutRef = useRef(null);
  const [previewFilters, setPreviewFilters] = useState({
    slideType: [],
    indication: [],
    section: []
  });

  // Slide Tags for filtering
  const [slideTags, setSlideTags] = useState({});
  const [availableFilterOptions, setAvailableFilterOptions] = useState({
    types: [],
    indications: [],
    sections: []
  });

  // Help modal state
  const [showHelpModal, setShowHelpModal] = useState(false);

  // Template modal state
  const [showTemplateModal, setShowTemplateModal] = useState(false);

  // Success modal state
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [generatedReportId, setGeneratedReportId] = useState(null);

  // Report Name modal state (shown before generating report)
  const [showReportNameModal, setShowReportNameModal] = useState(false);
  const [reportNameInput, setReportNameInput] = useState("");

  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });

  // Resizable divider state
  const [thumbnailWidth, setThumbnailWidth] = useState(0); // 0 means use CSS default
  const thumbnailsRef = useRef(null);
  const splitViewRef = useRef(null);

  // State to trigger re-render for sub-category alignment
  const [alignmentKey, setAlignmentKey] = useState(0);

  // Update preview size when wrapper changes
  useLayoutEffect(() => {
    if (!previewWrapperRef.current) return;
    const updateSize = () => {
      if (previewWrapperRef.current) {
        setPreviewSize({
          width: previewWrapperRef.current.clientWidth,
          height: previewWrapperRef.current.clientHeight
        });
      }
    };
    // Initial and debounced/throttled resize could be better but direct is fine for now
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(previewWrapperRef.current);
    return () => ro.disconnect();
  }, [step, isFullScreen]);

  // Auto-hide controls in fullscreen mode
  useEffect(() => {
    if (!isFullScreen) {
      setShowControls(true);
      return;
    }

    const handleMouseMove = () => {
      setShowControls(true);

      // Clear existing timeout
      if (hideControlsTimeoutRef.current) {
        clearTimeout(hideControlsTimeoutRef.current);
      }

      // Set new timeout to hide controls after 3 seconds
      hideControlsTimeoutRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000);
    };

    // Show controls initially
    setShowControls(true);

    // Set initial timeout
    hideControlsTimeoutRef.current = setTimeout(() => {
      setShowControls(false);
    }, 3000);

    // Add mouse move listener
    window.addEventListener('mousemove', handleMouseMove);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      if (hideControlsTimeoutRef.current) {
        clearTimeout(hideControlsTimeoutRef.current);
      }
    };
  }, [isFullScreen]);

  // Cleanup PDF resources when leaving preview step
  useEffect(() => {
    return () => {
      // When unmounting or leaving step 1, help release PDF memory
      if (step !== 1) {
        // Force cleanup of any cached PDF data
        const canvases = document.querySelectorAll('.react-pdf__Page__canvas');
        canvases.forEach(canvas => {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
          }
        });
      }
    };
  }, [step]);

  // Load submission tracking cache on mount
  useEffect(() => {
    const loadCache = async () => {
      try {
        setIsLoadingCache(true);
        setCacheError(null);

        // Try to read from cache first
        const cached = getSubmissionTrackingCache();

        if (cached) {

          setCacheData(cached);
          setIsLoadingCache(false);
          return;
        }

        // If no cache, fetch from API

        const token = await getAccessToken();
        const attrs = await getUserAttributes();
        const email = attrs?.email;

        if (token && email) {
          await fetchAndCacheSubmissionTracking(token, email);

          // Read from cache after API call
          const freshCache = getSubmissionTrackingCache();
          if (freshCache) {

            setCacheData(freshCache);
          } else {
            throw new Error('Failed to load cache after API call');
          }
        } else {
          throw new Error('Missing authentication token or email');
        }
      } catch (error) {
        console.error('[ReportAutomation] Failed to load cache:', error);
        setCacheError(error.message || 'Failed to load forecast cycles');
      } finally {
        setIsLoadingCache(false);
      }
    };

    loadCache();
  }, []);

  // Fetch report history when entering History step
  useEffect(() => {
    if (step === 1) {
      const fetchHistory = async () => {
        setIsLoadingHistory(true);

        // Try to load from localStorage first for instant display
        // Check both 'api_cache:report_history' and legacy 'report_history_cache' keys
        let cachedHistory = localStorage.getItem('api_cache:report_history');
        if (!cachedHistory) {
          cachedHistory = localStorage.getItem('report_history_cache');
        }

        if (cachedHistory) {
          try {
            let parsed;

            // Try to decompress first (for new compressed data)
            try {
              const decompressed = AppCompression.decompress(cachedHistory);
              if (decompressed) {
                parsed = JSON.parse(decompressed);
              }
            } catch (decompressError) {
              // Decompression failed, will try uncompressed below
            }

            // If decompression failed, try parsing raw (backward compatibility)
            if (!parsed) {
              parsed = JSON.parse(cachedHistory);
            }

            setReportHistory(parsed);
            setIsLoadingHistory(false);
            // Don't return - continue to fetch fresh data from API in background
          } catch (parseError) {
            // If parsing fails, continue to API fetch
          }
        }

        // Always fetch from API to get fresh data (even if cache exists)
        try {
          const token = await getAccessToken();
          if (!token) {
            setIsLoadingHistory(false);
            return;
          }

          // Get user ID from cache
          const userId = await getUserIdFromCache();
          if (!userId) {
            console.warn('[ReportAutomation] No user ID found, cannot fetch report history');
            setIsLoadingHistory(false);
            return;
          }

          const history = await getReportHistory(token, userId);


          if (Array.isArray(history)) {
            setReportHistory(history);
            setLastHistoryUpdate(new Date());
            setNextUpdateCountdown(10);
            // Save to localStorage with compression
            const compressed = AppCompression.compress(JSON.stringify(history));
            localStorage.setItem('api_cache:report_history', compressed);

          } else {
            console.warn('[ReportAutomation] History is not an array:', history);
          }
        } catch (error) {
          console.error('[ReportAutomation] Error fetching history:', error);
        } finally {
          setIsLoadingHistory(false);
        }
      };

      const refreshHistoryFromAPI = async () => {
        try {
          const token = await getAccessToken();
          if (!token) return;

          // Get user ID from cache
          const userId = await getUserIdFromCache();
          if (!userId) {
            console.warn('[ReportAutomation] No user ID found, cannot refresh report history');
            return;
          }

          const history = await getReportHistory(token, userId);


          if (Array.isArray(history)) {
            setReportHistory(history);
            setLastHistoryUpdate(new Date());
            setNextUpdateCountdown(10);
            // Save to localStorage with compression
            const compressed = AppCompression.compress(JSON.stringify(history));
            localStorage.setItem('api_cache:report_history', compressed);

          } else {
            console.warn('[ReportAutomation] Refresh - history is not an array:', history);
          }
        } catch (error) {
          console.error('[ReportAutomation] Error refreshing history:', error);
        }
      };

      // Initial load
      fetchHistory();

      // Set up 10-second interval to refresh from API
      const intervalId = setInterval(() => {
        refreshHistoryFromAPI();
      }, 10 * 1000); // 10 seconds in milliseconds

      // Cleanup interval on unmount or when step changes
      return () => clearInterval(intervalId);
    }
  }, [step]);

  // Countdown timer for next update
  useEffect(() => {
    if (step === 1) {
      const countdownInterval = setInterval(() => {
        setNextUpdateCountdown(prev => {
          if (prev <= 1) {
            return 10; // Reset to 10 when it reaches 0
          }
          return prev - 1;
        });
      }, 1000); // Update every second

      return () => clearInterval(countdownInterval);
    }
  }, [step]);

  // Save report history to localStorage whenever it changes
  useEffect(() => {

    if (reportHistory.length > 0) {
      try {
        const compressed = AppCompression.compress(JSON.stringify(reportHistory));
        localStorage.setItem('api_cache:report_history', compressed);

      } catch (e) {
        console.warn('[ReportAutomation] localStorage quota exceeded, pruning old entries');
        try {
          // Keep only the most recent 15 entries and retry
          const trimmed = reportHistory.slice(0, 15);
          const compressed = AppCompression.compress(JSON.stringify(trimmed));
          localStorage.setItem('api_cache:report_history', compressed);
        } catch {
          // Still too large — remove the cache entirely so the app doesn't crash
          localStorage.removeItem('api_cache:report_history');
          console.warn('[ReportAutomation] Cleared report_history cache after quota failure');
        }
      }
    }
  }, [reportHistory]);

  // --- Handlers ---

  // Track window resize to adjust PDF height in full screen
  useEffect(() => {
    const handleResize = () => setWindowHeight(window.innerHeight);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Sync internal state with browser fullscreen state (e.g. user presses ESC)
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullScreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  // Update alignment when category or sub-category changes
  useEffect(() => {
    if (selectedCategory) {
      // Trigger re-render to update alignment key
      setAlignmentKey(prev => prev + 1);
    }
  }, [selectedCategory, selectedSubCategory]);

  // Keyboard navigation for slides
  useEffect(() => {
    if (step !== 2) return; // Step 2 is the preview page

    const handleKeyDown = (e) => {
      // Full Screen: Left/Right to navigate
      if (isFullScreen) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          handlePrevSlide();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          handleNextSlide();
        }
      }
      // Normal View: Up/Down to navigate, Left/Right for Groups
      else {
        if (e.key === "ArrowUp") {
          e.preventDefault();
          handlePrevSlide();
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          handleNextSlide();
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          // Collapse the section containing the active slide
          const group = MOCK_GROUPS.find(g => activeSlideId >= g.pageStart && activeSlideId <= g.pageEnd);
          const groupId = group ? group.id : "other";
          if (!collapsedGroups.has(groupId)) {
            setCollapsedGroups(prev => new Set([...prev, groupId]));
          }
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          // Expand the section containing the active slide
          const group = MOCK_GROUPS.find(g => activeSlideId >= g.pageStart && activeSlideId <= g.pageEnd);
          const groupId = group ? group.id : "other";
          if (collapsedGroups.has(groupId)) {
            setCollapsedGroups(prev => {
              const next = new Set(prev);
              next.delete(groupId);
              return next;
            });
          }
        }
      }

      if (e.key === "Enter" || e.key === " " || e.key === "Space") {
        e.preventDefault();
        // Only toggle selection for non-completed reports
        if (currentReport?.status !== "Completed") {
          toggleSlide(activeSlideId);
        }
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        togglePresentationMode();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [step, numPages, activeSlideId, selectedSlideIds, collapsedGroups, isFullScreen]);

  // Scroll active thumbnail into view
  useEffect(() => {
    if (step === 2 && activeSlideId) { // Step 2 is the preview page
      const activeThumbnail = document.getElementById(`thumbnail-${activeSlideId}`);
      if (activeThumbnail) {
        activeThumbnail.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest', // 'nearest' is often better than 'center' for lists to avoid unnecessary scrolling if already visible
        });
      }
    }
  }, [activeSlideId, step]);

  // Close help modal on Escape key
  useEffect(() => {
    if (!showHelpModal) return;

    const handleEscapeKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setShowHelpModal(false);
      }
    };

    window.addEventListener("keydown", handleEscapeKey);
    return () => window.removeEventListener("keydown", handleEscapeKey);
  }, [showHelpModal]);

  // Close template modal on Escape key
  useEffect(() => {
    if (!showTemplateModal) return;

    const handleEscapeKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setShowTemplateModal(false);
      }
    };

    window.addEventListener("keydown", handleEscapeKey);
    return () => window.removeEventListener("keydown", handleEscapeKey);
  }, [showTemplateModal]);

  // MBR Deck: Auto-select Locked status when MBR category is selected
  useEffect(() => {
    if (selectedCategory?.id === "mbr" && filters.scenarioStatus !== "Locked") {
      const lockedStatus = getScenarioStatuses().find(s => s.toLowerCase() === "locked");
      if (lockedStatus) {
        setFilters(prev => ({ ...prev, scenarioStatus: lockedStatus }));

      }
    }
  }, [selectedCategory]);

  const togglePresentationMode = () => {
    if (!document.fullscreenElement) {
      if (containerRef.current) {
        containerRef.current.requestFullscreen().catch(err => {
          console.error(`Error attempting to enable fullscreen: ${err.message}`);
        });
      }
    } else {
      document.exitFullscreen();
    }
  };

  const handleCategorySelect = (category) => {
    setSelectedCategory(category);
    // Don't change step - stay on the same page
    setSelectedSubCategory(null); // Reset sub-category when changing category
    // Reset ALL filters when changing category — use INITIAL_FILTERS to guarantee
    // every field (including scenarioStatus, scenarioName, actualsScenario) is cleared
    setFilters(INITIAL_FILTERS);
    setConfigStep(0);                    // Back to dropdowns view
    setFilteredSubmissionsData(null);    // Discard stale review data
    setValidationErrors({               // Clear all validation banners
      cache: null, cycles: null, assets: null, scenarios: null,
      indications: null, actuals: null, comparator: null,
      planCycle: null, reviewData: null, forecastIds: null
    });

    // Auto-select sub-category if there's only one option
    if (category.subCategories && category.subCategories.length === 1) {
      setSelectedSubCategory(category.subCategories[0]);
    }
  };

  const handleSubCategorySelect = (subCategory) => {
    setSelectedSubCategory(subCategory);
    // Don't change step - stay on the same page
    // Reset all filters when switching sub-categories so stale values don't persist
    setFilters(INITIAL_FILTERS);
    setConfigStep(0);
    setFilteredSubmissionsData(null);
  };

  // Dynamic scenario status options - Show all statuses
  const activeScenarioStatusOptions = useMemo(() => {
    return getScenarioStatuses();
  }, [cacheData]);

  const reviewTableData = useMemo(() => {
    const result = buildReviewTableData(filters, selectedCategory?.id);
    // Store filtered data for API body generation
    setFilteredSubmissionsData(result.filteredData);
    return result.tableData;
  }, [
    filters.scenarioStatus,
    filters.cycle,
    filters.comparator,
    filters.planCycle,
    filters.asset,
    filters.indication,
    filters.actualsScenario,
    filters.comparatorScenarioStatus,
    filters.comparatorScenarioName,
    selectedCategory?.id,
    cacheData
  ]);

  const activeCycleOptions = useMemo(() => {
    const allCycles = getCyclesFromCache();

    if (!selectedCategory || allCycles.length === 0) {
      return [];
    }

    // First filter by category type
    const catId = selectedCategory.id;
    let categoryFilteredCycles = allCycles;

    // Use rule-based filtering instead of hardcoded conditional logic
    const term = getCycleFilterTerm(catId);
    const rule = getDeckRule(catId);

    if (term) {
      categoryFilteredCycles = categoryFilteredCycles.filter(c => c.includes(term));
    }

    if (rule.excludeActualsFromCycles) {
      categoryFilteredCycles = categoryFilteredCycles.filter(c => !c.toLowerCase().includes("actuals"));
    }

    // Then filter by data availability if scenarioStatus OR asset is selected
    if (!filters.scenarioStatus && !filters.asset) {
      // Still need to exclude comparator if selected
      return filters.comparator
        ? categoryFilteredCycles.filter(c => c !== filters.comparator)
        : categoryFilteredCycles;
    }

    const cache = getSubmissionTrackingCache();
    if (!cache) return categoryFilteredCycles;

    const submissions = cache?.submissions || [];

    // Get cycles that have data for selected criteria
    const cyclesWithData = [...new Set(
      submissions
        .filter(s => {
          const matchesStatus = filters.scenarioStatus ? (s.status || "") === filters.scenarioStatus : true;
          // Optionally filter by asset if it's selected
          const matchesAsset = filters.asset ? (s.asset || "") === filters.asset : true;
          return matchesStatus && matchesAsset;
        })
        .map(s => s.cycle_name || s.cycle || "")
        .filter(Boolean)
    )];

    let finalOptions = categoryFilteredCycles.filter(c => cyclesWithData.includes(c));

    // Exclude comparator cycle if selected (for decks with custom comparators)
    if (rule.hasCustomComparator && filters.comparator) {
      finalOptions = finalOptions.filter(c => c !== filters.comparator);
    }

    return finalOptions;
  }, [selectedCategory, filters.scenarioStatus, filters.asset, filters.comparator, cacheData]);

  // Dynamic comparator options (same as cycle options)
  const activeComparatorOptions = useMemo(() => {
    const allCycles = getCyclesFromCache();

    if (!selectedCategory || allCycles.length === 0) {
      return allCycles;
    }

    const catId = selectedCategory.id;
    const rule = getDeckRule(catId);
    if (catId === "mbr" || rule.hasCustomComparator) return allCycles;

    // Filter logic based on Category ID - Same as Forecast Cycle
    let term = getCycleFilterTerm(catId);

    if (!term) return allCycles;
    return allCycles.filter(c => c.includes(term));
  }, [selectedCategory, cacheData]);

  // Dynamic asset options based on scenarioStatus to show only assets with AGGREGATOR data
  // EXCEPTION: I-DXd doesn't have aggregator, so include it separately if it has direct submissions
  // EXCLUSION: Don't show I-DXd for LE and MBR categories
  const activeAssetOptions = useMemo(() => {
    if (!filters.scenarioStatus) return [];

    const cache = getSubmissionTrackingCache();
    if (!cache) return [];

    const submissions = cache?.submissions || [];

    // Get unique assets that have AGGREGATOR data for selected status
    const assetsWithAggregator = [...new Set(
      submissions
        .filter(s => {
          const matchesStatus = (s.status || "") === filters.scenarioStatus;
          const isAggregator = (s.model_type || "").toUpperCase() === "AGGREGATOR";
          return matchesStatus && isAggregator;
        })
        .map(s => s.asset || "")
        .filter(Boolean)
    )];

    // I-DXd EXCEPTION: Check for I-DXd direct submissions (no aggregator)
    // BUT exclude I-DXd if the deck rule specifies it
    const categoryId = selectedCategory?.id;
    const excludeIDXd = getDeckRule(categoryId).excludeAssets.includes("I-DXd");

    const hasIDXdSubmissions = !excludeIDXd && submissions.some(s => {
      const matchesStatus = (s.status || "") === filters.scenarioStatus;
      const isIDXd = (s.asset || "") === "I-DXd";
      return matchesStatus && isIDXd;
    });

    // Combine assets: those with aggregators + I-DXd if it has direct submissions (and not excluded)
    const allAssets = [...assetsWithAggregator];
    if (hasIDXdSubmissions && !allAssets.includes("I-DXd")) {
      allAssets.push("I-DXd");
    }

    return allAssets.sort();
  }, [filters.scenarioStatus, selectedCategory, cacheData]);

  // Dynamic scenario name options based on scenarioStatus, cycle, and asset
  const activeScenarioNameOptions = useMemo(() => {
    if (!filters.scenarioStatus || !filters.cycle || !filters.asset) return [];
    return getAggregatorScenarioNames(filters.scenarioStatus, filters.cycle, filters.asset);
  }, [filters.scenarioStatus, filters.cycle, filters.asset, cacheData]);

  // Dynamic indication options based on scenario status, cycle, and asset
  // Note: scenarioName is optional - not all categories require it
  const activeIndicationOptions = useMemo(() => {
    if (!filters.scenarioStatus || !filters.cycle || !filters.asset) return [];

    const assetIndiMap = getAssetIndicationsForCycle(filters.cycle, filters.scenarioStatus, filters.asset);
    return assetIndiMap[filters.asset] || [];
  }, [filters.scenarioStatus, filters.cycle, filters.asset, cacheData]);

  // Dynamic actuals scenario options based on selected asset
  const activeActualsScenarioOptions = useMemo(() => {
    if (!filters.asset) return [];
    return getActualsScenarios(filters.asset);
  }, [filters.asset, cacheData]);

  // ── Cycle Comparison: Comparator-side useMemos ──────────────────────────

  // All scenario statuses for the comparator side (same source as primary)
  const activeComparatorScenarioStatusOptions = useMemo(() => {
    return getScenarioStatuses();
  }, [cacheData]);

  // All available cycles for the comparator side
  const activeComparatorCycleOptions = useMemo(() => {
    let allCycles = getCyclesFromCache();

    if (allCycles.length === 0) {
      return [];
    }

    // CC Requirement: Ignore Actuals in comparator as well
    // CC Requirement: Comparator cycle cannot be the same as primary cycle
    allCycles = allCycles.filter(c =>
      !c.toLowerCase().includes("actuals") &&
      c !== filters.cycle
    );

    // Filter by data availability if scenarioStatus OR asset is selected
    if (!filters.comparatorScenarioStatus && !filters.asset) {
      return allCycles;
    }

    const cache = getSubmissionTrackingCache();
    if (!cache) return allCycles;

    const submissions = cache?.submissions || [];

    // Get cycles that have data for selected comparator criteria
    const cyclesWithData = [...new Set(
      submissions
        .filter(s => {
          const matchesStatus = filters.comparatorScenarioStatus ? (s.status || "") === filters.comparatorScenarioStatus : true;
          // Use asset filter if selected (CC mirrors primary asset)
          const matchesAsset = filters.asset ? (s.asset || "") === filters.asset : true;
          return matchesStatus && matchesAsset;
        })
        .map(s => s.cycle_name || s.cycle || "")
        .filter(Boolean)
    )];

    return allCycles.filter(c => cyclesWithData.includes(c));
  }, [filters.comparatorScenarioStatus, filters.cycle, filters.asset, cacheData]);

  // Scenario names for the comparator side, based on its own status + cycle + asset
  const activeComparatorScenarioNameOptions = useMemo(() => {
    if (!filters.comparatorScenarioStatus || !filters.comparator || !filters.asset) return [];
    return getAggregatorScenarioNames(filters.comparatorScenarioStatus, filters.comparator, filters.asset);
  }, [filters.comparatorScenarioStatus, filters.comparator, filters.asset, cacheData]);

  // Log actuals scenario metadata when asset changes
  useEffect(() => {
    if (!filters.asset) return;

    const cache = getSubmissionTrackingCache();
    if (!cache) return;

    const submissions = cache?.submissions || [];

    // Filter submissions for actuals cycle and selected asset
    const actualsSubmissions = submissions.filter(s => {
      const cycleName = (s.cycle_name || s.cycle || "").toLowerCase();
      const asset = s.asset || "";
      return cycleName.includes("actuals") && asset === filters.asset;
    });



    // If a specific actuals scenario is selected, log its metadata specifically
    if (filters.actualsScenario) {
      const selectedActualsSubmissions = actualsSubmissions.filter(s =>
        (s.scenario_name || s.scenario || "") === filters.actualsScenario
      );

      const scenarioMetadata = selectedActualsSubmissions.map(s => ({
        scenarioName: s.scenario_name || s.scenario,
        savedAt: s.saved_at || s.updated_at || s.forecast_last_updated,
        savedBy: s.saved_by || s.owner || s.created_by,
        status: s.status,
        forecastId: s.forecast_id || s.id,
        cycleName: s.cycle_name || s.cycle,
        asset: s.asset
      }));


    }

  }, [filters.asset, filters.actualsScenario, cacheData]);

  /**
   * Clear specific validation errors
   * @param {Array<string>} errorKeys - Keys of errors to clear
   */
  const clearValidationErrors = (errorKeys) => {
    setValidationErrors(prev => {
      const updated = { ...prev };
      errorKeys.forEach(key => {
        updated[key] = null;
      });
      return updated;
    });
  };

  /**
   * Set a validation error or warning message
   * @param {string} key - Error key
   * @param {string} message - Error message
   * @param {string} type - 'error', 'warning', or 'info'
   */
  const setValidationError = (key, message, type = 'error') => {
    setValidationErrors(prev => ({
      ...prev,
      [key]: message ? { message, type } : null
    }));
  };

  const handleFilterChange = (key, value) => {
    setFilters(prev => {
      let updates = { [key]: value };

      // Cascade: If scenarioStatus changes, reset everything
      if (key === "scenarioStatus") {
        updates.cycle = "";
        updates.comparator = "";
        updates.planCycle = "";
        updates.asset = "";
        updates.scenarioName = "";
        updates.indication = [];
        updates.actualsScenario = "";
        // Also reset CC comparator fields when primary status changes
        updates.comparatorScenarioStatus = "";
        updates.comparatorScenarioName = "";
        setConfigStep(0); // Reset to dropdowns view

        // Clear validation errors when status changes
        clearValidationErrors(['cycles', 'assets', 'scenarios', 'indications', 'actuals', 'comparator', 'planCycle']);
      }

      // When cycle changes, reset downstream fields
      // MBR: Forecast Cycle comes AFTER Asset & Actuals in the flow,
      // so do NOT reset asset, actuals, or indication when cycle changes for MBR.
      if (key === "cycle") {
        if (selectedCategory?.id !== "mbr") {
          updates.asset = "";
          updates.scenarioName = "";
          updates.indication = [];
          setConfigStep(0); // Reset to dropdowns view

          // Clear related validation errors
          clearValidationErrors(['assets', 'scenarios', 'indications']);
        }

        // If primary cycle changes to match current comparator cycle (prev), reset comparator
        if (getDeckRule(selectedCategory?.id).hasCustomComparator && value === prev.comparator) {
          updates.comparator = "";
          updates.comparatorScenarioName = "";
        }
      }

      // CC: When comparatorScenarioStatus changes, reset cycle and name downstream
      if (key === "comparatorScenarioStatus") {
        updates.comparator = "";
        updates.comparatorScenarioName = "";
      }

      // CC: When comparator (cycle) changes, reset scenario name downstream
      if (key === "comparator") {
        updates.comparatorScenarioName = "";
      }

      // When asset changes, reset scenarioName, indication, and actualsScenario
      if (key === "asset") {
        updates.scenarioName = "";
        updates.indication = [];
        updates.actualsScenario = ""; // Reset actuals scenario when asset changes
        setConfigStep(0); // Reset to dropdowns view

        // ========== I-DXd EXCEPTION: I-DXd has NO actuals scenarios ==========
        // Clear actuals validation for I-DXd since it doesn't have actuals
        if (value === "I-DXd") {
          clearValidationErrors(['actuals']);
        }

        // Clear related validation errors
        clearValidationErrors(['scenarios', 'indications']);

        // Auto-select all indications when asset is selected based on deck rules
        if (getDeckRule(selectedCategory?.id).indicationAutoAll && value) {
          const assetIndiMap = getAssetIndicationsForCycle(prev.cycle, prev.scenarioStatus, value);
          const allIndications = assetIndiMap[value] || [];
          updates.indication = allIndications;

        }
      }

      // When scenarioName changes, auto-select all indications for that scenario (if applicable)
      if (key === "scenarioName" && value) {
        const assetIndiMap = getAssetIndicationsForCycle(prev.cycle, prev.scenarioStatus, prev.asset);
        const newAssetOptions = assetIndiMap[prev.asset] || [];

        // Auto-select all options for the selected scenario
        updates.indication = newAssetOptions;
        setConfigStep(0); // Reset to dropdowns view
      }

      // Handle multi-select indication logic
      if (key === "indication") {
        const currentIndications = prev.indication || [];
        const assetIndiMap = getAssetIndicationsForCycle(prev.cycle);
        const allOptions = (assetIndiMap[prev.asset] || []).filter(opt => opt !== "ALL");
        const isAllSelected = allOptions.length > 0 && allOptions.every(opt => currentIndications.includes(opt));

        // If clicking "ALL"
        if (value === "ALL") {
          // If everything is selected (checking specific options), clicking ALL unselects everything
          if (isAllSelected) {
            updates.indication = [];
          } else {
            // Otherwise, select ALL + all specific options
            updates.indication = ["ALL", ...allOptions];
          }
        } else {
          // Clicking a specific indication
          let newIndications;

          if (currentIndications.includes(value)) {
            // Deselect this indication
            newIndications = currentIndications.filter(ind => ind !== value && ind !== "ALL");
            // Allow empty selection
          } else {
            // Select this indication
            newIndications = currentIndications.filter(ind => ind !== "ALL");
            newIndications.push(value);

            // Check if all specific options are now selected
            const allSpecificSelected = allOptions.every(opt => newIndications.includes(opt));
            if (allSpecificSelected) {
              // Auto-select "ALL" when all specific options are selected
              newIndications = ["ALL", ...allOptions];
            }
          }

          updates.indication = newIndications;
        }
      }

      if (key === "cycle") {
        const deckRule = getDeckRule(selectedCategory?.id);

        // ========== AUTOMATED COMPARATOR LOGIC ==========
        // GUARD: Skip automated comparator selection for decks with custom comparators.
        // These decks allow users to manually select any cycle for comparison.
        if (deckRule.hasCustomComparator) {
          // Do nothing automated for comparator here
        } else {
          // Find the previous cycle of the same type (LE, AF, or Plan)
          let automatedComparator = "";

          // AF cycles with numbering (e.g. "CY25 AF1", "CY25 AF2"):
          // Derive the previous cycle directly from the naming convention.
          // AF1 is first chronologically, AF2 is second within a year.
          //   CY25 AF2 → previous is CY25 AF1 (same year, decrement AF number)
          //   CY25 AF1 → previous is CY24 AF2 (previous year, last AF cycle)
          const afMatch = value.match(/^([FC]Y)(\d{2})\s*AF\s*(\d+)$/i);
          if (afMatch) {
            const prefix = afMatch[1].toUpperCase(); // "CY"
            const year = parseInt(afMatch[2], 10);   // 25
            const afNum = parseInt(afMatch[3], 10);   // 1 or 2

            let prevCycle;
            if (afNum > 1) {
              // CY25 AF2 → CY25 AF1
              prevCycle = `${prefix}${String(year).padStart(2, '0')} AF${afNum - 1}`;
            } else {
              // CY25 AF1 → CY24 AF2 (go to previous year, highest AF cycle)
              // Find the highest AF number for the previous year in available options
              const prevYearPrefix = `${prefix}${String(year - 1).padStart(2, '0')} AF`;
              const prevYearAFCycles = activeComparatorOptions
                .filter(c => c.startsWith(prevYearPrefix))
                .map(c => {
                  const m = c.match(/AF\s*(\d+)/i);
                  return m ? { name: c, num: parseInt(m[1], 10) } : null;
                })
                .filter(Boolean)
                .sort((a, b) => b.num - a.num); // descending by AF number

              if (prevYearAFCycles.length > 0) {
                prevCycle = prevYearAFCycles[0].name; // highest AF number from previous year
              }
            }

            // Verify this cycle exists in the available comparator options
            if (prevCycle && activeComparatorOptions.includes(prevCycle)) {
              automatedComparator = prevCycle;
            }

          } else {
            // LE / Plan / MBR cycles: use positional lookup (sorted newest → oldest)
            // The "previous" chronological cycle is the NEXT item in the descending array.
            const idx = activeComparatorOptions.indexOf(value);
            if (idx !== -1 && idx + 1 < activeComparatorOptions.length) {
              automatedComparator = activeComparatorOptions[idx + 1];
            }

          }

          // VALIDATION: Check if the derived comparator cycle has Locked submissions.
          // Comparator cycles ALWAYS use Locked status when building the review table,
          // so if no Locked data exists, the comparator is useless.
          if (automatedComparator) {
            if (hasLockedSubmissionsForCycle(automatedComparator)) {
              // Locked data exists → show the cycle name (display-only)
              updates.comparator = automatedComparator;
              clearValidationErrors(['comparator']);
            } else {
              // Cycle exists in metadata but has NO Locked submissions → show dash + warn
              updates.comparator = "-";
              const deckType = selectedCategory?.label?.split(' ')[0] || 'current';
              setValidationError('comparator',
                `No Locked data found for ${automatedComparator}. Comparator will not be included.`,
                'warning'
              );
            }
          } else {
            // No previous cycle exists at all
            updates.comparator = "";
            const deckType = selectedCategory?.label?.split(' ')[0] || 'current';
            setValidationError('comparator',
              `No previous ${deckType} cycle found. Comparator will not be included.`,
              'warning'
            );
          }

          // Auto-populate Base Year from Cycle (e.g. FY23 -> 2023)
          const match = value.match(/([FC]Y)(\d{2})/);
          if (match && match[2]) {
            const yearShort = match[2];
            const fullYear = "20" + yearShort;
            if (MOCK_START_YEARS.includes(fullYear)) {
              updates.baseYear = fullYear;
            }

            // ========== AUTOMATED PLAN CYCLE LOGIC ==========
            // GUARD: Skip plan-cycle derivation entirely if not supported by the deck rule.
            // For example, the Plan deck IS the plan — there is no separate plan-cycle to compare against.
            // Sending "" ensures the API payload never includes "plan-cycle".
            if (selectedCategory && !deckRule.supportsPlanCycle) {
              updates.planCycle = "";
              clearValidationErrors(['planCycle']);
            } else {
              // LE, AF, MBR, Cycle Comparison: Auto-populate Plan cycle (e.g., FY25 Jan LE -> FY25 Plan)
              const planCycleCandidate = `FY${yearShort} Plan`;
              const availableCycles = getCyclesFromCache();

              if (availableCycles.includes(planCycleCandidate)) {
                // Cycle name exists — now validate it has Locked submissions
                if (hasLockedSubmissionsForCycle(planCycleCandidate)) {
                  updates.planCycle = planCycleCandidate;
                  clearValidationErrors(['planCycle']);
                } else {
                  // Cycle exists but no Locked data → show dash + warn
                  updates.planCycle = "-";
                  setValidationError('planCycle',
                    `No Locked data found for ${planCycleCandidate}. Plan comparison will not be available.`,
                    'warning'
                  );
                }
              } else {
                updates.planCycle = "";

                // VALIDATION: Warn if no matching plan cycle found (only if plan cycle is supported)
                if (selectedCategory && deckRule.supportsPlanCycle) {
                  setValidationError('planCycle',
                    `No Plan cycle found for FY${yearShort}. Plan comparison will not be available.`,
                    'warning'
                  );
                }
              }
            }
          }
        }
      }
      return { ...prev, ...updates };
    });
  };

  // ========== HANDLE REVIEW TABLE GENERATION ==========
  // Validates all selections and generates review data before showing review table
  const handleViewReview = () => {
    if (!isConfigComplete) {
      setValidationError('reviewData', 'Please complete all required selections before reviewing.', 'error');
      return;
    }

    // Clear previous review validation errors
    clearValidationErrors(['reviewData', 'forecastIds']);

    // ========== VALIDATION: Check if review data exists ==========
    if (!reviewTableData || reviewTableData.length === 0) {
      // Determine specific error message based on asset type
      const isIDXd = filters.asset === "I-DXd";
      const assetType = isIDXd ? "I-DXd direct submissions" : "aggregator submissions";

      setValidationError('reviewData',
        `No ${assetType} found for selected filters. Please verify:\n` +
        `- Status: ${filters.scenarioStatus}\n` +
        `- Cycle: ${filters.cycle}\n` +
        `- Asset: ${filters.asset}\n` +
        `- Scenario: ${filters.scenarioName}`,
        'error'
      );
      return;
    }

    // Move to review table view
    setConfigStep(1);
  };

  // Handle back from review to dropdowns
  const handleBackToConfig = () => {
    setConfigStep(0); // Back to dropdowns
  };

  /**
   * Generate a default report file name in the format:
   * DeckType_SubCategory_Asset_ForecastCycle-DD-MMM-YY
   */
  const generateDefaultReportName = () => {
    const deckLabel = selectedCategory?.label?.split(' ')[0] || 'Report';
    const subCatLabel = selectedSubCategory?.label?.replace(/[^a-zA-Z0-9]/g, '-') || 'General';
    const assetName = filters.asset || 'Asset';
    const forecastCycle = filters.cycle?.replace(/\s+/g, '-') || 'Cycle';
    const now = new Date();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dd = String(now.getDate()).padStart(2, '0');
    const mmm = months[now.getMonth()];
    const yy = String(now.getFullYear()).slice(-2);
    return `${deckLabel}_${subCatLabel}_${assetName}_${forecastCycle}-${dd}-${mmm}-${yy}`;
  };

  /**
   * Opens a modal for the user to enter/confirm the report name
   * before proceeding with report generation.
   */
  const handleGenerateReportClick = () => {
    const defaultName = generateDefaultReportName();
    setReportNameInput(defaultName);
    setShowReportNameModal(true);
  };

  /**
   * Called when user confirms the report name in the modal.
   * Proceeds with actual report generation.
   */
  const handleConfirmReportName = () => {
    setShowReportNameModal(false);
    handleNext(reportNameInput.trim() || generateDefaultReportName());
  };

  const handleNext = async (outputFileName) => {
    try {
      AppLogger.log('\n========== GENERATE REPORT: START ==========');

      // Set loading state
      setIsGeneratingReport(true);

      // Step 1: Generate UUID for request
      const requestUUID = generateUUID();
      AppLogger.log('[API Body] Generated Request UUID:', requestUUID);

      // Step 2: Fetch the current user's ID from cache
      const userId = await getUserIdFromCache();
      AppLogger.log('[API Body] User ID:', userId || 'Using fallback: 1');

      // Step 3: Validate filteredSubmissionsData
      if (!filteredSubmissionsData || !filteredSubmissionsData.reviewData || filteredSubmissionsData.reviewData.length === 0) {
        AppLogger.error('[API Body] ERROR: No filtered submissions data available');
        AppLogger.error('[API Body] filteredSubmissionsData:', filteredSubmissionsData);
        throw new Error('No data available to generate report. Please review your selections.');
      }

      AppLogger.log('[API Body] Filtered Submissions Data:', filteredSubmissionsData);
      AppLogger.log('[API Body] Number of cycles:', filteredSubmissionsData.cycles?.length);
      AppLogger.log('[API Body] Cycles:', filteredSubmissionsData.cycles);

      // Step 4: Extract forecast IDs from filteredSubmissionsData
      // Include both constituent forecast IDs AND aggregator forecast IDs
      // NOTE: For I-DXd asset, there are no aggregators - only direct submissions stored in constituents
      const constituentForecastIds = [];
      const aggregatorForecastIds = [];

      filteredSubmissionsData.cycles.forEach(cycleName => {
        // Get constituent forecast IDs (for I-DXd, these are direct submissions; for others, these are parsed constituents)
        const constituents = filteredSubmissionsData.constituents[cycleName] || [];
        AppLogger.log(`[API Body] Processing cycle "${cycleName}":`, constituents.length, 'constituents');

        constituents.forEach(constituent => {
          if (constituent.forecastId) {
            constituentForecastIds.push(constituent.forecastId);
          }
        });

        // Get aggregator forecast IDs (empty for I-DXd asset)
        const aggregators = filteredSubmissionsData.aggregators[cycleName] || [];
        AppLogger.log(`[API Body] Processing cycle "${cycleName}":`, aggregators.length, 'aggregators');

        aggregators.forEach(agg => {
          let aggForecastId = agg.forecast_id || agg.id;
          // Remove "forecast_" prefix if present
          if (typeof aggForecastId === 'string' && aggForecastId.startsWith('forecast_')) {
            aggForecastId = aggForecastId.replace(/^forecast_/, '');
          }
          if (aggForecastId) {
            aggregatorForecastIds.push(aggForecastId);
          }
        });
      });

      // Combine constituent and aggregator IDs
      const allForecastIds = [...constituentForecastIds, ...aggregatorForecastIds];

      // Remove duplicates
      const uniqueForecastIds = [...new Set(allForecastIds)];
      AppLogger.log('[API Body] Constituent forecast IDs:', constituentForecastIds.length);
      AppLogger.log('[API Body] Aggregator forecast IDs:', aggregatorForecastIds.length);
      AppLogger.log('[API Body] Total unique forecast IDs:', uniqueForecastIds.length);
      AppLogger.log('[API Body] Forecast IDs:', uniqueForecastIds);

      // ========== VALIDATION: Check if forecast IDs exist ==========
      if (uniqueForecastIds.length === 0) {
        AppLogger.error('[API Body] CRITICAL ERROR: No forecast IDs found');
        throw new Error('Cannot generate report: No forecast IDs found. Please contact support.');
      }

      // Step 5: Get actuals ID from actuals scenario
      let actualsId = null;
      if (filters.actualsScenario) {
        const cache = getSubmissionTrackingCache();
        if (cache) {
          const submissions = cache?.submissions || [];
          const actualsSubmission = submissions.find(s => {
            const cycleName = (s.cycle_name || s.cycle || "").toLowerCase();
            const scenarioName = (s.scenario_name || s.scenario || "");
            const asset = (s.asset || "");
            return cycleName.includes("actuals") &&
              scenarioName === filters.actualsScenario &&
              asset === filters.asset;
          });

          if (actualsSubmission) {
            actualsId = actualsSubmission.forecast_id || actualsSubmission.id || null;
            // Remove "forecast_" prefix if present
            if (typeof actualsId === 'string' && actualsId.startsWith('forecast_')) {
              actualsId = actualsId.replace(/^forecast_/, '');
            }
            AppLogger.log('[API Body] Found actuals ID:', actualsId);
          } else {
            AppLogger.warn('[API Body] Actuals scenario selected but no matching submission found');
          }
        }
      }

      // No fallback - actuals ID should be empty string if not found
      if (!actualsId) {
        actualsId = "";
        AppLogger.warn('[API Body] No actuals ID found - will send empty string');
      }

      // Step 6: Get deck-type and slide-group from mapping
      const categoryId = selectedCategory?.id;
      const subCategoryId = selectedSubCategory?.id;

      const deckTypeMapping = DECK_SLIDE_MAPPING[categoryId];
      const deckType = deckTypeMapping?.deckType || "LE_Deck";
      const slideGroup = deckTypeMapping?.subCategories?.[subCategoryId] || "Brand";

      AppLogger.log('[API Body] Category ID:', categoryId);
      AppLogger.log('[API Body] SubCategory ID:', subCategoryId);
      AppLogger.log('[API Body] Deck Type:', deckType);
      AppLogger.log('[API Body] Slide Group:', slideGroup);

      // Step 7: Process indication array
      // Note: "ALL" is a UI-only value - expand it to actual indication values for API
      let indicationArray = [];
      if (filters.indication && filters.indication.length > 0) {
        // Filter out "ALL" - it's just a UI selector
        // When "ALL" is selected, the array contains both "ALL" and all actual indications
        indicationArray = filters.indication
          .filter(ind => ind !== "ALL")
          .map(ind => mapIndicationForAPI(ind)); // Transform display values to API values

        if (indicationArray.length === 0) {
          AppLogger.warn('[API Body] "ALL" selected but no actual indications found');
        } else {
          AppLogger.log('[API Body] Indications count:', indicationArray.length);
          AppLogger.log('[API Body] Indications (mapped for API):', indicationArray);
        }
      } else {
        AppLogger.warn('[API Body] No indications selected');
      }

      // Step 8: Build the API payload
      const payload = {
        request_id: requestUUID,
        user_id: userId || 1,
        actuals_id: actualsId,
        forecast_ids: uniqueForecastIds,
        "data-id": requestUUID,
        "deck-type": deckType,
        "slide-group": slideGroup,
        indication: indicationArray,
        cycle: filters.cycle,
        asset: filters.asset,
        "base-year": parseInt(filters.baseYear) || new Date().getFullYear(),
        "cy-fy": getDeckRule(categoryId).hasCustomComparator ? "FY" : (filters.cycle?.startsWith("CY") ? "CY" : "FY"),
        output_file_name: outputFileName || generateDefaultReportName()
      };

      // Conditionally add comparator-cycle if it has a real value (not empty, not "-")
      if (filters.comparator && filters.comparator.trim() !== "" && filters.comparator.trim() !== "-") {
        payload["comparator-cycle"] = filters.comparator;
        AppLogger.log('[API Body] Comparator Cycle:', filters.comparator);
      }

      // Always include plan-cycle — send "" when no valid plan cycle exists OR if it's not supported by the deck
      const planCycleValue = (getDeckRule(categoryId).supportsPlanCycle && filters.planCycle && filters.planCycle.trim() !== "" && filters.planCycle.trim() !== "-")
        ? filters.planCycle
        : "";
      payload["plan-cycle"] = planCycleValue;
      AppLogger.log('[API Body] Plan Cycle:', planCycleValue || '(empty string)');

      // Step 9: QC - Log the complete payload
      AppLogger.log('\n========== API PAYLOAD - QUALITY CHECK ==========');
      AppLogger.log(JSON.stringify(payload, null, 2));
      AppLogger.log('\n[QC] Payload Validation:');
      AppLogger.log('  ✓ request_id:', payload.request_id ? '✓ Valid' : '✗ Missing');
      AppLogger.log('  ✓ user_id:', payload.user_id ? '✓ Valid' : '✗ Missing');
      AppLogger.log('  ✓ actuals_id:', payload.actuals_id ? '✓ Valid' : '✗ Missing');
      AppLogger.log('  ✓ forecast_ids count:', payload.forecast_ids?.length || 0);
      AppLogger.log('  ✓ deck-type:', payload["deck-type"]);
      AppLogger.log('  ✓ slide-group:', payload["slide-group"]);
      AppLogger.log('  ✓ indication count:', payload.indication?.length || 0);
      AppLogger.log('  ✓ cycle:', payload.cycle);
      AppLogger.log('  ✓ asset:', payload.asset);
      AppLogger.log('  ✓ base-year:', payload["base-year"]);
      AppLogger.log('  ✓ cy-fy:', payload["cy-fy"]);
      if (payload["comparator-cycle"]) AppLogger.log('  ✓ comparator-cycle:', payload["comparator-cycle"]);
      if (payload["plan-cycle"]) AppLogger.log('  ✓ plan-cycle:', payload["plan-cycle"]);
      AppLogger.log('  ✓ output_file_name:', payload.output_file_name);
      AppLogger.log('=================================================\n');

      // === QC: Console log the API body ===
      console.log('--- API PAYLOAD START ---');
      console.log(payload);
      console.log('--- API PAYLOAD END ---');
      // Create new report entry
      const newReportId = reportHistory.length + 1;
      const reportName = outputFileName || generateDefaultReportName();
      const currentDate = new Date();
      const formattedDate = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(currentDate.getDate()).padStart(2, '0')} ${String(currentDate.getHours()).padStart(2, '0')}:${String(currentDate.getMinutes()).padStart(2, '0')} ${currentDate.getHours() >= 12 ? 'PM' : 'AM'}`;

      const newReport = {
        id: newReportId,
        pptName: reportName,
        status: "Processing",
        generatedOn: formattedDate,
        requestUUID: requestUUID,
        pdfUrl: null,
        pptUrl: null,
        slides: [],
        configureFilters: {
          category: selectedCategory?.label || "",
          subCategory: selectedSubCategory?.label || "",
          asset: filters.asset || "",
          indication: filters.indication || [],
          cycle: filters.cycle || "",
          comparator: filters.comparator || "",
          planCycle: filters.planCycle || "",
          baseYear: filters.baseYear || ""
        },
        previewFilters: {
          slideType: [],
          indication: [],
          section: []
        }
      };

      // Add new report to history at the beginning
      setReportHistory(prev => [newReport, ...prev]);
      setGeneratedReportId(newReportId);

      // Show success modal
      setShowSuccessModal(true);

      // ========== API CALL TO BACKEND ==========
      // Call the generateReport API and update report status based on response
      try {
        const token = await getAccessToken();
        AppLogger.log('[API] Calling generateReport API...');
        AppLogger.log('[API] Request Body:', JSON.stringify(payload, null, 2));

        const apiResponse = await generateReport(token, payload);
        AppLogger.log('[API] Response received:', apiResponse);

        // Update the report with API response (PDF and PPT URLs)
        setReportHistory(prev => prev.map(r =>
          r.id === newReportId ? {
            ...r,
            status: "Ready",
            pdfUrl: apiResponse?.pdf_url || apiResponse?.pdfUrl || null,
            pptUrl: apiResponse?.ppt_url || apiResponse?.pptUrl || null
          } : r
        ));

        AppLogger.log('[API] Report generated successfully');

        // Navigate to history after successful generation
        setTimeout(() => {
          setStep(1); // Go to history page
        }, 1500);

      } catch (apiError) {
        AppLogger.error('[API] Error calling generateReport:', apiError);

        // Update report status to Failed
        setReportHistory(prev => prev.map(r =>
          r.id === newReportId ? { ...r, status: "Failed" } : r
        ));

        // Show error to user
        notify.error(`API Error: ${apiError.message || 'Failed to generate report. Please try again.'}`);

        // For development: Fallback to sample PDF on error (optional - can be removed)
        setTimeout(() => {
          setReportHistory(prev => prev.map(r =>
            r.id === newReportId ? {
              ...r,
              status: "Ready",
              pdfUrl: samplePDF,
              pptUrl: null
            } : r
          ));
          AppLogger.log(`[DEV] Report ${newReportId} updated with mock data (API failed)`);
        }, 5000);
      }

      AppLogger.log('========== GENERATE REPORT: END ==========\n');

    } catch (error) {
      AppLogger.error('[Generate Report] ERROR:', error);
      notify.error(`Error generating report: ${error.message}`);
    } finally {
      // Always reset loading state
      setIsGeneratingReport(false);
    }
  };

  const handleBack = () => {
    if (step === 2) {
      // Go back from preview to whichever page it was triggered from
      setStep(previousStep);
      // Reset preview filters and selection when leaving preview
      setPreviewFilters({
        slideType: [],
        indication: [],
        section: []
      });
      setSelectedSlideIds(new Set());
    } else if (step === 1) {
      // Go back from history to configuration
      setStep(0);
    } else if (step === 0) {
      // Reset everything when going back from configuration
      setSelectedCategory(null);
      setSelectedSubCategory(null);
      setFilters(INITIAL_FILTERS);
      setConfigStep(0);
      setFilteredSubmissionsData(null);
      setValidationErrors({
        cache: null, cycles: null, assets: null, scenarios: null,
        indications: null, actuals: null, comparator: null,
        planCycle: null, reviewData: null, forecastIds: null
      });
    }
  };

  const toggleRowExpansion = (id) => {
    setExpandedRows(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handlePreviewReport = async (reportId) => {
    // Find the report being previewed
    const report = reportHistory.find(r => r.id === reportId);

    if (!report) {
      return;
    }

    // If the report has a requestUUID and missing files (PDF or Tags), fetch them
    // Use local variables to track URLs across the fetch
    let finalPdfUrl = report.pdfUrl;
    let finalPptUrl = report.pptUrl;
    let finalTagsUrl = report.tagsUrl;

    if (report.requestUUID && (!report.pdfUrl || !report.tagsUrl)) {
      try {
        // Set loading state
        setLoadingReportId(reportId);

        // Get ID token and user email
        const idToken = await getIdToken();
        const userAttributes = await getUserAttributes();
        const userEmail = userAttributes?.email;

        if (!idToken || !userEmail) {
          setLoadingReportId(null);
          return;
        }

        // Call the API to get the report files
        const response = await getReportFiles(idToken, userEmail, report.requestUUID);


        // Parse the response to extract PDF and PPT URLs
        const presignedUrls = response?.['presigned urls']?.DOWNLOAD?.PowerPoint_Automation_DSI || {};

        // Find the PDF and PPT files
        let fetchedPdfUrl = null;
        let fetchedPptUrl = null;
        let fetchedTagsUrl = null;

        Object.entries(presignedUrls).forEach(([filename, url]) => {
          if (filename.endsWith('.pdf')) {
            fetchedPdfUrl = url;
          } else if (filename.endsWith('.pptx')) {
            fetchedPptUrl = url;
          } else if (filename.endsWith('.json')) {
            fetchedTagsUrl = url;
          }
        });

        // Update local variables for immediate use
        finalPdfUrl = fetchedPdfUrl || finalPdfUrl;
        finalPptUrl = fetchedPptUrl || finalPptUrl;
        finalTagsUrl = fetchedTagsUrl || finalTagsUrl;

        // Update the report in history with the fetched URLs
        setReportHistory(prev => prev.map(r =>
          r.id === reportId ? { ...r, pdfUrl: finalPdfUrl, pptUrl: finalPptUrl, tagsUrl: finalTagsUrl } : r
        ));

        // Update the local report object for preview
        report.pdfUrl = finalPdfUrl;
        report.pptUrl = finalPptUrl;
        report.tagsUrl = finalTagsUrl;

        // Clear loading state
        setLoadingReportId(null);

      } catch (error) {
        console.error("Error fetching report files:", error);
        setLoadingReportId(null);
        // Continue to preview even if fetch fails (might have partial data)
      }
    }

    // Create a preview version with all slides in Preview mode
    const previewReport = {
      ...report,
      pdfUrl: finalPdfUrl, // Explicitly use final values
      pptUrl: finalPptUrl,
      tagsUrl: finalTagsUrl,
      status: 'Ready', // Always use Preview mode (selectable)
      slides: [] // Empty array triggers showing all slides (handled by availableSlides logic)
    };

    setCurrentReport(previewReport);

    // Navigate to preview step
    setPreviousStep(step);
    setStep(2);
    // Reset selection when entering preview
    setSelectedSlideIds(new Set());
    setSlideTags({}); // Clear previous tags
    setAvailableFilterOptions({ types: [], indications: [], sections: [] }); // Clear options

    // Fetch tags if URL exists

    // Ensure we capture tagsUrl in the fetch block below if we haven't already.


    // Fetch and process tags if available
    // Fetch and process tags if available
    const targetTagsUrl = finalTagsUrl; // Use the final determined URL


    if (targetTagsUrl) {
      try {

        const tagsData = await fetchJsonFromUrl(targetTagsUrl);


        if (tagsData && tagsData.slides) {
          const tagsMap = {};
          const types = new Set();
          const indications = new Set();
          const sections = new Set();

          Object.keys(tagsData.slides).forEach(slideKey => {
            const slideNum = parseInt(slideKey);
            const t = tagsData.slides[slideKey].tags || {};

            // Extract tags based on new mapping:
            // Type -> Slide_Story
            // Indication -> Indication
            // Section -> SubCategory

            const bufTypes = t.Slide_Story || [];
            const bufInds = t.Indication || [];
            const bufSections = t.Subcategory || t.SubCategory || []; // Handle both cases for robustness

            tagsMap[slideNum] = {
              types: bufTypes,
              indications: bufInds,
              sections: bufSections
            };

            // Helper function to check if value should be excluded from filter options
            const shouldExclude = (value) => {
              const normalized = String(value).toLowerCase().trim();
              // Exclude "all", "breaker-all", and any value starting with "breaker-"
              return normalized === "all" ||
                normalized === "breaker-all" ||
                normalized.startsWith("breaker-") ||
                normalized === "breaker";
            };

            // Collect unique values for filters (exclude "ALL" and "BREAKER-*" patterns)
            bufTypes.forEach(x => !shouldExclude(x) && types.add(x));
            bufInds.forEach(x => !shouldExclude(x) && indications.add(x));
            bufSections.forEach(x => !shouldExclude(x) && sections.add(x));
          });

          setSlideTags(tagsMap);



          const uniqueTypes = Array.from(types).sort();
          const uniqueIndications = Array.from(indications).sort();
          const uniqueSections = Array.from(sections).sort();



          // Add "Select ALL" option to each filter type
          setAvailableFilterOptions({
            types: uniqueTypes.length > 0 ? ["Select ALL", ...uniqueTypes] : [],
            indications: uniqueIndications.length > 0 ? ["Select ALL", ...uniqueIndications] : [],
            sections: uniqueSections.length > 0 ? ["Select ALL", ...uniqueSections] : []
          });
        }
      } catch (e) {
        console.error("Failed to load tags json", e);
      }
    }

    // Set active slide to the first slide in the report
    if (report && report.slides !== undefined) {
      // Determine which sections have slides
      const groupsWithSlides = [];
      const slidesToCheck = report.status === "Ready" && report.slides.length === 0
        ? Array.from({ length: 65 }, (_, i) => i + 1) // Assume 65 slides for Ready with empty array
        : report.slides;

      // Set active slide to the first available slide
      if (slidesToCheck.length > 0) {
        setActiveSlideId(slidesToCheck[0]);
      } else {
        setActiveSlideId(1);
      }

      slidesToCheck.forEach(slideId => {
        const group = MOCK_GROUPS.find(g => slideId >= g.pageStart && slideId <= g.pageEnd);
        if (group && !groupsWithSlides.includes(group.id)) {
          groupsWithSlides.push(group.id);
        } else if (!group && !groupsWithSlides.includes("other")) {
          groupsWithSlides.push("other");
        }
      });

      // If only one section has slides, expand it
      if (groupsWithSlides.length === 1) {
        setCollapsedGroups(prev => {
          const next = new Set(prev);
          next.delete(groupsWithSlides[0]);
          return next;
        });
      } else if (groupsWithSlides.length > 1) {
        // Multiple sections: expand the first one, collapse the rest
        const firstGroup = groupsWithSlides[0];
        const allGroups = [...MOCK_GROUPS.map(g => g.id), "other"];

        setCollapsedGroups(prev => {
          const next = new Set(allGroups); // Collapse all
          next.delete(firstGroup); // Expand the first one
          return next;
        });
      }
    } else {
      setActiveSlideId(1);
    }
  };

  const handleDownloadReport = async (reportId) => {
    // Find the report to get its configuration
    const report = reportHistory.find(r => r.id === reportId);

    if (!report) {
      return;
    }

    // Set downloading state
    setDownloadingReportId(reportId);

    // If the report has a requestUUID and no pptUrl yet, fetch it from the API
    if (report.requestUUID && !report.pptUrl) {
      try {
        // Get ID token and user email
        const idToken = await getIdToken();
        const userAttributes = await getUserAttributes();
        const userEmail = userAttributes?.email;

        if (!idToken || !userEmail) {
          setDownloadingReportId(null);
          return;
        }

        // Call the API to get the report files
        const response = await getReportFiles(idToken, userEmail, report.requestUUID);


        // Parse the response to extract PDF and PPT URLs
        const presignedUrls = response?.['presigned urls']?.DOWNLOAD?.PowerPoint_Automation_DSI || {};

        // Find the PDF and PPT files
        let pdfUrl = null;
        let pptUrl = null;

        Object.entries(presignedUrls).forEach(([filename, url]) => {
          if (filename.endsWith('.pdf')) {
            pdfUrl = url;
          } else if (filename.endsWith('.pptx')) {
            pptUrl = url;
          }
        });

        // Update the report in history with the fetched URLs
        setReportHistory(prev => prev.map(r =>
          r.id === reportId ? { ...r, pdfUrl, pptUrl } : r
        ));

        // Update the local report object for download
        report.pdfUrl = pdfUrl;
        report.pptUrl = pptUrl;

      } catch (error) {
        setDownloadingReportId(null);
        return;
      }
    }

    // Generate filename from report name
    let filename = report.pptName || 'report';

    // Ensure .pptx extension
    if (!filename.toLowerCase().endsWith('.pptx')) {
      filename = `${filename}.pptx`;
    }


    try {
      // If PPT URL is available, download from URL
      if (report.pptUrl) {
        await downloadFromUrl(report.pptUrl, filename);
      } else {
        const blob = await downloadPresignedFile(samplePDF);

        // Create object URL from blob
        const blobUrl = URL.createObjectURL(blob);

        // Create download link
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename.replace('.pptx', '.pdf'); // Download as PDF if no PPT available
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();

        // Cleanup
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 100);
      }
    } catch (error) {
      // Silently fail
    } finally {
      // Clear downloading state
      setDownloadingReportId(null);
    }
  };

  const handleRetryReport = (reportId) => {
    // Find the report to retry
    const report = reportHistory.find(r => r.id === reportId);
    if (!report) return;

    // Update the report status to "Generating"
    setReportHistory(prev => prev.map(r =>
      r.id === reportId ? { ...r, status: "Generating" } : r
    ));

    // Simulate report generation (in production, this would call the API)
    setTimeout(() => {
      setReportHistory(prev => prev.map(r =>
        r.id === reportId ? { ...r, status: "Ready" } : r
      ));
    }, 3000);

    // TODO: When API is ready, make the actual API call here
    // Example:
    // try {
    //   const response = await fetch('/api/generate-report', {
    //     method: 'POST',
    //     headers: { 'Content-Type': 'application/json' },
    //     body: JSON.stringify({
    //       user_id: await getUserIdFromCache(),
    //       ...report.configureFilters
    //     })
    //   });
    //   const data = await response.json();
    //   // Handle response...
    // } catch (error) {
    //   console.error('Error retrying report:', error);
    //   setReportHistory(prev => prev.map(r => 
    //     r.id === reportId ? { ...r, status: "Failed" } : r
    //   ));
    // }
  };

  const toggleSlide = (id) => {
    setSelectedSlideIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    const availableSlidesSet = new Set(availableSlides);
    const allAvailableSelected = [...availableSlidesSet].every(id => selectedSlideIds.has(id));

    if (allAvailableSelected) {
      // Deselect all available slides
      setSelectedSlideIds(prev => {
        const next = new Set(prev);
        availableSlidesSet.forEach(id => next.delete(id));
        return next;
      });
    } else {
      // Select all available slides
      setSelectedSlideIds(prev => new Set([...prev, ...availableSlidesSet]));
    }
  };

  const handleDownload = async () => {
    if (selectedSlideIds.size === 0) {
      return;
    }

    setIsDownloading(true);

    try {
      // Convert selected slides to array and sort them
      const selectedPages = Array.from(selectedSlideIds).sort((a, b) => a - b);

      // 1. Generate iteration_id
      const iterationId = generateUUID();
      const requestId = currentReport?.requestUUID;

      if (!requestId) {
        AppLogger.error("Missing Request ID for report");
        notify.error("Internal Error: Missing Request ID. Cannot proceed.");
        setIsDownloading(false);
        return;
      }

      // 2. Trigger Slicer API (1st API)
      const slicerPayload = {
        request_id: requestId,
        slice_mode: "explicit",
        iteration_id: iterationId,
        slide_numbers: selectedPages
      };

      const token = await getAccessToken();
      const idToken = await getIdToken();
      const userAttributes = await getUserAttributes();
      const userEmail = userAttributes?.email;

      if (!token) throw new Error("No access token available");
      if (!userEmail) throw new Error("No user email available");

      // LOG PAYLOAD 1



      await sliceReportSlides(token, slicerPayload);


      // 3. Trigger Download Link API (2nd API)
      const downloadPayload = {
        action: API_ACTIONS.POWERPOINT_AUTOMATION_SLICED,
        email_id: userEmail,
        secret_name: API_SECRETS.DSI_DEV_REMAINING,
        UUID: iterationId,
        UUID_original: requestId
      };
      // const downloadPayload = {
      //   action: "PowerPoint_Automation_DSI_sliced",
      //   email_id: "navendu.gupta@viscadia.com",
      //   secret_name: "dsivis-dev-remaining-secret",
      //   UUID: "testng",
      //   UUID_original: "c28fbaa2-016e-4cb0-8a9e-fc6da96d0b23"
      // };

      // LOG PAYLOAD 2



      const linkResponse = await getSlicedReportDownloadLink(idToken, downloadPayload);


      // Extract link from response
      let downloadUrl = null;

      if (typeof linkResponse === 'string' && linkResponse.startsWith('http')) {
        downloadUrl = linkResponse;
      } else if (typeof linkResponse === 'object') {
        // New logic to handle specific nested structure from screenshot
        const slicedUrls = linkResponse?.['presigned urls']?.DOWNLOAD?.PowerPoint_Automation_DSI_sliced;

        if (slicedUrls && typeof slicedUrls === 'object') {
          // The structure is { "UUID.pptx": "https://..." }
          // Get the first URL found
          const urls = Object.values(slicedUrls);
          if (urls.length > 0) {
            downloadUrl = urls[0];
          }
        }

        // Fallback to legacy checks if not found above
        if (!downloadUrl) {
          downloadUrl = linkResponse.url || linkResponse.link || linkResponse.download_link || linkResponse.presigned_url || (linkResponse.message && linkResponse.message.startsWith('http') ? linkResponse.message : null) || (linkResponse.body && JSON.parse(linkResponse.body).url);
        }

        // Check nested data structure if needed
        if (!downloadUrl && linkResponse.data) {
          downloadUrl = linkResponse.data.url || linkResponse.data.link;
        }
      }

      if (downloadUrl) {
        // Generate filename
        let filename = `${currentReport?.pptName || 'report'}_sliced.pptx`;
        await downloadFromUrl(downloadUrl, filename);
      } else {
        AppLogger.warn("Could not extract download URL from response", linkResponse);
        notify.warning("Slides processed but download link could not be retrieved from the response.");
      }

    } catch (error) {
      AppLogger.error("Error downloading sliced report:", error);
      notify.error(`Failed to download slides: ${error.message}`);
    } finally {
      setIsDownloading(false);
    }
  };

  const toggleGroup = (id) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCollapseExpandAll = () => {
    // Get all group IDs from groupedSlides
    const allGroupIds = groupedSlides.map(g => g.id);

    // Check if all groups are currently collapsed
    const allCollapsed = allGroupIds.every(id => collapsedGroups.has(id));

    if (allCollapsed) {
      // Expand all - clear the set
      setCollapsedGroups(new Set());
    } else {
      // Collapse all - add all group IDs
      setCollapsedGroups(new Set(allGroupIds));
    }
  };

  const toggleGroupSelection = (e, pageIds) => {
    e.stopPropagation();
    const allSelected = pageIds.every(id => selectedSlideIds.has(id));

    setSelectedSlideIds(prev => {
      const next = new Set(prev);
      if (allSelected) {
        pageIds.forEach(id => next.delete(id));
      } else {
        pageIds.forEach(id => next.add(id));
      }
      return next;
    });
  };

  // Helper function to ensure the group containing a slide is expanded
  const ensureSlideGroupExpanded = (slideId) => {
    // Find the group containing this slide
    const group = groupedSlides.find(g => g.slides.includes(slideId));

    if (group && collapsedGroups.has(group.id)) {
      // Expand this group
      setCollapsedGroups(prev => {
        const next = new Set(prev);
        next.delete(group.id);
        return next;
      });
    }
  };

  const handlePrevSlide = () => {
    // Use availableSlides for navigation (handles Ready status with empty array)
    const slides = availableSlides.length > 0 ? availableSlides :
      (numPages ? Array.from({ length: numPages }, (_, i) => i + 1) : []);

    if (slides.length === 0) return;

    const currentIndex = slides.indexOf(activeSlideId);
    if (currentIndex > 0) {
      const prevSlide = slides[currentIndex - 1];
      setActiveSlideId(prevSlide);
      ensureSlideGroupExpanded(prevSlide);
    }
  };

  const handleNextSlide = () => {
    // Use availableSlides for navigation (handles Ready status with empty array)
    const slides = availableSlides.length > 0 ? availableSlides :
      (numPages ? Array.from({ length: numPages }, (_, i) => i + 1) : []);

    if (slides.length === 0) return;

    const currentIndex = slides.indexOf(activeSlideId);
    if (currentIndex < slides.length - 1) {
      const nextSlide = slides[currentIndex + 1];
      setActiveSlideId(nextSlide);
      ensureSlideGroupExpanded(nextSlide);
    }
  };

  const onDocumentLoadSuccess = ({ numPages }) => {
    setNumPages(numPages);
  };

  // Get available slides for the current report
  // Get available slides for the current report, applying filters
  // 1. Get Base Slides from Report
  const reportSlides = useMemo(() => {
    let slides = [];
    if (currentReport && currentReport.slides) {
      if ((currentReport.status === "Ready" || currentReport.status === "Completed") && currentReport.slides.length === 0) {
        slides = numPages ? Array.from({ length: numPages }, (_, i) => i + 1) : [];
      } else {
        slides = currentReport.slides;
      }
    } else {
      slides = numPages ? Array.from({ length: numPages }, (_, i) => i + 1) : [];
    }
    return slides;
  }, [currentReport, numPages]);

  // 2. Apply Filtering to Get Available Slides
  const availableSlides = useMemo(() => {
    const slides = reportSlides;
    if (!slides || slides.length === 0) return [];
    if (!slideTags || Object.keys(slideTags).length === 0) return slides;

    // Helper functions for matching
    const normalize = (val) => String(val).toLowerCase().trim().replace(/\s+/g, "-");

    const hasAll = (tags) => tags && tags.some(t => normalize(t) === 'all');

    // Check if tag list contains any of the selected filters (Strict match, ignores "ALL")
    const hasStrict = (tags, filters) => {
      if (!tags || !filters || filters.length === 0) return false;
      return tags.some(t => filters.includes(normalize(t)));
    };

    // Check if tag list contains a breaker matching specific filters
    const hasBreakerMatch = (tags, filters) => {
      if (!tags || !filters || filters.length === 0) return false;
      return tags.some(t => {
        const normalized = normalize(t);
        if (normalized.startsWith("breaker-")) {
          const sectionPart = normalized.substring(8);
          if (sectionPart === 'all') return true;
          return filters.includes(sectionPart);
        }
        return false;
      });
    };

    // Check if tag is ANY breaker (used for identifying context slides)
    const isBreakerTag = (tags) => {
      if (!tags) return false;
      return tags.some(t => normalize(t).startsWith("breaker-"));
    };

    // Filter States
    const l1Active = previewFilters.section && previewFilters.section.length > 0 && !previewFilters.section.includes("Select ALL");
    const l2Active = previewFilters.indication && previewFilters.indication.length > 0 && !previewFilters.indication.includes("Select ALL");
    const l3Active = previewFilters.slideType && previewFilters.slideType.length > 0 && !previewFilters.slideType.includes("Select ALL");

    const l1Filters = l1Active ? previewFilters.section.map(normalize) : [];
    const l2Filters = l2Active ? previewFilters.indication.map(normalize) : [];
    const l3Filters = l3Active ? previewFilters.slideType.map(normalize) : [];

    // --- CALCULATE RELEVANT CONTEXTS (For L3 Filtering) ---
    const relevantL2Contexts = new Set();
    const relevantL1Contexts = new Set();

    if (l3Active) {
      slides.forEach(id => {
        const tags = slideTags[id];
        if (!tags) return;

        // Check if this slide is a content match for L3
        const matchesL3Content = hasStrict(tags.types, l3Filters);

        if (matchesL3Content) {
          // Check if it also matches L2/L1 filters if they are active
          const matchesL2 = !l2Active || hasStrict(tags.indications, l2Filters);
          const matchesL1 = !l1Active || hasStrict(tags.sections, l1Filters);

          if (matchesL2 && matchesL1) {
            // This is a valid slide that will be shown.  Mark its context as relevant.
            tags.indications.forEach(t => relevantL2Contexts.add(normalize(t)));
            tags.sections.forEach(t => relevantL1Contexts.add(normalize(t)));
          }
        }
      });
    }

    // Check if a slide belongs to a relevant context
    const isRelevantContext = (tags, relevantSet) => {
      if (!tags) return false;
      return tags.some(t => {
        const norm = normalize(t);
        // Check direct match
        if (relevantSet.has(norm)) return true;
        // Check breaker match (e.g. breaker-indication matches indication set)
        if (norm.startsWith("breaker-")) {
          const base = norm.substring(8);
          return relevantSet.has(base);
        }
        return false;
      });
    };

    return slides.filter(id => {
      const tags = slideTags[id];
      if (!tags) return false;

      const tagS = tags.sections || [];
      const tagI = tags.indications || [];
      const tagT = tags.types || [];

      // 0. Global Exception: Always include 'Breaker-All'
      if (tagS.some(t => normalize(t) === 'breaker-all') ||
        tagI.some(t => normalize(t) === 'breaker-all') ||
        tagT.some(t => normalize(t) === 'breaker-all')) {
        return true;
      }

      // --- LEVEL 3 LOGIC (Most Specific) ---
      if (l3Active) {
        // 1. Content Match: Must match L3 strict AND L2 filter (if active) AND L1 filter (if active)
        const isContentMatch = hasStrict(tagT, l3Filters);
        const matchesL2Filter = !l2Active || hasStrict(tagI, l2Filters);
        const matchesL1Filter = !l1Active || hasStrict(tagS, l1Filters);

        if (isContentMatch && matchesL2Filter && matchesL1Filter) {
          return true;
        }



        // 2. Context Match: Headers & Breakers for Relevant Contexts
        // Logic: It is NOT a content match (e.g. Type=ALL), but it belongs to an Indication/Section that has content.
        // User Request: "if i am applying filter on the level 3 dont include the ALL... ALL can be included in case of breaker slide"

        const isTypeGeneric = hasAll(tagT);
        const isL3Breaker = isBreakerTag(tagT);

        // Define relevant context breakers based on active filters
        // User: "relevant breaker-slides... breaker-selected_indication"
        // If a filter is active, only allow breakers that match that filter (or breaker-all)
        const isTagSBreakerValid = l1Active ? hasBreakerMatch(tagS, l1Filters) : isBreakerTag(tagS);
        const isTagIBreakerValid = l2Active ? hasBreakerMatch(tagI, l2Filters) : isBreakerTag(tagI);

        const isContextBreaker = isTagSBreakerValid || isTagIBreakerValid;

        // Include if:
        // A. L3 itself is a breaker type (e.g. Breaker-Summary)
        // B. Type is ALL AND it is an L1/L2 Breaker (Normal headers with Type=ALL are excluded)
        const isCandidate = isL3Breaker || (isTypeGeneric && isContextBreaker);

        if (isCandidate) {
          // Check L2 Context (Indication Level)
          if (isRelevantContext(tagI, relevantL2Contexts)) {
            return true;
          }

          // Check L1 Context (Section Level)
          // User: "in level 2 ignore the ALL" - If L2 filter is active, ignore 'ALL' indication unless it's a breaker
          // Note: isTagIBreakerValid ensures we only respect breakers matching the L2 filter
          const isIndicationGenericOrBreaker = (!l2Active && hasAll(tagI)) || isTagIBreakerValid;
          if (isIndicationGenericOrBreaker && isRelevantContext(tagS, relevantL1Contexts)) {
            return true;
          }
        }

        return false;
      }

      // --- LEVEL 2 LOGIC ---
      if (l2Active) {
        // 1. Content & Breaker Match (Level 2)
        const isL2DirectMatch = hasStrict(tagI, l2Filters);
        const isL2BreakerMatch = hasBreakerMatch(tagI, l2Filters);

        if ((isL2DirectMatch || isL2BreakerMatch)) {
          // Context Check: Must match L1 Filter
          const matchesL1Filter = !l1Active || hasStrict(tagS, l1Filters);
          if (matchesL1Filter) return true;
        }

        // 2. Level 1 Context (Section Headers for this Indication)
        // User: "ignore the ALL" -> Only include if it is a Breaker matching the selection
        const isL1Header = hasBreakerMatch(tagI, l2Filters) && (hasAll(tagT) || isBreakerTag(tagT));
        if (isL1Header) {
          const matchesL1 = !l1Active || hasStrict(tagS, l1Filters) || hasBreakerMatch(tagS, l1Filters); // Include L1 breakers if L1 active
          if (matchesL1) return true;
        }

        return false;
      }

      // --- LEVEL 1 LOGIC ---
      if (l1Active) {
        // 1. Target Content (Level 1 Match)
        const isL1DirectMatch = hasStrict(tagS, l1Filters);
        const isL1BreakerMatch = hasBreakerMatch(tagS, l1Filters);

        if (isL1DirectMatch || isL1BreakerMatch) return true;

        return false;
      }

      return true; // No filters active
    });
  }, [reportSlides, slideTags, previewFilters]);

  // Dynamic filter options based on currently filtered slides
  const dynamicFilterOptions = useMemo(() => {
    if (Object.keys(slideTags).length === 0) {
    }

    // Helper to check if value should be excluded
    const shouldExclude = (value) => {
      const normalized = String(value).toLowerCase().trim();
      return normalized === "all" ||
        normalized === "breaker-all" ||
        normalized === "table of contents" ||
        normalized.startsWith("breaker-") ||
        normalized === "breaker";
    };

    // Start with all slides that match the current report
    let candidateSlides = [];
    if (currentReport && currentReport.slides) {
      if ((currentReport.status === "Ready" || currentReport.status === "Completed") && currentReport.slides.length === 0) {
        candidateSlides = numPages ? Array.from({ length: numPages }, (_, i) => i + 1) : [];
      } else {
        candidateSlides = currentReport.slides;
      }
    } else {
      candidateSlides = numPages ? Array.from({ length: numPages }, (_, i) => i + 1) : [];
    }

    // Apply filters incrementally to get candidate slides for each filter type
    const typeCandidates = new Set();
    const indicationCandidates = new Set();
    const sectionCandidates = new Set();

    // Helper to check if slide matches a filter type
    const matchesFilter = (slideId, filterType, filterValues) => {
      const tags = slideTags[slideId];
      if (!tags) return false;

      if (!filterValues || filterValues.length === 0 || filterValues.includes("Select ALL")) {
        return true; // No filter applied
      }

      const tagArray = filterType === 'type' ? tags.types :
        filterType === 'indication' ? tags.indications :
          tags.sections;

      // Check for ALL tag
      if (tagArray.some(t => String(t).toLowerCase().trim() === "all")) {
        return true;
      }

      // Check for breaker matches
      const normalizedFilters = filterValues.map(v => String(v).toLowerCase().trim().replace(/\s+/g, "-"));
      const hasBreakerMatch = tagArray.some(t => {
        const normalized = String(t).toLowerCase().trim();
        if (normalized.startsWith("breaker-")) {
          const breakerSection = normalized.substring(8);
          // If breaker section is "all", it matches any selected filter
          if (breakerSection === "all") return true;
          return normalizedFilters.includes(breakerSection);
        }
        return false;
      });
      if (hasBreakerMatch) return true;

      // Check for direct matches
      return tagArray.some(t => filterValues.includes(t));
    };

    // For each slide, check what filters it would pass and collect available values
    candidateSlides.forEach(slideId => {
      const tags = slideTags[slideId];
      if (!tags) return;

      // Check if this slide matches the OTHER filters (not the one we're computing options for)

      // For Type options: slide must match Section AND Indication filters
      if (matchesFilter(slideId, 'indication', previewFilters.indication) &&
        matchesFilter(slideId, 'section', previewFilters.section)) {
        tags.types.forEach(t => !shouldExclude(t) && typeCandidates.add(t));
      }

      // For Indication options: slide must match Section AND Type filters
      if (matchesFilter(slideId, 'type', previewFilters.slideType) &&
        matchesFilter(slideId, 'section', previewFilters.section)) {
        tags.indications.forEach(t => !shouldExclude(t) && indicationCandidates.add(t));
      }

      // For Section options: slide must match Type AND Indication filters
      if (matchesFilter(slideId, 'type', previewFilters.slideType) &&
        matchesFilter(slideId, 'indication', previewFilters.indication)) {
        tags.sections.forEach(t => !shouldExclude(t) && sectionCandidates.add(t));
      }
    });

    // Convert to sorted arrays and add "Select ALL"
    const types = Array.from(typeCandidates).sort();
    const indications = Array.from(indicationCandidates).sort();
    const sections = Array.from(sectionCandidates).sort();

    return {
      types: types.length > 0 ? ["Select ALL", ...types] : [],
      indications: indications.length > 0 ? ["Select ALL", ...indications] : [],
      sections: sections.length > 0 ? ["Select ALL", ...sections] : []
    };
  }, [slideTags, previewFilters, availableFilterOptions, currentReport, numPages]);

  // Group slides dynamically based on tags (Slide_Story)
  // Group slides dynamically based on tags (Slide_Story)
  const groupedSlides = useMemo(() => {
    if (!availableSlides || availableSlides.length === 0) return [];

    // Use slideTags if available, otherwise fallback to a single group
    if (Object.keys(slideTags).length === 0) {
      // Special handling for Template Preview (uses MOCK_GROUPS)
      if (currentReport && (currentReport.status === 'Completed' || currentReport.configureFilters?.cycle === 'Template')) {
        return MOCK_GROUPS.map(group => {
          // Generate slide IDs for this group based on page range
          const groupSlides = [];
          for (let i = group.pageStart; i <= group.pageEnd; i++) {
            // Only include if in available (filtered) slides
            if (availableSlides.includes(i)) {
              groupSlides.push(i);
            }
          }

          return {
            id: group.id,
            title: group.title,
            slides: groupSlides
          };
        }).filter(g => g.slides.length > 0);
      }

      return [{
        id: "all-slides",
        title: "All Slides",
        slides: availableSlides
      }];
    }

    const groupsMap = new Map();
    const otherSlides = [];

    // Helper to extract section from breaker tag
    const extractBreakerSection = (value) => {
      const normalized = String(value).toLowerCase().trim();
      if (normalized.startsWith("breaker-")) {
        const sectionPart = normalized.substring(8); // Remove "breaker-" prefix
        return sectionPart.replace(/\s+/g, "-"); // Normalize spaces to hyphens
      }
      return null;
    };

    // First pass: collect all actual section names (non-breaker, non-ALL)
    const actualSectionNames = new Set();
    availableSlides.forEach(slideId => {
      const tags = slideTags[slideId];
      if (tags && tags.sections && tags.sections.length > 0) {
        tags.sections.forEach(s => {
          const normalized = String(s).toLowerCase().trim();
          // Only add non-breaker, non-ALL sections
          if (normalized !== "all" && !normalized.startsWith("breaker-")) {
            actualSectionNames.add(s);
          }
        });
      }
    });

    // Create a map for breaker -> actual section name matching
    const breakerToActualMap = new Map();
    actualSectionNames.forEach(actualName => {
      const normalizedActual = String(actualName).toLowerCase().trim().replace(/\s+/g, "-");
      breakerToActualMap.set(normalizedActual, actualName);
    });

    // Second pass: group slides
    availableSlides.forEach(slideId => {
      const tags = slideTags[slideId];
      let hasValidSection = false;

      if (tags && tags.sections && tags.sections.length > 0) {
        let validSections = [];

        tags.sections.forEach(s => {
          const normalized = String(s).toLowerCase().trim();

          // Skip "ALL"
          if (normalized === "all") return;

          // Check if it's a breaker slide
          const breakerSection = extractBreakerSection(s);
          if (breakerSection) {
            // Find the matching actual section name
            const actualSectionName = breakerToActualMap.get(breakerSection);
            if (actualSectionName) {
              validSections.push(actualSectionName);
            }
          } else {
            // Regular section - use as-is
            validSections.push(s);
          }
        });

        // If specific sections are selected in filters, only group into those sections
        // Use case-insensitive matching
        if (previewFilters.section && previewFilters.section.length > 0 && !previewFilters.section.includes("Select ALL")) {
          validSections = validSections.filter(s => {
            // Case-insensitive match
            const sLower = String(s).toLowerCase().trim();
            return previewFilters.section.some(filter =>
              String(filter).toLowerCase().trim() === sLower
            );
          });
        }

        if (validSections.length > 0) {
          hasValidSection = true;
          validSections.forEach(sectionTitle => {
            if (!groupsMap.has(sectionTitle)) {
              groupsMap.set(sectionTitle, []);
            }
            groupsMap.get(sectionTitle).push(slideId);
          });
        }
      }

      // If a slide doesn't fall into any valid section (or the section was filtered out),
      // check if it should go to "Other Slides".
      // Note: If the slide survived availableSlides filter solely due to "ALL", 
      // and we filtered out all its specific sections above (or it had none),
      // it goes to Other Slides.
      if (!hasValidSection) {
        otherSlides.push(slideId);
      }
    });

    // Convert map to array, sort slides by page number, and sort groups by first slide's page number
    const sortedGroups = Array.from(groupsMap.entries()).map(([title, slides]) => ({
      id: title,
      title: title,
      slides: slides.sort((a, b) => a - b) // Sort slides by page number (ascending)
    })).sort((a, b) => {
      // Sort groups by the first slide's page number (lowest page number first)
      const firstSlideA = Math.min(...a.slides);
      const firstSlideB = Math.min(...b.slides);
      return firstSlideA - firstSlideB;
    });

    // Handle "Other Slides" group
    if (otherSlides.length > 0) {
      const sortedOtherSlides = otherSlides.sort((a, b) => a - b);
      // If there are other groups, split "Other Slides" based on position relative to the first section
      if (sortedGroups.length > 0) {
        const firstSectionSlide = Math.min(...sortedGroups[0].slides);

        const topSlides = sortedOtherSlides.filter(s => s < firstSectionSlide);
        const bottomSlides = sortedOtherSlides.filter(s => s >= firstSectionSlide);

        // Add bottom slides to end
        if (bottomSlides.length > 0) {
          sortedGroups.push({
            id: "other-slides-bottom",
            title: "Other Slides",
            slides: bottomSlides
          });
        }

        // Add top slides to beginning
        if (topSlides.length > 0) {
          sortedGroups.unshift({
            id: "other-slides-top",
            title: "Introduction",
            slides: topSlides
          });
        }
      } else {
        // No other groups, just add it as one group
        sortedGroups.push({
          id: "all-slides",
          title: "Slides",
          slides: sortedOtherSlides
        });
      }
    }

    return sortedGroups;
  }, [availableSlides, slideTags, previewFilters]);

  // Auto-select filtered slides
  // Auto-select filtered slides
  useAutoSelectFilteredSlides(previewFilters, availableSlides, setSelectedSlideIds);

  // Config completeness gate
  const isConfigComplete = useMemo(() => {
    if (!selectedCategory || !selectedSubCategory) return false;

    const hasScenarioStatus = filters.scenarioStatus !== "";
    const hasAsset = filters.asset !== "";
    const hasCycle = filters.cycle !== "";

    // Must have scenario status, asset, and cycle at minimum
    // Note: scenarioName is optional - not required for all categories
    if (!hasScenarioStatus || !hasAsset || !hasCycle) return false;

    // For Brand Summary and Leadership, indication is disabled (auto-ALL)
    if (selectedSubCategory.id === "brand-summary" || selectedSubCategory.id === "leadership") {
      const rule = getDeckRule(selectedCategory.id);

      // Decks with custom comparators additionally require scenarioName + all 3 comparator fields
      if (rule.hasCustomComparator) {
        return (
          filters.scenarioName !== "" &&
          filters.comparatorScenarioStatus !== "" &&
          filters.comparator !== "" &&
          filters.comparatorScenarioName !== ""
        );
      }
      return true;
    }

    // For Indication-Level Summary, require at least one indication
    const hasIndication = filters.indication.length > 0;
    return hasIndication;
  }, [selectedCategory, selectedSubCategory, filters.scenarioStatus, filters.asset, filters.cycle, filters.indication, filters.scenarioName, filters.comparatorScenarioStatus, filters.comparator, filters.comparatorScenarioName]);

  // Lightweight advanced select (UM-style popup options)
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

  function placePopup(anchorRect, optionCount = 6) {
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

  function RASelect({ value, onChange, options, placeholder = "Select", ariaLabel, disabled, isLoading }) {
    const [open, setOpen] = useState(false);
    const btnRef = useRef(null);
    const rect = useAnchorRect(open, btnRef);
    const pos = placePopup(rect, options?.length || 6);
    const select = (val) => {
      // Toggle off if clicking the currently selected value
      const next = val === value ? "" : val;
      onChange(next);
      setOpen(false);
    };
    return (
      <div className="ra-advselect">
        <button
          type="button"
          ref={btnRef}
          className={`ra-advselect__head ${!value ? "is-placeholder" : ""} ${disabled || isLoading ? "is-disabled" : ""}`}
          aria-label={ariaLabel || placeholder}
          onClick={() => !disabled && !isLoading && setOpen(v => !v)}
          disabled={disabled || isLoading}
        >
          <span>{isLoading ? "Loading..." : (value || placeholder)}</span>
          {isLoading ? (
            <svg className="ra-spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          )}
        </button>
        {open && createPortal(
          <div className="popup-layer">
            <button className="popup-backdrop" onClick={() => setOpen(false)} aria-label="Close options" />
            <div className="popup-menu ra-popup" style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxH }} role="listbox" aria-label={ariaLabel || placeholder}>
              {(options || []).map((opt) => (
                <button
                  key={String(opt)}
                  className={`popup-option ra-popup-option ${value === opt ? "is-selected" : ""}`}
                  role="option"
                  aria-selected={value === opt}
                  onClick={() => select(opt)}
                >
                  {String(opt)}
                </button>
              ))}
            </div>
          </div>, document.body)
        }
      </div>
    );
  }

  // Multi-select component for Indication field
  function MultiSelectRASelect({ value = [], onChange, options, placeholder = "Select", ariaLabel, disabled, open, onOpenChange, useSelectAllText = false, isLoading }) {
    const btnRef = useRef(null);
    const dropdownRef = useRef(null);
    const rect = useAnchorRect(open, btnRef);
    const pos = placePopup(rect, options?.length || 6);

    const toggleOption = (e, val) => {
      e.preventDefault();
      e.stopPropagation();
      onChange(val);
      // Explicitly keep the dropdown open - don't call setOpen(false)
    };

    const handleToggleDropdown = (e) => {
      e.preventDefault();
      if (!disabled) {
        onOpenChange(!open);
      }
    };

    const handleBackdropClick = (e) => {
      e.preventDefault();
      onOpenChange(false);
    };

    const displayText = () => {
      if (!value || value.length === 0) return placeholder;

      // Determine the "All Selected" text - use placeholder if it's "All Indications"
      const allText = placeholder === "All Indications" ? "All Indications" : "ALL";

      // Show "ALL" / "Select ALL" if selected (implies all options are selected)
      if (value.includes("ALL") || value.includes("Select ALL")) {
        // If only one specific option exists, show that option name instead
        const specificOptions = options.filter(opt => opt !== "ALL" && opt !== "Select ALL");
        if (specificOptions.length === 1) {
          return specificOptions[0];
        }
        return allText;
      }

      // Check if all specific options are selected (excluding triggers)
      const specificOptions = options.filter(opt => opt !== "ALL" && opt !== "Select ALL");
      const selectedSpecific = value.filter(v => v !== "ALL" && v !== "Select ALL");

      // If all specific options are selected, show the "allText"
      if (specificOptions.length > 0 && selectedSpecific.length === specificOptions.length) {
        return allText;
      }

      // Only specific options selected
      const selected = value.filter(v => v !== "ALL" && v !== "Select ALL");
      const MAX_DISPLAY = 2;

      if (selected.length <= MAX_DISPLAY) {
        return selected.join(", ");
      } else {
        const displayed = selected.slice(0, MAX_DISPLAY).join(", ");
        const remaining = selected.length - MAX_DISPLAY;
        return `${displayed}, +${remaining}`;
      }
    };

    return (
      <div className="ra-advselect">
        <button
          type="button"
          ref={btnRef}
          className={`ra-advselect__head ${!value || value.length === 0 ? "is-placeholder" : ""} ${disabled ? "is-disabled" : ""}`}
          aria-label={ariaLabel || placeholder}
          onClick={handleToggleDropdown}
          disabled={disabled}
        >
          <span>{displayText()}</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </button>
        {open && createPortal(
          <div className="popup-layer">
            <button
              className="popup-backdrop"
              onClick={handleBackdropClick}
              onMouseDown={(e) => e.preventDefault()}
              aria-label="Close options"
            />
            <div
              ref={dropdownRef}
              className="popup-menu ra-popup ra-popup-multiselect"
              style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxH }}
              role="listbox"
              aria-label={ariaLabel || placeholder}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {(options || []).map((opt) => {
                const isSelected = value && value.includes(opt);
                return (
                  <button
                    key={String(opt)}
                    type="button"
                    className={`popup-option ra-popup-option ${isSelected ? "is-selected" : ""}`}
                    role="option"
                    aria-selected={isSelected}
                    onClick={(e) => toggleOption(e, opt)}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      readOnly
                      className="ra-checkbox ra-multiselect-checkbox"
                      tabIndex={-1}
                    />
                    {opt === "Select ALL" ? (useSelectAllText ? "Select All" : "ALL") : String(opt)}
                  </button>
                );
              })}
            </div>
          </div>, document.body)
        }
      </div>
    );
  }

  // Helper to render icons
  const renderIcon = (iconType) => {
    const props = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" };

    switch (iconType) {
      case "LuChartNoAxesCombined":
        return <LuChartNoAxesCombined size={24} />;
      case "LuChevronsUpDown":
        return <LuChevronsUpDown size={24} />;
      case "CiCalendar":
        return <CiCalendar size={24} strokeWidth={1} />;
      case "PiPresentationChart":
        return <PiPresentationChart size={24} />;
      case "PiUsersThree":
        return <PiUsersThree size={24} />;
      case "users":
        return (
          <svg {...props}>
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
            <circle cx="9" cy="7" r="4"></circle>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
          </svg>
        );
      case "trending-up":
        return (
          <svg {...props}>
            <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline>
            <polyline points="17 6 23 6 23 12"></polyline>
          </svg>
        );
      case "map":
        return (
          <svg {...props}>
            <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon>
            <line x1="8" y1="2" x2="8" y2="18"></line>
            <line x1="16" y1="6" x2="16" y2="22"></line>
          </svg>
        );
      case "target":
        return (
          <svg {...props}>
            <circle cx="12" cy="12" r="10"></circle>
            <circle cx="12" cy="12" r="6"></circle>
            <circle cx="12" cy="12" r="2"></circle>
          </svg>
        );
      case "briefcase":
        return (
          <svg {...props}>
            <rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect>
            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path>
          </svg>
        );
      case "flag":
        return (
          <svg {...props}>
            <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"></path>
            <line x1="4" y1="22" x2="4" y2="15"></line>
          </svg>
        );
      case "layers":
        return (
          <svg {...props}>
            <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
            <polyline points="2 17 12 22 22 17"></polyline>
            <polyline points="2 12 12 17 22 12"></polyline>
          </svg>
        );
      case "award":
        return (
          <svg {...props}>
            <circle cx="12" cy="8" r="7"></circle>
            <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"></polyline>
          </svg>
        );
      default:
        return null;
    }
  };

  // --- Render ---
  return (
    <LoggedInParent active="report">
      <div
        ref={containerRef}
        className={`ra-container ${step === 2 ? 'is-step-review' : ''} ${isFullScreen ? 'fullscreen-mode' : ''}`}
      >

        {/* Watermark */}
        {/* <div className="ra-watermark">Feature under development</div> */}

        {/* Page Header – redesign to match Power BI Storyboards */}
        {!isFullScreen && (
          <div className="ra-header">
            {step > 0 && (
              <button className="ra-back" onClick={handleBack} aria-label="Go back">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6"></polyline>
                </svg>
                Back
              </button>
            )}
            <h1
              className="ra-title"
              title="PowerPoint Storyboards Automation"
            >
              <span className="ra-title-primary">PowerPoint Storyboards</span>

              {/* Divider - Show if any secondary text is present */}
              {((step === 0 && !selectedCategory) ||
                (step === 0 && selectedCategory && !selectedSubCategory && selectedCategory.subCategories && selectedCategory.subCategories.length > 1) ||
                (step === 0 && selectedCategory && selectedSubCategory) ||
                (step === 1) ||
                (step === 2)) && (
                  <div className="ra-header-divider"></div>
                )}

              {step === 0 && !selectedCategory && (
                <span className="ra-title-secondary">Select Template</span>
              )}
              {step === 0 && selectedCategory && !selectedSubCategory && selectedCategory.subCategories && selectedCategory.subCategories.length > 1 && (
                <span className="ra-title-secondary">Select sub-category</span>
              )}
              {step === 0 && selectedCategory && selectedSubCategory && (
                <span className="ra-title-secondary">Report Filters</span>
              )}
              {step === 1 && (
                <span className="ra-title-secondary">Report Generation History</span>
              )}
              {step === 2 && (
                <span className="ra-title-secondary">{currentReport?.pptName || 'Report'}</span>
              )}
            </h1>

            {/* History and Template buttons - Show on category selection and history pages */}
            {(step === 0 || step === 1) && (
              <div className="ra-header-buttons">
                {step === 0 && (
                  <button
                    className="ra-history-btn"
                    onClick={() => setStep(1)}
                    title="View Report Generation History"
                    aria-label="View Report Generation History"
                  >
                    <LuDownload size={18} />
                    <span>View History</span>
                  </button>
                )}
                <button
                  className="ra-history-btn"
                  onClick={() => setShowTemplateModal(true)}
                  title="View Templates"
                  aria-label="View Templates"
                >
                  <LuFolderTree size={18} />
                  <span>View Template</span>
                </button>
              </div>
            )}

            {/* Last Updated Indicator - Show only on history page */}
            {step === 1 && lastHistoryUpdate && (
              <div className="ra-last-updated">
                <LuRefreshCw size={14} />
                <span className="ra-last-updated-text">
                  Last updated: {lastHistoryUpdate.toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                    // second: '2-digit',
                    hour12: true
                  })}
                </span>
                <span className="ra-last-updated-countdown">
                  (Auto update in {nextUpdateCountdown}s)
                </span>
              </div>
            )}

            {/* Configuration Info and Filters - Only show in review step */}
            {step === 2 && (
              <>


                {/* Only show filters for non-completed reports */}
                {currentReport?.status !== "Completed" && (
                  <div className="ra-header-filters">
                    <span className="ra-filter-label-sm">Filters:</span>
                    <div className="ra-filter-item-sm">
                      <MultiSelectRASelect
                        value={previewFilters.section}
                        onChange={(v) => {
                          const current = previewFilters.section || [];
                          const allOptions = availableFilterOptions.sections.filter(opt => opt !== "Select ALL");
                          let newValue;

                          if (v === "Select ALL") {
                            // Toggle Select ALL
                            const isAllSelected = allOptions.length > 0 && allOptions.every(opt => current.includes(opt));
                            if (isAllSelected) {
                              // Deselect all
                              newValue = [];
                            } else {
                              // Select all
                              newValue = ["Select ALL", ...allOptions];
                            }
                          } else {
                            // Clicking a specific section
                            if (current.includes(v)) {
                              // Deselect this section
                              newValue = current.filter(item => item !== v && item !== "Select ALL");
                            } else {
                              // Select this section
                              newValue = current.filter(item => item !== "Select ALL");
                              newValue.push(v);

                              // Check if all specific options are now selected
                              const allSpecificSelected = allOptions.every(opt => newValue.includes(opt));
                              if (allSpecificSelected) {
                                // Auto-select "Select ALL" when all specific options are selected
                                newValue = ["Select ALL", ...allOptions];
                              }
                            }
                          }

                          setPreviewFilters(prev => ({ ...prev, section: newValue }));
                        }}
                        options={dynamicFilterOptions.sections.length > 0 ? dynamicFilterOptions.sections : ["Slides"]}
                        placeholder="Section"
                        open={sectionDropdownOpen}
                        onOpenChange={setSectionDropdownOpen}
                        useSelectAllText={true}
                      />
                    </div>
                    <div className="ra-filter-item-sm">
                      <MultiSelectRASelect
                        value={previewFilters.indication}
                        onChange={(v) => {
                          const current = previewFilters.indication || [];
                          const allOptions = availableFilterOptions.indications.filter(opt => opt !== "Select ALL");
                          let newValue;

                          if (v === "Select ALL") {
                            // Toggle Select ALL
                            const isAllSelected = allOptions.length > 0 && allOptions.every(opt => current.includes(opt));
                            if (isAllSelected) {
                              // Deselect all
                              newValue = [];
                            } else {
                              // Select all
                              newValue = ["Select ALL", ...allOptions];
                            }
                          } else {
                            // Clicking a specific indication
                            if (current.includes(v)) {
                              // Deselect this indication
                              newValue = current.filter(ind => ind !== v && ind !== "Select ALL");
                            } else {
                              // Select this indication
                              newValue = current.filter(ind => ind !== "Select ALL");
                              newValue.push(v);

                              // Check if all specific options are now selected
                              const allSpecificSelected = allOptions.every(opt => newValue.includes(opt));
                              if (allSpecificSelected) {
                                // Auto-select "Select ALL" when all specific options are selected
                                newValue = ["Select ALL", ...allOptions];
                              }
                            }
                          }

                          setPreviewFilters(prev => ({ ...prev, indication: newValue }));
                        }}
                        options={dynamicFilterOptions.indications}
                        placeholder="Indication"
                        open={previewIndicationDropdownOpen}
                        onOpenChange={setPreviewIndicationDropdownOpen}
                        useSelectAllText={true}
                      />
                    </div>
                    <div className="ra-filter-item-sm">
                      <MultiSelectRASelect
                        value={previewFilters.slideType}
                        onChange={(v) => {
                          const current = previewFilters.slideType || [];
                          const allOptions = availableFilterOptions.types.filter(opt => opt !== "Select ALL");
                          let newValue;

                          if (v === "Select ALL") {
                            // Toggle Select ALL
                            const isAllSelected = allOptions.length > 0 && allOptions.every(opt => current.includes(opt));
                            if (isAllSelected) {
                              // Deselect all
                              newValue = [];
                            } else {
                              // Select all
                              newValue = ["Select ALL", ...allOptions];
                            }
                          } else {
                            // Clicking a specific type
                            if (current.includes(v)) {
                              // Deselect this type
                              newValue = current.filter(item => item !== v && item !== "Select ALL");
                            } else {
                              // Select this type
                              newValue = current.filter(item => item !== "Select ALL");
                              newValue.push(v);

                              // Check if all specific options are now selected
                              const allSpecificSelected = allOptions.every(opt => newValue.includes(opt));
                              if (allSpecificSelected) {
                                // Auto-select "Select ALL" when all specific options are selected
                                newValue = ["Select ALL", ...allOptions];
                              }
                            }
                          }

                          setPreviewFilters(prev => ({ ...prev, slideType: newValue }));
                        }}

                        options={dynamicFilterOptions.types}
                        placeholder="Type"
                        open={slideTypeDropdownOpen}
                        onOpenChange={setSlideTypeDropdownOpen}
                        useSelectAllText={true}
                      />
                    </div>
                  </div>
                )}

                {/* Help Button - Always at the right end, but not for template views */}
                {currentReport?.id && !String(currentReport.id).startsWith('template-') && (
                  <button
                    className="ra-help-btn"
                    onClick={() => setShowHelpModal(true)}
                    title="View Instructions"
                    aria-label="Help"
                  >
                    <LuInfo size={20} />
                  </button>
                )}
              </>
            )}
          </div>
        )}


        {step === 0 && (
          // STEP 0: Decomposition Tree - Template → Sub-Category → Filters
          <div className="ra-decomposition-tree">
            {/* Left Column: Template Type Cards (Vertical Stack) */}
            <div
              key={`template-column-${selectedCategory?.id || 'none'}`}
              className="ra-tree-column ra-template-cards-column"
            >
              {/* Use CSS order property for smooth reordering instead of sort() */}
              {DECK_CATEGORIES.map((category, index) => {
                // Calculate order: selected item gets order 0, others get their original index + 1
                const order = selectedCategory?.id === category.id ? 0 : index + 1;

                return (
                  <div
                    key={category.id}
                    className="ra-template-card-wrapper"
                    style={{ order: order }}
                  >
                    <div
                      id={`template-card-${category.id}`}
                      data-template-index={index}
                      className={`ra-template-type-card ${selectedCategory?.id === category.id ? 'is-selected' : ''
                        } ${selectedCategory && selectedCategory.id !== category.id ? 'is-faded' : ''
                        } ${category.disabled ? 'is-disabled' : ''}`}
                      onClick={() => {
                        if (category.disabled) return; // Prevent clicks on disabled cards

                        if (selectedCategory?.id === category.id) {
                          // Clicking the selected card deselects it — full reset
                          setSelectedCategory(null);
                          setSelectedSubCategory(null);
                          setFilters(INITIAL_FILTERS);
                          setConfigStep(0);
                          setFilteredSubmissionsData(null);
                        } else {
                          // Clicking any unselected card selects it (allows changing selection)
                          handleCategorySelect(category);
                        }
                      }}
                      style={{ cursor: category.disabled ? 'not-allowed' : 'pointer' }}
                    >
                      <div className="ra-template-card-icon">
                        {renderIcon(category.icon)}
                      </div>
                      <div className="ra-template-card-content">
                        <h3 className="ra-template-card-title">{category.label}</h3>
                        <p className="ra-template-card-desc">{category.description}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Middle Column: Sub-Category Selection (when category is selected) */}
            {selectedCategory && selectedCategory.subCategories && selectedCategory.subCategories.length > 0 && (
              <div
                key={alignmentKey}
                className="ra-tree-column ra-subcategory-column"
                style={{
                  marginTop: '0px' // Always align to top since selected template is now at top (order: 0)
                }}
              >


                <div className="ra-subcategory-tree-options">
                  {/* Use CSS order property for smooth reordering instead of sort() */}
                  {selectedCategory.subCategories.map((subCat, index) => {
                    // Calculate order: selected item gets order 0, others get their original index + 1
                    const order = selectedSubCategory?.id === subCat.id ? 0 : index + 1;

                    return (
                      <div
                        key={subCat.id}
                        id={`subcategory-card-${subCat.id}`}
                        className="ra-subcategory-tree-wrapper"
                        style={{ order: order }}
                      >
                        <button
                          className={`ra-subcategory-tree-card ${selectedSubCategory?.id === subCat.id ? 'is-selected' : ''
                            } ${selectedSubCategory && selectedSubCategory.id !== subCat.id ? 'is-faded' : ''
                            } ${subCat.disabled ? 'is-disabled' : ''}`}
                          onClick={() => {
                            if (subCat.disabled) return; // Prevent clicks on disabled cards

                            if (selectedSubCategory?.id === subCat.id) {
                              // Clicking the selected card deselects it
                              // If only one sub-category (auto-selected), go back to template selection
                              if (selectedCategory.subCategories.length === 1) {
                                setSelectedCategory(null);
                                setSelectedSubCategory(null);
                              } else {
                                // If multiple sub-categories, just deselect sub-category
                                setSelectedSubCategory(null);
                              }
                              setFilters(INITIAL_FILTERS);
                              setConfigStep(0);
                              setFilteredSubmissionsData(null);
                            } else {
                              // Clicking any unselected card selects it (allows changing selection)
                              handleSubCategorySelect(subCat);
                            }
                          }}
                          style={{ cursor: subCat.disabled ? 'not-allowed' : 'pointer' }}
                        >
                          <div className="ra-subcategory-tree-icon">
                            {renderIcon(subCat.icon)}
                          </div>
                          <h4 className="ra-subcategory-tree-label">{subCat.label}</h4>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Right Column: Instructions or Filters */}
            <div
              key={`right-col-${alignmentKey}`}
              className="ra-tree-column ra-right-content-column"
              style={{
                marginTop: selectedCategory ? '0px' : '0px' // Always align to top since selected template is now at top (order: 0)
              }}
            >
              {/* Show Instructions when no category is selected */}
              {!selectedCategory && (
                <div className="ra-instructions-panel">
                  <div className="ra-instructions-header">
                    <LuLightbulb size={32} />
                    <h2>How to Use Report Automation</h2>
                  </div>
                  <div className="ra-instructions-content">
                    <div className="ra-instruction-step">
                      <div className="ra-step-number">1</div>
                      <div className="ra-step-text">
                        <h4>Select Template Type</h4>
                        <p>Choose from LE, Plan, AF, MBR, or Cycle Comparison Storyboards based on your requirements.</p>
                      </div>
                    </div>
                    <div className="ra-instruction-step">
                      <div className="ra-step-number">2</div>
                      <div className="ra-step-text">
                        <h4>Choose Sub-Category</h4>
                        <p>Select the specific deck type (Brand Summary, Indication-Level Summary, or Leadership Deck).</p>
                      </div>
                    </div>
                    <div className="ra-instruction-step">
                      <div className="ra-step-number">3</div>
                      <div className="ra-step-text">
                        <h4>Configure Report Filters</h4>
                        <p>Set your asset, indication, forecast cycle, and other parameters for your report.</p>
                      </div>
                    </div>
                    <div className="ra-instruction-step">
                      <div className="ra-step-number">4</div>
                      <div className="ra-step-text">
                        <h4>Generate & Download</h4>
                        <p>Generate the report and download it in full from the History page. If you only need specific slides, open them in View mode and download the selected slides.</p>
                      </div>
                    </div>

                  </div>
                </div>
              )}



              {/* Show Helper for Sub-Category when Category is selected but Sub-Category is NOT */}
              {selectedCategory && !selectedSubCategory && (
                <div className="ra-helper-block">
                  <LuLightbulb size={18} className="ra-helper-icon" />
                  <span>
                    To view the template slides included in the {selectedCategory.label} deck, click on the
                    <button
                      // onClick={() => setShowTemplateModal(true)}
                      className="ra-helper-link"
                    >
                      View Template
                    </button>
                    button.
                  </span>
                </div>
              )}

              {/* Show Filters when sub-category is selected (or auto-selected) */}
              {selectedCategory && selectedSubCategory && (
                <div className="ra-filters-tree-panel">
                  {/* ========== VALIDATION ERROR/WARNING BANNER ========== */}
                  {(validationErrors.comparator || validationErrors.planCycle || validationErrors.reviewData) && (
                    <div style={{ marginBottom: '16px' }}>
                      {/* Warning Messages (Orange) */}
                      {validationErrors.comparator && validationErrors.comparator.type === 'warning' && (
                        <div style={{
                          padding: '12px 16px',
                          backgroundColor: '#fff7ed',
                          border: '1px solid #fed7aa',
                          borderRadius: '6px',
                          marginBottom: '8px',
                          display: 'flex',
                          alignItems: 'start',
                          gap: '8px'
                        }}>
                          <span style={{ color: '#ea580c', fontSize: '16px' }}>⚠️</span>
                          <span style={{ color: '#9a3412', fontSize: '13px', flex: 1 }}>{validationErrors.comparator.message}</span>
                        </div>
                      )}
                      {validationErrors.planCycle && validationErrors.planCycle.type === 'warning' && (
                        <div style={{
                          padding: '12px 16px',
                          backgroundColor: '#fff7ed',
                          border: '1px solid #fed7aa',
                          borderRadius: '6px',
                          marginBottom: '8px',
                          display: 'flex',
                          alignItems: 'start',
                          gap: '8px'
                        }}>
                          <span style={{ color: '#ea580c', fontSize: '16px' }}>⚠️</span>
                          <span style={{ color: '#9a3412', fontSize: '13px', flex: 1 }}>{validationErrors.planCycle.message}</span>
                        </div>
                      )}
                      {/* Error Messages (Red) */}
                      {validationErrors.reviewData && validationErrors.reviewData.type === 'error' && (
                        <div style={{
                          padding: '12px 16px',
                          backgroundColor: '#fef2f2',
                          border: '1px solid #fecaca',
                          borderRadius: '6px',
                          marginBottom: '8px',
                          display: 'flex',
                          alignItems: 'start',
                          gap: '8px'
                        }}>
                          <span style={{ color: '#dc2626', fontSize: '16px' }}>❌</span>
                          <span style={{ color: '#991b1b', fontSize: '13px', flex: 1, whiteSpace: 'pre-line' }}>{validationErrors.reviewData.message}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="ra-filters-form">
                    {configStep === 0 ? (
                      /* STEP 0: Filter Dropdowns */
                      <>
                        <div style={{
                          // maxHeight: '35vh',
                          overflowY: 'auto',
                          paddingRight: '4px'
                        }}>
                          <div className="ra-step1-filters">

                            {getDeckRule(selectedCategory?.id).hasCustomComparator ? (
                              /* CYCLE COMPARISON DECK ORDER:
                                 Heading: Forecast Cycle (Scenario Status, Forecast Cycle, Asset, Scenario Name)
                                 Heading: Comparator Cycle (Asset-Disabled, Comparator Forecast Cycle, Comparator Scenario Status, Comparator Scenario Name)
                                 Heading: Actuals (Actuals) */
                              <>
                                {/* Heading 1: Forecast Cycle */}
                                <div className="ra-filter-section-title">Forecast Cycle</div>

                                {/* 1. CC: Scenario Status */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Scenario Status</label>
                                  <RASelect
                                    value={filters.scenarioStatus}
                                    onChange={(v) => handleFilterChange("scenarioStatus", v)}
                                    options={activeScenarioStatusOptions}
                                    placeholder="Select Scenario Status"
                                    ariaLabel="Scenario Status"
                                    isLoading={!cacheData}
                                  />
                                </div>

                                {/* 2. CC: Forecast Cycle */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Forecast Cycle</label>
                                  <RASelect
                                    value={filters.cycle}
                                    onChange={(v) => handleFilterChange("cycle", v)}
                                    options={activeCycleOptions}
                                    placeholder="Select Forecast Cycle"
                                    ariaLabel="Forecast Cycle"
                                    disabled={!filters.scenarioStatus}
                                    isLoading={!cacheData || !filters.scenarioStatus}
                                  />
                                </div>

                                {/* 3. CC: Asset (Main) */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Asset</label>
                                  <RASelect
                                    value={filters.asset}
                                    onChange={(v) => handleFilterChange("asset", v)}
                                    options={activeAssetOptions}
                                    placeholder="Select Asset"
                                    ariaLabel="Asset"
                                    disabled={!filters.cycle}
                                    isLoading={!cacheData || !filters.cycle}
                                  />
                                </div>

                                {/* 4. CC: Scenario Name */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Scenario Name</label>
                                  <RASelect
                                    value={filters.scenarioName}
                                    onChange={(v) => handleFilterChange("scenarioName", v)}
                                    options={activeScenarioNameOptions}
                                    placeholder="Select Scenario Name"
                                    ariaLabel="Scenario Name"
                                    disabled={!filters.asset || !filters.cycle}
                                    isLoading={!cacheData || !filters.asset || !filters.cycle}
                                  />
                                </div>

                                {/* Heading 2: Comparator Cycle */}
                                <div className="ra-filter-section-title">Comparator Cycle</div>

                                {/* 5. CC: Comparator Scenario Status */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Comparator Scenario Status</label>
                                  <RASelect
                                    value={filters.comparatorScenarioStatus}
                                    onChange={(v) => handleFilterChange("comparatorScenarioStatus", v)}
                                    options={activeComparatorScenarioStatusOptions}
                                    placeholder="Select Comparator Status"
                                    ariaLabel="Comparator Scenario Status"
                                    isLoading={!cacheData}
                                  />
                                </div>

                                {/* 6. CC: Comparator Forecast Cycle */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Comparator Forecast Cycle</label>
                                  <RASelect
                                    value={filters.comparator}
                                    onChange={(v) => handleFilterChange("comparator", v)}
                                    options={activeComparatorCycleOptions}
                                    placeholder="Select Comparator Cycle"
                                    ariaLabel="Comparator Forecast Cycle"
                                    disabled={!filters.comparatorScenarioStatus}
                                    isLoading={!cacheData || !filters.comparatorScenarioStatus}
                                  />
                                </div>

                                {/* 7. CC: Asset (Disabled mirror) */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Asset</label>
                                  <RASelect
                                    value={filters.asset}
                                    onChange={() => { }} // No-op as it's a mirror
                                    options={[]}
                                    placeholder={filters.asset || "Select Primary Asset"}
                                    ariaLabel="Comparator Asset"
                                    disabled={true}
                                  />
                                </div>

                                {/* 8. CC: Comparator Scenario Name */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Comparator Scenario Name</label>
                                  <RASelect
                                    value={filters.comparatorScenarioName}
                                    onChange={(v) => handleFilterChange("comparatorScenarioName", v)}
                                    options={activeComparatorScenarioNameOptions}
                                    placeholder="Select Comparator Scenario"
                                    ariaLabel="Comparator Scenario Name"
                                    disabled={!filters.comparator || !filters.asset}
                                    isLoading={!cacheData || !filters.comparator || !filters.asset}
                                  />
                                </div>

                                {/* Heading 3: Actuals */}
                                <div className="ra-filter-section-title">Actuals</div>

                                {/* 9. CC: Actuals Scenario */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Actuals</label>
                                  <RASelect
                                    value={filters.actualsScenario}
                                    onChange={(v) => handleFilterChange("actualsScenario", v)}
                                    options={activeActualsScenarioOptions}
                                    placeholder={filters.asset === "I-DXd" ? "Not available for I-DXd" : "Select Actuals Scenario"}
                                    ariaLabel="Actuals Scenario"
                                    disabled={!filters.asset || filters.asset === "I-DXd"}
                                    isLoading={!cacheData || !filters.asset}
                                  />
                                  {filters.asset === "I-DXd" && (
                                    <span style={{ fontSize: '11px', color: '#6b7280', marginTop: '4px', display: 'block' }}>
                                      I-DXd has no actuals scenarios
                                    </span>
                                  )}
                                </div>
                              </>
                            ) : selectedCategory?.id === "mbr" ? (
                              /* MBR DECK ORDER: Status, Asset, Actuals, Forecast Cycle, Plan Cycle, Indication */
                              <>
                                {/* 1. MBR: Scenario Status (Locked) */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Scenario Status</label>
                                  <RASelect
                                    value={filters.scenarioStatus}
                                    onChange={(v) => handleFilterChange("scenarioStatus", v)}
                                    options={activeScenarioStatusOptions}
                                    placeholder="Locked"
                                    ariaLabel="Scenario Status"
                                    isLoading={!cacheData}
                                    disabled={true}
                                  />
                                </div>

                                {/* 2. MBR: Asset */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Asset</label>
                                  <RASelect
                                    value={filters.asset}
                                    onChange={(v) => handleFilterChange("asset", v)}
                                    options={activeAssetOptions}
                                    placeholder="Select Asset"
                                    ariaLabel="Asset"
                                    disabled={!filters.scenarioStatus}
                                    isLoading={!cacheData || !filters.scenarioStatus}
                                  />
                                </div>

                                {/* 3. MBR: Actuals Scenario | DISABLED for I-DXd (no actuals) */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Actuals</label>
                                  <RASelect
                                    value={filters.actualsScenario}
                                    onChange={(v) => handleFilterChange("actualsScenario", v)}
                                    options={activeActualsScenarioOptions}
                                    placeholder={filters.asset === "I-DXd" ? "Not available for I-DXd" : "Select Actuals Scenario"}
                                    ariaLabel="Actuals Scenario"
                                    disabled={!filters.asset || filters.asset === "I-DXd"}
                                    isLoading={!cacheData || !filters.asset}
                                  />
                                  {filters.asset === "I-DXd" && (
                                    <span style={{ fontSize: '11px', color: '#6b7280', marginTop: '4px', display: 'block' }}>
                                      I-DXd has no actuals scenarios
                                    </span>
                                  )}
                                </div>

                                {/* 4. MBR: Forecast Cycle (LE only) */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Forecast Cycle</label>
                                  <RASelect
                                    value={filters.cycle}
                                    onChange={(v) => handleFilterChange("cycle", v)}
                                    options={activeCycleOptions}
                                    placeholder="Select Forecast Cycle"
                                    ariaLabel="Forecast Cycle"
                                    disabled={!filters.scenarioStatus}
                                    isLoading={!cacheData || !filters.scenarioStatus}
                                  />
                                </div>

                                {/* 5. MBR: Plan Cycle - Display-only, auto-populated */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Plan Cycle</label>
                                  <RASelect
                                    value={filters.planCycle}
                                    onChange={() => { }} // Read-only — auto-populated by system
                                    options={filters.planCycle && filters.planCycle !== "-" ? [filters.planCycle] : []}
                                    placeholder="Auto-populated"
                                    ariaLabel="Plan Cycle"
                                    disabled={true}
                                  />
                                </div>

                                {/* 6. MBR: Indication (All selected, locked) */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Indication</label>
                                  <MultiSelectRASelect
                                    value={filters.indication}
                                    onChange={(v) => handleFilterChange("indication", v)}
                                    options={activeIndicationOptions}
                                    placeholder="All Indications"
                                    ariaLabel="Indication"
                                    disabled={true}
                                    isLoading={!cacheData || !filters.scenarioStatus || !filters.cycle || !filters.asset}
                                    open={indicationDropdownOpen}
                                    onOpenChange={setIndicationDropdownOpen}
                                  />
                                </div>
                              </>
                            ) : (
                              /* DEFAULT ORDER FOR LE, AF, PLAN */
                              <>
                                {/* 1. Scenario Status - FIRST */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Scenario Status</label>
                                  <RASelect
                                    value={filters.scenarioStatus}
                                    onChange={(v) => handleFilterChange("scenarioStatus", v)}
                                    options={activeScenarioStatusOptions}
                                    placeholder="Select Scenario Status"
                                    ariaLabel="Scenario Status"
                                    isLoading={!cacheData}
                                  />
                                </div>

                                {/* 2. Forecast Cycle */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Forecast Cycle</label>
                                  <RASelect
                                    value={filters.cycle}
                                    onChange={(v) => handleFilterChange("cycle", v)}
                                    options={activeCycleOptions}
                                    placeholder="Select Forecast Cycle"
                                    ariaLabel="Forecast Cycle"
                                    disabled={!filters.scenarioStatus}
                                    isLoading={!cacheData || !filters.scenarioStatus}
                                  />
                                </div>

                                {/* 3. Comparator Cycle - Display-only, auto-populated */}
                                {/* Visible for LE and AF only (Plan has no comparator, MBR shows it below) */}
                                {selectedCategory && selectedCategory.id !== "plan" && selectedCategory.id !== "mbr" && (
                                  <div className="ra-filter-group">
                                    <label className="ra-filter-label">
                                      {`Previous ${selectedCategory.label.split(" ")[0]} Cycle`}
                                    </label>
                                    <RASelect
                                      value={filters.comparator}
                                      onChange={() => { }} // Read-only — auto-populated by system
                                      options={filters.comparator && filters.comparator !== "-" ? [filters.comparator] : []}
                                      placeholder="Auto-populated"
                                      ariaLabel="Comparator Cycle"
                                      disabled={true}
                                    />
                                  </div>
                                )}

                                {/* 4. Plan Cycle - Display-only, auto-populated (LE and AF only) */}
                                {selectedCategory && (selectedCategory.id === "le" || selectedCategory.id === "af") && (
                                  <div className="ra-filter-group">
                                    <label className="ra-filter-label">Plan Cycle</label>
                                    <RASelect
                                      value={filters.planCycle}
                                      onChange={() => { }} // Read-only — auto-populated by system
                                      options={filters.planCycle && filters.planCycle !== "-" ? [filters.planCycle] : []}
                                      placeholder="Auto-populated"
                                      ariaLabel="Plan Cycle"
                                      disabled={true}
                                    />
                                  </div>
                                )}

                                {/* 5. Asset - Depends on scenarioStatus */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Asset</label>
                                  <RASelect
                                    value={filters.asset}
                                    onChange={(v) => handleFilterChange("asset", v)}
                                    options={activeAssetOptions}
                                    placeholder="Select Asset"
                                    ariaLabel="Asset"
                                    disabled={!filters.scenarioStatus}
                                    isLoading={!cacheData || !filters.scenarioStatus}
                                  />
                                </div>

                                {/* 6. Scenario Name - Depends on Scenario Status, Cycle, and Asset */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Scenario Name</label>
                                  <RASelect
                                    value={filters.scenarioName}
                                    onChange={(v) => handleFilterChange("scenarioName", v)}
                                    options={activeScenarioNameOptions}
                                    placeholder="Select Scenario Name"
                                    ariaLabel="Scenario Name"
                                    disabled={!filters.scenarioStatus || !filters.cycle || !filters.asset}
                                    isLoading={!cacheData || !filters.scenarioStatus || !filters.cycle || !filters.asset}
                                  />
                                </div>

                                {/* 7. Indication - Only works in brand or indication sub-category, NOT leadership */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Indication</label>
                                  <MultiSelectRASelect
                                    value={filters.indication}
                                    onChange={(v) => handleFilterChange("indication", v)}
                                    options={activeIndicationOptions}
                                    placeholder={selectedSubCategory?.id === "leadership" ? "Not available for Leadership" : "Select Indication"}
                                    ariaLabel="Indication"
                                    disabled={!filters.scenarioStatus || !filters.cycle || !filters.asset || selectedSubCategory?.id === "leadership"}
                                    isLoading={!cacheData || !filters.scenarioStatus || !filters.cycle || !filters.asset}
                                    open={indicationDropdownOpen}
                                    onOpenChange={setIndicationDropdownOpen}
                                  />
                                </div>

                                {/* 8. Actuals Scenario - Independent filter | DISABLED for I-DXd (no actuals) */}
                                <div className="ra-filter-group">
                                  <label className="ra-filter-label">Actuals</label>
                                  <RASelect
                                    value={filters.actualsScenario}
                                    onChange={(v) => handleFilterChange("actualsScenario", v)}
                                    options={activeActualsScenarioOptions}
                                    placeholder={filters.asset === "I-DXd" ? "Not available for I-DXd" : "Select Actuals Scenario"}
                                    ariaLabel="Actuals Scenario"
                                    disabled={!filters.asset || filters.asset === "I-DXd"}
                                    isLoading={!cacheData || !filters.asset}
                                  />
                                  {filters.asset === "I-DXd" && (
                                    <span style={{ fontSize: '11px', color: '#6b7280', marginTop: '4px', display: 'block' }}>
                                      I-DXd has no actuals scenarios
                                    </span>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Review Button - Separate div below all dropdowns */}
                        <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'flex-start' }}>
                          <button
                            className="ra-btn ra-btn-primary ra-btn-large"
                            onClick={handleViewReview}
                            disabled={!isConfigComplete}
                            style={{ minWidth: '200px' }}
                          >
                            Review Selections
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="9 18 15 12 9 6"></polyline>
                            </svg>
                          </button>
                        </div>
                      </>
                    ) : (
                      /* STEP 1: Review Table */
                      <div className="ra-review-panel">
                        <div className="ra-review-header">
                          <button
                            className="ra-btn ra-btn-secondary"
                            onClick={handleBackToConfig}
                            style={{ marginBottom: '8px' }}
                          >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="15 18 9 12 15 6"></polyline>
                            </svg>
                            Back to Filters
                          </button>
                          <h3 style={{ fontSize: '15px', fontWeight: 600, marginBottom: '4px', color: '#6b7280' }}>
                            Review Your Selections
                          </h3>
                          <p style={{ fontSize: '12px', color: '#6b7280', marginBottom: '8px' }}>
                            Status: {filters.scenarioStatus} | Asset: {filters.asset} | Actuals: {filters.actualsScenario || 'Not selected'}
                          </p>
                        </div>

                        {reviewTableData.length > 0 ? (
                          <div className="ra-review-table-wrapper" style={{ maxHeight: '280px', overflowY: 'auto', marginBottom: '12px' }}>
                            <table className="ra-review-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                              <thead style={{ position: 'sticky', top: 0, backgroundColor: '#f9fafb', zIndex: 1 }}>
                                <tr>
                                  <th style={{ padding: '8px', textAlign: 'left', borderBottom: '2px solid #e5e7eb', fontWeight: 600, color: '#6b7280', fontSize: '11px' }}>Cycle</th>
                                  <th style={{ padding: '8px', textAlign: 'left', borderBottom: '2px solid #e5e7eb', fontWeight: 600, color: '#6b7280', fontSize: '11px' }}>Indication</th>
                                  <th style={{ padding: '8px', textAlign: 'left', borderBottom: '2px solid #e5e7eb', fontWeight: 600, color: '#6b7280', fontSize: '11px' }}>Scenario Name</th>
                                  <th style={{ padding: '8px', textAlign: 'left', borderBottom: '2px solid #e5e7eb', fontWeight: 600, color: '#6b7280', fontSize: '11px' }}>Actuals</th>
                                </tr>
                              </thead>
                              <tbody>
                                {reviewTableData.map((row, index) => (
                                  <tr key={index} style={{ borderBottom: '1px solid #e5e7eb' }}>
                                    <td style={{ padding: '8px', color: '#6b7280' }}>{row.cycle}</td>
                                    <td style={{ padding: '8px', color: '#6b7280' }}>{row.indication}</td>
                                    <td style={{ padding: '8px', color: '#6b7280' }}>{row.scenarioName}</td>
                                    <td style={{ padding: '8px', color: '#6b7280' }}>{row.actualsScenario}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div style={{ padding: '40px', textAlign: 'center', color: '#9ca3af', backgroundColor: '#f9fafb', borderRadius: '8px', marginBottom: '20px' }}>
                            <p style={{ fontSize: '14px', marginBottom: '8px', color: '#9ca3af' }}>No data found for the selected filters.</p>
                            <p style={{ fontSize: '12px', color: '#9ca3af' }}>Please check your selections and try again.</p>
                          </div>
                        )}

                        {/* Generate Report Button */}
                        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                          <button
                            className="ra-btn ra-btn-primary ra-btn-large"
                            onClick={handleGenerateReportClick}
                            disabled={!isConfigComplete || isGeneratingReport || reviewTableData.length === 0}
                            style={{ minWidth: '200px' }}
                          >
                            {isGeneratingReport ? (
                              <>
                                <svg className="ra-spinner" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                                </svg>
                                Generating...
                              </>
                            ) : (
                              <>
                                Generate Report
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="9 18 15 12 9 6"></polyline>
                                </svg>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 1 && (
          // STEP 1: Report History
          <div className="ra-history-page">
            <div className="ra-history-content-card">

              <div className="ra-history-table-wrapper">
                {isLoadingHistory ? (
                  <div style={{ padding: '40px', textAlign: 'center', color: '#6b7280', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                    <svg className="ra-spinner" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#bd302b' }}>
                      <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                    </svg>
                    <span style={{ fontSize: '16px', fontWeight: 500 }}>Loading history...</span>
                  </div>
                ) : (
                  <table className="ra-history-table">
                    <thead>
                      <tr>
                        <th style={{ width: '40px' }}></th>
                        <th>Report Name</th>
                        <th>Status</th>
                        <th>Generated On</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportHistory.length === 0 && (
                        <tr>
                          <td colSpan="5" style={{ textAlign: 'center', padding: '40px', color: '#6b7280' }}>
                            No reports found. Generate your first report!
                          </td>
                        </tr>
                      )}
                      {reportHistory.map((report) => (
                        <React.Fragment key={report.id}>
                          <tr
                            className="ra-history-row"
                            onClick={() => toggleRowExpansion(report.id)}
                            style={{ cursor: 'pointer' }}
                          >
                            <td>
                              <button
                                className="ra-expand-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleRowExpansion(report.id);
                                }}
                                aria-label={expandedRows.has(report.id) ? "Collapse row" : "Expand row"}
                              >
                                {expandedRows.has(report.id) ? <LuChevronDown size={18} /> : <LuChevronRight size={18} />}
                              </button>
                            </td>
                            <td className="ra-history-ppt-name">
                              <div className="ra-ppt-name-wrapper">
                                <span className="ra-ppt-name-text">{report.pptName}</span>
                              </div>
                            </td>
                            <td>
                              <span className={`ra-status-badge ra-status-${report.status.toLowerCase().replace(/\s+/g, '-')}`}>
                                {(report.status === "Processing" || report.status === "Generating") && (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ra-spinner">
                                    <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                                  </svg>
                                )}
                                {report.status === "Ready" && (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                                    <polyline points="22 4 12 14.01 9 11.01"></polyline>
                                  </svg>
                                )}
                                {report.status === "Failed" && (
                                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="18" y1="6" x2="6" y2="18"></line>
                                    <line x1="6" y1="6" x2="18" y2="18"></line>
                                  </svg>
                                )}
                                {report.status}
                              </span>
                            </td>
                            <td>
                              <div className="ra-generated-on">
                                <LuClock size={14} />
                                <span>
                                  {(() => {
                                    const timestamp = report.generatedOn;
                                    if (!timestamp) return '-';

                                    try {
                                      const date = new Date(timestamp);
                                      if (isNaN(date.getTime())) return timestamp;

                                      // Add 5 hours to compensate for the known delta
                                      date.setTime(date.getTime() + 5 * 60 * 60 * 1000);

                                      // Format as DD-MM-YYYY hh:mm AM/PM IST
                                      const day = String(date.getDate()).padStart(2, '0');
                                      const month = String(date.getMonth() + 1).padStart(2, '0');
                                      const year = date.getFullYear();

                                      let hours = date.getHours();
                                      const minutes = String(date.getMinutes()).padStart(2, '0');
                                      const ampm = hours >= 12 ? 'PM' : 'AM';

                                      hours = hours % 12;
                                      hours = hours ? hours : 12; // the hour '0' should be '12'

                                      const timezone = getSystemTimezoneAbbreviation(date);

                                      return `${month}-${day}-${year} ${String(hours).padStart(2, '0')}:${minutes} ${ampm} ${timezone}`;
                                    } catch (e) {
                                      return timestamp;
                                    }
                                  })()}
                                </span>
                              </div>
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              <div className="ra-history-actions">
                                <button
                                  className={`ra-action-btn ra-action-preview`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handlePreviewReport(report.id);
                                  }}
                                  disabled={report.status !== "Ready" || loadingReportId === report.id}
                                  title={
                                    report.status === "Failed" ? "Report generation failed" :
                                      report.status === "Ready" ? "View and select slides" :
                                        "Report processing..."
                                  }
                                >
                                  {loadingReportId === report.id ? (
                                    <>
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ra-spinner">
                                        <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                                      </svg>
                                      Loading...
                                    </>
                                  ) : (
                                    <>
                                      <LuEye size={16} />
                                      View
                                    </>
                                  )}
                                </button>
                                <button
                                  className="ra-action-btn ra-action-download"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDownloadReport(report.id);
                                  }}
                                  disabled={report.status !== "Ready" || downloadingReportId === report.id}
                                  title={report.status === "Ready" ? "Download report" : "Report not ready for download"}
                                >
                                  {downloadingReportId === report.id ? (
                                    <>
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ra-spinner">
                                        <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
                                      </svg>
                                      Downloading...
                                    </>
                                  ) : (
                                    <>
                                      <LuDownload size={16} />
                                      Download
                                    </>
                                  )}
                                </button>
                              </div>
                            </td>
                          </tr>
                          {expandedRows.has(report.id) && (
                            <tr className="ra-history-expanded-row">
                              <td colSpan="5">
                                <div className="ra-expanded-content">
                                  {/* Configure Filters Section */}
                                  <div className="ra-filter-section">
                                    <h4 className="ra-expanded-title">Deck Selection</h4>
                                    <div className="ra-expanded-filters">
                                      <div className="ra-expanded-filter-item">
                                        <span className="ra-expanded-filter-label">Category:</span>
                                        <span className="ra-expanded-filter-value">{report.configureFilters?.category || '-'}</span>
                                      </div>
                                      <div className="ra-expanded-filter-item">
                                        <span className="ra-expanded-filter-label">Sub-Category:</span>
                                        <span className="ra-expanded-filter-value">{report.configureFilters?.subCategory || '-'}</span>
                                      </div>
                                      <div className="ra-expanded-filter-item">
                                        <span className="ra-expanded-filter-label">Asset:</span>
                                        <span className="ra-expanded-filter-value">{report.configureFilters?.asset || '-'}</span>
                                      </div>
                                      <div className="ra-expanded-filter-item">
                                        <span className="ra-expanded-filter-label">Indication:</span>
                                        <span className="ra-expanded-filter-value">
                                          {Array.isArray(report.configureFilters?.indication)
                                            ? (report.configureFilters.indication.includes("ALL") ? "ALL" : report.configureFilters.indication.join(", "))
                                            : (report.configureFilters?.indication || '-')
                                          }
                                        </span>
                                      </div>
                                      <div className="ra-expanded-filter-item">
                                        <span className="ra-expanded-filter-label">Forecast Cycle:</span>
                                        <span className="ra-expanded-filter-value">{report.configureFilters?.cycle || '-'}</span>
                                      </div>
                                      {report.configureFilters.comparator && report.configureFilters.comparator !== "-" && (
                                        <div className="ra-expanded-filter-item">
                                          <span className="ra-expanded-filter-label">Comparator Cycle:</span>
                                          <span className="ra-expanded-filter-value">{report.configureFilters.comparator}</span>
                                        </div>
                                      )}
                                      {report.configureFilters.planCycle && report.configureFilters.planCycle !== "-" && (
                                        <div className="ra-expanded-filter-item">
                                          <span className="ra-expanded-filter-label">Plan Cycle:</span>
                                          <span className="ra-expanded-filter-value">{report.configureFilters.planCycle}</span>
                                        </div>
                                      )}
                                      {/* <div className="ra-expanded-filter-item">
                                      <span className="ra-expanded-filter-label">Base Year:</span>
                                      <span className="ra-expanded-filter-value">{report.configureFilters.baseYear}</span>
                                    </div> */}
                                    </div>
                                  </div>

                                  {/* Preview Filters Section */}
                                  {(() => {
                                    const hasSlideType = report.previewFilters.slideType && report.previewFilters.slideType.length > 0;
                                    const hasIndication = report.previewFilters.indication && report.previewFilters.indication.length > 0;
                                    const hasSection = report.previewFilters.section && report.previewFilters.section.length > 0;
                                    const hasAnyPreviewFilter = hasSlideType || hasIndication || hasSection;

                                    // Only render the section if at least one filter has a value
                                    if (!hasAnyPreviewFilter) return null;

                                    return (
                                      <div className="ra-filter-section">
                                        <h4 className="ra-expanded-title">Preview Filters</h4>
                                        <div className="ra-expanded-filters">
                                          {hasSlideType && (
                                            <div className="ra-expanded-filter-item">
                                              <span className="ra-expanded-filter-label">Slide Type:</span>
                                              <span className="ra-expanded-filter-value">{report.previewFilters.slideType.join(", ")}</span>
                                            </div>
                                          )}
                                          {hasIndication && (
                                            <div className="ra-expanded-filter-item">
                                              <span className="ra-expanded-filter-label">Indication:</span>
                                              <span className="ra-expanded-filter-value">
                                                {report.previewFilters.indication.includes("ALL")
                                                  ? "ALL"
                                                  : report.previewFilters.indication.join(", ")}
                                              </span>
                                            </div>
                                          )}
                                          {hasSection && (
                                            <div className="ra-expanded-filter-item">
                                              <span className="ra-expanded-filter-label">Section:</span>
                                              <span className="ra-expanded-filter-value">{report.previewFilters.section.join(", ")}</span>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })()}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          // STEP 3: Review & Download
          <>
            {/* Split View */}
            <div
              ref={splitViewRef}
              className={`ra-split-view ${isFullScreen ? 'is-fullscreen' : ''}`}
              style={thumbnailWidth > 0 && !isFullScreen ? {
                gridTemplateColumns: `${thumbnailWidth}px 1px 1fr`
              } : undefined}
            >
              {/* Left: Thumbnails - Conditional Rendering */}
              {!isFullScreen && (
                <div ref={thumbnailsRef} className="ra-thumbnails">
                  {/* Toolbar with Select All and Collapse/Expand All buttons */}
                  <div className="ra-thumbnails-toolbar">
                    {/* Only show Select All for non-completed reports */}
                    {currentReport?.status !== "Completed" && (
                      <button
                        className="ra-btn ra-btn-secondary ra-btn-sm ra-toolbar-btn"
                        onClick={handleSelectAll}
                        title={availableSlides.every(id => selectedSlideIds.has(id)) ? "Deselect all slides" : "Select all slides"}
                      >
                        <LuListChecks size={16} />
                        {availableSlides.every(id => selectedSlideIds.has(id)) ? "Clear All" : "Select All"}
                      </button>
                    )}
                    <button
                      className="ra-btn ra-btn-secondary ra-btn-sm ra-toolbar-btn"
                      onClick={handleCollapseExpandAll}
                      title={groupedSlides.every(g => collapsedGroups.has(g.id)) ? "Expand all groups" : "Collapse all groups"}
                    >
                      <LuChevronsUpDown size={16} />
                      {groupedSlides.every(g => collapsedGroups.has(g.id)) ? "Expand All" : "Collapse All"}
                    </button>
                  </div>

                  <Document
                    file={currentReport?.pdfUrl || samplePDF}
                    onLoadSuccess={onDocumentLoadSuccess}
                    loading={
                      <div className="ra-pdf-loading">
                        <svg className="ra-loading-spinner" width="56" height="56" viewBox="0 0 56 56" xmlns="http://www.w3.org/2000/svg">
                          <circle cx="28" cy="28" r="24" fill="none" stroke="#e5e7eb" strokeWidth="4" />
                          <circle cx="28" cy="28" r="24" fill="none" stroke="#bd302b" strokeWidth="4" strokeDasharray="150" strokeDashoffset="50" strokeLinecap="round" />
                        </svg>
                        <div className="ra-loading-text">Loading slides...</div>
                      </div>
                    }
                  >
                    {groupedSlides.map(group => {
                      const isCollapsed = collapsedGroups.has(group.id);
                      // Use the slides already calculated in the group
                      const groupPageIds = group.slides;

                      // Check if all pages in this group are selected
                      const isGroupSelected = groupPageIds.length > 0 && groupPageIds.every(id => selectedSlideIds.has(id));

                      return (
                        <div key={group.id} className="ra-thumbnail-group">
                          <div className="ra-group-header" onClick={() => toggleGroup(group.id)}>
                            <button className="ra-group-toggle">
                              {isCollapsed ? <LuChevronRight /> : <LuChevronDown />}
                            </button>
                            <h4>{group.title}</h4>
                            {/* Only show checkbox for non-completed reports */}
                            {currentReport?.status !== "Completed" && (
                              <input
                                type="checkbox"
                                className="ra-checkbox"
                                checked={isGroupSelected}
                                onChange={(e) => toggleGroupSelection(e, groupPageIds)}
                                onClick={(e) => e.stopPropagation()}
                              />
                            )}
                          </div>
                          {!isCollapsed && (
                            <div className="ra-group-items">
                              {groupPageIds.map(pageNum => {
                                const isSelected = selectedSlideIds.has(pageNum);
                                const isActive = activeSlideId === pageNum;
                                return (
                                  <div
                                    key={pageNum}
                                    id={`thumbnail-${pageNum}`}
                                    className={`ra-thumbnail-card ${isActive ? 'is-active' : ''} ${isSelected ? 'is-selected' : ''}`}
                                    onClick={() => setActiveSlideId(pageNum)}
                                  >
                                    <div className="ra-thumbnail-header">
                                      {/* Only show checkbox for non-completed reports */}
                                      {currentReport?.status !== "Completed" && (
                                        <input
                                          type="checkbox"
                                          className="ra-checkbox"
                                          checked={isSelected}
                                          onChange={() => toggleSlide(pageNum)}
                                          onClick={(e) => e.stopPropagation()}
                                        />
                                      )}
                                      <span
                                        className="ra-thumbnail-number"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (currentReport?.status !== "Completed") {
                                            toggleSlide(pageNum);
                                          }
                                        }}
                                      >
                                        Slide {pageNum}
                                      </span>
                                    </div>
                                    <div className="ra-thumbnail-preview">
                                      <Page
                                        pageNumber={pageNum}
                                        scale={1.5}
                                        renderTextLayer={false}
                                        renderAnnotationLayer={false}
                                        loading={<div className="ra-page-loading"></div>}
                                      />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </Document>
                </div>
              )}

              {/* Resizable Divider */}
              {!isFullScreen && (
                <div
                  className="ra-divider"
                  aria-hidden="true"
                  role="separator"
                  aria-orientation="vertical"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    const minWidth = 200;
                    const maxWidth = 600;
                    const clamp = (v) => Math.max(minWidth, Math.min(v, maxWidth));

                    if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      const currentWidth = thumbnailWidth || (thumbnailsRef.current?.getBoundingClientRect().width || 260);
                      setThumbnailWidth(clamp(currentWidth - 10));
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      const currentWidth = thumbnailWidth || (thumbnailsRef.current?.getBoundingClientRect().width || 260);
                      setThumbnailWidth(clamp(currentWidth + 10));
                    }
                  }}
                  onMouseDown={(e) => {
                    const startX = e.clientX;
                    // Capture current pixel width
                    let startWidth = thumbnailWidth;
                    if (startWidth <= 0 && thumbnailsRef.current) {
                      startWidth = thumbnailsRef.current.getBoundingClientRect().width;
                      setThumbnailWidth(startWidth);
                    }

                    const minWidth = 250;
                    const maxWidth = 600;

                    const move = (ev) => {
                      const dx = ev.clientX - startX;
                      const next = Math.max(minWidth, Math.min(startWidth + dx, maxWidth));
                      setThumbnailWidth(next);
                    };

                    const up = () => {
                      window.removeEventListener('mousemove', move);
                      window.removeEventListener('mouseup', up);
                    };

                    window.addEventListener('mousemove', move);
                    window.addEventListener('mouseup', up);
                  }}
                  style={{ cursor: 'col-resize' }}
                />
              )}

              {/* Right: Large Preview */}
              {/* Right: Large Preview */}
              {/* Right: Large Preview */}
              <div className="ra-preview">
                <div className="ra-preview-content" ref={previewWrapperRef}>
                  <div className={`ra-preview-slide-container ${isFullScreen ? 'is-fullscreen' : ''}`} style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>

                    {/* Full Screen Filmstrip at Top */}
                    {isFullScreen && (
                      <FilmstripViewer
                        pdfFile={currentReport?.pdfUrl || samplePDF}
                        slides={availableSlides}
                        activeSlideId={activeSlideId}
                        selectedSlideIds={selectedSlideIds}
                        onSlideClick={setActiveSlideId}
                        onToggleSlide={toggleSlide}
                        isVisible={showControls}
                        isReadOnly={currentReport?.status === "Completed"}
                        onMouseEnter={() => {
                          if (hideControlsTimeoutRef.current) clearTimeout(hideControlsTimeoutRef.current);
                          setShowControls(true);
                        }}
                      />
                    )}

                    {isFullScreen && (
                      <button
                        className={`ra-nav-btn ra-nav-prev ${showControls ? 'is-visible' : 'is-hidden'}`}
                        onClick={handlePrevSlide}
                        disabled={activeSlideId <= 1}
                        title="Previous Slide"
                      >
                        <LuChevronLeft size={32} />
                      </button>
                    )}

                    <Document
                      file={currentReport?.pdfUrl || samplePDF}
                      loading={
                        <div className="ra-pdf-loading ra-pdf-loading-preview">
                          <div className="ra-loading-content">
                            <svg className="ra-loading-spinner" width="56" height="56" viewBox="0 0 56 56" xmlns="http://www.w3.org/2000/svg">
                              <circle cx="28" cy="28" r="24" fill="none" stroke="#e5e7eb" strokeWidth="4" />
                              <circle cx="28" cy="28" r="24" fill="none" stroke="#bd302b" strokeWidth="4" strokeDasharray="150" strokeDashoffset="50" strokeLinecap="round" />
                            </svg>
                            <div className="ra-loading-text">Loading preview...</div>
                            <div className="ra-loading-subtext">Preparing your slides</div>
                          </div>
                        </div>
                      }
                    >
                      <Page
                        pageNumber={activeSlideId}
                        // Optimized quality - crisp and lightweight
                        scale={2.0}
                        renderTextLayer={false}
                        renderAnnotationLayer={false}
                        className="ra-pdf-page-shadow"
                        loading={<div className="ra-page-loading"></div>}
                      />
                    </Document>

                    {isFullScreen && (
                      <button
                        className={`ra-nav-btn ra-nav-next ${showControls ? 'is-visible' : 'is-hidden'}`}
                        onClick={handleNextSlide}
                        disabled={activeSlideId >= (numPages || 1)}
                        title="Next Slide"
                      >
                        <LuChevronRight size={32} />
                      </button>
                    )}

                    {/* Full Screen Footer - Selection and Page Info */}
                    {isFullScreen && (
                      <div className="ra-fullscreen-footer">
                        <div className="ra-fullscreen-controls">
                          {/* Only show selection checkbox for non-completed reports */}
                          {currentReport?.status !== "Completed" && (
                            <label
                              className={`ra-icon-btn ra-fullscreen-select ${selectedSlideIds.has(activeSlideId) ? 'is-active' : ''}`}
                              title={selectedSlideIds.has(activeSlideId) ? "Deselect this slide" : "Select this slide"}
                            >
                              <input
                                type="checkbox"
                                className="ra-checkbox"
                                checked={selectedSlideIds.has(activeSlideId)}
                                onChange={() => toggleSlide(activeSlideId)}
                              />
                            </label>
                          )}
                          <span className="ra-fullscreen-page-info">Slide {activeSlideId} of {numPages}</span>

                          {/* Download button for non-completed reports */}
                          {currentReport?.status !== "Completed" && (
                            <button
                              className="ra-btn ra-btn-primary ra-btn-sm ra-fullscreen-download"
                              onClick={handleDownload}
                              disabled={selectedSlideIds.size === 0 || isDownloading}
                              title={selectedSlideIds.size === 0 ? "Select slides to download" : "Download selected slides"}
                            >
                              {isDownloading ? (
                                <>Downloading...</>
                              ) : (
                                <>
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                    <polyline points="7 10 12 15 17 10"></polyline>
                                    <line x1="12" y1="15" x2="12" y2="3"></line>
                                  </svg>
                                  Download
                                </>
                              )}
                            </button>
                          )}

                          <button
                            className="ra-icon-btn ra-fullscreen-exit"
                            onClick={togglePresentationMode}
                            title="Exit Full Screen"
                          >
                            <LuMinimize size={18} />
                          </button>
                        </div>
                      </div>
                    )}

                  </div>
                </div>

                {/* Preview Footer */}
                {!isFullScreen && (
                  <div className="ra-preview-footer">
                    <div className="ra-footer-left">
                      <span className="ra-step2-page-info">Slide {activeSlideId} of {numPages}</span>
                    </div>

                    <div className="ra-footer-center">
                    </div>

                    <div className="ra-footer-right">
                      {/* Only show selection features for non-completed reports */}
                      {currentReport?.status !== "Completed" && (
                        <>
                          {/* Select Current Slide Toggle */}
                          <label
                            className={`ra-icon-btn ${selectedSlideIds.has(activeSlideId) ? 'is-active' : ''}`}
                            title={selectedSlideIds.has(activeSlideId) ? "Deselect this slide" : "Select this slide"}
                            style={{ cursor: 'pointer' }}
                          >
                            <input
                              type="checkbox"
                              className="ra-checkbox"
                              checked={selectedSlideIds.has(activeSlideId)}
                              onChange={() => toggleSlide(activeSlideId)}
                            />
                          </label>

                          <div className="ra-selection-counter">
                            <span className="ra-selection-count">{selectedSlideIds.size} selected</span>
                          </div>

                          <div className="ra-step2-divider"></div>

                          <button className="ra-btn ra-btn-secondary ra-btn-sm" onClick={handleSelectAll}>
                            {availableSlides.length > 0 && availableSlides.every(id => selectedSlideIds.has(id)) ? "Clear All" : "Select All"}
                          </button>

                          <div className="ra-step2-divider"></div>
                        </>
                      )}

                      {/* Full Screen Toggle - always visible */}
                      <button
                        className="ra-icon-btn"
                        onClick={togglePresentationMode}
                        title="Full Screen Mode"
                      >
                        <LuMaximize size={18} />
                      </button>

                      {/* Only show Download button for non-completed reports */}
                      {currentReport?.status !== "Completed" && (
                        <>
                          <div className="ra-step2-divider"></div>

                          <button
                            className="ra-btn ra-btn-primary ra-btn-sm"
                            onClick={handleDownload}
                            disabled={selectedSlideIds.size === 0 || isDownloading}
                          >
                            {isDownloading ? (
                              <>Downloading...</>
                            ) : (
                              <>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                                  <polyline points="7 10 12 15 17 10"></polyline>
                                  <line x1="12" y1="15" x2="12" y2="3"></line>
                                </svg>
                                Download
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* Decorative wave - only show in config step */}
        {step === 0 && <div className="ra-wave" aria-hidden="true" />}

        {/* Template Modal */}
        {showTemplateModal && createPortal(
          <div className="ra-modal-overlay" onClick={() => setShowTemplateModal(false)}>
            <div className="ra-modal-content ra-template-modal" onClick={(e) => e.stopPropagation()}>
              <div className="ra-modal-header">
                <h2>Report Templates</h2>
                <button
                  className="ra-modal-close"
                  onClick={() => setShowTemplateModal(false)}
                  aria-label="Close template modal"
                >
                  <LuX size={24} />
                </button>
              </div>

              <div className="ra-modal-body">
                <p className="ra-template-intro">
                  Select a category to view its template details.
                </p>

                {/* Template Categories List */}
                <div className="ra-template-list">
                  {DECK_CATEGORIES.map((category) => (
                    <div key={category.id} className="ra-template-list-item">
                      <div className="ra-template-list-icon">
                        {renderIcon(category.icon)}
                      </div>
                      <div className="ra-template-list-info">
                        <h3>{category.label}</h3>
                        <p>{category.description}</p>
                      </div>
                      <button
                        className="ra-btn ra-btn-primary ra-btn-sm"
                        disabled={category.disabled}
                        onClick={() => {
                          if (category.disabled) return; // Prevent action if disabled

                          // Create a mock report for template preview
                          const templateReport = {
                            id: 'template-' + category.id,
                            pptName: category.label + ' - Template',
                            pdfUrl: TEMPLATE_PDF_MAP[category.id] || samplePDF,
                            status: 'Completed', // Read-only mode (not selectable)
                            generatedOn: new Date().toLocaleString(),
                            slides: [], // All slides from sample PDF
                            configureFilters: {
                              category: category.label,
                              subCategory: 'Template Preview',
                              asset: 'Sample',
                              indication: ['ALL'],
                              cycle: 'Template',
                              comparator: '',
                              planCycle: '',
                              baseYear: '2025'
                            },
                            previewFilters: {
                              slideType: [],
                              indication: [],
                              section: []
                            }
                          };

                          setCurrentReport(templateReport);
                          setShowTemplateModal(false);

                          // Reset slide selection and active slide
                          setSelectedSlideIds(new Set());
                          setActiveSlideId(1);

                          // Expand the first group (Executive Summary) by default
                          if (MOCK_GROUPS.length > 0) {
                            const firstGroupId = MOCK_GROUPS[0].id;
                            const allGroupIds = [...MOCK_GROUPS.map(g => g.id), "other"];
                            // Create set of ALL groups (collapsing them), then remove the first one to "expand" it
                            const newCollapsed = new Set(allGroupIds);
                            newCollapsed.delete(firstGroupId);
                            setCollapsedGroups(newCollapsed);
                          }

                          setPreviousStep(step);
                          setStep(2); // Navigate to review page
                        }}
                      >
                        View
                      </button>
                    </div>
                  ))}
                </div>
              </div>


            </div>
          </div>,
          document.body
        )}


        {/* Help Modal */}
        {showHelpModal && step === 2 && createPortal(
          <div className="ra-help-modal-overlay" onClick={() => setShowHelpModal(false)}>
            <div className="ra-help-modal" onClick={(e) => e.stopPropagation()}>
              <div className="ra-help-modal-header">
                <h2>{currentReport?.status === "Completed" ? "Review Instructions" : "Preview Instructions"}</h2>
                <button
                  className="ra-help-modal-close"
                  onClick={() => setShowHelpModal(false)}
                  aria-label="Close help"
                >
                  <LuX size={24} />
                </button>
              </div>

              <div className="ra-help-modal-content">
                {/* Instructions Section */}
                <section className="ra-help-section">
                  <h3>How to Use This Page</h3>
                  <div className="ra-help-instructions">
                    <div className="ra-help-instruction-item">
                      <div className="ra-help-instruction-icon">
                        <LuEye size={24} />
                      </div>
                      <div className="ra-help-instruction-text">
                        <strong>{currentReport?.status === "Completed" ? "Review Slides" : "Preview Slides"}</strong>
                        <p>Click any slide thumbnail on the left to view it in the main preview area.</p>
                      </div>
                    </div>
                    {currentReport?.status === "Completed" ? (
                      <>
                        <div className="ra-help-instruction-item">
                          <div className="ra-help-instruction-icon">
                            <LuFileCheck size={24} />
                          </div>
                          <div className="ra-help-instruction-text">
                            <strong>Completed Report</strong>
                            <p>This report has been finalized and is ready for download. You can review all slides but cannot modify selections.</p>
                          </div>
                        </div>
                        <div className="ra-help-instruction-item">
                          <div className="ra-help-instruction-icon">
                            <LuDownload size={24} />
                          </div>
                          <div className="ra-help-instruction-text">
                            <strong>Download Report</strong>
                            <p>Click the "Download" button in the history page to get the completed PowerPoint presentation.</p>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="ra-help-instruction-item">
                          <div className="ra-help-instruction-icon">
                            <LuSquareCheck size={24} />
                          </div>
                          <div className="ra-help-instruction-text">
                            <strong>Select Slides</strong>
                            <p>Use the checkboxes to select slides you want to include in your final PowerPoint export.</p>
                          </div>
                        </div>
                        <div className="ra-help-instruction-item">
                          <div className="ra-help-instruction-icon">
                            <LuFilter size={24} />
                          </div>
                          <div className="ra-help-instruction-text">
                            <strong>Filter Slides</strong>
                            <p>Use the filter dropdowns in the header to narrow down slides by Type, Indication, or Section.</p>
                          </div>
                        </div>
                      </>
                    )}
                    <div className="ra-help-instruction-item">
                      <div className="ra-help-instruction-icon">
                        <LuFolderTree size={24} />
                      </div>
                      <div className="ra-help-instruction-text">
                        <strong>Organize by Sections</strong>
                        <p>Slides are grouped by sections. Click the arrow icons to expand or collapse groups.</p>
                      </div>
                    </div>
                    <div className="ra-help-instruction-item">
                      <div className="ra-help-instruction-icon">
                        <LuMaximize size={24} />
                      </div>
                      <div className="ra-help-instruction-text">
                        <strong>Full Screen Mode</strong>
                        <p>Click the maximize icon to enter presentation mode for a distraction-free viewing experience.</p>
                      </div>
                    </div>
                    {currentReport?.status !== "Completed" && (
                      <div className="ra-help-instruction-item">
                        <div className="ra-help-instruction-icon">
                          <LuFileDown size={24} />
                        </div>
                        <div className="ra-help-instruction-text">
                          <strong>Export PowerPoint</strong>
                          <p>After selecting your slides, click "Download" to get your customized presentation.</p>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* Keyboard Shortcuts Section */}
                <section className="ra-help-section">
                  <h3>Keyboard Shortcuts</h3>
                  <div className="ra-help-shortcuts">
                    <div className="ra-help-shortcut-item">
                      <kbd className="ra-help-kbd">↑</kbd>
                      <span className="ra-help-shortcut-desc">Previous slide (Arrow Left in Full Screen)</span>
                    </div>
                    <div className="ra-help-shortcut-item">
                      <kbd className="ra-help-kbd">↓</kbd>
                      <span className="ra-help-shortcut-desc">Next slide (Arrow Right in Full Screen)</span>
                    </div>
                    <div className="ra-help-shortcut-item">
                      <kbd className="ra-help-kbd">←</kbd>
                      <span className="ra-help-shortcut-desc">Collapse current section</span>
                    </div>
                    <div className="ra-help-shortcut-item">
                      <kbd className="ra-help-kbd">→</kbd>
                      <span className="ra-help-shortcut-desc">Expand current section</span>
                    </div>
                    {currentReport?.status !== "Completed" && (
                      <div className="ra-help-shortcut-item">
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <kbd className="ra-help-kbd">Enter</kbd>
                          <kbd className="ra-help-kbd">Space</kbd>
                        </div>
                        <span className="ra-help-shortcut-desc">Toggle selection of current slide</span>
                      </div>
                    )}
                    <div className="ra-help-shortcut-item">
                      <kbd className="ra-help-kbd">F</kbd>
                      <span className="ra-help-shortcut-desc">Toggle full screen mode</span>
                    </div>
                    <div className="ra-help-shortcut-item">
                      <kbd className="ra-help-kbd">Esc</kbd>
                      <span className="ra-help-shortcut-desc">Exit full screen mode</span>
                    </div>
                  </div>
                </section>

                {/* Tips Section */}
                <section className="ra-help-section ra-help-tips">
                  <h3><LuLightbulb size={20} style={{ display: 'inline-block', marginRight: '8px', verticalAlign: 'middle' }} />Tips</h3>
                  <ul>
                    {currentReport?.status === "Completed" ? (
                      <>
                        <li>This is a completed report in read-only mode. You can review all slides but cannot modify selections.</li>
                        <li>Use the arrow keys (↑/↓) to quickly navigate through slides during your review.</li>
                        {/* <li>Full screen mode is perfect for presenting this completed report to stakeholders.</li> */}
                        <li>To download this report, go back to the History page and click the "Download" button.</li>
                      </>
                    ) : (
                      <>
                        <li>Use "Select All" to quickly select all visible slides, then deselect the ones you don't need.</li>
                        <li>Combine filters to quickly find specific slides (e.g., Chart slides in the Executive Summary section).</li>
                        <li>Your selections are preserved as you navigate - feel free to explore different sections.</li>
                        <li>The selection counter at the bottom shows how many slides you've selected for export.</li>
                      </>
                    )}
                    <li>In full screen mode, navigation buttons auto-hide after 3 seconds. Move your mouse to show them again.</li>
                  </ul>
                </section>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* Report Name Modal - Enter report name before generating */}
        {showReportNameModal && createPortal(
          <div className="ra-modal-overlay" onClick={() => setShowReportNameModal(false)}>
            <div className="ra-modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', width: '90%' }}>
              <div className="ra-modal-body" style={{ padding: '24px' }}>
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#6b7280' }}>
                    Name Your Report
                  </h3>
                  <button
                    onClick={() => setShowReportNameModal(false)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: '#6b7280' }}
                  >
                    <LuX size={18} />
                  </button>
                </div>

                {/* Description */}
                <p style={{ fontSize: '13px', color: '#6b7280', marginBottom: '16px' }}>
                  Enter a name for your report or use the default name below.
                </p>

                {/* Input */}
                <div style={{ marginBottom: '20px' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 500, color: '#6b7280', marginBottom: '6px' }}>
                    Report Name
                  </label>
                  <input
                    type="text"
                    value={reportNameInput}
                    onChange={(e) => setReportNameInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && reportNameInput.trim()) {
                        handleConfirmReportName();
                      }
                    }}
                    placeholder="Enter report name..."
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      border: '1px solid #d1d5db',
                      borderRadius: '6px',
                      fontSize: '13px',
                      color: '#6b7280',
                      outline: 'none',
                      boxSizing: 'border-box',
                      transition: 'border-color 0.2s',
                    }}
                    onFocus={(e) => { e.target.style.borderColor = '#bd302b'; }}
                    onBlur={(e) => { e.target.style.borderColor = '#d1d5db'; }}
                    autoFocus
                  />
                </div>

                {/* Buttons */}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button
                    className="ra-btn"
                    onClick={() => setShowReportNameModal(false)}
                    style={{ padding: '8px 20px', fontSize: '13px', border: '1px solid #d1d5db', borderRadius: '6px', background: '#fff', color: '#6b7280', cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    className="ra-btn ra-btn-primary"
                    onClick={handleConfirmReportName}
                    disabled={!reportNameInput.trim()}
                    style={{ padding: '8px 20px', fontSize: '13px' }}
                  >
                    Generate Report
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* Success Modal - Report Generation Initiated */}
        {showSuccessModal && createPortal(
          <div className="ra-modal-overlay" onClick={() => setShowSuccessModal(false)}>
            <div className="ra-modal-content ra-success-modal" onClick={(e) => e.stopPropagation()}>
              <div className="ra-modal-body">
                {/* Icon and message in same line */}
                <div className="ra-success-header-row">
                  <div className="ra-success-icon-inline">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="3 8 6 11 13 4"></polyline>
                    </svg>
                  </div>
                  <p className="ra-success-message">
                    Your report request has been successfully submitted
                  </p>
                </div>

                {/* Report details */}
                <div className="ra-success-details">
                  <div className="ra-success-detail-row">
                    <strong>Report Name:</strong>
                    {reportHistory[0]?.pptName || reportNameInput || generateDefaultReportName()}
                  </div>
                  <div className="ra-success-detail-row">
                    <strong>Status:</strong>
                    Processing
                  </div>
                </div>

                {/* Next steps section */}
                {/* Status Flow Section */}
                {/* Status Legend Section */}
                <div className="ra-success-status-legend">
                  <h3>Status Flow</h3>

                  <div className="ra-status-legend-grid">
                    <div className="ra-status-legend-item">
                      <div className="ra-status-dot is-processing"></div>
                      <div className="ra-status-legend-text">
                        <strong>Processing</strong>
                      </div>
                    </div>

                    <div className="ra-status-legend-item">
                      <div className="ra-status-dot is-generating"></div>
                      <div className="ra-status-legend-text">
                        <strong>Generating</strong>
                      </div>
                    </div>

                    <div className="ra-status-legend-item">
                      <div className="ra-status-dot is-ready"></div>
                      <div className="ra-status-legend-text">
                        <strong>Ready</strong>
                      </div>
                    </div>

                    <div className="ra-status-legend-item">
                      <div className="ra-status-dot is-failed"></div>
                      <div className="ra-status-legend-text">
                        <strong>Failed</strong>
                      </div>
                    </div>
                  </div>

                  <div className="ra-status-simple-actions">
                    <div className="ra-simple-action-note">
                      <LuInfo size={16} />
                      <p>Once <strong>Ready</strong>, you can <strong>View</strong> to select slides or <strong>Download</strong> the full report.</p>
                    </div>
                  </div>
                </div>

                {/* Ok button */}
                <div className="ra-success-actions">
                  <button
                    className="ra-btn ra-btn-primary"
                    onClick={() => {
                      setShowSuccessModal(false);
                      setStep(1);
                    }}
                  >
                    Ok
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
      </div>
    </LoggedInParent >
  );
}
