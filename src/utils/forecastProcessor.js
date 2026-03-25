/**
 * Forecast Data Processing and Formulas
 * Handles raw API data parsing, normalization, and aggregation.
 */

// --- Constants & Column Mappings ---

export const API_COLUMNS = {
    METRIC: 'output_name',      // e.g. "Incident Patients"
    INDICATION: 'level_1',      // e.g. "HER2+ mBC"
    LINE_OF_THERAPY: 'level_3', // e.g. "1L", "2L", "3L+"
    ASSET: 'level_8',           // e.g. "Enhertu", "Datroway", "ALL"
    MODEL_TYPE: 'model_type',   // e.g. "FORECAST"
    TIMELINE: 'timeline',       // Excel serial date (e.g. 44013)
    VALUE: 'value'              // Numeric value
};

// --- Date Helpers ---

export function excelDateToJS(serial) {
    if (!serial) return null;

    // Check if it's an Excel Serial (numeric, non-string-date)
    // Excel serials are typically positive integers.
    // We treat it as serial if it converts to a number and doesn't look like a date string (no hyphens/colons)
    const asNum = Number(serial);
    const isNumeric = !isNaN(asNum) && String(serial).trim() !== '';
    const isDateString = typeof serial === 'string' && (serial.includes('-') || serial.includes('/'));

    if (isNumeric && !isDateString) {
        // Excel Serial conversion
        // Adjust for Mac/Windows Excel difference if needed (usually 25569 for 1970 epoch offset?)
        // Original code used 25567 + 2. Preserving that logic.
        // FIX: Convert to local-midnight date to normalize across timezones (EST/IST/etc.)
        const utcMs = (asNum - (25567 + 2)) * 86400 * 1000;
        const utcDate = new Date(utcMs);
        // Extract UTC components to preserve the intended calendar day
        const year = utcDate.getUTCFullYear();
        const month = utcDate.getUTCMonth();
        const day = utcDate.getUTCDate();
        // Create a Date in local timezone with these exact components
        // This ensures getFullYear()/getMonth()/getDate() return the SAME value in all timezones
        const localDate = new Date(year, month, day);
        return localDate;
    }

    // Try parsing as standard date string
    const d = new Date(serial);
    if (!isNaN(d.getTime())) {
        // FIX: For simple YYYY-MM-DD format, parse as local date to avoid timezone shifts
        if (typeof serial === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(serial)) {
            // Manually extract year, month (1-12), day from the string
            const parts = serial.split('-').map(p => parseInt(p, 10));
            // Create a Date in local timezone: new Date(year, month-1, day)
            // month is 0-indexed in JS, so subtract 1
            return new Date(parts[0], parts[1] - 1, parts[2]);
        }
        return d;
    }

    return null;
}

export function getYearFromSerial(serial) {
    const d = excelDateToJS(serial);
    return d ? d.getFullYear() : null;
}

// --- Data Normalization ---

export function normalizeRow(rawRow) {
    return {
        // Uppercase everything for case-insensitive comparison
        metric: (rawRow[API_COLUMNS.METRIC] || '').toUpperCase(),
        indication: (rawRow[API_COLUMNS.INDICATION] || '').toUpperCase(),
        lot: (rawRow[API_COLUMNS.LINE_OF_THERAPY] || '').toUpperCase(),
        asset: (rawRow[API_COLUMNS.ASSET] || '').toUpperCase(),
        timeline: rawRow[API_COLUMNS.TIMELINE],
        year: getYearFromSerial(rawRow[API_COLUMNS.TIMELINE]),
        date: excelDateToJS(rawRow[API_COLUMNS.TIMELINE]), // Expose date for launch calc
        value: parseFloat(rawRow[API_COLUMNS.VALUE]) || 0,
        modelType: (rawRow[API_COLUMNS.MODEL_TYPE] || '').toUpperCase(),

        // Preserve original casing for Display purposes if needed
        original: {
            metric: rawRow[API_COLUMNS.METRIC],
            indication: rawRow[API_COLUMNS.INDICATION],
            lot: rawRow[API_COLUMNS.LINE_OF_THERAPY],
        }
    };
}

/**
 * Transform Knowledge Hub API Response
 * Converts the API response format to normalized data structure
 * 
 * API Response Format:
 * {
 *   cache_stats: { ... },
 *   data: {
 *     "forecast_id_1": [ {row}, {row}, ... ],
 *     "forecast_id_2": [ {row}, {row}, ... ]
 *   }
 * }
 * 
 * @param {object} apiResponse - Raw API response
 * @returns {Array} Array of normalized row objects
 */
export function transformKnowledgeHubData(apiResponse) {
    // console.log('[transformKnowledgeHubData] Starting transformation...');

    // Validate input
    if (!apiResponse) {
        // console.warn('[transformKnowledgeHubData] No API response provided');
        return [];
    }

    // Extract data object
    const dataObject = apiResponse.data;
    if (!dataObject || typeof dataObject !== 'object') {
        // console.warn('[transformKnowledgeHubData] No data object in response');
        return [];
    }

    // console.log('[transformKnowledgeHubData] Data object keys:', Object.keys(dataObject));

    // Collect all rows from all forecast IDs
    const allRows = [];

    Object.keys(dataObject).forEach(forecastId => {
        const rows = dataObject[forecastId];

        if (!Array.isArray(rows)) {
            // console.warn(`[transformKnowledgeHubData] Data for ${forecastId} is not an array`);
            return;
        }

        // console.log(`[transformKnowledgeHubData] Processing ${rows.length} rows for forecast_id: ${forecastId}`);

        rows.forEach(row => {
            // Map API column names to our expected format
            const mappedRow = {
                output_name: row.output_name,
                level_1: row.level_1,
                level_3: row.level_3,
                level_8: row.level_8,
                model_type: row.model_type,
                timeline: row.timeline,
                value: row.value,
                // Store original forecast_id for reference
                forecast_id: row.forecast_id || forecastId
            };

            allRows.push(mappedRow);
        });
    });

    // console.log(`[transformKnowledgeHubData] Total rows collected: ${allRows.length}`);

    // Normalize all rows using existing normalizeRow function
    const normalizedRows = allRows.map(normalizeRow);

    // console.log(`[transformKnowledgeHubData] Normalized rows: ${normalizedRows.length}`);

    if (normalizedRows.length > 0) {
        // console.log('[transformKnowledgeHubData] Sample normalized row:', normalizedRows[0]);
    }

    return normalizedRows;
}


// --- Reusable Utility Functions ---

/**
 * Sum values in a list of rows
 * Used to aggregate all data points (e.g. monthly/weekly) within the filtered year.
 */
export function sumValues(rows) {
    return rows.reduce((acc, r) => acc + (r.value || 0), 0);
}

/**
 * Average of unique values
 */
function averageUniqueValues(rows) {
    const values = rows.map(r => r.value).filter(v => v !== null && v !== undefined);
    const unique = [...new Set(values)];
    if (unique.length === 0) return 0;
    const sum = unique.reduce((a, b) => a + b, 0);
    return sum / unique.length;
}

/**
 * Sort Line of Therapy (LoT) keys dynamically
 * Extracts numbers and handles "L" and "+" suffixes properly
 */
function sortLoTs(lots) {
    return lots.sort((a, b) => {
        const getNum = (str) => {
            const match = str.match(/(\d+)/);
            return match ? parseInt(match[1], 10) : 999;
        };
        const numA = getNum(a);
        const numB = getNum(b);
        if (numA !== numB) return numA - numB;
        return a.length - b.length || a.localeCompare(b);
    });
}

/**
 * Group rows by Line of Therapy (LoT)
 */
function groupByLoT(rows) {
    const groups = {};
    rows.forEach(row => {
        const lot = row.lot || 'UNSPECIFIED';
        if (!groups[lot]) groups[lot] = [];
        groups[lot].push(row);
    });
    return groups;
}

/**
 * Generic data filter function
 * Filters data based on user-selected filters and formula criteria
 * YearType determines which months to include:
 * - CY (Calendar Year): Jan-Dec of selected year
 * - FY (Fiscal Year): Apr (year-1) to Mar (year)
 */
function filterData(data, filters, criteria) {
    const targetIndication = (filters.indication || '').toUpperCase();
    const targetAsset = (filters.asset || '').toUpperCase();
    const yearType = filters.yearType || 'CY'; // Default to Calendar Year

    const critMetric = (criteria.metric || '').toUpperCase();

    const critModelType = (criteria.modelType || '').toUpperCase();

    return data.filter(row => {
        if (targetIndication && row.indication !== targetIndication) return false;
        if (targetAsset && row.asset !== targetAsset) return false;

        // If a filter was provided as a non-empty string but no match was found, we should fail the row.
        // This prevents returning ALL assets when assetSelected is incorrectly cleared to "" elsewhere.
        if (filters.asset && !targetAsset) return false;

        // Year and month filtering based on yearType
        if (filters.year && row.date instanceof Date && !isNaN(row.date.getTime())) {
            const month = row.date.getMonth(); // 0-indexed (0=Jan, 11=Dec)
            const year = row.date.getFullYear();

            if (yearType === 'CY') {
                // Calendar Year: Jan-Dec of selected year
                if (year !== filters.year) return false;
            } else if (yearType === 'FY') {
                // Fiscal Year: Apr (year) to Mar (year+1)
                // Example: FY 2026 = Apr 2026 - Mar 2027
                const inFY = (
                    (year === filters.year && month >= 3) ||      // Apr-Dec of selected year
                    (year === filters.year + 1 && month < 3)      // Jan-Mar of next year
                );
                if (!inFY) return false;
            }
        }

        if (critMetric && row.metric !== critMetric) return false;
        if (critModelType && row.modelType !== critModelType) return false;

        return true;
    });
}

/**
 * Filter data with asset fallback logic
 * If no data found for selected asset, falls back to asset='ALL' (market-level data)
 */
function filterWithAssetFallback(data, filters, criteria) {
    let matches = filterData(data, filters, criteria);

    // Fallback: If no data found with filtered asset, try with asset='ALL'
    const targetAsset = (filters.asset || '').toUpperCase();
    if (matches.length === 0 && targetAsset && targetAsset !== 'ALL') {
        const fallbackFilters = { ...filters, asset: 'ALL' };
        matches = filterData(data, fallbackFilters, criteria);
    }

    return matches;
}

// --- Formatting Functions ---

export function formatNumber(num) {
    if (num === null || num === undefined) return "-";
    return Math.round(num).toLocaleString('en-US');
}

/**
 * Formats a decimal as a percentage (e.g. 0.8 -> 80%)
 */
export function formatPercentage(num) {
    if (num === null || num === undefined || isNaN(num)) return "-";
    return Math.round(num * 100) + '%';
}

/**
 * Formats a number with K/M suffixes.
 * Rules:
 * - > 500,000 -> #M (e.g. 1.2M)
 * - > 5,000   -> #K (e.g. 50K)
 * - Else      -> Standard number with commas
 * @param {number} num - The number to format
 * @param {string} prefix - Optional prefix (e.g. '$')
 */
export function formatSmartNumber(num, prefix = "") {
    if (num === null || num === undefined) return "-";
    const abs = Math.abs(num);

    if (abs >= 999999999) {
        // e.g. 600,000,000 => $0.6B
        const val = num / 1000000000;
        return prefix + val.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'B';
    }

    if (abs >= 999999) {
        // e.g. 600,000 => $0.6M
        const val = num / 1000000;
        return prefix + val.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M';
    }

    if (abs >= 999) {
        // e.g. 6,000 => $6K
        const val = num / 1000;
        return prefix + val.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'K';
    }

    // Default: Integer display for smaller sums
    return prefix + Math.round(num).toLocaleString('en-US');
}

// --- Aggregation Functions ---

/**
 * Unified aggregation function for LoT-based calculations
 * Supports multiple aggregation types and formatters
 */
function aggregateByLoT(rows, options = {}) {
    const {
        aggregationType = 'sum',      // 'sum' | 'average' | 'averageUnique'
        formatter = formatNumber,     // formatNumber | formatPercentage
        smartCollapse = true          // Smart display: show single value if all LoTs are same (default: true)
    } = options;

    const groups = groupByLoT(rows);

    // If fixedLoTs and forceSplit is requested, iterate over fixed list instead of found keys
    // This supports showing \"100 | 0 | 0\" instead of just \"100\" if other LoTs exist in the dataset
    const useFixedLoTs = options.forceSplit && Array.isArray(options.fixedLoTs) && options.fixedLoTs.length > 0;
    const targetLoTs = useFixedLoTs ? options.fixedLoTs : sortLoTs(Object.keys(groups));

    const results = targetLoTs.map(lot => {
        const groupRows = groups[lot] || []; // Use empty array if missing
        let value;

        if (aggregationType === 'sum') {
            value = sumValues(groupRows);
        } else if (aggregationType === 'averageUnique') {
            // For rate/averages, if no rows, value is 0? Or N/A?
            // Usually 0 constitutes 0%.
            value = averageUniqueValues(groupRows);
        } else if (aggregationType === 'average') {
            const sum = sumValues(groupRows);
            value = groupRows.length > 0 ? sum / groupRows.length : 0;
        }

        // Create both formatted and \"normal\" (simple number) representations
        const fmt = formatter(value);
        const norm = (typeof value === 'number') ? value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(value);

        return { lot, value, formatted: fmt, normal: norm };
    });

    // Calculate Global (All LoTs aggregated together)
    let globalValue;
    if (aggregationType === 'sum') {
        globalValue = sumValues(rows);
    } else if (aggregationType === 'averageUnique') {
        globalValue = averageUniqueValues(rows);
    } else if (aggregationType === 'average') {
        const sum = sumValues(rows);
        globalValue = rows.length > 0 ? sum / rows.length : 0;
    }
    const globalFmt = formatter(globalValue);
    const globalNorm = (typeof globalValue === 'number') ? globalValue.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(globalValue);

    const globalObj = {
        value: globalValue,
        formatted: globalFmt,
        normal: globalNorm
    };

    // Smart display: single value if all same (based on formatted value equality)
    if (smartCollapse && results.length > 1) {
        const firstFormatted = results[0].formatted;
        // Check if all formatted values are identical
        if (results.every(r => r.formatted === firstFormatted)) {
            // Collapse to single object
            return {
                formatted: results[0].formatted,
                normal: results[0].normal,
                value: results[0].value,
                isSplit: false,
                global: globalObj
            };
        }
    }

    if (results.length === 0) return "-";

    // Return object containing joined strings for split scenarios
    return {
        formatted: results.map(r => r.formatted).join(" | "),
        normal: results.map(r => r.normal).join(" | "),
        value: null, // Aggregate value ambiguous for split
        isSplit: true,
        global: globalObj
    };
}

// --- Formula Calculator Functions ---



/**
 * Calculate Sum Volume
 * Returns formatted string with LoT breakdown (or single value if all same)
 */
export function calculateSumVolume(data, filters, criteria, useFallback = false, options = {}) {
    const matches = useFallback ? filterWithAssetFallback(data, filters, criteria) : filterData(data, filters, criteria);
    if (matches.length === 0) return "-";

    const formatterFn = options.formatter || ((v) => formatSmartNumber(v, ''));

    return aggregateByLoT(matches, {
        aggregationType: 'sum',
        formatter: formatterFn,
        smartCollapse: options.smartCollapse
    });
}

/**
 * Calculate Average Volume
 * Returns formatted string with LoT breakdown (or single value if all same)
 */
export function calculateAverageVolume(data, filters, criteria, options = {}) {
    const matches = filterData(data, filters, criteria);
    if (matches.length === 0) return "-";

    return aggregateByLoT(matches, {
        aggregationType: 'average',
        formatter: (v) => formatSmartNumber(v, ''),
        smartCollapse: options.smartCollapse
    });
}

/**
 * Calculate Revenue (Sum) with Smart Currency Formatting ($ prefix)
 */
export function calculateRevenue(data, filters, criteria, options = {}) {
    const matches = filterData(data, filters, criteria);
    if (matches.length === 0) return "-";

    return aggregateByLoT(matches, {
        aggregationType: 'sum',
        formatter: (val) => formatSmartNumber(val, '$'),
        smartCollapse: options.smartCollapse
    });
}

/**
 * Calculate Sum with Smart Number Formatting (No prefix, K/M suffixes)
 */
export function calculateSmartSum(data, filters, criteria, options = {}) {
    const matches = filterData(data, filters, criteria);
    if (matches.length === 0) return "-";

    return aggregateByLoT(matches, {
        aggregationType: 'sum',
        formatter: (val) => formatSmartNumber(val, ''),
        smartCollapse: options.smartCollapse
    });
}

/**
 * Calculate Average Percentage
 * Returns formatted string with LoT breakdown (or single value if all same)
 */
export function calculateAveragePercentage(data, filters, criteria, options = {}) {
    const matches = filterData(data, filters, criteria);
    if (matches.length === 0) return "-";

    return aggregateByLoT(matches, {
        aggregationType: 'average',
        formatter: formatPercentage,
        smartCollapse: options.smartCollapse
    });
}

/**
 * Calculate Average of Unique Values (Returns string with LoT split)
 * Used for rate calculations (Testing Rate, Positivity Rate, etc.)
 */
export function calculateAverage(data, filters, criteria, options = {}) {
    const matches = filterWithAssetFallback(data, filters, criteria);
    if (matches.length === 0) return "-";

    return aggregateByLoT(matches, {
        aggregationType: 'averageUnique',
        formatter: formatPercentage,
        smartCollapse: options.smartCollapse
    });
}
// NOTE Antigravity changes for exit share by RH
/**
 * Calculate Exit Share (Month-End Snapshot)
 * Captures share value at the end of the period:
 * - Calendar Year (CY): December of filters.year
 * - Fiscal Year (FY): March of filters.year
 * 
 * Mirrors Power BI SWITCH logic:
 * IF SelectedLabel = "Fiscal Year" THEN MONTH = 3
 * IF SelectedLabel = "Calendar Year" THEN MONTH = 12
 * 
 * Pattern: Similar to calculateAverage() but filters to specific exit month only
 */
export function calculateExitShare(data, filters, criteria, options = {}) {
    if (!filters.year) return "-";

    const yearType = filters.yearType || 'CY';
    const targetIndication = (filters.indication || '').toUpperCase();
    const targetAsset = (filters.asset || '').toUpperCase();
    const critMetric = (criteria.metric || '').toUpperCase();
    const critModelType = (criteria.modelType || '').toUpperCase();

    // Determine exit month based on yearType
    // CY (Calendar Year): December (month 11 in 0-indexed)
    // FY (Fiscal Year): March (month 2 in 0-indexed)
    const exitMonth = yearType === 'CY' ? 11 : 2;

    // Filter to only rows matching:
    // 1. Exit month (December for CY, March for FY)
    // 2. Selected year (with FY offset for March)
    // 3. All other criteria (metric, modelType, indication, asset)
    const exitData = data.filter(row => {
        if (!row.date || !(row.date instanceof Date) || isNaN(row.date.getTime())) {
            return false;
        }

        const month = row.date.getMonth();
        const year = row.date.getFullYear();

        // Must match exit month AND correct year
        // For CY: December of filters.year (e.g., Dec 2026 for CY 2026)
        // For FY: March of filters.year + 1 (e.g., Mar 2027 for FY 2026, which is Apr 2026 - Mar 2027)
        let yearMatch = false;
        if (yearType === 'CY') {
            yearMatch = (year === filters.year);
        } else if (yearType === 'FY') {
            // FY exit month (March) is in the NEXT calendar year
            yearMatch = (year === filters.year + 1);
        }

        if (month !== exitMonth || !yearMatch) {
            return false;
        }

        // Apply all other filters
        if (targetIndication && row.indication !== targetIndication) return false;
        if (targetAsset && row.asset !== targetAsset) return false;
        if (critMetric && row.metric !== critMetric) return false;
        if (critModelType && row.modelType !== critModelType) return false;

        return true;
    });

    // If no exact exit month data, try fallback to asset='ALL'
    let matches = exitData;
    if (matches.length === 0 && targetAsset && targetAsset !== 'ALL') {
        matches = data.filter(row => {
            if (!row.date || !(row.date instanceof Date) || isNaN(row.date.getTime())) {
                return false;
            }

            const month = row.date.getMonth();
            const year = row.date.getFullYear();

            // Must match exit month AND correct year (with FY offset)
            let yearMatch = false;
            if (yearType === 'CY') {
                yearMatch = (year === filters.year);
            } else if (yearType === 'FY') {
                yearMatch = (year === filters.year + 1);
            }

            if (month !== exitMonth || !yearMatch) {
                return false;
            }

            if (targetIndication && row.indication !== targetIndication) return false;
            // Force asset to 'ALL'
            if (row.asset !== 'ALL') return false;
            if (critMetric && row.metric !== critMetric) return false;
            if (critModelType && row.modelType !== critModelType) return false;

            return true;
        });
    }

    if (matches.length === 0) return "-";

    // Aggregate by LoT using aggregation/formatter provided in options (defaults preserved)
    const aggregationType = options?.aggregationType || 'averageUnique';
    const formatter = options?.formatter || formatPercentage;
    const showSingle = options?.showSingleValue ? true : false;

    return aggregateByLoT(matches, {
        aggregationType: aggregationType,
        formatter: formatter,
        smartCollapse: options?.smartCollapse
    });
}

/**
 * Launch Date Calculator
 * Finds the first month/year where value > 0 for each LoT
 */
export function calculateLaunchDate(data, filters, criteria) {
    const targetIndication = (filters.indication || '').toUpperCase();
    const targetAsset = (filters.asset || '').toUpperCase();
    // Intentionally ignoring filters.year as Launch Date is independent of selected year

    const critMetric = (criteria.metric || '').toUpperCase();
    const critModelType = (criteria.modelType || '').toUpperCase();

    const matches = data.filter(row => {
        if (targetIndication && row.indication !== targetIndication) return false;
        if (targetAsset && row.asset !== targetAsset) return false;

        if (critMetric && row.metric !== critMetric) return false;
        if (critModelType && row.modelType !== critModelType) return false;

        // Must have a valid date and value > 0
        if (!(row.date instanceof Date) || isNaN(row.date.getTime()) || row.value <= 0) return false;

        return true;
    });

    if (matches.length === 0) return "-";

    // Group by LoT
    const groups = groupByLoT(matches);
    const lotsFound = sortLoTs(Object.keys(groups));

    // Find first date per LoT
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    const results = lotsFound.map(lot => {
        const rows = groups[lot];
        // Sort by date (ascending)
        rows.sort((a, b) => a.date - b.date);

        // Take first
        const first = rows[0];
        const m = monthNames[first.date.getMonth()];
        const y = first.date.getFullYear();
        return `${m} ${y}`;
    });

    // Check if all launch dates are the same
    if (results.length > 1) {
        const firstDate = results[0];
        const allSame = results.every(date => date === firstDate);
        if (allSame) {
            return firstDate; // Return single overall launch date
        }
    }

    return results.join(" | ");
}

// --- Formula Definitions ---

export const FORMULAS = {
    'Incident Patient': (data, filters, options) => calculateSumVolume(data, filters, {
        metric: 'Incident Patients',
        modelType: 'FORECAST',
    }, true, { ...options, formatter: formatNumber }),
    'Testing Rate': (data, filters, options) => calculateAverage(data, filters, {
        metric: 'Testing Rate',
        modelType: 'FORECAST',
    }, options),
    'Positivity Rate': (data, filters, options) => calculateAverage(data, filters, {
        metric: 'Positivity Rate',
        modelType: 'FORECAST',
    }, options),
    'Treatment Rate': (data, filters, options) => calculateAverage(data, filters, {
        metric: 'Treatment Rate',
        modelType: 'FORECAST',
    }, options),
    'Eligible Treated Patients': (data, filters, options) => calculateSumVolume(data, filters, {
        metric: 'Eligible Treated Patients',
        modelType: 'FORECAST',
    }, true, options),
    'Launch Date': (data, filters) => "Jan 2020",
    // 'Naïve Share': (data, filters, options) => calculateAverage(data, filters, {
    //     metric: 'Naïve Share',
    //     modelType: 'FORECAST',
    // }, options),
    // 'Total Share': (data, filters, options) => calculateAverage(data, filters, {
    //     metric: 'Total Share',
    //     modelType: 'FORECAST',
    // }, options),
    // Changes by RH Exit Share formulas: Period-end snapshots (December for CY, March for FY)
    'Naïve Share': (data, filters, options) => calculateExitShare(data, filters, {
        metric: 'Naïve Share',
        modelType: 'FORECAST',
    }, {
        aggregationType: 'averageUnique',
        formatter: (num) => {
            if (num === null || num === undefined || isNaN(num)) return "-";
            return Number(num * 100).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
        },
        smartCollapse: options?.smartCollapse
    }),
    'Total Share': (data, filters, options) => calculateExitShare(data, filters, {
        metric: 'Total Share',
        modelType: 'FORECAST',
    }, {
        aggregationType: 'averageUnique',
        formatter: (num) => {
            if (num === null || num === undefined || isNaN(num)) return "-";
            return Number(num * 100).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
        },
        smartCollapse: options?.smartCollapse
    }),
    'New Patient Starts': (data, filters, options) => {
        // Try with evented suffix first, then without.
        let m = filterWithAssetFallback(data, filters, { metric: 'New Patient Starts | Evented', modelType: 'FORECAST' });
        if (m.length === 0) m = filterWithAssetFallback(data, filters, { metric: 'New Patient Starts', modelType: 'FORECAST' });
        if (m.length === 0) return "-";

        return aggregateByLoT(m, {
            aggregationType: 'sum',
            formatter: (v) => formatSmartNumber(v, ''),
            smartCollapse: options?.smartCollapse
        });
    },
    'Active Patients': (data, filters, options) => calculateSumVolume(data, filters, {
        metric: 'Patient Months',
        modelType: 'FORECAST',
    }, false, options), // Note: original didn't have 4th arg, so default false. Passed plainly now.
    'Compliance Rate': (data, filters, options) => calculateExitShare(data, filters, {
        metric: 'Compliance Rate',
        modelType: 'FORECAST',
    }, {
        aggregationType: 'averageUnique',
        formatter: (num) => {
            if (num === null || num === undefined || isNaN(num)) return "-";
            return Number(num * 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
        },
        smartCollapse: options?.smartCollapse
    }),
    'Access Calibration': (data, filters, options) => {
        const matches = filterData(data, filters, {
            metric: 'Access Calibration',
            modelType: 'FORECAST',
        });
        if (matches.length === 0) return "-";

        return aggregateByLoT(matches, {
            aggregationType: 'average',
            formatter: (num) => {
                if (num === null || num === undefined || isNaN(num)) return "-";
                return (num * 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
            },
            smartCollapse: options?.smartCollapse
        });
    },
    'PAP%': (data, filters, options) => {
        const matches = filterData(data, filters, {
            metric: 'PAP %',
            modelType: 'FORECAST',
        });
        if (matches.length === 0) return "-";

        return aggregateByLoT(matches, {
            aggregationType: 'average',
            formatter: (num) => {
                if (num === null || num === undefined || isNaN(num)) return "-";
                return (num * 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
            },
            smartCollapse: options?.smartCollapse
        });
    },
    'Retention Ratio': (data, filters, options) => {
        let npsMatches = filterWithAssetFallback(data, filters, { metric: 'New Patient Starts | Evented', modelType: 'FORECAST' });
        if (npsMatches.length === 0) npsMatches = filterWithAssetFallback(data, filters, { metric: 'New Patient Starts', modelType: 'FORECAST' });

        const pmMatches = filterData(data, filters, { metric: 'Patient Months', modelType: 'FORECAST' });

        if (npsMatches.length === 0 && pmMatches.length === 0) return "-";

        const npsGroups = groupByLoT(npsMatches);
        const pmGroups = groupByLoT(pmMatches);

        const useFixedLoTs = options?.forceSplit && Array.isArray(options?.fixedLoTs) && options.fixedLoTs.length > 0;
        const allLotsSet = new Set([...Object.keys(npsGroups), ...Object.keys(pmGroups)]);
        const targetLoTs = useFixedLoTs ? options.fixedLoTs : sortLoTs(Array.from(allLotsSet));

        const syntheticRows = [];
        targetLoTs.forEach(lot => {
            const npsSum = sumValues(npsGroups[lot] || []);
            const pmSum = sumValues(pmGroups[lot] || []);
            const ratio = npsSum > 0 ? (pmSum / npsSum) : 0;
            syntheticRows.push({ lot, value: ratio });
        });

        if (syntheticRows.length === 0) return "-";

        const formatOneDecimal = (val) => {
            if (val === null || val === undefined || isNaN(val)) return "-";
            return Number(val).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        };

        const result = aggregateByLoT(syntheticRows, {
            aggregationType: 'sum',
            formatter: formatOneDecimal,
            smartCollapse: options?.smartCollapse
        });

        if (result && typeof result === 'object' && result.global) {
            const totalNps = sumValues(npsMatches);
            const totalPm = sumValues(pmMatches);
            const globalRatio = totalNps > 0 ? (totalPm / totalNps) : 0;
            result.global.value = globalRatio;
            result.global.formatted = formatOneDecimal(globalRatio);
            result.global.normal = globalRatio.toLocaleString('en-US', { maximumFractionDigits: 1 });
        }

        return result;
    },
    'DoT': (data, filters, options) => {
        let matches = filterWithAssetFallback(data, filters, { metric: 'DOT', modelType: 'FORECAST' });
        if (matches.length === 0) matches = filterWithAssetFallback(data, filters, { metric: 'DoT', modelType: 'FORECAST' });
        if (matches.length === 0) matches = filterWithAssetFallback(data, filters, { metric: 'Duration of Therapy', modelType: 'FORECAST' });

        if (matches.length === 0) return "-";

        return aggregateByLoT(matches, {
            aggregationType: 'average',
            formatter: (num) => {
                if (num === null || num === undefined || isNaN(num)) return "-";
                return Number(num).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
            },
            smartCollapse: options?.smartCollapse
        });
    },
    'Vials per Patient Month': (data, filters, options) => {
        const matches = filterData(data, filters, {
            metric: 'Vials per Patient-Month',
            modelType: 'FORECAST',
        });
        if (matches.length === 0) return "-";

        return aggregateByLoT(matches, {
            aggregationType: 'average',
            formatter: (num) => {
                if (num === null || num === undefined || isNaN(num)) return "-";
                return Number(num).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            },
            smartCollapse: options?.smartCollapse
        });
    },
    'Demand Vials': (data, filters, options) => calculateSmartSum(data, filters, {
        metric: 'Demand Vials',
        modelType: 'FORECAST',
    }, options),
    'WAC Price': (data, filters, options) => {
        const matches = filterData(data, filters, {
            metric: 'Gross Price per Vial',
            modelType: 'FORECAST',
        });
        if (matches.length === 0) return "-";

        return aggregateByLoT(matches, {
            aggregationType: 'average',
            formatter: (val) => {
                if (val === null || val === undefined || isNaN(val)) return "-";
                return '$' + Number(val).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
            },
            smartCollapse: options?.smartCollapse
        });
    },
    'GTN%': (data, filters, options) => {
        const matches = filterData(data, filters, {
            metric: 'GTN %',
            modelType: 'FORECAST',
        });
        if (matches.length === 0) return "-";

        return aggregateByLoT(matches, {
            aggregationType: 'average',
            formatter: (num) => {
                if (num === null || num === undefined || isNaN(num)) return "-";
                return (num * 100).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
            },
            smartCollapse: options?.smartCollapse
        });
    },
    'Gross Revenue': (data, filters, options) => calculateRevenue(data, filters, {
        metric: 'Gross Revenue',
        modelType: 'FORECAST',
    }, options),
    'Net Revenue': (data, filters, options) => calculateRevenue(data, filters, {
        metric: 'Net Revenue',
        modelType: 'FORECAST',
    }, options)
};

/**
 * Core Aggregation Processor
 * Used to calculate all metrics for a given dataset (scenario)
 */
export function processForecastData(data, filters = {}) {
    // Ensure data is normalized
    let workingData = data;

    if (Array.isArray(data) && data.length > 0) {
        const first = data[0];
        // If raw rows (contain output_name), normalize them
        if (first && 'output_name' in first) {
            workingData = data.map(normalizeRow);
        } else {
            // Already structurally normalized, but if it came from cache (JSON),
            // dates are strings. Re-hydrate them to Date objects for calculation.
            // FIX: Use excelDateToJS() to ensure timezone-normalized parsing (not raw new Date())
            workingData = data.map(row => {
                if (row.date && typeof row.date === 'string') {
                    const d = excelDateToJS(row.date);
                    // Strict validation: must be a valid Date instance
                    return { ...row, date: (d instanceof Date && !isNaN(d.getTime())) ? d : null };
                }
                return row;
            });
        }
    }

    // Filter out pre-aggregated or invalid LoTs to prevent double counting and alignment issues
    workingData = workingData.filter(r => {
        const lot = r.lot;
        return lot && lot !== 'ALL' && lot !== 'TOTAL' && lot !== 'UNSPECIFIED';
    });

    const results = {};

    // console.log(`--- KPI Calculation Results (${filters.scenarioName || 'Unknown Scenario'}) ---`);
    const byLoTMetrics = filters.byLoTMetrics || [];
    const metricConfig = filters.metricConfig || {};

    // Extract all unique lines of therapy from the dataset to ensure consistent splitting
    const allLoTs = Array.from(new Set(workingData.map(r => r.lot).filter(l => l && l !== 'ALL' && l !== 'UNSPECIFIED')));
    const sortedLoTs = sortLoTs(allLoTs);

    Object.keys(FORMULAS).forEach(key => {
        const forceSplit = byLoTMetrics.includes(key);
        const config = metricConfig[key] || {};

        const val = FORMULAS[key](workingData, filters, {
            forceSplit,
            smartCollapse: config.smartCollapse, // Pass the flag from config
            fixedLoTs: forceSplit ? sortedLoTs : undefined
        });
        results[key] = val;

        // Simple logging of output
        // If val is an object/array (biomarker split), JSON stringify it for readability
        const displayVal = typeof val === 'object' ? JSON.stringify(val) : val;
        // console.log(`${key}: ${displayVal}`);
    });
    // console.log('------------------------------------------------');

    return results;
}
