/**
 * `search_icons` tool.
 *
 * Searches icon names with fuzzy matching and typo tolerance, returning
 * a ranked list of matches.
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
        'Search Enchanted icons by name with fuzzy matching and typo tolerance. Returns ranked icon names matching the query.',
      inputSchema: {
        query: z
          .string()
          .min(1, 'Search query must not be empty')
          .describe(
            'Search query to match against icon names, e.g. "search", "add", "close", "chevron"',
          ),
        curatedOnly: z
          .boolean()
          .optional()
          .describe('If true, only search curated/recommended icons. Defaults to false.'),
      },
    },
    async ({ query, curatedOnly }) => {
      const trimmed = query.trim();
      if (!trimmed) {
        return {
          content: [{ type: 'text' as const, text: 'Search query must not be empty.' }],
          isError: true,
        };
      }

      const lookup = curatedOnly ? curatedIconsLookup : allIconsLookup;
      const results = lookup.search(trimmed);

      if (results.length === 0) {
        const scope = curatedOnly ? 'curated icons' : 'icons';
        return {
          content: [
            {
              type: 'text' as const,
              text: `No ${scope} found matching "${query}". Try a different search term, or use get_icon_usage without a query to browse all icons.`,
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
