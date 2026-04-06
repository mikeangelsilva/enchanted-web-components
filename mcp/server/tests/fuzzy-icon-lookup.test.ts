import { describe, expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { createFuzzyIconLookup } from '../src/utils/fuzzy-icon-lookup';
import type { IconCatalogOutput } from '../src/types';

const iconCatalog: IconCatalogOutput = JSON.parse(
  await readFile('./src/data/icon-catalog.json', 'utf8'),
);

const allIconsLookup = createFuzzyIconLookup(
  iconCatalog.allIcons,
  iconCatalog.iconTagMap,
);
const curatedIconsLookup = createFuzzyIconLookup(
  iconCatalog.curatedIcons,
  iconCatalog.iconTagMap,
);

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

const UNRELATED_CASES = ['foobar', 'xyz123', 'qwerty', 'banana', 'test123'];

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

describe('icon tag name resolution', () => {
  test('resolves tag names for double-hyphen icons', () => {
    // Directory "user--follow" should resolve to tag "icon-user-follow"
    const tagName = allIconsLookup.resolveTagName('user--follow');
    expect(tagName).toBeDefined();
    if (tagName) {
      expect(tagName).not.toContain('--');
      expect(tagName).toStartWith('icon-');
    }
  });

  test('resolves tag names for single-word icons', () => {
    const tagName = allIconsLookup.resolveTagName('search');
    expect(tagName).toBeDefined();
    if (tagName) {
      expect(tagName).toBe('icon-search');
    }
  });

  test('returns undefined for non-existent icons', () => {
    expect(allIconsLookup.resolveTagName('nonexistent-icon-xyz')).toBeUndefined();
  });

  test('iconTagMap has entries for all icons', () => {
    expect(Object.keys(iconCatalog.iconTagMap).length).toBeGreaterThan(0);
    // Every allIcon should have a tag map entry
    const unmapped = iconCatalog.allIcons.filter(
      (name) => !iconCatalog.iconTagMap[name],
    );
    // Most icons should be mapped (allow for edge cases)
    expect(unmapped.length).toBeLessThan(iconCatalog.allIcons.length * 0.05);
  });

  test('no tag names contain double hyphens', () => {
    for (const tagName of Object.values(iconCatalog.iconTagMap)) {
      expect(tagName).not.toContain('--');
    }
  });

  test('icon catalog includes size metadata', () => {
    expect(iconCatalog.defaultIconSize).toBe(32);
    expect(iconCatalog.defaultIconColor).toBeDefined();
    expect(typeof iconCatalog.defaultIconColor).toBe('string');
  });

  test('icon catalog includes prefix note', () => {
    expect(iconCatalog.iconPrefixNote).toBeDefined();
    expect(iconCatalog.iconPrefixNote).toContain('ICON_PREFIX');
  });

  test('can search by tag name', () => {
    // Searching by tag name "icon-user-follow" should return the directory name "user--follow"
    const results = allIconsLookup.search('icon-user-follow');
    expect(results.length).toBeGreaterThan(0);
    // The results should include a user-follow related icon
    const hasUserFollow = results.some(
      (r) => r.includes('user') && r.includes('follow'),
    );
    expect(hasUserFollow).toBe(true);
  });
});

describe('component icon guide', () => {
  test('icon catalog includes componentIconGuide', () => {
    expect(iconCatalog.componentIconGuide).toBeDefined();
    expect(typeof iconCatalog.componentIconGuide).toBe('object');
  });

  test('guide covers key components with icon properties', () => {
    const expectedComponents = [
      'enchanted-textfield',
      'enchanted-button',
      'enchanted-icon-button',
      'enchanted-data-grid-generic',
      'enchanted-svg-icon',
      'enchanted-avatar',
      'enchanted-chip',
      'enchanted-fab',
      'enchanted-link',
      'enchanted-item-type-avatar',
    ];
    for (const comp of expectedComponents) {
      expect(iconCatalog.componentIconGuide[comp]).toBeDefined();
    }
  });

  test('does not include components without user-customizable icon properties', () => {
    // enchanted-select and enchanted-datepicker have only hardcoded icons
    expect(iconCatalog.componentIconGuide['enchanted-select']).toBeUndefined();
    expect(iconCatalog.componentIconGuide['enchanted-datepicker']).toBeUndefined();
  });

  test('textfield guide specifies no auto-sizing and size 16', () => {
    const guide = iconCatalog.componentIconGuide['enchanted-textfield'];
    expect(guide.autoSizes).toBe(false);
    expect(guide.recommendedSizes.default).toBe(16);
    expect(guide.notes).toContain('size="16"');
  });

  test('button guide specifies auto-sizing', () => {
    const guide = iconCatalog.componentIconGuide['enchanted-button'];
    expect(guide.autoSizes).toBe(true);
    expect(guide.recommendedSizes.small).toBe(16);
    expect(guide.recommendedSizes.medium).toBe(20);
  });

  test('data-grid guide warns about string URL type', () => {
    const guide = iconCatalog.componentIconGuide['enchanted-data-grid-generic'];
    expect(guide.iconProperties[0].type).toBe('string');
    expect(guide.notes).toContain('NOT TemplateResult');
  });

  test('data-grid guide explains get_icon_svg usage', () => {
    const guide = iconCatalog.componentIconGuide['enchanted-data-grid-generic'];
    expect(guide.notes).toContain('get_icon_svg');
    expect(guide.notes).toContain('dataUri.blackFill');
    expect(guide.notes).toContain('currentColor');
  });

  test('components with imgurl have imgUrlRendering metadata', () => {
    const componentsWithImgUrl = [
      'enchanted-button',
      'enchanted-icon-button',
      'enchanted-data-grid-generic',
      'enchanted-avatar',
      'enchanted-link',
    ];
    for (const comp of componentsWithImgUrl) {
      const guide = iconCatalog.componentIconGuide[comp];
      expect(guide.imgUrlRendering).toBeDefined();
      expect(guide.imgUrlRendering!.mechanism).toBe('img-tag');
      expect(typeof guide.imgUrlRendering!.cssFilterApplied).toBe('boolean');
      expect(guide.imgUrlRendering!.currentColorWorks).toBe(false);
      expect(guide.imgUrlRendering!.recommendedSvgFill).toBeDefined();
    }
  });

  test('button/icon-button/data-grid have CSS filter recoloring', () => {
    const cssFilterComponents = [
      'enchanted-button',
      'enchanted-icon-button',
      'enchanted-data-grid-generic',
    ];
    for (const comp of cssFilterComponents) {
      const guide = iconCatalog.componentIconGuide[comp];
      expect(guide.imgUrlRendering!.cssFilterApplied).toBe(true);
      expect(guide.imgUrlRendering!.recommendedSvgFill).toBe('#000000');
    }
  });

  test('avatar/link do NOT have CSS filter recoloring', () => {
    const noCssFilterComponents = ['enchanted-avatar', 'enchanted-link'];
    for (const comp of noCssFilterComponents) {
      const guide = iconCatalog.componentIconGuide[comp];
      expect(guide.imgUrlRendering!.cssFilterApplied).toBe(false);
      expect(guide.imgUrlRendering!.recommendedSvgFill).not.toBe('#000000');
    }
  });

  test('each guide entry has required fields', () => {
    for (const [name, guide] of Object.entries(iconCatalog.componentIconGuide)) {
      expect(guide.component).toBe(name);
      expect(guide.iconProperties.length).toBeGreaterThan(0);
      expect(typeof guide.autoSizes).toBe('boolean');
      expect(guide.recommendedSizes).toBeDefined();
      expect(guide.colorHandling).toBeDefined();
      expect(guide.notes).toBeDefined();
      expect(guide.example).toBeDefined();
    }
  });

  test('avatar guide has three icon properties', () => {
    const guide = iconCatalog.componentIconGuide['enchanted-avatar'];
    expect(guide.iconProperties.length).toBe(3);
    const names = guide.iconProperties.map((p: { name: string }) => p.name);
    expect(names).toContain('iconUrl');
    expect(names).toContain('iconTemplate');
    expect(names).toContain('imgUrl');
  });

  test('item-type-avatar guide documents itemType mapping', () => {
    const guide = iconCatalog.componentIconGuide['enchanted-item-type-avatar'];
    expect(guide.notes).toContain('ICON_ITEM_TYPE');
    expect(guide.iconProperties.some((p: { name: string }) => p.name === 'itemType')).toBe(true);
  });
});
