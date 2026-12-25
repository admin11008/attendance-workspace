/**
 * Fast Stale-While-Revalidate persistent cache (scoped per logged-in user email).
 * Renders years & sheet data in 0ms on page load/refresh while revalidating silently in the background.
 */

const PREFIX = 'att_cache_v1_';

function makeKey(email, scope, id) {
  const safeEmail = String(email || 'anon').trim().toLowerCase();
  return `${PREFIX}${safeEmail}_${scope}_${id}`;
}

export function readCache(email, scope, id) {
  try {
    const raw = localStorage.getItem(makeKey(email, scope, id));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.data ?? null;
  } catch {
    return null;
  }
}

export function writeCache(email, scope, id, data) {
  try {
    const payload = JSON.stringify({ ts: Date.now(), data });
    localStorage.setItem(makeKey(email, scope, id), payload);
  } catch {
    // If localStorage quota is full, clear old cache entries and retry once
    clearUserCache(email);
    try {
      localStorage.setItem(
        makeKey(email, scope, id),
        JSON.stringify({ ts: Date.now(), data })
      );
    } catch {
      // Ignore if still full
    }
  }
}

export function clearUserCache(email) {
  try {
    const safeEmail = email ? String(email).trim().toLowerCase() : '';
    const matchPrefix = safeEmail ? `${PREFIX}${safeEmail}_` : PREFIX;
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(matchPrefix)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}
