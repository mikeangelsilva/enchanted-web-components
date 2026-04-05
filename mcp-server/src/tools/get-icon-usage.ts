import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { IconCatalogOutput } from '../index.js';
import { createFuzzyIconLookup } from '../utils/fuzzy-icon-lookup.js';

export function registerGetIconUsage(server: McpServer, iconCatalog: IconCatalogOutput) {
  const allIconsLookup = createFuzzyIconLookup(iconCatalog.allIcons);
  const curatedIconsLookup = createFuzzyIconLookup(iconCatalog.curatedIcons);

  server.registerTool(
    'get_icon_usage',
    {
      description: 'Get the Enchanted icon catalog and usage patterns. Returns all available icons, curated icons, and per-component icon mappings. Optionally filter icons by name.',
      inputSchema: {
        query: z.string().optional().describe('Optional search query to filter icon names'),
      },
    },
    async ({ query }) => {
      let { allIcons, curatedIcons } = iconCatalog;
      const trimmedQuery = query?.trim();

      if (trimmedQuery) {
        allIcons = allIconsLookup.search(trimmedQuery);
        curatedIcons = curatedIconsLookup.search(trimmedQuery);
      }

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              usagePattern: iconCatalog.usagePattern,
              totalIcons: iconCatalog.totalIcons,
              allIcons,
              allIconsCount: allIcons.length,
              curatedIcons,
              curatedCount: curatedIcons.length,
              componentIconMappings: iconCatalog.componentIcons,
            }, null, 2),
          },
        ],
      };
    },
  );
}
