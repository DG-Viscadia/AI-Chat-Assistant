// Date Utility Functions
// Shared date formatting logic used across Home, CycleManagement, SubmissionTracking

/**
 * Format ISO date string to 'YYYY-MM-DD'
 * @param {string} iso - ISO date string
 * @returns {string} Formatted date 'YYYY-MM-DD' or original string on error
 */
export function formatISODate(iso) {
  if (!iso) return '';
  
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    
    return `${y}-${m}-${day}`;
  } catch {
    return String(iso || '');
  }
}

/**
 * Format ISO date string to human-readable format
 * @param {string} iso - ISO date string
 * @returns {string} Formatted date like 'Dec 5, 2025'
 */
export function formatReadableDate(iso) {
  if (!iso) return '';
  
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return String(iso || '');
  }
}

/**
 * Format ISO date string to relative time (e.g., "2 hours ago")
 * @param {string} iso - ISO date string
 * @returns {string} Relative time string
 */
export function formatRelativeTime(iso) {
  if (!iso) return '';
  
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    
    const now = new Date();
    const diffMs = now - d;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);
    
    if (diffMins < 1) return 'just now';
    if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
    
    return formatReadableDate(iso);
  } catch {
    return String(iso || '');
  }
}

/**
 * Check if a date is in the past
 * @param {string} iso - ISO date string
 * @returns {boolean} True if date is in the past
 */
export function isPastDate(iso) {
  if (!iso) return false;
  
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return false;
    return d < new Date();
  } catch {
    return false;
  }
}

/**
 * Get days until a date
 * @param {string} iso - ISO date string
 * @returns {number} Days until date (negative if past)
 */
export function daysUntil(iso) {
  if (!iso) return 0;
  
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 0;
    
    const now = new Date();
    const diffMs = d - now;
    return Math.ceil(diffMs / 86400000);
  } catch {
    return 0;
  }
}
