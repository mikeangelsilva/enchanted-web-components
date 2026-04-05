import Fuse from 'fuse.js';
import type { IFuseOptions } from 'fuse.js';

// ─── Types ───────────────────────────────────────────────────────────────────

interface IconSearchRecord {
  name: string;
  normalizedName: string;
  compactName: string;
  tokens: string[];
}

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
  threshold: 0.3,
  keys: [
    { name: 'name', weight: 0.7 },
    { name: 'normalizedName', weight: 0.2 },
    { name: 'compactName', weight: 0.1 },
  ],
};

// ─── Normalization Helpers ───────────────────────────────────────────────────

function normalizeIconName(value: string): string {
  return value
    .toLowerCase()
    .replace(/--/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactIconName(value: string): string {
  return normalizeIconName(value).replace(/ /g, '');
}

function createIconSearchRecords(icons: string[]): IconSearchRecord[] {
  return icons.map((name) => ({
    name,
    normalizedName: normalizeIconName(name),
    compactName: compactIconName(name),
    tokens: normalizeIconName(name).split(' '),
  }));
}

function getQueryTokens(query: string): string[] {
  return normalizeIconName(query)
    .split(' ')
    .filter(Boolean);
}

// ─── Scoring Helpers ─────────────────────────────────────────────────────────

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

function isSimilarTokenMatch(recordToken: string, queryToken: string): boolean {
  if (recordToken.includes(queryToken) || queryToken.includes(recordToken)) {
    return true;
  }

  const maxLength = Math.max(recordToken.length, queryToken.length);
  const allowedDistance = maxLength <= 4 ? 1 : 2;

  return getLevenshteinDistance(recordToken, queryToken) <= allowedDistance;
}

function countTokenMatches(record: IconSearchRecord, queryTokens: string[]): number {
  return queryTokens.filter((token) => record.tokens.some((recordToken) => isSimilarTokenMatch(recordToken, token))).length;
}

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

function rankIconMatches(fuse: Fuse<IconSearchRecord>, query: string): string[] {
  const trimmedQuery = query.trim();
  const queryTokens = getQueryTokens(trimmedQuery);
  const queryVariants = Array.from(new Set([
    trimmedQuery,
    normalizeIconName(trimmedQuery),
    compactIconName(trimmedQuery),
    ...queryTokens,
  ]));

  const rankedResults = new Map<string, RankedIconMatch>();

  for (const queryVariant of queryVariants) {
    for (const result of fuse.search(queryVariant)) {
      const nextScore = scoreIconMatch(result.item, trimmedQuery, result.score ?? 1);
      const nextMatch: RankedIconMatch = {
        score: nextScore,
        tokenMatches: countTokenMatches(result.item, queryTokens),
        startsWithQueryToken: queryTokens.some((token) => result.item.normalizedName.startsWith(token)),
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

      return matchB.tokenMatches - matchA.tokenMatches
        || Number(matchB.startsWithQueryToken) - Number(matchA.startsWithQueryToken)
        || matchA.score - matchB.score
        || matchA.nameLength - matchB.nameLength
        || nameA.localeCompare(nameB);
    })
    .map(([name]) => name);
}

// ─── Public Interface ────────────────────────────────────────────────────────

export interface FuzzyIconLookup {
  search(query: string): string[];
}

export function createFuzzyIconLookup(icons: string[]): FuzzyIconLookup {
  const records = createIconSearchRecords(icons);
  const fuse = new Fuse(records, ICON_SEARCH_OPTIONS);

  function search(query: string): string[] {
    return rankIconMatches(fuse, query);
  }

  return { search };
}
