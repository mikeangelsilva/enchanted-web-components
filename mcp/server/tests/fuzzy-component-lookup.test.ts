import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { createFuzzyComponentLookup } from '../src/utils/fuzzy-component-lookup';
import type { MetadataOutput } from '../src/types';

const metadata: MetadataOutput = JSON.parse(
  await readFile('./src/data/components-metadata.json', 'utf8'),
);
const { components } = metadata;
const lookup = createFuzzyComponentLookup(components);

const TYPO_CASES: Array<{ query: string; expected: string }> = [
  { query: 'buton', expected: 'enchanted-button' },
  { query: 'datepiker', expected: 'enchanted-datepicker' },
  { query: 'enchated-button', expected: 'enchanted-button' },
  { query: 'toltip', expected: 'enchanted-tooltip' },
  { query: 'accordian', expected: 'enchanted-accordion' },
  { query: 'swithc', expected: 'enchanted-switch' },
  { query: 'snakbar', expected: 'enchanted-snackbar' },
  { query: 'enchanted-avater', expected: 'enchanted-avatar' },
  { query: 'enchanted-dilog', expected: 'enchanted-dialog' },
  { query: 'enchanted-chhip', expected: 'enchanted-chip' },
];

const PARTIAL_CASES: Array<{ query: string; expected: string }> = [
  { query: 'grid', expected: 'enchanted-data-grid' },
  { query: 'badge', expected: 'enchanted-badge' },
  { query: 'panel', expected: 'enchanted-panel' },
  { query: 'alert', expected: 'enchanted-alert' },
  { query: 'dialog', expected: 'enchanted-dialog' },
  { query: 'chip', expected: 'enchanted-chip' },
  { query: 'menu', expected: 'enchanted-menu' },
  { query: 'list', expected: 'enchanted-list' },
  { query: 'avatar', expected: 'enchanted-avatar' },
  { query: 'switch', expected: 'enchanted-switch' },
  { query: 'select', expected: 'enchanted-select' },
  { query: 'breadcrumbs', expected: 'enchanted-breadcrumbs' },
  { query: 'popover', expected: 'enchanted-popover' },
  { query: 'preview', expected: 'enchanted-preview' },
  { query: 'button', expected: 'enchanted-button' },
  { query: 'tooltip', expected: 'enchanted-tooltip' },
  { query: 'accordion', expected: 'enchanted-accordion' },
  { query: 'datepicker', expected: 'enchanted-datepicker' },
  { query: 'snackbar', expected: 'enchanted-snackbar' },
  { query: 'header', expected: 'enchanted-header' },
];

const UNRELATED_CASES = [
  'test',
  'abc',
  'hello',
  'react',
  'angular',
  'foo',
  'xyz123',
  'nonexistent',
  'banana',
  'login',
  'sidebar',
  'test123',
];

describe('fuzzy component lookup smoke', () => {
  test('resolves all components by short name', () => {
    for (const component of components) {
      expect(lookup.find(component.name.replace('enchanted-', ''))?.name).toBe(component.name);
    }
  });

  test('resolves all components by full name', () => {
    for (const component of components) {
      expect(lookup.find(component.name)?.name).toBe(component.name);
    }
  });

  test('resolves typo queries', () => {
    for (const { query, expected } of TYPO_CASES) {
      expect(lookup.find(query)?.name).toBe(expected);
    }
  });

  test('resolves partial and token queries', () => {
    for (const { query, expected } of PARTIAL_CASES) {
      expect(lookup.find(query)?.name).toBe(expected);
    }
  });

  test('returns nothing for unrelated queries', () => {
    for (const query of UNRELATED_CASES) {
      expect(lookup.find(query)).toBeUndefined();
    }
  });

  test('supports broad search queries', () => {
    const searchCases = [
      { query: 'button', minResults: 1 },
      { query: 'input', minResults: 1 },
      { query: 'data display', minResults: 1 },
    ];

    for (const { query, minResults } of searchCases) {
      expect(lookup.search(query).length).toBeGreaterThanOrEqual(minResults);
    }
  });

  test('search ranks exact short-name match first', () => {
    // "button" should return enchanted-button before enchanted-toggle-button or enchanted-icon-button
    const results = lookup.search('button');
    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0].name).toBe('enchanted-button');
  });

  test('search ranks exact match over partial match', () => {
    // "chip" should return enchanted-chip before enchanted-multiple-select-chip
    const results = lookup.search('chip');
    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0].name).toBe('enchanted-chip');
  });

  test('search ranks "menu" correctly', () => {
    const results = lookup.search('menu');
    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0].name).toBe('enchanted-menu');
  });

  test('search ranks "list" correctly', () => {
    const results = lookup.search('list');
    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0].name).toBe('enchanted-list');
  });

  test('search ranks "accordion" correctly', () => {
    const results = lookup.search('accordion');
    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0].name).toBe('enchanted-accordion');
  });

  test('search ranks prefix matches over fuzzy matches', () => {
    // "data-grid" should match enchanted-data-grid before enchanted-data-grid-generic
    const results = lookup.search('data-grid');
    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0].name).toBe('enchanted-data-grid');
  });
});
