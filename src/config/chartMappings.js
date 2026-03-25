/**
 * Asset, Tumor, and Indication Mapping Configuration
 * Used for chart data aggregation and filtering
 */

// Asset to Indications mapping
export const ASSET_INDICATION_MAPPING = {
    Enhertu: [
        "HER2+ eBC",
        "HER2+ mBC",
        "HER2+ mEC",
        "HER2+ mGC",
        "HER2Low HR- TNBC",
        "HER2Low HR+ mBC",
        "HER2mut NSCLC",
        "HER2+ TAL",
        "Other/Mgmt Adj",
        "Inventory Build/Burn",
    ],
    Datroway: [
        "TB-01",
        "TL-05",

        // Newly Added
        "HER2- HR+ mBC",
        "EGFRm NSCLC",
        "Other Cancer",

        "Non-AGA NSCLC",
        "eTNBC",
        "mTNBC",
        "Other/Mgmt Adj",
        "Inventory Build/Burn",
    ],
    "I-DXd": ["ES-SCLC", "Inventory Build/Burn"],
    "HER3-DXd": ["NSCLC", "Inventory Build/Burn"],
};

// Asset to Output Name mapping
// Defines which output_name field to use for each asset
// Supports string or array of strings (values will be summed)
export const ASSET_OUTPUT_NAME_MAPPING = {
    Enhertu: ["Net Sales (Demand) - Actuals Adj.", "Inventory Build/ (Burn) - Net"],
    Datroway: ["Net Sales (Demand) - Actuals Adj.", "Inventory Build/ (Burn) - Net"],
    "I-DXd": ["Net Sales (Ex-Factory)"],
    "HER3-DXd": ["Net Sales (Demand) - Actuals Adj.", "Inventory Build/ (Burn) - Net"],
};

// Indication to Tumor mapping
export const INDICATION_TUMOR_MAPPING = {
    // GI Tumors
    "HER2+ mEC": "GI",
    "HER2+ mGC": "GI",

    // Breast Tumors
    "HER2+ eBC": "Breast",
    "HER2+ mBC": "Breast",
    "HER2Low HR- TNBC": "Breast",
    "HER2Low HR+ mBC": "Breast",
    "TB-01": "Breast",
    "TB-02": "Breast",
    "HER2- HR+ mBC": "Breast",
    "TNBC": "Breast",
    "TNBC-Extended": "Breast",
    "eTNBC": "Breast",
    "mTNBC": "Breast",
    "TB-01": "Breast",

    // Lung Tumors
    "TL-05": "Lung",
    "Non-AGA NSCLC": "Lung",
    "NSCLC": "Lung",
    "EGFRm NSCLC": "Lung",

    // TAL
    "HER2+ TAL": "TAL",

    // Inventory Build/Burn - separate tumor category
    "Inventory Build/Burn": "Inventory Build/Burn",

    // Others - catch-all for any indication not explicitly mapped above
    // Will be handled dynamically in the transformation function
};

/**
 * Get tumor type for a given indication
 * @param {string} indication - The indication name
 * @returns {string} - The tumor type (GI, Breast, Lung, or Others)
 */
export function getTumorForIndication(indication) {
    return INDICATION_TUMOR_MAPPING[indication] || "Others";
}

/**
 * Get all indications for a given asset
 * @param {string} asset - The asset name
 * @returns {string[]} - Array of indication names
 */
export function getIndicationsForAsset(asset) {
    return ASSET_INDICATION_MAPPING[asset] || [];
}

/**
 * Check if an indication belongs to an asset
 * @param {string} asset - The asset name
 * @param {string} indication - The indication name
 * @returns {boolean} - True if the indication belongs to the asset
 */
export function isIndicationForAsset(asset, indication) {
    const indications = ASSET_INDICATION_MAPPING[asset] || [];
    return indications.includes(indication);
}

/**
 * Get all unique tumor types
 * @returns {string[]} - Array of tumor type names
 */
export function getAllTumorTypes() {
    return ["GI", "Breast", "Lung", "Others"];
}

/**
 * Get the output name to use for a given asset
 * @param {string} asset - The asset name
 * @returns {string} - The output name to use for this asset
 */
export function getOutputNameForAsset(asset) {
    return ASSET_OUTPUT_NAME_MAPPING[asset] || "Net Sales (Demand) - Actuals Adj.";
}

export function getCanonicalIndication(asset, indication) {
    const indications = ASSET_INDICATION_MAPPING[asset] || [];
    const search = String(indication).trim().toLowerCase();

    // Map HER2+ Pan Tumors to HER2+ TAL for aggregation
    if (asset === 'Enhertu' && (search === 'her2+ pan tumors' || search === 'her2+ pan tumor')) {
        return 'HER2+ TAL';
    }

    return indications.find(i => i.toLowerCase() === search) || null;
}

export default {
    ASSET_INDICATION_MAPPING,
    ASSET_OUTPUT_NAME_MAPPING,
    INDICATION_TUMOR_MAPPING,
    getTumorForIndication,
    getIndicationsForAsset,
    isIndicationForAsset,
    getAllTumorTypes,
    getOutputNameForAsset,
    getCanonicalIndication,
};
