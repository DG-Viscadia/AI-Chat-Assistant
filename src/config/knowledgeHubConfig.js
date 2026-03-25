/**
 * Knowledge Hub Configuration
 *
 * Centralised mapping for indications that should only show overall
 * forecaster notes in the Detailed view instead of the full
 * comparison-summary metrics table.
 *
 * To add / remove an indication, simply edit the array below.
 */

export const NOTES_ONLY_INDICATIONS = ["ALL", "HER2+ TAL"];

/**
 * Returns true when the given indication value is in the notes-only list.
 * Comparison is case-insensitive + whitespace-trimmed.
 */
export const isNotesOnlyIndication = (indication) =>
  NOTES_ONLY_INDICATIONS.some(
    (v) =>
      String(v).trim().toUpperCase() ===
      String(indication || "").trim().toUpperCase()
  );
