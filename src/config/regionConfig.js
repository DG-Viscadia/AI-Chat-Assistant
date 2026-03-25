// src/config/regionConfig.js
// Central data repository for regions
// This file maintains the mapping between display labels and API keys

/**
 * Region configuration
 * - label: Display name shown in UI
 * - value: API key sent to backend
 * - code: ISO country code
 */
export const REGIONS = [
  {
    label: "United States",
    value: "US",
    code: "US"
  },
  {
    label: "EU5",
    value: "EU5",
    code: "EU5"
  },
  {
    label: "Japan",
    value: "JP",
    code: "JP"
  },
  {
    label: "China",
    value: "CN",
    code: "CN"
  }
];

/**
 * Default region (currently fixed for all users)
 */
export const DEFAULT_REGION = {
  label: "United States",
  value: "US"
};

/**
 * Model phase mapping by template type
 */
export const MODEL_PHASES = {
  gtm: "INLINE",
  pipeline: "PIPELINE"
};

/**
 * Helper function to get region by value
 */
export function getRegionByValue(value) {
  return REGIONS.find(r => r.value === value) || DEFAULT_REGION;
}

/**
 * Helper function to get region by label
 */
export function getRegionByLabel(label) {
  return REGIONS.find(r => r.label === label) || DEFAULT_REGION;
}
