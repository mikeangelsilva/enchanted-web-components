/**
 * `get_icon_usage` tool.
 *
 * Returns the icon catalog and usage patterns, optionally filtered by a
 * search query.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { IconCatalogOutput } from '../types';
import { createFuzzyIconLookup } from '../utils/fuzzy-icon-lookup';

/**
 * Register the `get_icon_usage` tool on the given MCP server.
 *
 * @param server      - MCP server instance.
 * @param iconCatalog - Loaded icon catalog.
 */
export function registerGetIconUsage(server: McpServer, iconCatalog: IconCatalogOutput): void {
  const allIconsLookup = createFuzzyIconLookup(iconCatalog.allIcons);
  const curatedIconsLookup = createFuzzyIconLookup(iconCatalog.curatedIcons);

  server.registerTool(
    'get_icon_usage',
    {
      description:
        'Get the Enchanted icon catalog and usage patterns. Returns all available icons, curated icons, and per-component icon mappings. Optionally filter icons by name.',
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

      // When a query yields no results, return a plain not-found message.
      if (trimmedQuery && allIcons.length === 0) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `No icons found matching "${trimmedQuery}". Try a different search term, or call get_icon_usage without a query to browse all icons.`,
            },
          ],
        };
      }

      // When a query is provided, only return the filtered icon results.
      // Component mappings are only useful for a no-query "give me everything" call.
      const payload = trimmedQuery
        ? {
            usagePattern: iconCatalog.usagePattern,
            totalIcons: allIcons.length,
            allIcons,
            curatedIcons,
            curatedCount: curatedIcons.length,
          }
        : {
            usagePattern: iconCatalog.usagePattern,
            totalIcons: iconCatalog.totalIcons,
            allIcons,
            allIconsCount: allIcons.length,
            curatedIcons,
            curatedCount: curatedIcons.length,
            componentIconMappings: iconCatalog.componentIcons,
          };

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(payload, null, 2),
          },
        ],
      };
    },
  );
}
