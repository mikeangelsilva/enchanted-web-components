/**
 * Enchanted Web Components — Metadata Generation Script
 *
 * Reads story files and component source files from the parent project,
 * extracts metadata (properties, events, slots, CSS parts, icons, usage examples),
 * and outputs a static JSON file for the MCP server.
 *
 * Usage: bun run scripts/generate-metadata.ts
 */

import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { existsSync } from 'node:fs';

const ROOT = join(import.meta.dir, '../../..');
const STORIES_DIR = join(ROOT, 'src/stories');
const COMPONENTS_DIR = join(ROOT, 'src/components/atomic-component');
const TYPES_DIR = join(ROOT, 'src/types');
const ICONS_CARBON_PKG_DIR = join(
  ROOT,
  'node_modules/@hcl-software/enchanted-icons-web-component/dist/carbon/es',
);
const OUTPUT_DIR = join(import.meta.dir, '../src/data');
const OUTPUT_FILE = join(OUTPUT_DIR, 'components-metadata.json');
const ICON_CATALOG_FILE = join(OUTPUT_DIR, 'icon-catalog.json');
const CHECKSUM_FILE = join(OUTPUT_DIR, '.metadata-checksum');

// ─── Types ───────────────────────────────────────────────────────────────────

interface PropertyMeta {
  name: string;
  type: string;
  default: string;
  description: string;
  category: string;
  control: string;
  options?: string[];
  reflect?: boolean;
}

interface EventMeta {
  name: string;
  detail: string;
}

interface ComponentMeta {
  name: string;
  tagName: string;
  category: string;
  description: string;
  properties: PropertyMeta[];
  events: EventMeta[];
  slots: string[];
  cssParts: string[];
  icons: string[];
  usageExamples: Record<string, string>;
}

interface MetadataOutput {
  packageName: string;
  version: string;
  generatedAt: string;
  totalComponents: number;
  components: ComponentMeta[];
}

interface IconCatalogOutput {
  generatedAt: string;
  totalIcons: number;
  curatedCount: number;
  allIcons: string[];
  curatedIcons: string[];
  componentIcons: Record<string, string[]>;
  usagePattern: {
    importPattern: string;
    renderPattern: string;
    svgIconPattern: string;
  };
}

// ─── Checksum ────────────────────────────────────────────────────────────────

async function collectSourceFiles(): Promise<string[]> {
  const files: string[] = [];

  const storyFiles = (await readdir(STORIES_DIR)).filter((f) => f.endsWith('.stories.ts'));
  files.push(...storyFiles.map((f) => join(STORIES_DIR, f)));

  const componentFiles = (await readdir(COMPONENTS_DIR)).filter(
    (f) => f.startsWith('enchanted-') && f.endsWith('.ts'),
  );
  files.push(...componentFiles.map((f) => join(COMPONENTS_DIR, f)));

  const cssEnumsPath = join(TYPES_DIR, 'cssClassEnums.ts');
  if (existsSync(cssEnumsPath)) files.push(cssEnumsPath);

  const svgIconTypePath = join(TYPES_DIR, 'enchanted-svg-icon.ts');
  if (existsSync(svgIconTypePath)) files.push(svgIconTypePath);

  return files.sort();
}

async function computeChecksum(files: string[]): Promise<string> {
  const hash = createHash('sha256');
  for (const file of files) {
    const content = await readFile(file, 'utf-8');
    hash.update(file);
    hash.update(content);
  }
  return hash.digest('hex');
}

async function isMetadataFresh(checksum: string): Promise<boolean> {
  if (!existsSync(CHECKSUM_FILE) || !existsSync(OUTPUT_FILE)) return false;
  try {
    const stored = (await readFile(CHECKSUM_FILE, 'utf-8')).trim();
    return stored === checksum;
  } catch {
    return false;
  }
}

// ─── Story Parsing ───────────────────────────────────────────────────────────

/**
 * Extract top-level property blocks from an argTypes object body.
 * Uses brace-counting to properly handle nested objects (control, table, etc.).
 */
function extractTopLevelProperties(body: string): Map<string, string> {
  const result = new Map<string, string>();
  let i = 0;

  while (i < body.length) {
    // Skip whitespace and commas
    while (i < body.length && /[\s,]/.test(body[i])) i++;
    if (i >= body.length) break;

    // Match property name
    const nameMatch = body.slice(i).match(/^(\w+)\s*:\s*\{/);
    if (!nameMatch) {
      i++;
      continue;
    }

    const propName = nameMatch[1];
    i += nameMatch[0].length;

    // Count braces to find matching close
    let depth = 1;
    const start = i;
    while (i < body.length && depth > 0) {
      if (body[i] === '{') depth++;
      else if (body[i] === '}') depth--;
      if (depth > 0) i++;
    }

    const propBlock = body.slice(start, i);
    result.set(propName, propBlock);
    i++; // skip closing }
  }

  return result;
}

function extractStoryMeta(content: string, _fileName: string) {
  // Extract title from meta
  const titleMatch = content.match(/title:\s*['"]([^'"]+)['"]/);
  const title = titleMatch?.[1] ?? '';
  const category = title.split('/')[0]?.trim() ?? '';

  // Extract component description
  const descMatch = content.match(/description:\s*\{\s*\n?\s*component:\s*['"`]([^'"`]+)['"`]/);
  const description = descMatch?.[1] ?? '';

  // Extract argTypes
  const properties: PropertyMeta[] = [];
  // Match each argType block — find the argTypes object
  const argTypesMatch = content.match(
    /argTypes:\s*\{([\s\S]*?)\n\s*\},?\s*\n\s*(?:args|parameters|render)/,
  );
  if (argTypesMatch) {
    const argTypesBlock = argTypesMatch[1];
    // Use brace-counting to extract top-level property blocks
    const topLevelProps = extractTopLevelProperties(argTypesBlock);

    for (const [propName, propBlock] of topLevelProps) {
      const controlMatch = propBlock.match(/control:\s*\{\s*type:\s*['"]([^'"]+)['"]/);
      const descriptionMatch = propBlock.match(
        /description:\s*['"`]([^'"`]*(?:['"`][^'"`]*)*?)['"`]\s*,/,
      );
      const categoryMatch = propBlock.match(/category:\s*['"]([^'"]+)['"]/);
      const typeMatch = propBlock.match(/type:\s*\{\s*summary:\s*['"]([^'"]+)['"]/);
      const defaultMatch = propBlock.match(/defaultValue:\s*\{\s*summary:\s*['"]([^'"]*)['"]/);
      const optionsMatch = propBlock.match(/options:\s*\[([^\]]+)\]/);

      const prop: PropertyMeta = {
        name: propName,
        type: typeMatch?.[1] ?? controlMatch?.[1] ?? 'unknown',
        default: defaultMatch?.[1] ?? '',
        description: descriptionMatch?.[1] ?? '',
        category: categoryMatch?.[1] ?? '',
        control: controlMatch?.[1] ?? 'text',
      };

      if (optionsMatch) {
        prop.options = optionsMatch[1]
          .split(',')
          .map((o) => o.trim().replace(/['"]/g, ''))
          .filter(Boolean);
      }

      properties.push(prop);
    }
  }

  // Extract args defaults
  const argsMatch = content.match(/\n\s*args:\s*\{([\s\S]*?)\n\s*\}/);
  if (argsMatch) {
    const argsBlock = argsMatch[1];
    const argDefaults = /(\w+):\s*([^,\n]+)/g;
    let argMatch;
    while ((argMatch = argDefaults.exec(argsBlock)) !== null) {
      const prop = properties.find((p) => p.name === argMatch[1]);
      if (prop && !prop.default) {
        // Resolve generateIconTagName BEFORE stripping quotes so the pattern still matches.
        // Template form: html`<${generateIconTagName('icon-x')}></...>` → html`<icon-x></icon-x>`
        let rawDefault = argMatch[2].trim();
        rawDefault = rawDefault.replace(/\$\{generateIconTagName\(['"]([^'"]+)['"]\)\}/g, '$1');
        // Unwrap bare template literals: html`<icon-x></icon-x>` → <icon-x></icon-x>
        rawDefault = rawDefault.replace(/^html`([\s\S]*)`$/, '$1');
        prop.default = rawDefault.replace(/['"]/g, '');
      }
    }
  }

  // Extract usage examples from render templates
  const usageExamples: Record<string, string> = {};

  // Default story render
  const defaultRenderMatch = content.match(
    /render:\s*\(args\)\s*=>\s*\{?\s*\n?\s*return\s+html`([\s\S]*?)`;?\s*\n?\s*\}?/,
  );
  if (defaultRenderMatch) {
    usageExamples.basic = cleanTemplate(defaultRenderMatch[1]);
  }

  // AllStates story render
  // Use [^`]* between => and return to allow variable declarations before the return statement
  const allStatesMatch = content.match(
    /AllStates[\s\S]*?render:\s*\(\)\s*=>[^`]*return\s+html`([\s\S]*?)`;/,
  );
  if (allStatesMatch) {
    usageExamples.allStates = cleanTemplate(allStatesMatch[1]);
  }

  return { title, category, description, properties, usageExamples };
}

function cleanTemplate(template: string): string {
  let result = template;
  // Replace Lit tag expressions with actual tag names
  result = result.replace(/\$\{ENCHANTED_(\w+)_TAG\}/g, (_m, name) => {
    return 'enchanted-' + name.toLowerCase().replace(/_/g, '-');
  });
  // Replace generateIconTagName calls (handles both quoted and unquoted icon name forms)
  result = result.replace(/\$\{generateIconTagName\(['"]([^'"]+)['"]\)\}/g, '$1');
  result = result.replace(/\$\{generateIconTagName\(([^)'"]+)\)\}/g, '$1');
  // Replace Lit bindings with HTML attributes for readability
  result = result.replace(/\.\s*(\w+)=\$\{args\.(\w+)\}/g, '$1="..."');
  result = result.replace(/\?\s*(\w+)=\$\{args\.(\w+)\}/g, '$1');
  result = result.replace(/\?\s*(\w+)=\$\{(true|false)\}/g, (_m, attr, val) =>
    val === 'true' ? attr : '',
  );
  result = result.replace(/\.\s*(\w+)=\$\{([^}]+)\}/g, '$1="..."');
  result = result.replace(/@(\w+)=\$\{[^}]+\}/g, '');
  return result.trim();
}

// ─── Component Source Parsing ────────────────────────────────────────────────

function extractComponentMeta(content: string, _fileName: string) {
  // Extract tag name from customElements.define or @customElement
  const defineMatch = content.match(/customElements\.define\(\s*(\w+)/);
  const tagConstant = defineMatch?.[1] ?? '';

  // Extract class name
  const classMatch = content.match(/export\s+class\s+(\w+)\s+extends/);
  const className = classMatch?.[1] ?? '';

  // Extract @property() declarations
  const properties: Array<{ name: string; type: string; default: string; reflect: boolean }> = [];
  const propRegex = /@property\(\s*\{([^}]*)\}\s*\)\s*\n?\s*(\w+)(?:\s*[:=]\s*([^;\n]+))?/g;
  let match;
  while ((match = propRegex.exec(content)) !== null) {
    const opts = match[1];
    const name = match[2];
    const defaultVal = match[3]?.trim() ?? '';

    const typeMatch = opts.match(/type:\s*(\w+)/);
    const reflectMatch = opts.match(/reflect:\s*(true|false)/);

    properties.push({
      name,
      type: typeMatch?.[1] ?? 'String',
      default: defaultVal,
      reflect: reflectMatch?.[1] === 'true',
    });
  }

  // Also match single-line @property declarations
  const singleLinePropRegex = /@property\(\s*\{([^}]*)\}\s*\)\s+(\w+)(?:\s*[:=]\s*([^;\n]+))?/g;
  while ((match = singleLinePropRegex.exec(content)) !== null) {
    const name = match[2];
    if (properties.some((p) => p.name === name)) continue; // already found
    const opts = match[1];
    const defaultVal = match[3]?.trim() ?? '';
    const typeMatch = opts.match(/type:\s*(\w+)/);
    const reflectMatch = opts.match(/reflect:\s*(true|false)/);
    properties.push({
      name,
      type: typeMatch?.[1] ?? 'String',
      default: defaultVal,
      reflect: reflectMatch?.[1] === 'true',
    });
  }

  // No-options @property()
  const noOptsPropRegex = /@property\(\)\s*\n?\s*(\w+)(?:\s*[:=]\s*([^;\n]+))?/g;
  while ((match = noOptsPropRegex.exec(content)) !== null) {
    const name = match[1];
    if (properties.some((p) => p.name === name)) continue;
    properties.push({
      name,
      type: 'String',
      default: match[2]?.trim() ?? '',
      reflect: false,
    });
  }

  // Extract events (CustomEvent dispatches)
  const events: EventMeta[] = [];
  const eventRegex =
    /new\s+CustomEvent\s*\(\s*['"]([^'"]+)['"]\s*(?:,\s*\{([^}]*(?:\{[^}]*\}[^}]*)*)\})?\s*\)/g;
  while ((match = eventRegex.exec(content)) !== null) {
    const name = match[1];
    if (events.some((e) => e.name === name)) continue;
    const detailMatch = match[2]?.match(/detail:\s*\{([^}]+)\}/);
    events.push({
      name,
      detail: detailMatch?.[1]?.trim() ?? '',
    });
  }

  // Also check for plain Event dispatches
  const plainEventRegex = /new\s+Event\s*\(\s*['"]([^'"]+)['"]/g;
  while ((match = plainEventRegex.exec(content)) !== null) {
    const name = match[1];
    if (events.some((e) => e.name === name)) continue;
    events.push({ name, detail: '' });
  }

  // Extract slots by searching for slot elements
  const slots: string[] = [];
  const slotNamedRegex = new RegExp(['slot', '\\s+name\\s*=\\s*["\']([^"\']+)["\']'].join(''), 'g');
  while ((match = slotNamedRegex.exec(content)) !== null) {
    const slotName = match[1];
    if (!slots.includes(slotName)) slots.push(slotName);
  }
  // Check for default (unnamed) slot
  const slotTag = ['<', 'slot', '\\s*>'].join('');
  if (new RegExp(slotTag).test(content)) {
    if (!slots.includes('(default)')) slots.push('(default)');
  }

  // Extract CSS parts used in render
  const cssParts: string[] = [];
  const partRegex = /part\s*=\s*\$\{(?:this\.partAttributeDecider\()?(\w+\.\w+)/g;
  while ((match = partRegex.exec(content)) !== null) {
    const partRef = match[1];
    if (!cssParts.includes(partRef)) cssParts.push(partRef);
  }

  // Extract icon imports
  const icons: string[] = [];
  const iconImportRegex =
    /from\s+['"]@hcl-software\/enchanted-icons-web-component\/dist\/(?:carbon|apps)\/es\/([^'"]+)['"]/g;
  while ((match = iconImportRegex.exec(content)) !== null) {
    const iconName = match[1];
    if (!icons.includes(iconName)) icons.push(iconName);
  }
  // Also check side-effect imports
  const iconSideEffectRegex =
    /import\s+['"]@hcl-software\/enchanted-icons-web-component\/dist\/(?:carbon|apps)\/es\/([^'"]+)['"]/g;
  while ((match = iconSideEffectRegex.exec(content)) !== null) {
    const iconName = match[1];
    if (!icons.includes(iconName)) icons.push(iconName);
  }

  return { className, tagConstant, properties, events, slots, cssParts, icons };
}

// ─── Icon Catalog ────────────────────────────────────────────────────────────

async function extractIconCatalog(components: ComponentMeta[]): Promise<IconCatalogOutput> {
  // 1. Scan all icons from the package
  let allIcons: string[] = [];
  if (existsSync(ICONS_CARBON_PKG_DIR)) {
    const entries = await readdir(ICONS_CARBON_PKG_DIR, { withFileTypes: true });
    allIcons = entries
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
  }

  // 2. Extract curated icons from ICON_ITEM_TYPE enum
  const curatedIcons: string[] = [];
  const svgIconTypePath = join(TYPES_DIR, 'enchanted-svg-icon.ts');
  if (existsSync(svgIconTypePath)) {
    const content = await readFile(svgIconTypePath, 'utf-8');
    const enumMatch = content.match(/export\s+enum\s+ICON_ITEM_TYPE\s*\{([\s\S]*?)\}/);
    if (enumMatch) {
      const entryRegex = /\w+\s*=\s*['"]([^'"]+)['"]/g;
      let match;
      while ((match = entryRegex.exec(enumMatch[1])) !== null) {
        curatedIcons.push(match[1]);
      }
    }
  }

  // 3. Build per-component icon mappings
  const componentIcons: Record<string, string[]> = {};
  for (const c of components) {
    if (c.icons.length > 0) {
      componentIcons[c.name] = c.icons;
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    totalIcons: allIcons.length,
    curatedCount: curatedIcons.length,
    allIcons,
    curatedIcons,
    componentIcons,
    usagePattern: {
      importPattern:
        "import '@hcl-software/enchanted-icons-web-component/dist/carbon/es/<icon-name>';",
      renderPattern: '<icon-<icon-name>></icon-<icon-name>>',
      svgIconPattern:
        '<enchanted-svg-icon .icon=${html`<icon-<icon-name>></icon-<icon-name>>`}></enchanted-svg-icon>',
    },
  };
}

// ─── Tag Name Resolution ─────────────────────────────────────────────────────

async function buildTagNameMap(): Promise<Map<string, string>> {
  const tagsPath = join(ROOT, 'src/components/tags.ts');
  const map = new Map<string, string>();
  if (!existsSync(tagsPath)) return map;

  const content = await readFile(tagsPath, 'utf-8');
  // Match: export const ENCHANTED_BUTTON_TAG_NAME = 'enchanted-button';
  const tagRegex = /export\s+const\s+(\w+_TAG_NAME)\s*=\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = tagRegex.exec(content)) !== null) {
    map.set(match[1], match[2]);
  }
  return map;
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  console.log('Enchanted MCP — Metadata Generation');
  console.log('====================================');

  // 1. Collect source files and compute checksum
  const sourceFiles = await collectSourceFiles();
  const checksum = await computeChecksum(sourceFiles);

  if (await isMetadataFresh(checksum)) {
    console.log('✓ Metadata is up to date (checksum match). Skipping regeneration.');
    return;
  }

  console.log(`Processing ${sourceFiles.length} source files...`);

  // 2. Read package.json for version
  const pkgJson = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf-8'));
  const packageName = pkgJson.name;
  const version = pkgJson.version;

  // 3. Build tag name map
  const tagNameMap = await buildTagNameMap();

  // 4. Process story files
  const storyFiles = (await readdir(STORIES_DIR)).filter((f) => f.endsWith('.stories.ts')).sort();

  const storyData = new Map<string, ReturnType<typeof extractStoryMeta>>();
  for (const file of storyFiles) {
    const content = await readFile(join(STORIES_DIR, file), 'utf-8');
    const meta = extractStoryMeta(content, file);
    // Derive component name from file name: enchanted-button.stories.ts → enchanted-button
    const componentName = file.replace('.stories.ts', '');
    storyData.set(componentName, meta);
  }

  // 5. Process component files
  const componentFiles = (await readdir(COMPONENTS_DIR))
    .filter((f) => f.startsWith('enchanted-') && f.endsWith('.ts') && !f.includes('base-element'))
    .sort();

  const components: ComponentMeta[] = [];

  for (const file of componentFiles) {
    const content = await readFile(join(COMPONENTS_DIR, file), 'utf-8');
    const componentName = file.replace('.ts', '');
    const source = extractComponentMeta(content, file);
    const story = storyData.get(componentName);

    // Resolve tag name
    let tagName = componentName;
    if (source.tagConstant) {
      const resolved = tagNameMap.get(source.tagConstant);
      if (resolved) tagName = resolved;
    }

    // Merge story argTypes with source properties
    const properties: PropertyMeta[] = [];
    if (story?.properties.length) {
      // Story properties are the primary source (they have descriptions)
      for (const storyProp of story.properties) {
        const sourceProp = source.properties.find((p) => p.name === storyProp.name);
        properties.push({
          ...storyProp,
          type: storyProp.type || sourceProp?.type || 'unknown',
          default: storyProp.default || sourceProp?.default || '',
          reflect: sourceProp?.reflect,
        });
      }
      // Add any source properties not in story
      for (const srcProp of source.properties) {
        if (!properties.some((p) => p.name === srcProp.name)) {
          properties.push({
            name: srcProp.name,
            type: srcProp.type,
            default: srcProp.default,
            description: '',
            category: 'Source',
            control: 'text',
            reflect: srcProp.reflect,
          });
        }
      }
    } else {
      // No story data — use source properties only
      for (const srcProp of source.properties) {
        properties.push({
          name: srcProp.name,
          type: srcProp.type,
          default: srcProp.default,
          description: '',
          category: 'Source',
          control: 'text',
          reflect: srcProp.reflect,
        });
      }
    }

    components.push({
      name: componentName,
      tagName,
      category: story?.category ?? '',
      description: story?.description ?? '',
      properties,
      events: source.events,
      slots: source.slots,
      cssParts: source.cssParts,
      icons: source.icons,
      usageExamples: story?.usageExamples ?? {},
    });
  }

  // 6. Extract icon catalog (separate file)
  const iconCatalog = await extractIconCatalog(components);

  // 7. Build output
  const output: MetadataOutput = {
    packageName,
    version,
    generatedAt: new Date().toISOString(),
    totalComponents: components.length,
    components,
  };

  // 8. Write output
  await mkdir(OUTPUT_DIR, { recursive: true });
  await writeFile(OUTPUT_FILE, JSON.stringify(output, null, 2), 'utf-8');
  await writeFile(ICON_CATALOG_FILE, JSON.stringify(iconCatalog, null, 2), 'utf-8');
  await writeFile(CHECKSUM_FILE, checksum, 'utf-8');

  console.log(`✓ Generated metadata for ${components.length} components`);
  console.log(`  → ${OUTPUT_FILE}`);
  console.log(
    `✓ Generated icon catalog with ${iconCatalog.totalIcons} icons (${iconCatalog.curatedCount} curated)`,
  );
  console.log(`  → ${ICON_CATALOG_FILE}`);
  console.log(`  → Checksum: ${checksum.slice(0, 12)}...`);
}

main().catch((err) => {
  console.error('Error generating metadata:', err);
  process.exit(1);
});
