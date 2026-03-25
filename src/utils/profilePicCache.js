// Simple localStorage-backed cache for profile pictures
// Stores base64 data URLs with timestamp, keyed by userId (Cognito sub)

import AppCompression from '../lib/AppCompression';

const PREFIX = 'ppic:';
// Persisted cache TTL (ms). Longer than in-memory Redux TTL to survive reloads.
// You can tweak this if needed.
export const PERSIST_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function key(userId) {
  return `${PREFIX}${userId}`;
}

export function getCachedProfilePic(userId, now = Date.now()) {
  try {
    if (!userId) return null;
    const raw = localStorage.getItem(key(userId));
    if (!raw) return null;

    let parsed;

    // Try to decompress first (for new compressed data)
    try {
      const decompressed = AppCompression.decompress(raw);
      if (decompressed) {
        parsed = JSON.parse(decompressed);
      }
    } catch (decompressError) {
      // Decompression failed, will try uncompressed below
    }

    // If decompression failed, try parsing raw (backward compatibility)
    if (!parsed) {
      parsed = JSON.parse(raw);
    }

    if (!parsed || !parsed.dataUrl || !parsed.lastFetch) return null;
    const isStale = now - parsed.lastFetch > PERSIST_TTL_MS;
    if (isStale) return null;
    return { dataUrl: parsed.dataUrl, lastFetch: parsed.lastFetch };
  } catch {
    return null;
  }
}

export function setCachedProfilePic(userId, dataUrl, now = Date.now()) {
  try {
    if (!userId || !dataUrl) return;
    const payload = { dataUrl, lastFetch: now };
    const compressed = AppCompression.compress(JSON.stringify(payload));
    localStorage.setItem(key(userId), compressed);
  } catch {
    // ignore quota or serialization issues
  }
}

export function clearCachedProfilePic(userId) {
  try { localStorage.removeItem(key(userId)); } catch { }
}

export function clearAllCachedProfilePics() {
  try {
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) toRemove.push(k);
    }
    toRemove.forEach(k => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}
