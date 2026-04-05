/**
 * Shared type definitions for the Enchanted MCP Server.
 *
 * All interfaces consumed by tools, prompts, resources, and utilities
 * are defined here to avoid circular imports and centralise contracts.
 */

// ─── Component Metadata ──────────────────────────────────────────────────────

// ─── Related Type Definitions ────────────────────────────────────────────────

/** A single property within an interface or type alias. */
export interface InterfaceProp {
  /** Property name. */
  name: string;
  /** TypeScript type string, e.g. `"string"`, `"Action[]"`. */
  type: string;
  /** Whether the property is required (`true`) or optional (`false`). */
  required: boolean;
  /** Optional description extracted from JSDoc or inline comments. */
  description?: string;
}

/** An enum definition extracted from a type file. */
export interface EnumDef {
  kind: 'enum';
  /** Enum name, e.g. `"BUTTON_VARIANT"`. */
  name: string;
  /** npm import path for this type, e.g. `"@hcl-software/enchanted-web-components/types/cssClassEnums"`. */
  importPath: string;
  /** Map of member names to their string values, e.g. `{ BUTTON_TEXT_VAR: "text" }`. */
  members: Record<string, string>;
  /** Comma-separated values for large enums (≥ 20 members) to save tokens. */
  compact?: string;
}

/** An interface or type alias definition extracted from a type file. */
export interface InterfaceDef {
  kind: 'interface';
  /** Interface / type name, e.g. `"EnchantedDataGridColDef"`. */
  name: string;
  /** npm import path for this type. */
  importPath: string;
  /** All declared properties of the interface. */
  properties: InterfaceProp[];
  /** For types built with `Omit<Base, 'field'>`, the base type name. */
  baseType?: string;
  /** For `Omit` types, the excluded field names. */
  omittedFields?: string[];
}

/** An exported constant extracted from a type file. */
export interface ConstantDef {
  kind: 'constant';
  /** Constant name, e.g. `"DEFAULT_ROWS_OPTIONS"`. */
  name: string;
  /** npm import path for this constant. */
  importPath: string;
  /** The literal value (JSON-serialisable). */
  value: unknown;
  /** TypeScript type description, e.g. `"number[]"`, `"number"`, `"string"`. */
  valueType: string;
}

/** Union of all related-type definitions attached to a component. */
export type RelatedTypeDef = EnumDef | InterfaceDef | ConstantDef;

/** Reference to the source enum for a property's option values. */
export interface EnumSourceRef {
  /** Enum name, e.g. `"BUTTON_VARIANT"`. */
  enumName: string;
  /** npm import path for the enum. */
  importPath: string;
  /** Map of member names to resolved string values. */
  members: Record<string, string>;
}

// ─── Component Metadata ──────────────────────────────────────────────────────

/** Metadata for a single component property (attribute). */
export interface PropertyMeta {
  /** Property name as it appears on the element, e.g. `"disabled"`. */
  name: string;
  /** TypeScript-style type string, e.g. `"boolean"`, `"string | undefined"`. */
  type: string;
  /** Default value as a string representation. */
  default: string;
  /** Human-readable description of the property. */
  description: string;
  /** Storybook control category. */
  category: string;
  /** Storybook control type, e.g. `"boolean"`, `"text"`. */
  control: string;
  /** Allowed discrete values when the property is an enum (resolved to actual string values). */
  options?: string[];
  /** Whether the property reflects to an HTML attribute. */
  reflect?: boolean;
  /** Reference to the source enum when options originate from a TypeScript enum. */
  enumSource?: EnumSourceRef;
}

/** Metadata for a component event. */
export interface EventMeta {
  /** Event name, e.g. `"click"` or `"enchanted-change"`. */
  name: string;
  /** TypeScript type of the event detail payload. */
  detail: string;
}

/** Full metadata record for a single Enchanted Web Component. */
export interface ComponentMeta {
  /** Component name, e.g. `"enchanted-button"`. */
  name: string;
  /** HTML custom element tag name. */
  tagName: string;
  /** Design-system category, e.g. `"Input"`, `"Display"`. */
  category: string;
  /** Human-readable description of the component. */
  description: string;
  /** All declared properties / attributes. */
  properties: PropertyMeta[];
  /** All declared events. */
  events: EventMeta[];
  /** Named slot identifiers exposed by the component. */
  slots: string[];
  /** CSS shadow-part identifiers exposed via `::part()`. */
  cssParts: string[];
  /** Icon names consumed by the component. */
  icons: string[];
  /** Keyed HTML usage examples (`"basic"`, `"allStates"`, etc.). */
  usageExamples: Record<string, string>;
  /** Related type definitions (enums, interfaces, constants) extracted from the component's type file. */
  relatedTypes: RelatedTypeDef[];
}

/** Top-level shape of `components-metadata.json`. */
export interface MetadataOutput {
  /** npm package name. */
  packageName: string;
  /** Package version. */
  version: string;
  /** ISO-8601 timestamp when the metadata was generated. */
  generatedAt: string;
  /** Total number of components in the catalog. */
  totalComponents: number;
  /** Full array of component metadata records. */
  components: ComponentMeta[];
}

// ─── Icon Catalog ────────────────────────────────────────────────────────────

/** Top-level shape of `icon-catalog.json`. */
export interface IconCatalogOutput {
  /** ISO-8601 timestamp when the catalog was generated. */
  generatedAt: string;
  /** Total number of icons across all sets. */
  totalIcons: number;
  /** Number of curated (recommended) icons. */
  curatedCount: number;
  /** Complete list of every icon name. */
  allIcons: string[];
  /** Subset of recommended/commonly-used icons. */
  curatedIcons: string[];
  /** Map of component names to the icon names they reference. */
  componentIcons: Record<string, string[]>;
  /** Code patterns for importing and rendering icons. */
  usagePattern: {
    importPattern: string;
    renderPattern: string;
    svgIconPattern: string;
  };
}

// ─── Fuzzy Lookup Interfaces ─────────────────────────────────────────────────

/** Interface returned by {@link createFuzzyComponentLookup}. */
export interface FuzzyComponentLookup {
  /**
   * Find a single component by exact or fuzzy name match.
   *
   * @param name - Raw or `enchanted-` prefixed component name.
   * @returns The matching component, or `undefined` if nothing relevant is found.
   */
  find(name: string): ComponentMeta | undefined;

  /**
   * Return up to {@link max} name suggestions for a potentially misspelled query.
   *
   * @param name - User-supplied component name.
   * @param max  - Maximum number of suggestions (default `5`).
   */
  suggest(name: string, max?: number): string[];

  /**
   * Broad multi-field search across names, descriptions, properties, etc.
   *
   * @param query    - Free-text search query.
   * @param category - Optional category filter (case-insensitive partial match).
   */
  search(query: string, category?: string): ComponentMeta[];
}

/** Interface returned by {@link createFuzzyIconLookup}. */
export interface FuzzyIconLookup {
  /**
   * Search icons with fuzzy matching and ranked results.
   *
   * @param query - Free-text search query.
   * @returns Ranked array of matching icon names.
   */
  search(query: string): string[];
}
