// cache.js - localStorage cache with 24h TTL. Works (uncached) if storage is blocked.
const PREFIX = 'tc1:';
const TTL = 24 * 60 * 60 * 1000;
const pending = new Map(); // shares identical requests already in flight

function read(key) {
  try {
    const entry = JSON.parse(localStorage.getItem(PREFIX + key));
    if (entry && Date.now() - entry.at < TTL) return entry;
    localStorage.removeItem(PREFIX + key);
  } catch { /* blocked or corrupt */ }
  return null;
}

function write(key, data) {
  const value = JSON.stringify({ at: Date.now(), data });
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    try { // full: drop our own entries only, then retry once
      Object.keys(localStorage).filter(k => k.startsWith(PREFIX))
        .forEach(k => localStorage.removeItem(k));
      localStorage.setItem(PREFIX + key, value);
    } catch { /* carry on without caching */ }
  }
}

// fn resolves to { data, error }; only error-free results are stored
export function cached(key, fn) {
  const hit = read(key);
  if (hit) return Promise.resolve({ data: hit.data, error: null });
  if (!pending.has(key)) {
    pending.set(key, fn().then(result => {
      if (!result.error) write(key, result.data);
      return result;
    }).finally(() => pending.delete(key)));
  }
  return pending.get(key);
}
