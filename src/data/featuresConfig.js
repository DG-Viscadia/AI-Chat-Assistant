// Centralized feature keys and default maps

export const FEATURE_KEYS = [
  // Forecast Management actions (group-only in UI)
  "model.save_scenario",
  "model.load_scenario",
  "model.lock_scenario",

  // Reporting Module
  "model.forecast_library",
  "pbi.storyboards_locked",
  "pbi.storyboards_interim",
  "pbi.what_if",

  // Web Portal Features
  "platform.submission_tracking", // Platform Governance
  "platform.model_builder",
  "platform.knowledge_hub",
  "platform.ppt_automation", // PowerPoint Storyboards
  "platform.excel_custom_reports",
];

export const ALL_TRUE = Object.fromEntries(FEATURE_KEYS.map((k) => [k, true]));
export const ALL_FALSE = Object.fromEntries(FEATURE_KEYS.map((k) => [k, false]));

// Defaults for non-admins based on Business Function
// NOTE: These values reflect the provided matrix. Adjust as needed.
export const DEFAULTS_BY_BU = {
  Forecasting: {
    ...ALL_FALSE,
    "model.save_scenario": true,
    "model.load_scenario": true,
    "model.lock_scenario": true,

    "model.forecast_library": true,
    "pbi.storyboards_locked": true,
    "pbi.storyboards_interim": true,
    "pbi.what_if": true,

    "platform.submission_tracking": false, // Platform Governance
    "platform.model_builder": true,
    "platform.knowledge_hub": true,
    "platform.ppt_automation": true, // PowerPoint Storyboards
    "platform.excel_custom_reports": true,
  },
  Executive: {
    ...ALL_FALSE,
    "model.save_scenario": false,
    "model.load_scenario": false,
    "model.lock_scenario": false,

    "model.forecast_library": false,
    "pbi.storyboards_locked": true,
    "pbi.storyboards_interim": false,
    "pbi.what_if": false,

    "platform.submission_tracking": false, // Platform Governance
    "platform.model_builder": false,
    "platform.knowledge_hub": false,
    "platform.ppt_automation": false, // PowerPoint Storyboards
    "platform.excel_custom_reports": false,
  },
  Insights: {
    ...ALL_FALSE,
    // Forecast Management typically not available for Insights
    "model.save_scenario": false,
    "model.load_scenario": false,
    "model.lock_scenario": false,


    "model.forecast_library": true,
    "pbi.storyboards_locked": true,
    "pbi.storyboards_interim": false,
    "pbi.what_if": false,

    "platform.submission_tracking": false, // Platform Governance
    "platform.model_builder": false,
    "platform.knowledge_hub": false,
    "platform.ppt_automation": false,
    "platform.excel_custom_reports": false,
  },
  External: {
    ...ALL_FALSE,
    // External users start with no platform features by default
  },
};

export function buildDefaultFeatureMapForUser(access, bu) {
  const isAdmin = String(access || "").toLowerCase() === "admin user".toLowerCase();
  if (isAdmin) return { ...ALL_TRUE };
  const base = DEFAULTS_BY_BU[bu] || ALL_FALSE;
  return { ...base };
}
