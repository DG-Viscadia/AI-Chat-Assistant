// src/pages/knowledge-hub/KnowledgeHubShell.jsx
import React from "react";
import { Outlet } from "react-router-dom";
// Re-export KH actions from the global slice wired into the app-level store
import {
  setCyclesDraft,
  setAssetDraft,
  setIndDraft,
  setSelectedCycles,
  setAssetSelected,
  setIndSelected,
  applyFilters,
  setStatusSelected,
  setLeftCollapsed,
  setView,
  resetFilters,
  setDrafts,
  setTimelineType,
  setSelectedYear,
  setTimelineLeftWidth,
  setDetailedLeftWidth,
  setFilteredScenarios,
  setSelScenarioId,
  setCmpScenarioId,
  setCmpCycle,
} from "../../store/knowledgeHubSlice";

export const KH_ACTIONS = {
  setCyclesDraft,
  setAssetDraft,
  setIndDraft,
  setSelectedCycles,
  setAssetSelected,
  setIndSelected,
  applyFilters,
  setStatusSelected,
  setLeftCollapsed,
  setView,
  resetFilters,
  setDrafts,
  setTimelineType,
  setSelectedYear,
  setTimelineLeftWidth,
  setDetailedLeftWidth,
  setFilteredScenarios,
  setSelScenarioId,
  setCmpScenarioId,
  setCmpCycle,
};

// Use the app-level Provider; this shell now just renders the nested routes
export default function KnowledgeHubShell() {
  return <Outlet />;
}
