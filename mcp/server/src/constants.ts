/**
 * Shared constants used across the Enchanted MCP Server.
 *
 * Centralises magic strings and numeric thresholds so they can be
 * changed in a single place and referenced consistently.
 */

// ─── Naming ──────────────────────────────────────────────────────────────────

/** Prefix applied to all Enchanted Web Component tag names. */
export const COMPONENT_PREFIX = 'enchanted-';

/** npm import path base for importing individual components. */
export const PACKAGE_IMPORT_PATH =
  '@hcl-software/enchanted-web-components/components/atomic-component/';

/** MCP server name reported to clients. */
export const SERVER_NAME = 'enchanted-web-components';

// ─── Resource URIs ───────────────────────────────────────────────────────────

/** Base URI scheme for Enchanted MCP resources. */
export const RESOURCE_URI_BASE = 'enchanted://';

/** Full resource URI for the complete components catalog. */
export const RESOURCE_URI_COMPONENTS = `${RESOURCE_URI_BASE}components`;

/** Resource URI template for a single component. */
export const RESOURCE_URI_COMPONENT_BY_NAME = `${RESOURCE_URI_BASE}component/{name}`;

// ─── Fuzzy Search Defaults ───────────────────────────────────────────────────

/** Default maximum number of component name suggestions to return. */
export const DEFAULT_MAX_SUGGESTIONS = 5;

/** Fuse.js threshold for name-based component lookup (lenient). */
export const FUSE_NAME_THRESHOLD = 0.4;

/** Fuse.js threshold for broad multi-field component search (very lenient). */
export const FUSE_SEARCH_THRESHOLD = 0.35;

/** Fuse.js threshold for icon search. */
export const FUSE_ICON_THRESHOLD = 0.3;

/**
 * Maximum Fuse score a candidate must achieve to be accepted by {@link find}.
 * Lower is better – 0 means perfect match.
 */
export const FUSE_FIND_SCORE_CUTOFF = 0.2;
