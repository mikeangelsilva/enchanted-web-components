import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { IconCatalogOutput } from '../index.js';
import { createFuzzyIconLookup } from '../utils/fuzzy-icon-lookup.js';

export function registerSearchIcons(server: McpServer, iconCatalog: IconCatalogOutput) {
  const allIconsLookup = createFuzzyIconLookup(iconCatalog.allIcons);
  const curatedIconsLookup = createFuzzyIconLookup(iconCatalog.curatedIcons);

  server.registerTool(
    'search_icons',
    {
      description: 'Search Enchanted icons by name with fuzzy matching and typo tolerance. Returns ranked icon names matching the query.',
      inputSchema: {
        query: z.string().describe('Search query to match against icon names, e.g. "search", "add", "close", "chevron"'),
        curatedOnly: z.boolean().optional().describe('If true, only search curated/recommended icons. Defaults to false.'),
      },
    },
    async ({ query, curatedOnly }) => {
      const lookup = curatedOnly ? curatedIconsLookup : allIconsLookup;
      const results = lookup.search(query);

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              query,
              curatedOnly: curatedOnly ?? false,
              resultCount: results.length,
              icons: results,
              usagePattern: iconCatalog.usagePattern,
            }, null, 2),
          },
        ],
      };
    },
  );
}
