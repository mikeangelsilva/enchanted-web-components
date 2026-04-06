/**
 * `search_icons` tool.
 *
 * Searches icon names with fuzzy matching and typo tolerance, returning
 * a ranked list of matches.  When called without a query, returns the
 * full icon catalog, curated icons, usage patterns, and component-to-icon
 * mappings.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { IconCatalogOutput } from '../types';
import { createFuzzyIconLookup } from '../utils/fuzzy-icon-lookup';

/**
 * Register the `search_icons` tool on the given MCP server.
 *
 * @param server      - MCP server instance.
 * @param iconCatalog - Loaded icon catalog.
 */
export function registerSearchIcons(server: McpServer, iconCatalog: IconCatalogOutput): void {
  const allIconsLookup = createFuzzyIconLookup(iconCatalog.allIcons);
  const curatedIconsLookup = createFuzzyIconLookup(iconCatalog.curatedIcons);

  server.registerTool(
    'search_icons',
    {
      description:
        'Search or browse Enchanted icons. With a query, returns fuzzy-matched icon names with usage patterns. Without a query, returns the full icon catalog, curated icons, usage patterns, and component-to-icon mappings.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe(
            'Search query to match against icon names, e.g. "search", "add", "close", "chevron". Omit to browse the full catalog.',
          ),
        curatedOnly: z
          .boolean()
          .optional()
          .describe('If true, only search/return curated/recommended icons. Defaults to false.'),
      },
    },
    async ({ query, curatedOnly }) => {
      const trimmedQuery = query?.trim();

      // No query → return full catalog with usage patterns and component mappings
      if (!trimmedQuery) {
        const icons = curatedOnly ? iconCatalog.curatedIcons : iconCatalog.allIcons;
        const payload = {
          usagePattern: iconCatalog.usagePattern,
          totalIcons: curatedOnly ? iconCatalog.curatedCount : iconCatalog.totalIcons,
          allIcons: curatedOnly ? undefined : iconCatalog.allIcons,
          curatedIcons: iconCatalog.curatedIcons,
          curatedCount: iconCatalog.curatedCount,
          ...(curatedOnly ? {} : { componentIconMappings: iconCatalog.componentIcons }),
          ...(curatedOnly ? { icons } : {}),
        };

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(payload, null, 2),
            },
          ],
        };
      }

      // Query provided → fuzzy search
      const lookup = curatedOnly ? curatedIconsLookup : allIconsLookup;
      const results = lookup.search(trimmedQuery);

      if (results.length === 0) {
        const scope = curatedOnly ? 'curated icons' : 'icons';
        return {
          content: [
            {
              type: 'text' as const,
              text: `No ${scope} found matching "${query}". Try a different search term, or call search_icons without a query to browse all icons.`,
            },
          ],
        };
      }

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(
              {
                query,
                curatedOnly: curatedOnly ?? false,
                resultCount: results.length,
                icons: results,
                usagePattern: iconCatalog.usagePattern,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );
}
