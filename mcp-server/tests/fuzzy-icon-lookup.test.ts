import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { createFuzzyIconLookup } from '../src/utils/fuzzy-icon-lookup.js';
import type { IconCatalogOutput } from '../src/index.js';

const iconCatalog: IconCatalogOutput = JSON.parse(
  await readFile('./src/data/icon-catalog.json', 'utf8'),
);

const allIconsLookup = createFuzzyIconLookup(iconCatalog.allIcons);
const curatedIconsLookup = createFuzzyIconLookup(iconCatalog.curatedIcons);

const EXACT_SAMPLE = [
  '4K',
  'API--1',
  'JSON',
  'accessibility',
  'add',
  'add--filled',
  'alarm--add',
  'arrow--down',
  'bookmark',
  'calendar--settings',
  'caret--down',
  'close--filled',
  'download',
  'notification--new',
  'search--locate',
].filter((iconName) => iconCatalog.allIcons.includes(iconName));

const TYPO_CASES: Array<{ query: string; expected: string }> = [
  { query: 'serch', expected: 'search' },
  { query: 'notifcation', expected: 'notification' },
  { query: 'calender', expected: 'calendar' },
  { query: 'downlod', expected: 'download' },
  { query: 'bookmrk', expected: 'bookmark' },
  { query: 'alarm ad', expected: 'alarm--add' },
];

const TOKEN_CASES: Array<{ query: string; expected: string }> = [
  { query: 'search locate', expected: 'search--locate' },
  { query: 'arrow down', expected: 'arrow--down' },
  { query: 'caret down', expected: 'caret--down' },
  { query: 'calendar settings', expected: 'calendar--settings' },
  { query: 'notification new', expected: 'notification--new' },
  { query: 'close filled', expected: 'close--filled' },
  { query: 'add filled', expected: 'add--filled' },
];

const UNRELATED_CASES = [
  'foobar', 'xyz123', 'qwerty', 'banana', 'test123',
];

function topMatch(lookup: ReturnType<typeof createFuzzyIconLookup>, query: string): string | null {
  return lookup.search(query)[0] ?? null;
}

describe('fuzzy icon lookup smoke', () => {
  test('resolves representative exact icon names', () => {
    for (const iconName of EXACT_SAMPLE) {
      expect(topMatch(allIconsLookup, iconName)).toBe(iconName);
    }
  });

  test('resolves all curated icons by exact name', () => {
    for (const iconName of iconCatalog.curatedIcons) {
      expect(topMatch(curatedIconsLookup, iconName)).toBe(iconName);
    }
  });

  test('resolves typo queries', () => {
    for (const { query, expected } of TYPO_CASES) {
      expect(topMatch(allIconsLookup, query)).toBe(expected);
    }
  });

  test('resolves tokenized queries', () => {
    for (const { query, expected } of TOKEN_CASES) {
      expect(topMatch(allIconsLookup, query)).toBe(expected);
    }
  });

  test('returns nothing for unrelated queries', () => {
    for (const query of UNRELATED_CASES) {
      expect(topMatch(allIconsLookup, query)).toBeNull();
    }
  });

  test('supports curated lookup queries', () => {
    expect(topMatch(curatedIconsLookup, 'search')).toBe('search--locate');
    expect(topMatch(curatedIconsLookup, 'search locate')).toBe('search--locate');
    expect(topMatch(curatedIconsLookup, 'user')).toBe('user--profile');
    expect(topMatch(curatedIconsLookup, 'user profile')).toBe('user--profile');
  });
});