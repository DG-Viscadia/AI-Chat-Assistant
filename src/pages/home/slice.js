import { createSlice } from "@reduxjs/toolkit";

// Local slice for Home page state
const homeSlice = createSlice({
  name: "home",
  initialState: {
    cycleId: null,
    favKeys: [],
    chartType: "line", // "line" | "pie" | "table"
    year: 2025,
    fyMode: "FY", // 'CY' | 'FY'
  },
  reducers: {
    setCycleId(state, action) { state.cycleId = action.payload; },
    setFavKeys(state, action) { state.favKeys = action.payload.slice(0, 3); },
    setChartType(state, action) { state.chartType = action.payload; },
    setYear(state, action) { state.year = action.payload; },
    setFyMode(state, action) { state.fyMode = action.payload === 'FY' ? 'FY' : 'CY'; },
  },
});

export const { setCycleId, setFavKeys, setChartType, setYear, setFyMode } = homeSlice.actions;
export const homeReducer = homeSlice.reducer;
export default homeReducer;
