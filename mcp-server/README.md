# Enchanted Web Components MCP Server

An [MCP (Model Context Protocol)](https://modelcontextprotocol.io) server that exposes metadata from the Enchanted Web Components library to AI coding assistants. It provides tools, resources, and prompts so AI tools can discover components, properties, events, icons, and usage patterns.

## Prerequisites

- [Bun](https://bun.sh) >= 1.x
- The parent `@hcl-software/enchanted-web-components` project with `npm ci` completed

## Setup

```bash
# 1. Install MCP server dependencies
cd mcp-server
bun install

# 2. Generate component metadata (reads stories + source)
bun run generate-metadata

# 3. (Optional) Build for distribution
bun run build
```

The script uses a checksum to skip regeneration when source files haven't changed.

## Available Tools

| Tool | Description | Input |
|------|-------------|-------|
| `list_components` | List all components with tag names and categories | None |
| `get_component` | Get full component details (properties, events, slots, CSS parts, icons, usage) | `name: string` |
| `search_components` | Search components by name, description, properties, or category | `query: string`, `category?: string` |
| `get_usage_example` | Get HTML usage examples for a component | `name: string`, `variant?: "basic" \| "allStates"` |
| `get_icon_usage` | Get icon catalog and usage patterns | `query?: string` |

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

Add to `.vscode/mcp.json` (already included in this repo):

```json
{
  "servers": {
    "enchanted-web-components": {
      "type": "stdio",
      "command": "bun",
      "args": ["run", "${workspaceFolder}/mcp-server/dist/index.js"]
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
      "args": ["run", "/absolute/path/to/enchanted-web-components/mcp-server/dist/index.js"]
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
      "args": ["run", "/absolute/path/to/enchanted-web-components/mcp-server/dist/index.js"]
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
      "args": ["run", "/absolute/path/to/enchanted-web-components/mcp-server/dist/index.js"]
    }
  }
}
```

### Codex / Generic stdio

Any MCP-compatible tool that supports stdio transport can connect using:

```bash
bun run /absolute/path/to/enchanted-web-components/mcp-server/dist/index.js
```

## Metadata Generation

The metadata is generated from two sources:

1. **Story files** (`src/stories/*.stories.ts`) — component descriptions, argTypes (property name, type, default, description, category, control), usage examples from render templates
2. **Component source** (`src/components/atomic-component/enchanted-*.ts`) — `@property()` declarations, events (`CustomEvent`/`Event` dispatches), slots, CSS parts, icon imports

The generated JSON is stored at `mcp-server/src/data/components-metadata.json`.

### Staleness Check

The script computes a SHA-256 checksum of all source files and stores it in `src/data/.metadata-checksum`. On subsequent runs, it compares checksums and skips regeneration if nothing changed.

### Regeneration

```bash
# From mcp-server directory (normal — skips if unchanged)
bun run generate-metadata

# Force regeneration (ignores checksum)
bun run generate-metadata:force
```

## Icon Metadata

The server includes a curated icon catalog from the `ICON_ITEM_TYPE` enum (~70 domain-specific icons) and per-component icon mappings showing which icons each component imports. The `get_icon_usage` tool returns:

- **Import pattern**: `import '@hcl-software/enchanted-icons-web-component/dist/carbon/es/<icon-name>'`
- **Render pattern**: `<icon-<icon-name>></icon-<icon-name>>`
- **SVG icon pattern**: `<enchanted-svg-icon .icon=${html\`<icon-name></icon-name>\`}></enchanted-svg-icon>`
- **Curated icon list**: Filterable by name
- **Component icon mappings**: Which icons each component uses

## Troubleshooting

**Server won't start**: Ensure `bun install` has been run in the `mcp-server/` directory and metadata has been generated.

**Metadata file not found**: Run `bun run generate-metadata` from the `mcp-server/` directory.

**Stale metadata**: Delete `src/data/.metadata-checksum` and re-run the generation script.

**VS Code not connecting**: Reload the VS Code window after adding `.vscode/mcp.json`. Check the MCP output panel for errors.

## Extending for Other Projects

This MCP server pattern can be adapted for other web component libraries:

1. Fork the `mcp-server/` directory
2. Modify `scripts/generate-metadata.ts` to match your component source patterns (decorators, file structure, story format)
3. Update the server name and version in `src/index.ts`
4. Run the generation script against your source tree
