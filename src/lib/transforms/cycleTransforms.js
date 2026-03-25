// Cycle Transformation Utilities
// Shared cycle transformation logic used across Home, CycleManagement, SubmissionTracking

import { formatISODate } from './dateUtils';

/**
 * Transform submission tracking API payload to cycle summary format
 * @param {Object} payload - API payload with submission_metadata and cycle_metadata
 * @param {Array} cycleMeta - Optional cycle metadata array
 * @returns {Array} Transformed cycles array
 */
export function transformSubmissionToCycles(payload, cycleMeta = []) {
  const meta = Array.isArray(payload?.submission_metadata) ? payload.submission_metadata : [];

  return meta.map(cycle => {
    const cycleName = cycle?.cycle_name || cycle?.cycle || '';
    const assets = Array.isArray(cycle?.assets) ? cycle.assets : [];
    const gcmId = cycle?.gcm_id;

    // Find matching cycle metadata for due date and start date
    let dueIso = cycle?.cycle_end_time || '';
    let startIso = cycle?.cycle_start_time || '';

    if (cycleMeta.length) {
      const match = cycleMeta.find(cm =>
        (cm?.gcm_id && gcmId && cm.gcm_id === gcmId) ||
        (cm?.cycle_name && cm.cycle_name === cycleName)
      );
      if (match) {
        if (match.cycle_end_time) dueIso = match.cycle_end_time;
        if (match.cycle_start_time) startIso = match.cycle_start_time;
      }
    }

    // Transform asset rows (exclude TOTAL and empty rows)
    const rows = assets
      .filter(a => {
        const assetName = String(a?.asset || '').toUpperCase();
        return assetName !== 'TOTAL' && assetName.trim() !== '-' && assetName.trim() !== '';
      })
      .map(a => ({
        asset: a?.asset || '',
        sub: `${Number(a?.submitted_models || 0)}/${Number(a?.total_models || 0)}`
      }));

    // Get total counts from TOTAL row
    const totalRow = assets.find(a => String(a?.asset || '').toUpperCase() === 'TOTAL');
    const submitted = Number(totalRow?.submitted_models || 0);
    const total = Number(totalRow?.total_models || 0);

    return {
      uid: cycle?.uid || undefined,
      id: cycleName ? String(cycleName).replace(/\s+/g, '_') : cycleName,
      label: cycleName || '',
      due: formatISODate(dueIso),
      startDate: startIso,
      submitted,
      total,
      rows
    };
  });
}

/**
 * Calculate cycle completion percentage
 * @param {Object} cycle - Cycle object with submitted and total
 * @returns {number} Percentage (0-100)
 */
export function calculateCycleProgress(cycle) {
  const submitted = Number(cycle?.submitted || 0);
  const total = Number(cycle?.total || 0);

  if (total === 0) return 0;
  return Math.round((submitted / total) * 100);
}

/**
 * Get cycle status based on progress and due date
 * @param {Object} cycle - Cycle object
 * @returns {string} Status: 'complete', 'on-track', 'at-risk', 'overdue'
 */
export function getCycleStatus(cycle) {
  const progress = calculateCycleProgress(cycle);
  const dueDate = cycle?.due;

  if (progress === 100) return 'complete';

  if (!dueDate) return 'on-track';

  try {
    const due = new Date(dueDate);
    const now = new Date();
    const daysUntilDue = Math.ceil((due - now) / 86400000);

    if (daysUntilDue < 0) return 'overdue';
    if (daysUntilDue <= 3) return 'at-risk';
    return 'on-track';
  } catch {
    return 'on-track';
  }
}

/**
 * Sort cycles by due date (ascending)
 * @param {Array} cycles - Array of cycles
 * @returns {Array} Sorted cycles
 */
export function sortCyclesByDueDate(cycles) {
  return cycles.slice().sort((a, b) => {
    const dateA = a?.due ? new Date(a.due) : new Date(8640000000000000); // Max date
    const dateB = b?.due ? new Date(b.due) : new Date(8640000000000000);
    return dateA - dateB;
  });
}

/**
 * Filter cycles by status
 * @param {Array} cycles - Array of cycles
 * @param {string} status - Status to filter by
 * @returns {Array} Filtered cycles
 */
export function filterCyclesByStatus(cycles, status) {
  return cycles.filter(cycle => getCycleStatus(cycle) === status);
}
