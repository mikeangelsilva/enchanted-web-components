/**
 * Fuzzy icon lookup engine.
 *
 * Builds a Fuse.js index over icon names with normalised and compact
 * variants, then applies a multi-factor ranking to produce the most
 * relevant results first.
 *
 * Supports searching by both directory names (import path segments like
 * `"user--follow"`) and registered tag names (`"icon-user-follow"`).
 */

import Fuse from 'fuse.js';
import type { IFuseOptions } from 'fuse.js';
import type { FuzzyIconLookup } from '../types';
import { FUSE_ICON_THRESHOLD } from '../constants';

// ─── Internal Types ──────────────────────────────────────────────────────────

/** Indexed icon record with pre-computed name variants. */
interface IconSearchRecord {
  name: string;
  normalizedName: string;
  compactName: string;
  tokens: string[];
  /** Registered custom element tag name (e.g. `"icon-user-follow"`). */
  tagName: string;
  /** Normalised tag name for fuzzy matching. */
  normalizedTagName: string;
}

/** Intermediate scoring data used while ranking search results. */
interface RankedIconMatch {
  score: number;
  tokenMatches: number;
  startsWithQueryToken: boolean;
  nameLength: number;
}

// ─── Fuse Options ────────────────────────────────────────────────────────────

const ICON_SEARCH_OPTIONS: IFuseOptions<IconSearchRecord> = {
  ignoreLocation: true,
  includeScore: true,
  threshold: FUSE_ICON_THRESHOLD,
  keys: [
    { name: 'name', weight: 0.5 },
    { name: 'normalizedName', weight: 0.15 },
    { name: 'compactName', weight: 0.05 },
    { name: 'tagName', weight: 0.2 },
    { name: 'normalizedTagName', weight: 0.1 },
  ],
};

// ─── Normalization Helpers ───────────────────────────────────────────────────

/**
 * Normalise an icon name by replacing hyphens / double-hyphens with
 * spaces and lowering the case.
 *
 * @param value - Raw icon name, e.g. `"chevron--down"`.
 * @returns Normalised string, e.g. `"chevron down"`.
 */
function normalizeIconName(value: string): string {
  return value.toLowerCase().replace(/--/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Produce a compact (space-free) version of the icon name.
 *
 * @param value - Raw icon name.
 * @returns Compact lowercase string with no separators.
 */
function compactIconName(value: string): string {
  return normalizeIconName(value).replace(/ /g, '');
}

/**
 * Build searchable records from a flat list of icon names.
 *
 * @param icons     - Array of raw icon directory names.
 * @param iconTagMap - Map of directory name → registered tag name.
 * @returns Array of {@link IconSearchRecord} instances.
 */
function createIconSearchRecords(
  icons: string[],
  iconTagMap: Record<string, string>,
): IconSearchRecord[] {
  return icons.map((name) => {
    const tagName = iconTagMap[name] ?? `icon-${name.replace(/--/g, '-')}`;
    return {
      name,
      normalizedName: normalizeIconName(name),
      compactName: compactIconName(name),
      tokens: normalizeIconName(name).split(' '),
      tagName,
      normalizedTagName: normalizeIconName(tagName),
    };
  });
}

/**
 * Split and normalise a query into individual search tokens.
 *
 * @param query - Raw user query.
 * @returns Non-empty normalised tokens.
 */
function getQueryTokens(query: string): string[] {
  return normalizeIconName(query).split(' ').filter(Boolean);
}

// ─── Scoring Helpers ─────────────────────────────────────────────────────────

/**
 * Compute the Levenshtein edit distance between two strings.
 *
 * @param left  - First string.
 * @param right - Second string.
 * @returns Minimum number of single-character edits.
 */
function getLevenshteinDistance(left: string, right: string): number {
  if (left === right) {
    return 0;
  }

  const previousRow = Array.from({ length: right.length + 1 }, (_, index) => index);
  const currentRow = new Array(right.length + 1);

  for (let leftIndex = 0; leftIndex < left.length; leftIndex += 1) {
    currentRow[0] = leftIndex + 1;

    for (let rightIndex = 0; rightIndex < right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex] === right[rightIndex] ? 0 : 1;

      currentRow[rightIndex + 1] = Math.min(
        currentRow[rightIndex] + 1,
        previousRow[rightIndex + 1] + 1,
        previousRow[rightIndex] + substitutionCost,
      );
    }

    previousRow.splice(0, previousRow.length, ...currentRow);
  }

  return previousRow[right.length];
}

/**
 * Determine whether a record token is similar enough to a query token.
 *
 * Uses substring containment first, then falls back to Levenshtein
 * distance with a length-dependent tolerance.
 *
 * @param recordToken - Token from the icon record.
 * @param queryToken  - Token from the user query.
 */
function isSimilarTokenMatch(recordToken: string, queryToken: string): boolean {
  if (recordToken.includes(queryToken) || queryToken.includes(recordToken)) {
    return true;
  }

  const maxLength = Math.max(recordToken.length, queryToken.length);
  const allowedDistance = maxLength <= 4 ? 1 : 2;

  return getLevenshteinDistance(recordToken, queryToken) <= allowedDistance;
}

/**
 * Count how many query tokens have a similar match in the record tokens.
 *
 * @param record      - Icon search record.
 * @param queryTokens - Normalised tokens from the user query.
 */
function countTokenMatches(record: IconSearchRecord, queryTokens: string[]): number {
  return queryTokens.filter((token) =>
    record.tokens.some((recordToken) => isSimilarTokenMatch(recordToken, token)),
  ).length;
}

/**
 * Adjust a Fuse score with bonuses for exact, normalised, compact, and
 * prefix matches.
 *
 * @param record - Icon search record.
 * @param query  - Raw user query.
 * @param score  - Initial Fuse score (0–1).
 * @returns Adjusted score, clamped to `[0, score]`.
 */
function scoreIconMatch(record: IconSearchRecord, query: string, score: number): number {
  const lowerQuery = query.toLowerCase();
  const normalizedQuery = normalizeIconName(query);
  const compactQuery = compactIconName(query);

  if (record.name.toLowerCase() === lowerQuery) {
    return 0;
  }

  let adjustedScore = score;

  if (record.normalizedName === normalizedQuery) {
    adjustedScore -= 0.12;
  } else if (record.compactName === compactQuery) {
    adjustedScore -= 0.08;
  } else if (record.name.toLowerCase().startsWith(lowerQuery)) {
    adjustedScore -= 0.05;
  } else if (record.normalizedName.startsWith(normalizedQuery)) {
    adjustedScore -= 0.03;
  }

  return Math.max(adjustedScore, 0);
}

// ─── Ranking ─────────────────────────────────────────────────────────────────

/**
 * Search the Fuse index with multiple query variants and rank the merged
 * results by token matches, prefix priority, score, name length, and
 * alphabetical order.
 *
 * @param fuse  - Pre-built Fuse.js instance.
 * @param query - Raw user query.
 * @returns Flat array of icon names, best match first.
 */
function rankIconMatches(fuse: Fuse<IconSearchRecord>, query: string): string[] {
  const trimmedQuery = query.trim();
  const queryTokens = getQueryTokens(trimmedQuery);
  const queryVariants = Array.from(
    new Set([
      trimmedQuery,
      normalizeIconName(trimmedQuery),
      compactIconName(trimmedQuery),
      ...queryTokens,
    ]),
  );

  const rankedResults = new Map<string, RankedIconMatch>();

  for (const queryVariant of queryVariants) {
    for (const result of fuse.search(queryVariant)) {
      const nextScore = scoreIconMatch(result.item, trimmedQuery, result.score ?? 1);
      const nextMatch: RankedIconMatch = {
        score: nextScore,
        tokenMatches: countTokenMatches(result.item, queryTokens),
        startsWithQueryToken: queryTokens.some((token) =>
          result.item.normalizedName.startsWith(token),
        ),
        nameLength: result.item.normalizedName.length,
      };
      const bestMatch = rankedResults.get(result.item.name);

      if (!bestMatch || nextScore < bestMatch.score) {
        rankedResults.set(result.item.name, nextMatch);
      }
    }
  }

  return [...rankedResults.entries()]
    .sort((entryA, entryB) => {
      const [nameA, matchA] = entryA;
      const [nameB, matchB] = entryB;

      return (
        matchB.tokenMatches - matchA.tokenMatches ||
        Number(matchB.startsWithQueryToken) - Number(matchA.startsWithQueryToken) ||
        matchA.score - matchB.score ||
        matchA.nameLength - matchB.nameLength ||
        nameA.localeCompare(nameB)
      );
    })
    .map(([name]) => name);
}

// ─── Public Factory ──────────────────────────────────────────────────────────

/**
 * Create a fuzzy icon lookup instance backed by Fuse.js.
 *
 * @param icons      - Flat array of icon directory names to index.
 * @param iconTagMap - Map of directory name → registered tag name.
 * @returns Object implementing {@link FuzzyIconLookup}.
 */
export function createFuzzyIconLookup(
  icons: string[],
  iconTagMap: Record<string, string> = {},
): FuzzyIconLookup {
  const records = createIconSearchRecords(icons, iconTagMap);
  const fuse = new Fuse(records, ICON_SEARCH_OPTIONS);

  function search(query: string): string[] {
    return rankIconMatches(fuse, query);
  }

  function resolveTagName(iconName: string): string | undefined {
    return iconTagMap[iconName];
  }

  return { search, resolveTagName };
}
