// Daily caps on Gemini calls that visitors can trigger in bulk (search queries,
// comment checks), so they cannot use up the free tier's daily quota that
// upload-time alt text and embeddings also need. Counted per server instance
// and reset at midnight UTC. Override with AI_DAILY_QUERY_EMBEDS and
// AI_DAILY_MODERATION.
const counters = new Map(); // kind -> { day, used }
const today = () => new Date().toISOString().slice(0, 10);

export function takeBudget(kind, perDay) {
  const day = today();
  const c = counters.get(kind);
  if (!c || c.day !== day) {
    counters.set(kind, { day, used: 1 });
    return perDay >= 1;
  }
  if (c.used >= perDay) return false;
  c.used += 1;
  return true;
}

export const budgetFor = (envName, fallback) => {
  const n = Number(process.env[envName]);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

// Small least-recently-used cache with a time limit, for query embeddings and
// moderation verdicts.
export function lruCache(max, ttlMs) {
  const map = new Map();
  return {
    get(key) {
      const hit = map.get(key);
      if (!hit) return undefined;
      if (Date.now() - hit.at > ttlMs) {
        map.delete(key);
        return undefined;
      }
      map.delete(key);
      map.set(key, hit);
      return hit.value;
    },
    set(key, value) {
      map.delete(key);
      map.set(key, { value, at: Date.now() });
      if (map.size > max) map.delete(map.keys().next().value);
    },
    get size() {
      return map.size;
    },
  };
}
