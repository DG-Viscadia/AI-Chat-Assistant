// src/config/headerAccessConfig.js
/**
 * Centralized configuration mapping header navigation items
 * to their access requirements and labels.
 *
 * Feature keys reference the API feature_key numbers:
 *   1=Save Scenario, 2=Load Scenario, 3=Lock Scenario,
 *   4=Forecast Library, 5=Locked Dashboards, 6=Interim Dashboards,
 *   7=What-if Analysis, 8=Platform Governance, 9=Model Builder,
 *   10=Knowledge Hub, 11=PowerPoint Storyboards, 12=Custom Excel Reports
 */

/**
 * Header button access rules.
 * - alwaysVisible: shown & enabled for everyone
 * - adminOnly: only Admin (Cognito AdminUser) can access
 * - requiredFeatures: array of feature_key numbers
 * - anyOf: true = need at least ONE of the features; false/absent = need ALL
 */
export const HEADER_ACCESS_MAP = {
  home:      { alwaysVisible: true },
  user:      { requiredFeatures: [8] },                                 // Platform Governance required to view Users
  forecast:  { requiredFeatures: [8] },                                 // Platform Governance
  model:     { alwaysVisible: true },                                   // Model Management open to all
  knowledge: { requiredFeatures: [10] },                                // Knowledge Hub
  report:    { requiredFeatures: [5, 6, 7, 11, 12], anyOf: true },     // any reporting feature
};

/**
 * Reporting (Insights) dropdown sub-item access.
 */
export const REPORTING_SUBMENU_ACCESS = {
  powerbi: { requiredFeatures: [5, 6, 7], anyOf: true },  // any PBI feature
  ppt:     { requiredFeatures: [11] },                     // PowerPoint Storyboards
  excel:   { requiredFeatures: [12] },                     // Custom Excel Reports (currently disabled in UI)
};

/**
 * Renamed header labels.
 * Keys match the `items` array key in Header.jsx.
 */
export const HEADER_LABELS = {
  home:      "Home",
  user:      "Users",
  forecast:  "Cycles",
  model:     "Models",
  knowledge: "Knowledge Hub",
  report:    "Insights",
};

/**
 * Route → feature gating for FeatureGatedRoute.
 * Keys are route path prefixes.
 * - alwaysVisible routes are omitted (Home, edit-profile, contact-support)
 * - adminOnly: true means only AdminUser access level can reach the route
 */
export const ROUTE_ACCESS_MAP = {
  "/user-management":       { requiredFeatures: [8] },   // Platform Governance required
  "/access-management":     { adminOnly: true },         // admin only
  "/cycle-management":      { requiredFeatures: [8] },
  "/submission-tracking":   { requiredFeatures: [8] },
  "/model-management":      { requiredFeatures: [9] },
  "/models/create-wizard":  { requiredFeatures: [9] },
  "/knowledge-hub":         { requiredFeatures: [10] },
  "/powerbi-storyboards":   { requiredFeatures: [5, 6, 7], anyOf: true },
  "/report-automation":     { requiredFeatures: [11] },
  "/powerpoint-storyboards":{ requiredFeatures: [11] },
};
