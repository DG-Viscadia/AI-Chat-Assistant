import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  // Draft filters (left-side editors)
  cyclesDraft: [],
  assetDraft: "",
  indDraft: "",

  // Applied filters (after Confirm)
  selectedCycles: [],
  assetSelected: "",
  indSelected: "",
  filteredScenarios: [],

  // Other controls
  statusSelected: ["all", "locked", "interimBI"], // Default to All selected
  leftCollapsed: false,
  view: "timeline", // "timeline" | "detailed"

  // Timeline toolbar controls
  timelineType: "FY", // "FY" | "CY"
  selectedYear: new Date().getFullYear(),

  // Persistent (in-session) layout widths (pixels)
  // Separate widths for Timeline and Detailed views so they don't interfere
  timelineLeftWidth: 0,  // 0 = use default fractional layout until user resizes
  detailedLeftWidth: 0,  // 0 = use default fractional layout until user resizes
  // Detailed view selection persistence
  selScenarioId: null,
  cmpScenarioId: null,
  cmpCycle: "",
};

const knowledgeHubSlice = createSlice({
  name: "knowledgeHub",
  initialState,
  reducers: {
    setCyclesDraft(state, action) { state.cyclesDraft = action.payload || []; },
    setAssetDraft(state, action) { state.assetDraft = action.payload || ""; },
    setIndDraft(state, action) { state.indDraft = action.payload || ""; },

    setSelectedCycles(state, action) { state.selectedCycles = action.payload || []; },
    setAssetSelected(state, action) { state.assetSelected = action.payload || ""; },
    setIndSelected(state, action) { state.indSelected = action.payload || ""; },

    applyFilters(state) {
      state.selectedCycles = [...state.cyclesDraft];
      state.assetSelected = state.assetDraft || "";
      state.indSelected = state.indDraft || "";
    },

    setStatusSelected(state, action) { state.statusSelected = action.payload || []; },
    setLeftCollapsed(state, action) { state.leftCollapsed = !!action.payload; },
    setView(state, action) { state.view = action.payload === "detailed" ? "detailed" : "timeline"; },

    setTimelineType(state, action) {
      const v = action.payload === "CY" ? "CY" : "FY";
      state.timelineType = v;
    },
    setSelectedYear(state, action) {
      const y = Number(action.payload);
      if (!Number.isNaN(y) && y > 1900 && y < 3000) state.selectedYear = y;
    },

    setTimelineLeftWidth(state, action) {
      const v = Math.round(Number(action.payload));
      if (!Number.isNaN(v)) {
        // Constrain to sane bounds (min 250px to match CSS/component logic; max safety cap 1200px)
        const clamped = Math.min(Math.max(v, 250), 1200);
        state.timelineLeftWidth = clamped;
      }
    },
    setDetailedLeftWidth(state, action) {
      const v = Math.round(Number(action.payload));
      if (!Number.isNaN(v)) {
        // Constrain to sane bounds (min 420px for detailed cards view; max safety cap 1200px)
        const clamped = Math.min(Math.max(v, 420), 1200);
        state.detailedLeftWidth = clamped;
      }
    },

    // Reset only filter-related state; preserve layout controls like leftCollapsed/view
    resetFilters(state) {
      state.cyclesDraft = [];
      state.assetDraft = "";
      state.indDraft = "";
      state.selectedCycles = [];
      state.assetSelected = "";
      state.indSelected = "";
      state.statusSelected = ["all", "locked", "interimBI"];
    },

    setDrafts(state, action) {
      const { cyclesDraft = state.cyclesDraft, assetDraft = state.assetDraft, indDraft = state.indDraft } = action.payload || {};
      state.cyclesDraft = [...cyclesDraft];
      state.assetDraft = assetDraft || "";
      state.indDraft = indDraft || "";
    },
    setFilteredScenarios(state, action) {
      state.filteredScenarios = action.payload || [];
    },
    setSelScenarioId(state, action) { state.selScenarioId = action.payload || null; },
    setCmpScenarioId(state, action) { state.cmpScenarioId = action.payload || null; },
    setCmpCycle(state, action) { state.cmpCycle = action.payload || ""; },
    resetKnowledgeHubState() {
      return initialState;
    },
  }
});

export const {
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
  resetKnowledgeHubState,
} = knowledgeHubSlice.actions;

export default knowledgeHubSlice.reducer;

