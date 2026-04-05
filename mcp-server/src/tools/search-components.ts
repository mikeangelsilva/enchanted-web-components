import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../index.js';
import { createFuzzyComponentLookup } from '../utils/fuzzy-component-lookup.js';

export function registerSearchComponents(server: McpServer, metadata: MetadataOutput) {
  const lookup = createFuzzyComponentLookup(metadata.components);

  server.registerTool(
    'search_components',
    {
      description: 'Search Enchanted Web Components by name, description, property names, or category. Uses fuzzy matching for typo tolerance.',
      inputSchema: {
        query: z.string().describe('Search query to match against component names, descriptions, and properties'),
        category: z.string().optional().describe('Optional category filter, e.g. "Input", "Display", "Data display"'),
      },
    },
    async ({ query, category }) => {
      const results = lookup.search(query, category);

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              query,
              category: category ?? null,
              resultCount: results.length,
              results: results.map((c) => ({
                name: c.name,
                tagName: c.tagName,
                category: c.category,
                description: c.description,
                propertyCount: c.properties.length,
              })),
            }, null, 2),
          },
        ],
      };
    },
  );
}
