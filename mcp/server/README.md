# Enchanted Web Components MCP Server

An [MCP (Model Context Protocol)](https://modelcontextprotocol.io) server that exposes metadata from the Enchanted Web Components library to AI coding assistants. It provides tools, resources, and prompts so AI tools can discover components, properties, events, icons, and usage patterns.

## Prerequisites

- [Bun](https://bun.sh) >= 1.x
- The parent `@hcl-software/enchanted-web-components` project with `npm ci` completed

## Setup

```bash
cd mcp/server
bun install
bun run dev
```

`bun run dev` regenerates metadata if needed, then starts the MCP server from source.

## Common Commands

```bash
# Start the server from source
bun run dev

# Build the Bun-targeted distribution
bun run build

# Build the NodeJS-targeted distribution to dist-node/
bun run build:node

# Run all smoke tests
bun run test

# Run one smoke test file
bun run test:fuzzy-component-lookup
bun run test:fuzzy-icon-lookup

# Format all source files with Prettier
bun run format

# Check formatting without writing (useful in CI)
bun run format:check

# Lint all source files
bun run lint

# Auto-fix lint issues
bun run lint-fix

# Regenerate metadata only
bun run generate-metadata

# Remove generated files
bun run clean
```

Generated metadata under `src/data/` is intentionally ignored from Git. The commands above regenerate it on demand, and the generator uses a checksum to skip unnecessary work when source files haven't changed.

`bun run clean` removes generated metadata and both build outputs: `src/data/`, `dist/`, and `dist-node/`.

## Project Structure

```
mcp/server/
  .prettierrc                       # Prettier formatting configuration
  src/
    index.ts                        # Server entry point; wires tools / resources / prompts
    constants.ts                    # Shared constants (prefixes, URIs, Fuse thresholds)
    types/
      index.ts                      # All shared TypeScript interfaces (re-exported from index.ts)
    prompts/
      use-component.ts              # use_component MCP prompt
    tools/
      list-components.ts            # list_components tool
      get-component.ts              # get_component tool (includes usage examples)
      search-components.ts          # search_components tool
      search-icons.ts               # search_icons tool (includes catalog browsing & tag resolution)
      validate-icon-usage.ts        # validate_icon_usage tool (icon tag name validation)
      get-icon-svg.ts               # get_icon_svg tool (SVG extraction & data URIs)
      get-type-definition.ts        # get_type_definition tool
    resources/
      component-metadata.ts         # MCP resources (enchanted://components, enchanted://component/{name})
    utils/
      fuzzy-component-lookup.ts     # Component name resolution (find / suggest / search)
      fuzzy-icon-lookup.ts          # Icon search with ranked fuzzy matching
      fuzzy-type-lookup.ts          # Type symbol search with fuzzy matching
      metadata-loader.ts            # Loads components-metadata.json, icon-catalog.json, type-index.json
    data/
      components-metadata.json      # Generated component metadata (gitignored)
      icon-catalog.json             # Generated icon catalog (gitignored)
      type-index.json               # Generated global type index (gitignored)
  tests/
    fuzzy-component-lookup.test.ts  # Smoke tests for component fuzzy matching
    fuzzy-icon-lookup.test.ts       # Smoke tests for icon fuzzy matching
  scripts/
    generate-metadata.ts            # Metadata generation script
```

Generated directories such as `src/data/`, `dist/`, and `dist-node/` can be removed with `bun run clean` and recreated by the build, test, and dev scripts.

## Generated Files

- `src/data/` is generated and gitignored
- `bun run dev`, `bun run build`, `bun run test`, and `bun run inspect` regenerate metadata automatically
- `bun run generate-metadata` regenerates metadata only
- `bun run generate-metadata:force` ignores the checksum and rebuilds metadata from scratch
- `bun run clean` removes generated metadata and build output

## Available Tools

| Tool | Description | Input |
|------|-------------|-------|
| `list_components` | List all Enchanted Web Components with tag name, category, property count, and event count for quick discovery | None |
| `get_component` | Get full details for a specific component including properties, structured events with detail payloads, slots, CSS parts, icons, composed child components, related types, and usage examples with imports and enum hints | `name: string`, `includeUsage?: boolean` (default `true`), `variant?: "basic" \| "allStates"` |
| `search_components` | Search components by name, description, category, properties, events, slots, and related type names using fuzzy matching | `query: string`, `category?: string` |
| `search_icons` | Search or browse Enchanted icons with resolved tag names. Returns fuzzy-matched icon names, registered custom element tag names, and usage patterns. Each result includes the correct tag name for rendering | `query?: string`, `curatedOnly?: boolean` |
| `validate_icon_usage` | Validate an icon custom element tag name against the registered icon catalog. Returns whether the tag is valid and suggests corrections for invalid tags | `tagName: string` |
| `get_icon_svg` | Extract raw SVG markup from an icon and return it as a string and base64 data URI. Essential for components that require string URLs for icons (data-grid actions, avatar iconUrl, link imgurl) | `name: string`, `fill?: string`, `size?: number` |
| `get_type_definition` | Get the full definition for an Enchanted type, enum, interface, or constant including import path, members or properties, and the components that reference it | `name: string`, `kind?: "enum" \| "interface" \| "constant" \| "any"` |

## Available Resources

| URI | Description |
|-----|-------------|
| `enchanted://components` | Full metadata JSON for all components |
| `enchanted://component/{name}` | Metadata for a specific component |

## Available Prompts

| Prompt | Description | Input |
|--------|-------------|-------|
| `use_component` | Structured prompt for using a component correctly | `name: string`, `context?: string` |

## AI Tool Configuration

### VS Code / GitHub Copilot

Add to `.vscode/mcp.json`

```json
{
  "servers": {
    "enchanted-web-components": {
      "type": "stdio",
      "command": "bun",
      "args": ["run", "/absolute/path/to/enchanted-web-components/mcp/server/dist/index.js"]
    }
  }
}
```

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "enchanted-web-components": {
      "command": "bun",
      "args": ["run", "/absolute/path/to/enchanted-web-components/mcp/server/dist/index.js"]
    }
  }
}
```

### Cursor

Add to `.cursor/mcp.json` in the project root:

```json
{
  "mcpServers": {
    "enchanted-web-components": {
      "command": "bun",
      "args": ["run", "/absolute/path/to/enchanted-web-components/mcp/server/dist/index.js"]
    }
  }
}
```

### Windsurf

Add to `.windsurf/mcp.json` in the project root:

```json
{
  "mcpServers": {
    "enchanted-web-components": {
      "command": "bun",
      "args": ["run", "/absolute/path/to/enchanted-web-components/mcp/server/dist/index.js"]
    }
  }
}
```

### Codex / Generic stdio

Any MCP-compatible tool that supports stdio transport can connect using:

```bash
bun run /absolute/path/to/enchanted-web-components/mcp/server/dist/index.js
```

## Icon Metadata

The server includes a curated icon catalog from the `ICON_ITEM_TYPE` enum (~70 domain-specific icons) and per-component icon mappings showing which icons each component imports.

### Icon Tag Name Resolution

**Important**: Icon directory names (used in import paths) do **not** always match the registered custom element tag names. For example:

| Directory Name (Import Path) | Registered Tag Name |
|------------------------------|---------------------|
| `user--follow` | `icon-user-follow` |
| `chevron--down` | `icon-chevron-down` |
| `add--filled` | `icon-add-filled` |
| `search` | `icon-search` |

Double-hyphens in directory names are normalised to single hyphens in the tag name. The metadata generator reads the actual `ICON_NAME` constant from each icon's JavaScript source file to produce the correct mapping, stored in `iconTagMap`.

### search_icons Response

The `search_icons` tool returns an `iconDetails` array with resolved tag names for each matched icon:

```json
{
  "icons": ["user--follow"],
  "iconDetails": [
    {
      "name": "user--follow",
      "tagName": "icon-user-follow",
      "importPath": "@hcl-software/enchanted-icons-web-component/dist/carbon/es/user--follow",
      "renderTag": "<icon-user-follow></icon-user-follow>"
    }
  ]
}
```

**Always use `tagName` or `renderTag` from the response** — never construct tag names by string-interpolation from directory names.

### validate_icon_usage Tool

Use `validate_icon_usage` to check whether an icon tag name is valid:

- **Valid tag** → Returns the tag name, directory name, import path, and default size
- **Invalid tag** → Returns fuzzy suggestions for the correct tag name with corrected import paths

Example: validating `"icon-user--follow"` (invalid) returns `valid: false` with a suggestion for `"icon-user-follow"`.

### Icon Size & Color Defaults

The catalog includes default icon size and color from the icons package:

- **Default size**: `32` pixels (from `BaseIcon`'s `size` property)
- **Default color**: `rgb(5, 80, 220)` (from package constants)

Icons accept `size` and `color` properties to override these defaults:

```html
<icon-search size="16"></icon-search>
<icon-search size="24" color="currentColor"></icon-search>
```

### ICON_PREFIX (VITE_COMPONENT_PREFIX)

The icons package supports a build-time prefix via the `VITE_COMPONENT_PREFIX` environment variable. When set, all icon tag names are prefixed (e.g., with prefix `"my-"`, the tag becomes `my-icon-search` instead of `icon-search`).

Tag names in `iconTagMap` assume the **default empty prefix**. If your build uses a custom prefix, you must regenerate metadata with `bun run generate-metadata:force` so that the tag names reflect the actual prefix.

### Legacy Usage Patterns

The `usagePattern` field is retained for backward compatibility but now includes a warning about tag name resolution:

- **Import pattern**: `import '@hcl-software/enchanted-icons-web-component/dist/carbon/es/<icon-name>'`
- **Render pattern**: Use `iconTagMap` to resolve the correct tag — do NOT use the directory name directly
- **SVG icon pattern**: `<enchanted-svg-icon .icon=${html\`<resolved-tag></resolved-tag>\`}></enchanted-svg-icon>`

### SVG Extraction & Data URIs (`get_icon_svg`)

Some components require **string URLs** for icons (not `TemplateResult`). The `get_icon_svg` tool extracts SVG markup from the Carbon icon descriptors and returns ready-to-use data URIs.

**When to use `get_icon_svg`:**

- `enchanted-data-grid-generic` → `actions[].icon` is a string URL
- `enchanted-avatar` → `iconUrl` is a string URL
- `enchanted-link` → `imgurl` is a string URL
- `enchanted-button` / `enchanted-icon-button` → `imgurl` is a string URL (prefer `.icon` TemplateResult instead)

**Example:**

```
# Call get_icon_svg({ name: "edit" })
# Returns:
{
  "icon": { "name": "edit", "tagName": "icon-edit" },
  "svg": { "raw": "<svg ...>...</svg>", "blackFill": "<svg ... fill='#000000'>...</svg>" },
  "dataUri": { "blackFill": "data:image/svg+xml;base64,..." },
  "usage": { ... }
}
```

### CSS Filter Recoloring for `<img>` Icons

When a component renders `imgurl` as `<img src="...">`, the SVG has no CSS cascade — `currentColor` always resolves to black. Some components apply CSS filters to recolor the image:

| Component | CSS Filter Applied | Recommended SVG Fill |
|-----------|-------------------|---------------------|
| `enchanted-button` | Yes — converts black to themed blue | `#000000` (black) |
| `enchanted-icon-button` | Yes — delegates to button | `#000000` (black) |
| `enchanted-data-grid-generic` | Yes — renders via icon-button | `#000000` (black) |
| `enchanted-avatar` | No filter | `#161616` (explicit color) |
| `enchanted-link` | No filter | `#161616` (explicit color) |

The button's CSS filter: `filter: invert(49%) sepia(85%) saturate(7510%) hue-rotate(219deg) brightness(87%) contrast(97%)` — this converts black SVGs to the themed blue color.

For components **with** CSS filter: use `get_icon_svg({ name: "edit" })` → use `dataUri.blackFill`.
For components **without** CSS filter: use `get_icon_svg({ name: "edit", fill: "#0550DC" })` → use `dataUri.customFill`.

### Component Icon Usage Guide

The `componentIconGuide` provides per-component instructions for how icons should be rendered, sized, and colored. This prevents common issues where icons are too large, use wrong colors, or don't appear at all.

Each guide entry includes:

| Field | Description |
|-------|-------------|
| `iconProperties` | Property names, types (`TemplateResult` vs `string`), descriptions |
| `autoSizes` | Whether the component auto-sizes icons via CSS parts |
| `recommendedSizes` | Recommended icon sizes (px) per size variant |
| `colorHandling` | How icon color is managed |
| `notes` | Critical usage notes and common pitfalls |
| `example` | Correct usage code snippet |
| `imgUrlRendering` | How string-URL properties are rendered (`img-tag`, CSS filter info, recommended fill) |

**Components covered:**

| Component | Auto-Sizes | Icon Type | Default Size | Key Notes |
|-----------|-----------|-----------|-------------|-----------|
| `enchanted-textfield` | No | `TemplateResult` | 16px | MUST set `size="16"` on icon element |
| `enchanted-button` | Yes | `TemplateResult` / `string` | varies by size | Prefer `.icon`; `.imgurl` uses CSS filter |
| `enchanted-icon-button` | Yes | `TemplateResult` / `string` | varies by size | Same as button; delegates to button |
| `enchanted-data-grid-generic` | Yes | `string` (URL) | 16px | **MUST use data URI or URL** — use `get_icon_svg` |
| `enchanted-svg-icon` | No | `TemplateResult` | 32px default | MUST set `size` property explicitly |
| `enchanted-avatar` | Yes | `string` / `TemplateResult` | 16px | 3 variants: iconUrl, iconTemplate, imgUrl |
| `enchanted-chip` | Yes | `TemplateResult` | 16px | Auto-sizes via avatar; set `showAvatar=true` |
| `enchanted-fab` | No | `TemplateResult` | 24px | Set `size="24"` on icon element |
| `enchanted-link` | No | `string` (URL) | 16px | No CSS filter — use explicit fill color |
| `enchanted-item-type-avatar` | Yes | `string` (enum) | 16px | Hardcoded icon mapping — just set `itemType` |

**Not included**: `enchanted-select` and `enchanted-datepicker` have only hardcoded icons with no user-customizable icon properties.

The guide is included in both `search_icons` and `get_component` responses.

## Type & Enum Resolution

The metadata generator parses all TypeScript type files in `src/types/` and exposes:

- **Enum values resolved**: Property options like `BUTTON_VARIANT.BUTTON_CONTAINED_VAR` are resolved to actual string values like `"contained"`. CSS parts references are also resolved.
- **Enum source tracking**: Properties with enum-backed options include an `enumSource` field with the enum name, import path, and all members.
- **Related types**: Each component includes a `relatedTypes` array containing all enums, interfaces, and constants from its dedicated type file plus any enums referenced by its properties. This eliminates the need to grep `node_modules` for type definitions.

### relatedTypes Structure

Each entry in `relatedTypes` is one of:

| Kind | Fields |
|------|--------|
| `enum` | `name`, `importPath`, `members` (key→value map), optional `compact` (comma-separated values for large enums) |
| `interface` | `name`, `importPath`, `properties` (name, type, required), optional `baseType`, `omittedFields` |
| `constant` | `name`, `importPath`, `value`, `valueType` |

### Usage Example Output

The `get_component` tool (with `includeUsage: true`, the default) returns:

1. Component import statement
2. Type import statements for related enums/interfaces/constants
3. Property value hints showing allowed values and their source enums
4. HTML usage example

### Type Index

The `get_type_definition` tool returns structured definitions for enums, interfaces, and constants:

- **Exact match**: Returns full definition + list of components that reference the symbol
- **No match**: Returns fuzzy suggestions for similar symbol names
- **Kind filter**: Optionally narrow results to `"enum"`, `"interface"`, or `"constant"`

## Search Ranking

Component search uses tiered ranking to ensure the most relevant results appear first:

| Tier | Match Type | Example |
|------|-----------|---------|
| 0 | Exact short-name match | `"button"` → `enchanted-button` first |
| 1 | Prefix match | `"data-grid"` → `enchanted-data-grid` before `enchanted-data-grid-generic` |
| 2 | Word-boundary segment | `"select"` → `enchanted-select` before `enchanted-multiple-select-chip` |
| 3 | Fuzzy match | Typos and partial matches |

Within each tier, results are ordered by Fuse.js score (lower = better match).

## Troubleshooting

**Server won't start**: Ensure `bun install` has been run in the `mcp/server/` directory. `bun run dev` regenerates metadata automatically before launching.

**Metadata file not found**: Run `bun run generate-metadata` from the `mcp/server/` directory, or use `bun run dev`, `bun run build`, or `bun run test` which regenerate metadata automatically.

**Need a fresh state**: Run `bun run clean` to remove generated metadata and build artifacts, then rerun `bun run build` or `bun run test`.

**Stale metadata**: Run `bun run generate-metadata:force`.

**VS Code not connecting**: Reload the VS Code window after adding `.vscode/mcp.json`. Check the MCP output panel for errors.

## Extending for Other Projects

This MCP server pattern can be adapted for other web component libraries:

1. Fork the `mcp/server/` directory
2. Modify `scripts/generate-metadata.ts` to match your component source patterns (decorators, file structure, story format)
3. Update `SERVER_NAME` and related constants in `src/constants.ts`
4. Run the generation script against your source tree
