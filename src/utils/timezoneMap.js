/**
 * Mapping of IANA Timezone IDs to their common abbreviations.
 * This list helps resolve abbreviations when Intl.DateTimeFormat returns offsets (e.g., "GMT+5:30").
 * Note: For timezones with DST (like America/New_York), Intl usually works correctly on most systems.
 * This map is primarily for stable timezones or fallbacks.
 * 
 * Source reference concept: https://www.timeanddate.com/time/zones/
 */
export const TIMEZONE_ABBREVIATIONS = {
    "Asia/Kolkata": "IST",
    "Asia/Calcutta": "IST",
    "Asia/Colombo": "IST",
    "Asia/Dhaka": "BST",
    "Asia/Dubai": "GST",
    "Asia/Bangkok": "ICT",
    "Asia/Tokyo": "JST",
    "Asia/Seoul": "KST",
    "Asia/Shanghai": "CST",
    "Asia/Singapore": "SGT",
    "Asia/Hong_Kong": "HKT",
    "Asia/Taipei": "CST",
    "Asia/Manila": "PST",
    "Asia/Kuala_Lumpur": "MYT",
    "Australia/Sydney": "AEST",
    "Australia/Melbourne": "AEST",
    "Australia/Brisbane": "AEST",
    "Australia/Adelaide": "ACST",
    "Australia/Perth": "AWST",
    "Europe/London": "GMT",
    "Europe/Dublin": "GMT",
    "Europe/Paris": "CET",
    "Europe/Berlin": "CET",
    "Europe/Amsterdam": "CET",
    "Europe/Brussels": "CET",
    "Europe/Rome": "CET",
    "Europe/Madrid": "CET",
    "Europe/Zurich": "CET",
    "Europe/Warsaw": "CET",
    "Europe/Moscow": "MSK",
    "Pacific/Auckland": "NZST",
    // US Zones usually work with Intl, but determining generic fallback if needed
    "America/New_York": "ET",
    "America/Chicago": "CT",
    "America/Denver": "MT",
    "America/Los_Angeles": "PT",
    "America/Phoenix": "MST",
    "America/Anchorage": "AKST",
    "America/Honolulu": "HST",
    "UTC": "UTC",
    "Etc/UTC": "UTC",
    "GMT": "GMT"
};

/**
 * Helper to get the timezone abbreviation.
 * 
 * @param {Date} date - The date object (relevant for DST, though this simple map is static)
 * @returns {string} - The abbreviation (e.g., IST, EST)
 */
export const getSystemTimezoneAbbreviation = (date = new Date()) => {
    try {
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

        // 1. Try standard Intl API first (best for DST handling)
        const intlAbbr = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
            .formatToParts(date)
            .find(part => part.type === 'timeZoneName')?.value;

        // If Intl gives a nice abbreviation (letters only), use it.
        // We reject it if it looks like "GMT+5:30" or "UTC-5"
        if (intlAbbr && !intlAbbr.includes('GMT') && !intlAbbr.includes('UTC') && !intlAbbr.match(/^[-+]\d/)) {
            return intlAbbr;
        }

        // 2. Lookup in our static map
        if (TIMEZONE_ABBREVIATIONS[timeZone]) {
            return TIMEZONE_ABBREVIATIONS[timeZone];
        }

        // 3. Fallback: Generate from Long Name (e.g. "India Standard Time" -> "IST")
        const longName = new Intl.DateTimeFormat('en-US', { timeZoneName: 'long' })
            .formatToParts(date)
            .find(part => part.type === 'timeZoneName')?.value;

        if (longName) {
            const matches = longName.match(/\b[A-Z]/g);
            if (matches && matches.length >= 2) {
                return matches.join('');
            }
        }

        // 4. Last resort: Return the offset or whatever we have
        return intlAbbr || timeZone;
    } catch (e) {
        console.error("Error getting timezone abbreviation:", e);
        return "";
    }
};
