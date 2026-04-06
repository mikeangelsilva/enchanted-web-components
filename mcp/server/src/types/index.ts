/**
 * Shared type definitions for the Enchanted MCP Server.
 *
 * All interfaces consumed by tools, prompts, resources, and utilities
 * are defined here to avoid circular imports and centralise contracts.
 */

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

/** A single property within a CustomEvent detail payload. */
export interface EventDetailProperty {
  /** Property name inside the detail object. */
  name: string;
  /** TypeScript type string for this property. */
  type: string;
  /** Reference to the source enum when the value is an enum member. */
  enumSource?: EnumSourceRef;
}

/** Metadata for a component event. */
export interface EventMeta {
  /** Event name, e.g. `"click"` or `"enchanted-change"`. */
  name: string;
  /** Structured detail properties extracted from the CustomEvent detail object. */
  detail: EventDetailProperty[];
  /** Raw detail string for debugging / fallback. */
  detailRaw?: string;
  /** Whether the event bubbles. */
  bubbles?: boolean;
  /** Whether the event is composed (crosses shadow DOM boundary). */
  composed?: boolean;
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
  /** Other Enchanted components used in this component's template. */
  composedComponents: string[];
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
  /** Complete list of every icon directory name (import path segment). */
  allIcons: string[];
  /** Subset of recommended/commonly-used icon directory names. */
  curatedIcons: string[];
  /** Map of component names to the icon directory names they reference. */
  componentIcons: Record<string, string[]>;
  /**
   * Map of icon directory name → registered custom element tag name.
   *
   * Directory names may use double-hyphens (e.g. `"user--follow"`) but the
   * actual custom element tag uses single hyphens (e.g. `"icon-user-follow"`).
   * Always use this map to resolve the correct tag name for rendering.
   */
  iconTagMap: Record<string, string>;
  /** Default icon size in pixels (from the icons package BaseIcon). */
  defaultIconSize: number;
  /** Default icon color (from the icons package constants). */
  defaultIconColor: string;
  /**
   * Note about the ICON_PREFIX environment variable.
   * When `VITE_COMPONENT_PREFIX` is set at build time, all icon tag names
   * are prefixed accordingly.  Tag names in `iconTagMap` assume the default
   * empty prefix.  Builds with a custom prefix require regenerating metadata.
   */
  iconPrefixNote: string;
  /** Code patterns for importing and rendering icons. */
  usagePattern: {
    importPattern: string;
    renderPattern: string;
    svgIconPattern: string;
  };
  /**
   * Per-component guide for how icons should be used within each component.
   *
   * Documents property types, auto-sizing behavior, recommended sizes, and
   * correct usage patterns to prevent mismatches between icon types, sizes,
   * and component expectations.
   */
  componentIconGuide: Record<string, ComponentIconContext>;
}

/**
 * Describes how a specific component handles icons — property type,
 * sizing behavior, recommended sizes, and correct usage pattern.
 */
export interface ComponentIconContext {
  /** Component tag name. */
  component: string;
  /** Icon-related properties and their types. */
  iconProperties: ComponentIconProperty[];
  /** Whether the component auto-sizes icons via CSS parts. */
  autoSizes: boolean;
  /** Recommended icon sizes in pixels for each component size variant. */
  recommendedSizes: Record<string, number>;
  /** How icon color is handled. */
  colorHandling: string;
  /** Important notes and caveats for icon usage in this component. */
  notes: string;
  /** Correct usage example snippet. */
  example: string;
  /**
   * How string-URL icon properties (imgurl) are rendered, if applicable.
   * Only present on components that accept string URLs for icons.
   */
  imgUrlRendering?: ImgUrlRendering;
}

/**
 * Describes how a component renders string-URL icon properties.
 *
 * This is critical for determining the correct SVG fill color in data URIs:
 * components with CSS filter recoloring expect black (#000000) SVGs, while
 * components without filters need explicit fill colors.
 */
export interface ImgUrlRendering {
  /** How the string URL is rendered in the DOM. */
  mechanism: 'img-tag' | 'css-mask' | 'css-background';
  /**
   * Whether CSS filter is applied to the rendered image for recoloring.
   * When true, use black (#000000) SVGs — the filter converts black to
   * the themed color automatically.
   */
  cssFilterApplied: boolean;
  /** Description of the CSS filter effect, if applicable. */
  cssFilterDescription?: string;
  /**
   * Whether `currentColor` works in the SVG fill.
   * Always `false` for `img-tag` mechanism — `<img>` elements have no
   * CSS cascade for `currentColor`.
   */
  currentColorWorks: boolean;
  /** Recommended SVG fill color for data URIs used with this component. */
  recommendedSvgFill: string;
}

/** An icon-related property on a component. */
export interface ComponentIconProperty {
  /** Property name. */
  name: string;
  /** Expected type: `"TemplateResult"` (html tagged template) or `"string"` (URL). */
  type: 'TemplateResult' | 'string';
  /** Brief description of the property. */
  description: string;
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
   * @returns Ranked array of matching icon directory names.
   */
  search(query: string): string[];

  /**
   * Resolve the registered custom element tag name for a given icon
   * directory name.
   *
   * @param iconName - Icon directory name, e.g. `"user--follow"`.
   * @returns The tag name (e.g. `"icon-user-follow"`), or `undefined`.
   */
  resolveTagName(iconName: string): string | undefined;
}

// ─── Type Index ──────────────────────────────────────────────────────────────

/** A single entry in the global type index, augmented with back-references. */
export interface TypeIndexEntry {
  /** The underlying type definition. */
  definition: RelatedTypeDef;
  /** Components that reference this type (in properties, events, or relatedTypes). */
  referencedBy: string[];
}

/** Top-level shape of `type-index.json`. */
export interface TypeIndexOutput {
  /** ISO-8601 timestamp when the index was generated. */
  generatedAt: string;
  /** Total number of indexed symbols. */
  totalSymbols: number;
  /** All indexed symbols keyed by name. */
  symbols: Record<string, TypeIndexEntry>;
}

/** Interface returned by {@link createFuzzyTypeLookup}. */
export interface FuzzyTypeLookup {
  /**
   * Find a single type by exact or fuzzy name match.
   *
   * @param name - Type / enum / interface / constant name.
   * @returns The matching entry, or `undefined` if nothing relevant is found.
   */
  find(name: string): TypeIndexEntry | undefined;

  /**
   * Return up to {@link max} name suggestions for a potentially misspelled query.
   *
   * @param name - User-supplied type name.
   * @param max  - Maximum number of suggestions (default `5`).
   */
  suggest(name: string, max?: number): string[];

  /**
   * Broad fuzzy search across type names.
   *
   * @param query - Free-text search query.
   * @param kind  - Optional kind filter.
   */
  search(query: string, kind?: string): TypeIndexEntry[];
}
