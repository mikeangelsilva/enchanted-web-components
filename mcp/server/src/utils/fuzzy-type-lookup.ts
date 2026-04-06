/**
 * Fuzzy type lookup engine.
 *
 * Builds a Fuse.js index over all type symbols (enums, interfaces,
 * constants) from the global type index, supporting exact lookups,
 * suggestions, and filtered fuzzy search.
 */

import Fuse from 'fuse.js';
import type { IFuseOptions } from 'fuse.js';
import type { TypeIndexEntry, TypeIndexOutput, FuzzyTypeLookup } from '../types';
import { FUSE_NAME_THRESHOLD, FUSE_FIND_SCORE_CUTOFF, DEFAULT_MAX_SUGGESTIONS } from '../constants';

// ─── Internal Types ──────────────────────────────────────────────────────────

/** Indexed record for the name-based Fuse instance. */
interface TypeNameRecord {
  name: string;
  normalizedName: string;
  kind: string;
}

// ─── Fuse Options ────────────────────────────────────────────────────────────

const TYPE_NAME_OPTIONS: IFuseOptions<TypeNameRecord> = {
  ignoreLocation: true,
  includeScore: true,
  threshold: FUSE_NAME_THRESHOLD,
  keys: [
    { name: 'name', weight: 0.7 },
    { name: 'normalizedName', weight: 0.3 },
  ],
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Normalize a PascalCase / SCREAMING_SNAKE_CASE symbol name into
 * lowercase tokens separated by spaces.
 */
function normalizeName(name: string): string {
  return name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase();
}

// ─── Factory ─────────────────────────────────────────────────────────────────

/**
 * Create a fuzzy lookup engine for type symbols.
 *
 * @param typeIndex - The loaded type index output.
 * @returns Lookup interface with `find`, `suggest`, and `search`.
 */
export function createFuzzyTypeLookup(typeIndex: TypeIndexOutput): FuzzyTypeLookup {
  const entries = Object.values(typeIndex.symbols);
  const nameToEntry = new Map<string, TypeIndexEntry>();
  const records: TypeNameRecord[] = [];

  for (const entry of entries) {
    const name = entry.definition.name;
    nameToEntry.set(name.toLowerCase(), entry);
    records.push({
      name,
      normalizedName: normalizeName(name),
      kind: entry.definition.kind,
    });
  }

  const fuse = new Fuse(records, TYPE_NAME_OPTIONS);

  function find(name: string): TypeIndexEntry | undefined {
    const lower = name.trim().toLowerCase();
    // Exact match first
    const exact = nameToEntry.get(lower);
    if (exact) return exact;

    // Fuzzy fallback
    const results = fuse.search(name.trim());
    if (results.length === 0) return undefined;
    const best = results[0];
    if (best.score !== undefined && best.score > FUSE_FIND_SCORE_CUTOFF) return undefined;
    return nameToEntry.get(best.item.name.toLowerCase());
  }

  function suggest(name: string, max = DEFAULT_MAX_SUGGESTIONS): string[] {
    const results = fuse.search(name.trim());
    return results.slice(0, max).map((r) => r.item.name);
  }

  function search(query: string, kind?: string): TypeIndexEntry[] {
    const results = fuse.search(query.trim());
    const matched: TypeIndexEntry[] = [];
    for (const r of results) {
      if (kind && r.item.kind !== kind) continue;
      const entry = nameToEntry.get(r.item.name.toLowerCase());
      if (entry) matched.push(entry);
    }
    return matched;
  }

  return { find, suggest, search };
}
