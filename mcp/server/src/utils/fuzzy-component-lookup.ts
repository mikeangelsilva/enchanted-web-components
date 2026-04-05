/**
 * Fuzzy component lookup engine.
 *
 * Builds two Fuse.js indices – one strict (name-based) and one broad
 * (multi-field) – to support both targeted lookups and free-text search
 * with typo tolerance.
 */

import Fuse from 'fuse.js';
import type { IFuseOptions } from 'fuse.js';
import type { ComponentMeta, FuzzyComponentLookup } from '../types';
import {
  COMPONENT_PREFIX,
  DEFAULT_MAX_SUGGESTIONS,
  FUSE_NAME_THRESHOLD,
  FUSE_SEARCH_THRESHOLD,
  FUSE_FIND_SCORE_CUTOFF,
} from '../constants';

// ─── Internal Types ──────────────────────────────────────────────────────────

/** Indexed record used by the name-based Fuse instance. */
interface ComponentNameRecord {
  index: number;
  name: string;
  tagName: string;
  normalizedName: string;
}

/** Indexed record used by the broad multi-field Fuse instance. */
interface ComponentSearchRecord {
  index: number;
  name: string;
  tagName: string;
  category: string;
  description: string;
  searchableText: string;
}

// ─── Fuse Options ────────────────────────────────────────────────────────────

const COMPONENT_NAME_OPTIONS: IFuseOptions<ComponentNameRecord> = {
  ignoreLocation: true,
  includeScore: true,
  threshold: FUSE_NAME_THRESHOLD,
  keys: [
    { name: 'name', weight: 0.5 },
    { name: 'tagName', weight: 0.3 },
    { name: 'normalizedName', weight: 0.2 },
  ],
};

const COMPONENT_SEARCH_OPTIONS: IFuseOptions<ComponentSearchRecord> = {
  ignoreLocation: true,
  includeScore: true,
  threshold: FUSE_SEARCH_THRESHOLD,
  keys: [
    { name: 'name', weight: 0.35 },
    { name: 'tagName', weight: 0.15 },
    { name: 'category', weight: 0.1 },
    { name: 'description', weight: 0.2 },
    { name: 'searchableText', weight: 0.2 },
  ],
};

// ─── String Helpers ──────────────────────────────────────────────────────────

/**
 * Normalise a component name for fuzzy comparison.
 *
 * @param value - Raw component name.
 * @returns Lower-cased, hyphen-to-space converted, trimmed string.
 */
function normalize(value: string): string {
  return value.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Compute the Levenshtein edit distance between two strings.
 *
 * @param a - First string.
 * @param b - Second string.
 * @returns Minimum number of single-character edits to transform `a` into `b`.
 */
function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0) as number[]);
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

/**
 * Validate that a query is meaningfully related to a matched component name.
 *
 * Returns `true` when:
 * - The query is a substring of the component name, **or**
 * - Any query token has a low edit distance to a component name token
 *   (allowing roughly 1 typo per 3 characters).
 *
 * @param query         - User-supplied search text.
 * @param componentName - Candidate component name from the catalog.
 */
function isRelevantMatch(query: string, componentName: string): boolean {
  const prefixRe = new RegExp(`^${COMPONENT_PREFIX}`);
  const q = query.toLowerCase().replace(prefixRe, '');
  const target = componentName.toLowerCase();

  if (target.includes(q)) return true;

  const targetTokens = target.replace(prefixRe, '').split('-');
  const queryTokens = q.split('-').filter((t) => t.length > 0);

  for (const qt of queryTokens) {
    const maxDist = Math.max(1, Math.floor(qt.length / 3));
    for (const tt of targetTokens) {
      if (editDistance(qt, tt) <= maxDist) return true;
    }
  }

  return false;
}

// ─── Search Result Ranking ───────────────────────────────────────────────────

/**
 * Assign a tier to a component based on how closely it matches the query.
 *
 * - Tier 0: Short name equals query exactly (`"button"` → `"enchanted-button"`)
 * - Tier 1: Component name is exactly `"enchanted-" + query` (prefix match, no extra segments)
 * - Tier 2: Query appears as a whole hyphen-delimited segment in the name
 * - Tier 3: Everything else (fuzzy / substring / description matches)
 */
function matchTier(query: string, componentName: string): number {
  const q = query.toLowerCase().replace(/^enchanted-/, '');
  const short = componentName.replace(/^enchanted-/, '');

  // Tier 0 — exact short-name match
  if (short === q) return 0;

  // Tier 1 — prefix: component name starts with the query as its first segment
  if (short === q || componentName === `enchanted-${q}`) return 1;

  // Tier 2 — the query is an exact hyphen-delimited token
  const tokens = short.split('-');
  if (tokens.includes(q)) return 2;

  // Tier 3 — everything else
  return 3;
}

// ─── Index Builders ──────────────────────────────────────────────────────────

/**
 * Build broad search records from the component list.
 *
 * @param components - Full array of component metadata.
 * @returns Array of searchable records including concatenated property/event text.
 */
function buildSearchRecords(components: ComponentMeta[]): ComponentSearchRecord[] {
  return components.map((c, i) => ({
    index: i,
    name: c.name,
    tagName: c.tagName,
    category: c.category,
    description: c.description,
    searchableText: [
      ...c.properties.map((p) => `${p.name} ${p.description}`),
      ...c.events.map((e) => e.name),
      ...c.slots,
    ].join(' '),
  }));
}

// ─── Public Factory ──────────────────────────────────────────────────────────

/**
 * Create a fuzzy component lookup instance backed by Fuse.js.
 *
 * @param components - Full array of component metadata to index.
 * @returns Object implementing {@link FuzzyComponentLookup}.
 */
export function createFuzzyComponentLookup(components: ComponentMeta[]): FuzzyComponentLookup {
  const records: ComponentNameRecord[] = components.map((c, i) => ({
    index: i,
    name: c.name,
    tagName: c.tagName,
    normalizedName: normalize(c.name),
  }));
  const nameFuse = new Fuse(records, COMPONENT_NAME_OPTIONS);

  const searchRecords = buildSearchRecords(components);
  const searchFuse = new Fuse(searchRecords, COMPONENT_SEARCH_OPTIONS);

  /**
   * Run Fuse name search with both raw and `enchanted-` prefixed variants,
   * returning the best score per component index.
   */
  function bestFuseResults(name: string): Array<{ index: number; score: number }> {
    const prefixed = name.startsWith(COMPONENT_PREFIX) ? name : `${COMPONENT_PREFIX}${name}`;
    const queryVariants = Array.from(new Set([name, prefixed]));
    const bestScores = new Map<number, number>();
    for (const variant of queryVariants) {
      for (const r of nameFuse.search(variant)) {
        const prev = bestScores.get(r.item.index) ?? 1;
        if ((r.score ?? 1) < prev) bestScores.set(r.item.index, r.score ?? 1);
      }
    }
    return [...bestScores.entries()]
      .map(([index, score]) => ({ index, score }))
      .sort((a, b) => a.score - b.score);
  }

  /** @see FuzzyComponentLookup.find */
  function find(name: string): ComponentMeta | undefined {
    const prefixed = name.startsWith(COMPONENT_PREFIX) ? name : `${COMPONENT_PREFIX}${name}`;

    const exact = components.find((c) => c.name === prefixed || c.tagName === prefixed);
    if (exact) return exact;

    const results = bestFuseResults(name);
    if (results.length > 0 && results[0].score < FUSE_FIND_SCORE_CUTOFF) {
      const candidate = components[results[0].index];
      if (isRelevantMatch(name, candidate.name)) {
        return candidate;
      }
    }

    return undefined;
  }

  /** @see FuzzyComponentLookup.suggest */
  function suggest(name: string, max = DEFAULT_MAX_SUGGESTIONS): string[] {
    return bestFuseResults(name)
      .slice(0, max)
      .map((r) => components[r.index].name);
  }

  /** @see FuzzyComponentLookup.search */
  function search(query: string, category?: string): ComponentMeta[] {
    const fuseResults = searchFuse.search(query);
    let results = fuseResults.map((r) => ({
      component: components[r.item.index],
      score: r.score ?? 1,
    }));

    if (category) {
      const cat = category.toLowerCase();
      results = results.filter((r) => r.component.category.toLowerCase().includes(cat));
    }

    // Re-rank by match tier, preserving Fuse score within each tier
    const ranked = results
      .map((r) => ({
        ...r,
        tier: matchTier(query, r.component.name),
      }))
      .sort((a, b) => a.tier - b.tier || a.score - b.score);

    return ranked.map((r) => r.component);
  }

  return { find, suggest, search };
}
