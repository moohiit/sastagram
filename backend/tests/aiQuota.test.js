import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { embedQuery, normalizeQuery } from '../utils/gemini.js';
import { isToxicComment } from '../utils/moderation.js';
import { lruCache, takeBudget } from '../utils/aiBudget.js';

// Gemini is stubbed: these tests count how many requests would be sent.
let calls;
beforeEach(() => {
  calls = [];
  process.env.GEMINI_API_KEY = 'test-key';
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers || {} });
    const body = String(url).includes('embedContent')
      ? { embedding: { values: [0.1, 0.2, 0.3] } }
      : { candidates: [{ content: { parts: [{ text: 'NO' }] } }] };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  process.env.GEMINI_API_KEY = '';
});

describe('search query embeddings', () => {
  it('embeds each distinct query once and shares concurrent identical requests', async () => {
    const [a, b] = await Promise.all([embedQuery('Sunset  Beach'), embedQuery('sunset beach')]);
    expect(a).toEqual([0.1, 0.2, 0.3]);
    expect(b).toEqual(a);
    await embedQuery('SUNSET BEACH ');
    expect(calls).toHaveLength(1);
    await embedQuery('mountain lake');
    expect(calls).toHaveLength(2);
  });

  it('sends the key in a header, never in the URL', async () => {
    await embedQuery('header check query');
    expect(calls[0].url).not.toContain('key=');
    expect(calls[0].headers['x-goog-api-key']).toBe('test-key');
  });

  it('skips queries under three characters quietly', async () => {
    await expect(embedQuery(' a ')).rejects.toMatchObject({ quiet: true });
    expect(calls).toHaveLength(0);
  });

  it('normalises case and spacing', () => {
    expect(normalizeQuery('  Hello   World ')).toBe('hello world');
  });
});

describe('comment moderation', () => {
  it('does not send comments without letters, and checks each distinct text once', async () => {
    expect(await isToxicComment('🔥🔥🔥 !!!')).toBe(false);
    expect(calls).toHaveLength(0);
    expect(await isToxicComment('Nice pic!')).toBe(false);
    expect(await isToxicComment('nice   PIC!')).toBe(false);
    expect(calls).toHaveLength(1);
  });
});

describe('budget and cache helpers', () => {
  it('stops at the daily cap', () => {
    expect(takeBudget('unit-test', 2)).toBe(true);
    expect(takeBudget('unit-test', 2)).toBe(true);
    expect(takeBudget('unit-test', 2)).toBe(false);
  });

  it('drops the least recently used entry', () => {
    const c = lruCache(2, 60_000);
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
    expect(c.get('c')).toBe(3);
  });
});
