/**
 * Enchanted Web Components MCP Server entry point.
 *
 * Loads pre-generated metadata, creates an {@link McpServer}, registers
 * all tools / resources / prompts, and connects via stdio transport.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { join } from 'node:path';

import { SERVER_NAME } from './constants';
import { loadMetadata, loadIconCatalog, loadTypeIndex } from './utils/metadata-loader';

// Tools
import { registerListComponents } from './tools/list-components';
import { registerGetComponent } from './tools/get-component';
import { registerSearchComponents } from './tools/search-components';
import { registerSearchIcons } from './tools/search-icons';
import { registerValidateIconUsage } from './tools/validate-icon-usage';
import { registerGetIconSvg } from './tools/get-icon-svg';
import { registerGetTypeDefinition } from './tools/get-type-definition';

// Resources
import { registerResources } from './resources/component-metadata';

// Prompts
import { registerUseComponentPrompt } from './prompts/use-component';

// Re-export public types for downstream consumers
export type {
  PropertyMeta,
  EventMeta,
  EventDetailProperty,
  ComponentMeta,
  MetadataOutput,
  IconCatalogOutput,
  TypeIndexOutput,
  TypeIndexEntry,
  FuzzyComponentLookup,
  FuzzyIconLookup,
  FuzzyTypeLookup,
} from './types';

// ─── Main ────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const dataDir = join(import.meta.dir, 'data');
  const metadata = await loadMetadata(dataDir);
  const iconCatalog = await loadIconCatalog(dataDir);
  const typeIndex = await loadTypeIndex(dataDir);

  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: metadata.version,
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
    },
  );

  // Register tools
  registerListComponents(server, metadata);
  registerGetComponent(server, metadata, iconCatalog);
  registerSearchComponents(server, metadata);
  registerSearchIcons(server, iconCatalog);
  registerValidateIconUsage(server, iconCatalog);
  registerGetIconSvg(server, iconCatalog);
  registerGetTypeDefinition(server, typeIndex);

  // Register resources
  registerResources(server, metadata);

  // Register prompts
  registerUseComponentPrompt(server, metadata);

  // Connect via stdio
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err: unknown) => {
  console.error('Failed to start MCP server:', err);
  process.exit(1);
});
