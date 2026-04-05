import Fuse from 'fuse.js';
import type { IFuseOptions } from 'fuse.js';
import type { ComponentMeta } from '../index.js';

interface ComponentNameRecord {
  index: number;
  name: string;
  tagName: string;
  normalizedName: string;
}

const COMPONENT_NAME_OPTIONS: IFuseOptions<ComponentNameRecord> = {
  ignoreLocation: true,
  includeScore: true,
  threshold: 0.4,
  keys: [
    { name: 'name', weight: 0.5 },
    { name: 'tagName', weight: 0.3 },
    { name: 'normalizedName', weight: 0.2 },
  ],
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Levenshtein edit distance between two strings. */
function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0) as number[]);
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

/**
 * Validates that a query is meaningfully related to a matched component name.
 * Returns true if:
 * - The query is a substring of the component name, OR
 * - Any query token has a low edit distance to any component name token
 *   (allowing ~1 typo per 3 chars).
 */
function isRelevantMatch(query: string, componentName: string): boolean {
  const q = query.toLowerCase().replace(/^enchanted-/, '');
  const target = componentName.toLowerCase();

  // Substring check: "grid" in "enchanted-data-grid"
  if (target.includes(q)) return true;

  // Token-level edit distance check: "buton" vs "button", "enchated-button" splits to check "button"
  const targetTokens = target.replace(/^enchanted-/, '').split('-');
  const queryTokens = q.split('-').filter((t) => t.length > 0);

  for (const qt of queryTokens) {
    const maxDist = Math.max(1, Math.floor(qt.length / 3));
    for (const tt of targetTokens) {
      if (editDistance(qt, tt) <= maxDist) return true;
    }
  }

  return false;
}

// ─── Broad Search Index ──────────────────────────────────────────────────────

interface ComponentSearchRecord {
  index: number;
  name: string;
  tagName: string;
  category: string;
  description: string;
  searchableText: string;
}

const COMPONENT_SEARCH_OPTIONS: IFuseOptions<ComponentSearchRecord> = {
  ignoreLocation: true,
  includeScore: true,
  threshold: 0.35,
  keys: [
    { name: 'name', weight: 0.35 },
    { name: 'tagName', weight: 0.15 },
    { name: 'category', weight: 0.1 },
    { name: 'description', weight: 0.2 },
    { name: 'searchableText', weight: 0.2 },
  ],
};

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

// ─── Public Interface ────────────────────────────────────────────────────────

export interface FuzzyComponentLookup {
  find(name: string): ComponentMeta | undefined;
  suggest(name: string, max?: number): string[];
  search(query: string, category?: string): ComponentMeta[];
}

export function createFuzzyComponentLookup(components: ComponentMeta[]): FuzzyComponentLookup {
  // Name-based lookup index (strict, typo-tolerant)
  const records: ComponentNameRecord[] = components.map((c, i) => ({
    index: i,
    name: c.name,
    tagName: c.tagName,
    normalizedName: normalize(c.name),
  }));
  const nameFuse = new Fuse(records, COMPONENT_NAME_OPTIONS);

  // Broad search index (looser, multi-field)
  const searchRecords = buildSearchRecords(components);
  const searchFuse = new Fuse(searchRecords, COMPONENT_SEARCH_OPTIONS);

  function bestFuseResults(name: string): Array<{ index: number; score: number }> {
    const prefixed = name.startsWith('enchanted-') ? name : `enchanted-${name}`;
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

  function find(name: string): ComponentMeta | undefined {
    const prefixed = name.startsWith('enchanted-') ? name : `enchanted-${name}`;

    // Try exact match first
    const exact = components.find(
      (c) => c.name === prefixed || c.tagName === prefixed,
    );
    if (exact) return exact;

    // Fuzzy fallback — search with both raw name and enchanted- prefixed form
    const results = bestFuseResults(name);
    if (results.length > 0 && results[0].score < 0.2) {
      const candidate = components[results[0].index];
      if (isRelevantMatch(name, candidate.name)) {
        return candidate;
      }
    }

    return undefined;
  }

  function suggest(name: string, max = 5): string[] {
    return bestFuseResults(name)
      .slice(0, max)
      .map((r) => components[r.index].name);
  }

  function search(query: string, category?: string): ComponentMeta[] {
    const fuseResults = searchFuse.search(query);
    let results = fuseResults.map((r) => components[r.item.index]);

    if (category) {
      const cat = category.toLowerCase();
      results = results.filter((c) => c.category.toLowerCase().includes(cat));
    }

    return results;
  }

  return { find, suggest, search };
}
