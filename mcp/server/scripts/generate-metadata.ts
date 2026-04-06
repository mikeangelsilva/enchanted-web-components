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
const TYPE_INDEX_FILE = join(OUTPUT_DIR, 'type-index.json');
const CHECKSUM_FILE = join(OUTPUT_DIR, '.metadata-checksum');

// ─── Types ───────────────────────────────────────────────────────────────────

interface InterfaceProp {
  name: string;
  type: string;
  required: boolean;
  description?: string;
}

interface EnumDef {
  kind: 'enum';
  name: string;
  importPath: string;
  members: Record<string, string>;
  compact?: string;
}

interface InterfaceDef {
  kind: 'interface';
  name: string;
  importPath: string;
  properties: InterfaceProp[];
  baseType?: string;
  omittedFields?: string[];
}

interface ConstantDef {
  kind: 'constant';
  name: string;
  importPath: string;
  value: unknown;
  valueType: string;
}

type RelatedTypeDef = EnumDef | InterfaceDef | ConstantDef;

interface EnumSourceRef {
  enumName: string;
  importPath: string;
  members: Record<string, string>;
}

interface PropertyMeta {
  name: string;
  type: string;
  default: string;
  description: string;
  category: string;
  control: string;
  options?: string[];
  reflect?: boolean;
  enumSource?: EnumSourceRef;
}

interface EventDetailProperty {
  name: string;
  type: string;
  enumSource?: EnumSourceRef;
}

interface EventMeta {
  name: string;
  detail: EventDetailProperty[];
  detailRaw?: string;
  bubbles?: boolean;
  composed?: boolean;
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
  relatedTypes: RelatedTypeDef[];
  composedComponents: string[];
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
  iconTagMap: Record<string, string>;
  defaultIconSize: number;
  defaultIconColor: string;
  iconPrefixNote: string;
  usagePattern: {
    importPattern: string;
    renderPattern: string;
    svgIconPattern: string;
  };
  componentIconGuide: Record<string, ComponentIconContext>;
}

interface ComponentIconProperty {
  name: string;
  type: 'TemplateResult' | 'string';
  description: string;
}

interface ImgUrlRendering {
  mechanism: 'img-tag' | 'css-mask' | 'css-background';
  cssFilterApplied: boolean;
  cssFilterDescription?: string;
  currentColorWorks: boolean;
  recommendedSvgFill: string;
}

interface ComponentIconContext {
  component: string;
  iconProperties: ComponentIconProperty[];
  autoSizes: boolean;
  recommendedSizes: Record<string, number>;
  colorHandling: string;
  notes: string;
  example: string;
  imgUrlRendering?: ImgUrlRendering;
}

interface TypeIndexEntry {
  definition: RelatedTypeDef;
  referencedBy: string[];
}

interface TypeIndexOutput {
  generatedAt: string;
  totalSymbols: number;
  symbols: Record<string, TypeIndexEntry>;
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

  // Include files from subdirectories of COMPONENTS_DIR (e.g. contexts/)
  const componentEntries = await readdir(COMPONENTS_DIR, { withFileTypes: true });
  for (const entry of componentEntries) {
    if (entry.isDirectory()) {
      const subDirPath = join(COMPONENTS_DIR, entry.name);
      const subFiles = (await readdir(subDirPath)).filter((f) => f.endsWith('.ts'));
      files.push(...subFiles.map((f) => join(subDirPath, f)));
    }
  }

  // Include ALL type files (not just cssClassEnums and enchanted-svg-icon)
  if (existsSync(TYPES_DIR)) {
    const typeFiles = (await readdir(TYPES_DIR)).filter((f) => f.endsWith('.ts'));
    files.push(...typeFiles.map((f) => join(TYPES_DIR, f)));
  }

  // Include component-level utility files
  const COMPONENTS_BASE = join(ROOT, 'src/components');
  for (const util of ['constants.ts', 'localization.ts', 'exportParts.ts', 'tags.ts']) {
    const p = join(COMPONENTS_BASE, util);
    if (existsSync(p)) files.push(p);
  }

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

// ─── Type File Parsers ───────────────────────────────────────────────────────

const PACKAGE_TYPES_IMPORT = '@hcl-software/enchanted-web-components/types';
const PACKAGE_COMPONENTS_IMPORT =
  '@hcl-software/enchanted-web-components/components/atomic-component';

/**
 * Parse all enum definitions from a TypeScript source file.
 * Handles `export enum Foo { A = 'a', B = 'b' }`.
 * Uses brace-counting to handle values containing `{` and `}` (e.g. template strings).
 */
function parseEnums(content: string): Array<{ name: string; members: Record<string, string> }> {
  const results: Array<{ name: string; members: Record<string, string> }> = [];
  const enumStartRegex = /export\s+enum\s+(\w+)\s*\{/g;
  let match;
  while ((match = enumStartRegex.exec(content)) !== null) {
    const name = match[1];
    // Brace-count to find the matching close brace
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    let inString: string | null = null;
    while (i < content.length && depth > 0) {
      const ch = content[i];
      if (inString) {
        if (ch === inString) inString = null;
      } else {
        if (ch === "'" || ch === '"' || ch === '`') inString = ch;
        else if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
      if (depth > 0) i++;
    }
    const body = content.slice(start, i);
    const members: Record<string, string> = {};
    const memberRegex = /(\w+)\s*=\s*['"]([^'"]*)['"]/g;
    let m;
    while ((m = memberRegex.exec(body)) !== null) {
      members[m[1]] = m[2];
    }
    if (Object.keys(members).length > 0) {
      results.push({ name, members });
    }
  }
  return results;
}

/**
 * Parse interface and type alias definitions from a TypeScript source file.
 * Handles:
 * - `export type X = { prop: Type; prop?: Type; }`
 * - `export interface X { ... }`
 * - `export type X = Omit<Y, 'z'>`
 * - `export type X = (arg: T) => R` (function types)
 */
function parseInterfaces(content: string): Array<{
  name: string;
  properties: InterfaceProp[];
  baseType?: string;
  omittedFields?: string[];
}> {
  const results: Array<{
    name: string;
    properties: InterfaceProp[];
    baseType?: string;
    omittedFields?: string[];
  }> = [];

  // Match Omit<Base, 'field'> types
  const omitRegex = /export\s+type\s+(\w+)\s*=\s*Omit<(\w+),\s*['"]([^'"]+)['"]\s*>/g;
  let match;
  while ((match = omitRegex.exec(content)) !== null) {
    results.push({
      name: match[1],
      properties: [],
      baseType: match[2],
      omittedFields: [match[3]],
    });
  }
  const omitNames = new Set(results.map((r) => r.name));

  // Match function type aliases: export type X = (args) => R
  const fnTypeRegex = /export\s+type\s+(\w+)\s*=\s*\(([^)]*)\)\s*=>\s*([^;\n]+)/g;
  while ((match = fnTypeRegex.exec(content)) !== null) {
    const name = match[1];
    if (omitNames.has(name)) continue;
    results.push({
      name,
      properties: [
        { name: '(signature)', type: `(${match[2].trim()}) => ${match[3].trim()}`, required: true },
      ],
    });
  }
  const fnNames = new Set(
    results.filter((r) => r.properties.some((p) => p.name === '(signature)')).map((r) => r.name),
  );

  // Match type = { ... } or interface { ... } with brace-counting
  const typeOrIfaceRegex = /export\s+(?:type|interface)\s+(\w+)\s*(?:=\s*)?\{/g;
  while ((match = typeOrIfaceRegex.exec(content)) !== null) {
    const name = match[1];
    if (omitNames.has(name) || fnNames.has(name)) continue;

    // Brace-count to find matching close
    let depth = 1;
    let i = match.index + match[0].length;
    const start = i;
    while (i < content.length && depth > 0) {
      if (content[i] === '{') depth++;
      else if (content[i] === '}') depth--;
      if (depth > 0) i++;
    }
    const body = content.slice(start, i);

    // Parse property lines: name?: Type; or name: Type;
    const properties: InterfaceProp[] = [];
    const propLineRegex = /^\s*(\w+)(\??):\s*(.+?);?\s*$/gm;
    let pm;
    while ((pm = propLineRegex.exec(body)) !== null) {
      const propType = pm[3]
        .replace(/\/\/.*$/, '')
        .replace(/\/\*.*?\*\//g, '')
        .trim();
      // Skip lines that look like nested type definitions or method bodies
      if (propType.includes('=>') && propType.includes('(')) {
        properties.push({
          name: pm[1],
          type: propType,
          required: pm[2] !== '?',
        });
      } else {
        properties.push({
          name: pm[1],
          type: propType,
          required: pm[2] !== '?',
        });
      }
    }

    if (properties.length > 0) {
      results.push({ name, properties });
    }
  }

  return results;
}

/**
 * Parse exported constants from a TypeScript source file.
 * Handles arrays, numbers, strings.
 */
function parseConstants(
  content: string,
): Array<{ name: string; value: unknown; valueType: string }> {
  const results: Array<{ name: string; value: unknown; valueType: string }> = [];

  // Array constants: export const X = [1, 2, 3];  or  export const X: Type[] = [...]
  const arrayRegex = /export\s+const\s+(\w+)(?:\s*:\s*[^=]+)?\s*=\s*\[([^\]]*)\]/g;
  let match;
  while ((match = arrayRegex.exec(content)) !== null) {
    const name = match[1];
    // Skip tag name constants and non-data arrays
    if (name.endsWith('_TAG_NAME') || name.endsWith('_TAG')) continue;
    const elements = match[2]
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean)
      .map((e) => {
        // Try to parse as number
        const num = Number(e);
        if (!isNaN(num)) return num;
        // Strip quotes for strings
        return e.replace(/^['"]|['"]$/g, '');
      });
    if (elements.length > 0) {
      const valueType = typeof elements[0] === 'number' ? 'number[]' : 'string[]';
      results.push({ name, value: elements, valueType });
    }
  }

  // Numeric constants: export const X = 123;
  const numRegex = /export\s+const\s+(\w+)(?:\s*:\s*number)?\s*=\s*(\d+)\s*;/g;
  while ((match = numRegex.exec(content)) !== null) {
    results.push({ name: match[1], value: Number(match[2]), valueType: 'number' });
  }

  // String constants: export const X = 'value';
  const strRegex = /export\s+const\s+(\w+)(?:\s*:\s*string)?\s*=\s*['"]([^'"]+)['"]\s*;/g;
  while ((match = strRegex.exec(content)) !== null) {
    const name = match[1];
    // Skip tag names and import paths
    if (name.endsWith('_TAG_NAME') || name.endsWith('_TAG')) continue;
    results.push({ name, value: match[2], valueType: 'string' });
  }

  return results;
}

/**
 * Build a global enum resolution map from all parsed enums.
 * Maps "EnumName.MEMBER" → "resolved_value".
 */
function buildEnumResolutionMap(
  allEnums: Map<string, { members: Record<string, string>; importPath: string }>,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const [enumName, { members }] of allEnums) {
    for (const [member, value] of Object.entries(members)) {
      map.set(`${enumName}.${member}`, value);
    }
  }
  return map;
}

/**
 * Resolve a value through the enum resolution map.
 * If the value matches "EnumName.MEMBER", return the resolved string value;
 * otherwise return the original.
 */
function resolveValue(value: string, enumMap: Map<string, string>): string {
  return enumMap.get(value) ?? value;
}

/**
 * For a list of option values, find which enum they originate from
 * and return an EnumSourceRef. Returns undefined if no enum matches.
 */
function findEnumSource(
  rawOptions: string[],
  allEnums: Map<string, { members: Record<string, string>; importPath: string }>,
): EnumSourceRef | undefined {
  for (const opt of rawOptions) {
    const dotIdx = opt.indexOf('.');
    if (dotIdx < 0) continue;
    const enumName = opt.slice(0, dotIdx);
    const enumData = allEnums.get(enumName);
    if (enumData) {
      return {
        enumName,
        importPath: enumData.importPath,
        members: enumData.members,
      };
    }
  }
  return undefined;
}

/**
 * Parse all type files and build global structures.
 */
async function parseAllTypeFiles(): Promise<{
  allEnums: Map<string, { members: Record<string, string>; importPath: string }>;
  enumResolutionMap: Map<string, string>;
  typeFileData: Map<
    string,
    { enums: EnumDef[]; interfaces: InterfaceDef[]; constants: ConstantDef[] }
  >;
}> {
  const allEnums = new Map<string, { members: Record<string, string>; importPath: string }>();
  const typeFileData = new Map<
    string,
    { enums: EnumDef[]; interfaces: InterfaceDef[]; constants: ConstantDef[] }
  >();

  if (!existsSync(TYPES_DIR)) {
    return { allEnums, enumResolutionMap: new Map(), typeFileData };
  }

  const typeFiles = (await readdir(TYPES_DIR)).filter((f) => f.endsWith('.ts'));

  for (const file of typeFiles) {
    const content = await readFile(join(TYPES_DIR, file), 'utf-8');
    const baseName = file.replace('.ts', '');
    const importPath = `${PACKAGE_TYPES_IMPORT}/${baseName}`;

    const parsedEnums = parseEnums(content);
    const parsedInterfaces = parseInterfaces(content);
    const parsedConstants = parseConstants(content);

    const enumDefs: EnumDef[] = parsedEnums.map((e) => {
      const memberCount = Object.keys(e.members).length;
      const def: EnumDef = {
        kind: 'enum',
        name: e.name,
        importPath,
        members: e.members,
      };
      if (memberCount >= 20) {
        def.compact = Object.values(e.members).join(', ');
      }
      return def;
    });

    const interfaceDefs: InterfaceDef[] = parsedInterfaces.map((iface) => ({
      kind: 'interface' as const,
      name: iface.name,
      importPath,
      properties: iface.properties,
      ...(iface.baseType ? { baseType: iface.baseType } : {}),
      ...(iface.omittedFields ? { omittedFields: iface.omittedFields } : {}),
    }));

    const constantDefs: ConstantDef[] = parsedConstants.map((c) => ({
      kind: 'constant' as const,
      name: c.name,
      importPath,
      value: c.value,
      valueType: c.valueType,
    }));

    typeFileData.set(baseName, {
      enums: enumDefs,
      interfaces: interfaceDefs,
      constants: constantDefs,
    });

    // Register enums globally
    for (const e of parsedEnums) {
      allEnums.set(e.name, { members: e.members, importPath });
    }
  }

  // Also scan subdirectories within COMPONENTS_DIR for exported types (e.g. contexts/)
  if (existsSync(COMPONENTS_DIR)) {
    const compEntries = await readdir(COMPONENTS_DIR, { withFileTypes: true });
    for (const entry of compEntries) {
      if (!entry.isDirectory()) continue;
      const subDirPath = join(COMPONENTS_DIR, entry.name);
      const subFiles = (await readdir(subDirPath)).filter((f) => f.endsWith('.ts'));
      for (const file of subFiles) {
        const content = await readFile(join(subDirPath, file), 'utf-8');
        const baseName = file.replace('.ts', '');
        const importPath = `${PACKAGE_COMPONENTS_IMPORT}/${entry.name}/${baseName}`;
        const key = `${entry.name}/${baseName}`;

        const parsedEnums = parseEnums(content);
        const parsedInterfaces = parseInterfaces(content);
        const parsedConstants = parseConstants(content);

        const enumDefs: EnumDef[] = parsedEnums.map((e) => {
          const memberCount = Object.keys(e.members).length;
          const def: EnumDef = {
            kind: 'enum',
            name: e.name,
            importPath,
            members: e.members,
          };
          if (memberCount >= 20) {
            def.compact = Object.values(e.members).join(', ');
          }
          return def;
        });

        const interfaceDefs: InterfaceDef[] = parsedInterfaces.map((iface) => ({
          kind: 'interface' as const,
          name: iface.name,
          importPath,
          properties: iface.properties,
          ...(iface.baseType ? { baseType: iface.baseType } : {}),
          ...(iface.omittedFields ? { omittedFields: iface.omittedFields } : {}),
        }));

        const constantDefs: ConstantDef[] = parsedConstants.map((c) => ({
          kind: 'constant' as const,
          name: c.name,
          importPath,
          value: c.value,
          valueType: c.valueType,
        }));

        if (enumDefs.length > 0 || interfaceDefs.length > 0 || constantDefs.length > 0) {
          typeFileData.set(key, {
            enums: enumDefs,
            interfaces: interfaceDefs,
            constants: constantDefs,
          });
          for (const e of parsedEnums) {
            allEnums.set(e.name, { members: e.members, importPath });
          }
        }
      }
    }
  }

  const enumResolutionMap = buildEnumResolutionMap(allEnums);
  return { allEnums, enumResolutionMap, typeFileData };
}

/**
 * Resolve CSS part references (e.g. "BUTTON_PARTS.BUTTON" → "button").
 */
function resolveCssParts(rawParts: string[], enumMap: Map<string, string>): string[] {
  const resolved: string[] = [];
  for (const part of rawParts) {
    const value = enumMap.get(part);
    if (value) {
      resolved.push(value);
    } else if (part.startsWith('this.')) {
      // Dynamic part — skip the reference, not resolvable statically
      continue;
    } else {
      resolved.push(part);
    }
  }
  return [...new Set(resolved)];
}

/**
 * Build relatedTypes for a component by looking up its dedicated type file
 * and mapping enum-backed properties to their source enums in cssClassEnums.
 */
function buildRelatedTypes(
  componentName: string,
  properties: PropertyMeta[],
  typeFileData: Map<
    string,
    { enums: EnumDef[]; interfaces: InterfaceDef[]; constants: ConstantDef[] }
  >,
): RelatedTypeDef[] {
  const related: RelatedTypeDef[] = [];
  const addedNames = new Set<string>();

  // 1. Include all types from the component's dedicated type file.
  //    Try exact match first, then fall back to prefix match (e.g. enchanted-data-grid-generic → enchanted-data-grid)
  let typeData = typeFileData.get(componentName);
  if (!typeData) {
    // Try stripping known suffixes like "-generic"
    for (const [key, data] of typeFileData) {
      if (componentName.startsWith(key)) {
        typeData = data;
        break;
      }
    }
  }
  if (typeData) {
    for (const e of typeData.enums) {
      if (!addedNames.has(e.name)) {
        related.push(e);
        addedNames.add(e.name);
      }
    }
    for (const i of typeData.interfaces) {
      if (!addedNames.has(i.name)) {
        related.push(i);
        addedNames.add(i.name);
      }
    }
    for (const c of typeData.constants) {
      if (!addedNames.has(c.name)) {
        related.push(c);
        addedNames.add(c.name);
      }
    }
  }

  // 2. Include enums from cssClassEnums that back this component's properties
  for (const prop of properties) {
    if (prop.enumSource && !addedNames.has(prop.enumSource.enumName)) {
      const memberCount = Object.keys(prop.enumSource.members).length;
      const def: EnumDef = {
        kind: 'enum',
        name: prop.enumSource.enumName,
        importPath: prop.enumSource.importPath,
        members: prop.enumSource.members,
      };
      if (memberCount >= 20) {
        def.compact = Object.values(prop.enumSource.members).join(', ');
      }
      related.push(def);
      addedNames.add(prop.enumSource.enumName);
    }
  }

  return related;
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

  // Extract events (CustomEvent dispatches) with structured detail
  const events: EventMeta[] = [];

  // Use indexOf-based scanning with brace-counting to handle nested detail objects
  const customEventPattern = /new\s+CustomEvent\s*\(\s*['"]([^'"]+)['"]/g;
  while ((match = customEventPattern.exec(content)) !== null) {
    const eventName = match[1];
    if (events.some((e) => e.name === eventName)) continue;

    // Find the full CustomEvent(...) call using brace-counting from after the event name
    const afterName = match.index + match[0].length;
    let optionsRaw = '';
    let bubbles: boolean | undefined;
    let composed: boolean | undefined;

    // Check if there's a comma (options object follows)
    const remaining = content.slice(afterName);
    const commaMatch = remaining.match(/^\s*,\s*\{/);
    if (commaMatch) {
      const optStart = afterName + commaMatch[0].length;
      let depth = 1;
      let i = optStart;
      while (i < content.length && depth > 0) {
        const ch = content[i];
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        if (depth > 0) i++;
      }
      optionsRaw = content.slice(optStart, i);

      // Extract bubbles / composed
      const bubblesMatch = optionsRaw.match(/bubbles:\s*(true|false)/);
      if (bubblesMatch) bubbles = bubblesMatch[1] === 'true';
      const composedMatch = optionsRaw.match(/composed:\s*(true|false)/);
      if (composedMatch) composed = composedMatch[1] === 'true';
    }

    // Extract detail object using brace-counting
    const detailProperties: EventDetailProperty[] = [];
    let detailRaw: string | undefined;

    const detailStart = optionsRaw.match(/detail:\s*\{/);
    if (detailStart) {
      const dStart = detailStart.index! + detailStart[0].length;
      let depth = 1;
      let i = dStart;
      while (i < optionsRaw.length && depth > 0) {
        if (optionsRaw[i] === '{') depth++;
        else if (optionsRaw[i] === '}') depth--;
        if (depth > 0) i++;
      }
      detailRaw = optionsRaw.slice(dStart, i).trim();

      // Parse top-level key: value pairs from detail body
      const detailBody = detailRaw;
      const propPattern = /(\w+)\s*:\s*([^,\n]+)/g;
      let dm;
      while ((dm = propPattern.exec(detailBody)) !== null) {
        const propName = dm[1];
        let propValue = dm[2].trim();
        // Strip trailing comma
        if (propValue.endsWith(',')) propValue = propValue.slice(0, -1).trim();

        // Infer type from value expression
        let type: string;
        if (propValue === 'true' || propValue === 'false') {
          type = 'boolean';
        } else if (/^\d+$/.test(propValue)) {
          type = 'number';
        } else if (propValue.startsWith("'") || propValue.startsWith('"')) {
          type = 'string';
        } else if (propValue.startsWith('this.')) {
          // Try to infer from property name
          const srcProp = properties.find((p) => p.name === propValue.replace('this.', ''));
          type = srcProp?.type ?? 'unknown';
        } else if (propValue.includes('.')) {
          // Likely an enum reference like EnchantedInputFieldType.SELECTION
          type = propValue;
        } else {
          type = propValue;
        }

        detailProperties.push({ name: propName, type });
      }
    }

    events.push({
      name: eventName,
      detail: detailProperties,
      ...(detailRaw ? { detailRaw } : {}),
      ...(bubbles !== undefined ? { bubbles } : {}),
      ...(composed !== undefined ? { composed } : {}),
    });
  }

  // Also check for plain Event dispatches
  const plainEventRegex = /new\s+Event\s*\(\s*['"]([^'"]+)['"]/g;
  while ((match = plainEventRegex.exec(content)) !== null) {
    const name = match[1];
    if (events.some((e) => e.name === name)) continue;
    events.push({ name, detail: [] });
  }

  // Extract composed components (other enchanted-* tags used in templates)
  const composedComponents: string[] = [];
  const composedRegex = /<(enchanted-[\w-]+)/g;
  while ((match = composedRegex.exec(content)) !== null) {
    const tag = match[1];
    if (!composedComponents.includes(tag)) composedComponents.push(tag);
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

  return { className, tagConstant, properties, events, slots, cssParts, icons, composedComponents };
}

// ─── Icon Catalog ────────────────────────────────────────────────────────────

/**
 * Build a curated guide describing how each component handles icons.
 *
 * This guide is derived from the component source patterns and design-system
 * conventions.  It covers property types, auto-sizing behavior, recommended
 * sizes, color handling, and correct usage examples.
 */
function buildComponentIconGuide(): Record<string, ComponentIconContext> {
  // ── Shared imgUrlRendering presets ──────────────────────────────────────
  const IMG_WITH_CSS_FILTER: ImgUrlRendering = {
    mechanism: 'img-tag',
    cssFilterApplied: true,
    cssFilterDescription:
      'Button SCSS applies CSS filter (invert(49%) sepia(85%) saturate(7510%) hue-rotate(219deg) ' +
      'brightness(87%) contrast(97%)) to <img> elements, converting black (#000000) SVGs to the ' +
      'themed blue color. Disabled state applies a separate desaturation filter.',
    currentColorWorks: false,
    recommendedSvgFill: '#000000',
  };

  const IMG_WITHOUT_CSS_FILTER: ImgUrlRendering = {
    mechanism: 'img-tag',
    cssFilterApplied: false,
    currentColorWorks: false,
    recommendedSvgFill: '#161616',
  };

  return {
    // ── enchanted-textfield ──────────────────────────────────────────────
    'enchanted-textfield': {
      component: 'enchanted-textfield',
      iconProperties: [
        {
          name: 'actionIcon',
          type: 'TemplateResult',
          description: 'Icon displayed as action button (e.g. search). Set via .actionIcon property with html template literal.',
        },
        {
          name: 'clearIcon',
          type: 'TemplateResult',
          description: 'Icon displayed as clear/close button. Set via .clearIcon property with html template literal.',
        },
      ],
      autoSizes: false,
      recommendedSizes: { default: 16 },
      colorHandling: 'Consumer must set color explicitly on the icon element. Typical colors: "currentColor" to inherit from parent, or a specific color value.',
      notes:
        'IMPORTANT: Icons are NOT auto-sized. You MUST set size="16" on the icon element. ' +
        'Without explicit sizing the icon will render at its default 32px which is too large for the textfield. ' +
        'Use color="currentColor" for theme-consistent coloring.',
      example:
        '<enchanted-textfield\n' +
        '  label="Search"\n' +
        '  placeholder="Search..."\n' +
        '  .actionIcon=${html`<icon-search size="16" color="currentColor"></icon-search>`}\n' +
        '  .clearIcon=${html`<icon-close size="16" color="currentColor"></icon-close>`}\n' +
        '></enchanted-textfield>',
    },

    // ── enchanted-button ─────────────────────────────────────────────────
    'enchanted-button': {
      component: 'enchanted-button',
      iconProperties: [
        {
          name: 'icon',
          type: 'TemplateResult',
          description: 'Icon element passed as html template literal via .icon property. Preferred approach — auto-sized and auto-colored by the button.',
        },
        {
          name: 'imgurl',
          type: 'string',
          description:
            'Alternative to icon: URL string for an image. Rendered as <img src="..."> ' +
            'with CSS filter that converts black SVGs to themed blue. Use get_icon_svg tool ' +
            'to generate a data URI for this property.',
        },
      ],
      autoSizes: true,
      recommendedSizes: { small: 16, medium: 20, fab: 24 },
      colorHandling:
        'For .icon (TemplateResult): Button auto-applies color via --icon-theme-color CSS variable. ' +
        'Do NOT set color on the icon element. ' +
        'For imgurl (string): Button applies CSS filter to <img> that converts black SVGs to blue. ' +
        'Use SVGs with fill="#000000".',
      notes:
        'Button auto-sizes icons via CSS --icon-theme-size variable applied through CSS parts. ' +
        'Pass the icon WITHOUT a size attribute — the button sets the correct size based on its own size property. ' +
        'For imgurl: the button renders <img src="..."> and applies CSS filter to recolor. ' +
        'Use black (#000000) fill in SVG data URIs — the CSS filter converts black to themed blue. ' +
        'Do NOT use fill="currentColor" — currentColor in <img> tags resolves to black (no CSS cascade), ' +
        'which visually works but is semantically incorrect. ' +
        'Set endicon=true to position icon after button text.',
      example:
        '// Option 1: TemplateResult icon (preferred)\n' +
        '<enchanted-button\n' +
        '  buttontext="Add User"\n' +
        '  variant="contained"\n' +
        '  .icon=${html`<icon-add></icon-add>`}\n' +
        '></enchanted-button>\n' +
        '\n' +
        '// Option 2: imgurl with SVG data URI\n' +
        '// Use get_icon_svg tool to generate the data URI:\n' +
        '//   get_icon_svg({ name: "add" })\n' +
        '// Then use the returned dataUri.blackFill value:\n' +
        '<enchanted-button\n' +
        '  buttontext="Add User"\n' +
        '  variant="contained"\n' +
        '  imgurl="${addIconDataUri}"\n' +
        '></enchanted-button>',
      imgUrlRendering: IMG_WITH_CSS_FILTER,
    },

    // ── enchanted-icon-button ────────────────────────────────────────────
    'enchanted-icon-button': {
      component: 'enchanted-icon-button',
      iconProperties: [
        {
          name: 'icon',
          type: 'TemplateResult',
          description: 'Icon element passed as html template literal via .icon property. Preferred approach.',
        },
        {
          name: 'imgurl',
          type: 'string',
          description:
            'Alternative to icon: URL string for an image. Delegates to enchanted-button ' +
            'which renders <img> with CSS filter recoloring.',
        },
      ],
      autoSizes: true,
      recommendedSizes: { small: 16, medium: 20, fab: 24 },
      colorHandling:
        'Delegates to enchanted-button. For .icon: auto-colored via --icon-theme-color. ' +
        'For imgurl: CSS filter converts black SVGs to themed color. ' +
        'Icon-button SCSS also sets --icon-theme-color for contained/inverse variants ' +
        'and updates it on hover/active states.',
      notes:
        'Wraps enchanted-button. Auto-sizes icons based on the size property (small/medium/fab). ' +
        'Pass the icon WITHOUT size or color attributes — the component handles sizing and coloring. ' +
        'For imgurl: use black (#000000) fill in SVG data URIs. ' +
        'Always set ariaLabel for accessibility.',
      example:
        '// Option 1: TemplateResult icon (preferred)\n' +
        '<enchanted-icon-button\n' +
        '  size="small"\n' +
        '  .icon=${html`<icon-edit></icon-edit>`}\n' +
        '  ariaLabel="Edit"\n' +
        '></enchanted-icon-button>\n' +
        '\n' +
        '// Option 2: imgurl with data URI\n' +
        '// Use get_icon_svg tool: get_icon_svg({ name: "edit" })\n' +
        '<enchanted-icon-button\n' +
        '  size="small"\n' +
        '  imgurl="${editIconDataUri}"\n' +
        '  ariaLabel="Edit"\n' +
        '></enchanted-icon-button>',
      imgUrlRendering: IMG_WITH_CSS_FILTER,
    },

    // ── enchanted-data-grid-generic ──────────────────────────────────────
    'enchanted-data-grid-generic': {
      component: 'enchanted-data-grid-generic',
      iconProperties: [
        {
          name: 'actions[].icon',
          type: 'string',
          description:
            'URL string for the action icon image. Passed to enchanted-icon-button\'s imgurl property ' +
            'internally. This is a string URL — NOT a TemplateResult or icon tag name. ' +
            'Use the get_icon_svg tool to generate a base64 data URI for this property.',
        },
      ],
      autoSizes: true,
      recommendedSizes: { actionIcon: 16 },
      colorHandling:
        'Action icons are rendered via enchanted-icon-button, which delegates to enchanted-button. ' +
        'The button SCSS applies a CSS filter to <img> elements that converts black (#000000) SVGs ' +
        'to the themed blue color automatically. Use SVGs with fill="#000000".',
      notes:
        'CRITICAL: The Action type\'s icon property is typed as string (URL), NOT TemplateResult. ' +
        'You CANNOT use html template literals or icon tag names like "icon-edit" as the icon value. ' +
        'You MUST provide an actual image URL or data URI.\n' +
        '\n' +
        'HOW TO GET ICON DATA URIs:\n' +
        '1. Use the get_icon_svg tool: get_icon_svg({ name: "edit" })\n' +
        '2. The tool returns a dataUri.blackFill value ready to use as actions[].icon\n' +
        '3. Use fill="#000000" (black) — the CSS filter converts it to themed blue\n' +
        '\n' +
        'WHY currentColor DOES NOT WORK:\n' +
        'The icon is rendered as <img src="...">. In <img> tags, the SVG has no CSS cascade — ' +
        'currentColor always resolves to black. Using fill="currentColor" produces the same ' +
        'visual as fill="#000000" but is semantically incorrect.\n' +
        '\n' +
        'ALTERNATIVE: For full control, create SVG files in your public/ directory with ' +
        'fill="#000000" and reference them as "/icons/edit.svg".',
      example:
        '// Step 1: Get data URIs using get_icon_svg tool\n' +
        '//   get_icon_svg({ name: "edit" })   → editDataUri\n' +
        '//   get_icon_svg({ name: "trash-can" }) → deleteDataUri\n' +
        '\n' +
        '// Step 2: Use in column definition\n' +
        'const columns: EnchantedDataGridColDef[] = [{\n' +
        '  field: "actions",\n' +
        '  headerName: "Actions",\n' +
        '  actions: [\n' +
        '    {\n' +
        '      text: "Edit",\n' +
        '      icon: editDataUri,  // dataUri.blackFill from get_icon_svg\n' +
        '      click: (evt, { data }) => handleEdit(data)\n' +
        '    },\n' +
        '    {\n' +
        '      text: "Delete",\n' +
        '      icon: deleteDataUri,  // dataUri.blackFill from get_icon_svg\n' +
        '      click: (evt, { data }) => handleDelete(data)\n' +
        '    }\n' +
        '  ]\n' +
        '}];',
      imgUrlRendering: IMG_WITH_CSS_FILTER,
    },

    // ── enchanted-svg-icon ───────────────────────────────────────────────
    'enchanted-svg-icon': {
      component: 'enchanted-svg-icon',
      iconProperties: [
        {
          name: 'icon',
          type: 'TemplateResult',
          description: 'The icon element to wrap, passed as html template literal via .icon property.',
        },
      ],
      autoSizes: false,
      recommendedSizes: { small: 16, medium: 20, large: 24, xlarge: 32 },
      colorHandling:
        'Set color property for explicit color. Set useCurrentColor=true to inherit from parent\'s CSS color. ' +
        'When useCurrentColor=false (default), the component imperatively sets svg.style.fill in updated().',
      notes:
        'Wrapper component for displaying icons with explicit size and color control. ' +
        'Consumer MUST set the size property (e.g. "16px", "24px"). ' +
        'Without explicit size, the icon renders at its default 32px. ' +
        'Useful when you need fine-grained control over icon appearance.',
      example:
        '<enchanted-svg-icon\n' +
        '  .icon=${html`<icon-search></icon-search>`}\n' +
        '  size="16px"\n' +
        '  ?useCurrentColor=${true}\n' +
        '></enchanted-svg-icon>',
    },

    // ── enchanted-avatar ─────────────────────────────────────────────────
    'enchanted-avatar': {
      component: 'enchanted-avatar',
      iconProperties: [
        {
          name: 'iconUrl',
          type: 'string',
          description:
            'URL string for the avatar icon image. Rendered as <img src="..."> when variant is AVATAR_ICON. ' +
            'Use get_icon_svg tool to generate a data URI.',
        },
        {
          name: 'iconTemplate',
          type: 'TemplateResult',
          description:
            'Icon element passed as html template literal via .iconTemplate property. ' +
            'Rendered inline wrapped in <span>. Set variant to AVATAR_ICON_TEMPLATE.',
        },
        {
          name: 'imgUrl',
          type: 'string',
          description:
            'URL for a photo/image. Rendered as <img src="..."> when variant is AVATAR_IMG.',
        },
      ],
      autoSizes: true,
      recommendedSizes: { default: 16 },
      colorHandling:
        'For iconTemplate: auto-colored via --icon-theme-color CSS variable set by the avatar\'s ' +
        'color variant (RED800, TEAL800, etc.). Icon size is auto-set via --icon-theme-size: 16px. ' +
        'For iconUrl/imgUrl: rendered as plain <img> tag WITHOUT CSS filter — use explicit fill colors.',
      notes:
        'Avatar has three icon-related variants:\n' +
        '- AVATAR_ICON (variant="icon"): uses iconUrl (string URL) → <img> tag, NO CSS filter\n' +
        '- AVATAR_ICON_TEMPLATE (variant="icon_template"): uses iconTemplate (TemplateResult) → inline, auto-sized/colored\n' +
        '- AVATAR_IMG (variant="img"): uses imgUrl (string URL) → <img> tag for photos\n' +
        '\n' +
        'IMPORTANT: iconUrl renders as <img> WITHOUT CSS filter recoloring. ' +
        'Use get_icon_svg with an explicit fill color, NOT black.\n' +
        'For iconTemplate: do NOT set size/color — avatar auto-applies via CSS variables.',
      example:
        '// Option 1: iconTemplate (preferred for icons)\n' +
        '<enchanted-avatar\n' +
        '  variant="icon_template"\n' +
        '  color="teal"\n' +
        '  .iconTemplate=${html`<icon-user></icon-user>`}\n' +
        '></enchanted-avatar>\n' +
        '\n' +
        '// Option 2: iconUrl with data URI\n' +
        '// Use get_icon_svg({ name: "user", fill: "#161616" }) for explicit color\n' +
        '<enchanted-avatar\n' +
        '  variant="icon"\n' +
        '  iconUrl="${userIconDataUri}"\n' +
        '></enchanted-avatar>',
      imgUrlRendering: IMG_WITHOUT_CSS_FILTER,
    },

    // ── enchanted-chip ───────────────────────────────────────────────────
    'enchanted-chip': {
      component: 'enchanted-chip',
      iconProperties: [
        {
          name: 'icon',
          type: 'TemplateResult',
          description:
            'Icon displayed in the chip avatar, passed as html template literal via .icon property. ' +
            'Set showAvatar=true to display the icon. Internally passed to enchanted-avatar.',
        },
      ],
      autoSizes: true,
      recommendedSizes: { default: 16 },
      colorHandling:
        'Chip passes the icon to enchanted-avatar internally. Avatar auto-applies --icon-theme-color ' +
        'and --icon-theme-size: 16px. Do NOT set color on the icon element.',
      notes:
        'Chip renders icons via an internal enchanted-avatar (variant=AVATAR_ICON). ' +
        'Set showAvatar=true to display the icon. Pass the icon WITHOUT explicit size or color ' +
        'attributes — the avatar CSS handles sizing (16px) and coloring automatically.',
      example:
        '<enchanted-chip\n' +
        '  label="Status"\n' +
        '  ?showAvatar=${true}\n' +
        '  .icon=${html`<icon-checkmark></icon-checkmark>`}\n' +
        '></enchanted-chip>',
    },

    // ── enchanted-fab ────────────────────────────────────────────────────
    'enchanted-fab': {
      component: 'enchanted-fab',
      iconProperties: [
        {
          name: 'icon',
          type: 'TemplateResult',
          description:
            'Icon element passed as html template literal via .icon property. ' +
            'Also available via <slot name="icon"> for slot-based composition.',
        },
      ],
      autoSizes: false,
      recommendedSizes: { default: 24 },
      colorHandling:
        'FAB does not auto-color icons via CSS variables. Consumer should set color on the icon ' +
        'element if needed, or rely on the parent CSS context.',
      notes:
        'Floating Action Button renders icon inside <span part="icon"><slot name="icon">${this.icon}</slot></span>. ' +
        'Set size="24" on the icon element for proper sizing. ' +
        'The icon can also be provided via the "icon" named slot instead of the .icon property.',
      example:
        '<enchanted-fab\n' +
        '  ariaLabel="Add"\n' +
        '  .icon=${html`<icon-add size="24"></icon-add>`}\n' +
        '></enchanted-fab>',
    },

    // ── enchanted-link ───────────────────────────────────────────────────
    'enchanted-link': {
      component: 'enchanted-link',
      iconProperties: [
        {
          name: 'imgurl',
          type: 'string',
          description:
            'URL string for the link icon image. Rendered as <img src="..."> when the name property ' +
            'is not set. If name is set, text is displayed and imgurl is ignored.',
        },
      ],
      autoSizes: false,
      recommendedSizes: { default: 16 },
      colorHandling:
        'Link renders <img> WITHOUT CSS filter. Use explicit fill colors in SVG data URIs.',
      notes:
        'Link renders imgurl as plain <img src="..."> tag WITHOUT CSS filter recoloring. ' +
        'Do NOT use fill="#000000" — the icon will appear black. ' +
        'Use get_icon_svg with an explicit fill color matching your theme. ' +
        'Note: imgurl is only rendered when the name property is empty/falsy. ' +
        'When name is set, text is displayed instead.',
      example:
        '// Use get_icon_svg({ name: "launch", fill: "#0550DC" }) for themed color\n' +
        '<enchanted-link\n' +
        '  imgurl="${launchIconDataUri}"\n' +
        '  href="https://example.com"\n' +
        '  target="_blank"\n' +
        '></enchanted-link>',
      imgUrlRendering: IMG_WITHOUT_CSS_FILTER,
    },

    // ── enchanted-item-type-avatar ───────────────────────────────────────
    'enchanted-item-type-avatar': {
      component: 'enchanted-item-type-avatar',
      iconProperties: [
        {
          name: 'itemType',
          type: 'string',
          description:
            'ICON_ITEM_TYPE enum value that maps to a built-in icon and color combination. ' +
            'The component has a hardcoded mapping (getSvgIcon switch statement) from item type ' +
            'to icon template and avatar color.',
        },
        {
          name: 'imageUrl',
          type: 'string',
          description:
            'URL for a custom image. When set with itemType=ICON_ITEM_TYPE.IMAGE, renders as ' +
            '<img> via enchanted-avatar\'s imgUrl property.',
        },
      ],
      autoSizes: true,
      recommendedSizes: { default: 16 },
      colorHandling:
        'For itemType: icon color is determined by the hardcoded getSvgIcon mapping which pairs each ' +
        'item type with an AVATAR_COLOR variant. The avatar applies --icon-theme-color accordingly. ' +
        'For imageUrl: rendered as <img> by enchanted-avatar without CSS filter.',
      notes:
        'This component wraps enchanted-avatar and maps ICON_ITEM_TYPE enum values to built-in icon templates. ' +
        'You do NOT need to import or render icons manually — just set itemType to an ICON_ITEM_TYPE value. ' +
        'For custom images, set imageUrl and itemType=ICON_ITEM_TYPE.IMAGE.',
      example:
        '// Using built-in item type icon\n' +
        '<enchanted-item-type-avatar\n' +
        '  itemType="${ICON_ITEM_TYPE.APPLICATION}"\n' +
        '></enchanted-item-type-avatar>\n' +
        '\n' +
        '// Using custom image URL\n' +
        '<enchanted-item-type-avatar\n' +
        '  itemType="${ICON_ITEM_TYPE.IMAGE}"\n' +
        '  imageUrl="/assets/custom-icon.png"\n' +
        '></enchanted-item-type-avatar>',
    },
  };
}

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

  // 2. Build icon tag name map by reading ICON_NAME from each icon's JS file.
  //    Directory names may use double-hyphens (e.g. "user--follow") but the
  //    registered custom element tag normalises them to single hyphens
  //    (e.g. "icon-user-follow").  Reading the actual ICON_NAME constant
  //    from each icon's source is the only reliable way to resolve the tag.
  const iconTagMap: Record<string, string> = {};
  const BATCH_SIZE = 50;
  for (let i = 0; i < allIcons.length; i += BATCH_SIZE) {
    const batch = allIcons.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (iconDir) => {
        const jsPath = join(ICONS_CARBON_PKG_DIR, iconDir, 'index.js');
        if (!existsSync(jsPath)) return;
        try {
          const content = await readFile(jsPath, 'utf-8');
          // Match: export const ICON_NAME = `${ICON_PREFIX}icon-user-follow`;
          // The template literal contains ICON_PREFIX which defaults to ''.
          const templateMatch = content.match(
            /ICON_NAME\s*=\s*`\$\{ICON_PREFIX\}([^`]+)`/,
          );
          if (templateMatch) {
            iconTagMap[iconDir] = templateMatch[1];
            return;
          }
          // Fallback: plain string  export const ICON_NAME = 'icon-search';
          const plainMatch = content.match(/ICON_NAME\s*=\s*['"]([^'"]+)['"]/);
          if (plainMatch) {
            iconTagMap[iconDir] = plainMatch[1];
          }
        } catch {
          // Silently skip unreadable icon files
        }
      }),
    );
  }

  console.log(`  Resolved ${Object.keys(iconTagMap).length} icon tag names from JS sources`);

  // 3. Extract curated icons from ICON_ITEM_TYPE enum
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

  // 4. Build per-component icon mappings
  const componentIcons: Record<string, string[]> = {};
  for (const c of components) {
    if (c.icons.length > 0) {
      componentIcons[c.name] = c.icons;
    }
  }

  // 5. Read icon size/color defaults from the icons package constants
  let defaultIconSize = 32;
  let defaultIconColor = 'rgb(5, 80, 220)';
  const iconsConstantsPath = join(
    ROOT,
    'node_modules/@hcl-software/enchanted-icons-web-component/dist/constants.js',
  );
  if (existsSync(iconsConstantsPath)) {
    try {
      const constContent = await readFile(iconsConstantsPath, 'utf-8');
      const sizeMatch = constContent.match(/DEFAULT_ICON_SIZE\s*=\s*(\d+)/);
      if (sizeMatch) defaultIconSize = Number(sizeMatch[1]);
      const colorMatch = constContent.match(/DEFAULT_ICON_COLOR\s*=\s*['"]([^'"]+)['"]/);
      if (colorMatch) defaultIconColor = colorMatch[1];
    } catch {
      // Use hardcoded fallbacks
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    totalIcons: allIcons.length,
    curatedCount: curatedIcons.length,
    allIcons,
    curatedIcons,
    componentIcons,
    iconTagMap,
    defaultIconSize,
    defaultIconColor,
    iconPrefixNote:
      'Tag names assume the default empty ICON_PREFIX. If your build sets VITE_COMPONENT_PREFIX, ' +
      'all icon tag names will be prefixed accordingly and metadata must be regenerated.',
    usagePattern: {
      importPattern:
        "import '@hcl-software/enchanted-icons-web-component/dist/carbon/es/<icon-name>';",
      renderPattern:
        'Use iconTagMap to resolve the correct tag: <resolved-tag></resolved-tag>. ' +
        'WARNING: Do NOT use the directory name directly as the tag — names with double-hyphens ' +
        '(e.g. "user--follow") have their tag normalised to single hyphens (e.g. "icon-user-follow").',
      svgIconPattern:
        '<enchanted-svg-icon .icon=${html`<resolved-tag></resolved-tag>`}></enchanted-svg-icon>',
    },
    componentIconGuide: buildComponentIconGuide(),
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

  // 3b. Parse all type files (enums, interfaces, constants)
  const { allEnums, enumResolutionMap, typeFileData } = await parseAllTypeFiles();
  console.log(
    `  Parsed ${allEnums.size} enums, ` +
      `${[...typeFileData.values()].reduce((s, d) => s + d.interfaces.length, 0)} interfaces, ` +
      `${[...typeFileData.values()].reduce((s, d) => s + d.constants.length, 0)} constants`,
  );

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
      relatedTypes: [],
      composedComponents: source.composedComponents,
    });
  }

  // 5b. Resolve enum values, attach enumSource, resolve cssParts, build relatedTypes
  for (const comp of components) {
    // Save raw options before resolution for enum source lookup
    const rawOptionsMap = new Map<string, string[]>();
    for (const prop of comp.properties) {
      if (prop.options && prop.options.length > 0) {
        rawOptionsMap.set(prop.name, [...prop.options]);
      }
    }

    // Resolve property options and defaults
    for (const prop of comp.properties) {
      if (prop.options) {
        prop.options = prop.options.map((o) => resolveValue(o, enumResolutionMap));
      }
      if (prop.default) {
        prop.default = resolveValue(prop.default, enumResolutionMap);
      }
    }

    // Attach enumSource to properties with enum-backed options
    for (const prop of comp.properties) {
      const rawOpts = rawOptionsMap.get(prop.name);
      if (rawOpts) {
        const source = findEnumSource(rawOpts, allEnums);
        if (source) {
          prop.enumSource = source;
        }
      }
    }

    // Resolve CSS parts
    comp.cssParts = resolveCssParts(comp.cssParts, enumResolutionMap);

    // Build relatedTypes
    comp.relatedTypes = buildRelatedTypes(comp.name, comp.properties, typeFileData);

    // Resolve enum references in event detail properties and auto-include
    // cross-referenced types in relatedTypes
    const addedTypeNames = new Set(comp.relatedTypes.map((t) => t.name));
    for (const event of comp.events) {
      for (const dp of event.detail) {
        // Check if type looks like EnumName.MEMBER
        const dotIdx = dp.type.indexOf('.');
        if (dotIdx > 0) {
          const enumName = dp.type.slice(0, dotIdx);
          const enumData = allEnums.get(enumName);
          if (enumData) {
            // Resolve the value
            const resolved = enumResolutionMap.get(dp.type);
            if (resolved) {
              dp.type = resolved;
            }
            dp.enumSource = {
              enumName,
              importPath: enumData.importPath,
              members: enumData.members,
            };

            // Auto-include this enum in relatedTypes if not already there
            if (!addedTypeNames.has(enumName)) {
              const memberCount = Object.keys(enumData.members).length;
              const def: EnumDef = {
                kind: 'enum',
                name: enumName,
                importPath: enumData.importPath,
                members: enumData.members,
              };
              if (memberCount >= 20) {
                def.compact = Object.values(enumData.members).join(', ');
              }
              comp.relatedTypes.push(def);
              addedTypeNames.add(enumName);
            }
          }
        }
      }
    }
  }

  // 5c. Build global type index with back-references
  const typeIndexSymbols: Record<string, TypeIndexEntry> = {};

  // Seed the index with all parsed type definitions
  for (const [, data] of typeFileData) {
    for (const def of [...data.enums, ...data.interfaces, ...data.constants]) {
      if (!typeIndexSymbols[def.name]) {
        typeIndexSymbols[def.name] = { definition: def, referencedBy: [] };
      }
    }
  }

  // Build back-references from components
  for (const comp of components) {
    for (const rt of comp.relatedTypes) {
      const entry = typeIndexSymbols[rt.name];
      if (entry && !entry.referencedBy.includes(comp.name)) {
        entry.referencedBy.push(comp.name);
      }
    }
    // Also check event detail enum sources
    for (const event of comp.events) {
      for (const dp of event.detail) {
        if (dp.enumSource) {
          const entry = typeIndexSymbols[dp.enumSource.enumName];
          if (entry && !entry.referencedBy.includes(comp.name)) {
            entry.referencedBy.push(comp.name);
          }
        }
      }
    }
    // Also check property enum sources
    for (const prop of comp.properties) {
      if (prop.enumSource) {
        const entry = typeIndexSymbols[prop.enumSource.enumName];
        if (entry && !entry.referencedBy.includes(comp.name)) {
          entry.referencedBy.push(comp.name);
        }
      }
      // Also link by property type name (e.g. EnchantedDataGridContextType)
      const baseType = prop.type.replace(/\[\]/g, '').trim();
      const byType = typeIndexSymbols[baseType];
      if (byType && !byType.referencedBy.includes(comp.name)) {
        byType.referencedBy.push(comp.name);
      }
    }
  }

  const typeIndex: TypeIndexOutput = {
    generatedAt: new Date().toISOString(),
    totalSymbols: Object.keys(typeIndexSymbols).length,
    symbols: typeIndexSymbols,
  };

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
  await writeFile(TYPE_INDEX_FILE, JSON.stringify(typeIndex, null, 2), 'utf-8');
  await writeFile(CHECKSUM_FILE, checksum, 'utf-8');

  console.log(`✓ Generated metadata for ${components.length} components`);
  console.log(`  → ${OUTPUT_FILE}`);
  console.log(
    `✓ Generated icon catalog with ${iconCatalog.totalIcons} icons (${iconCatalog.curatedCount} curated)`,
  );
  console.log(`  → ${ICON_CATALOG_FILE}`);
  console.log(`✓ Generated type index with ${typeIndex.totalSymbols} symbols`);
  console.log(`  → ${TYPE_INDEX_FILE}`);
  console.log(`  → Checksum: ${checksum.slice(0, 12)}...`);
}

main().catch((err) => {
  console.error('Error generating metadata:', err);
  process.exit(1);
});
