/**
 * `search_components` tool.
 *
 * Performs a multi-field fuzzy search across names, descriptions,
 * properties, and categories.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../types';
import { createFuzzyComponentLookup } from '../utils/fuzzy-component-lookup';

/**
 * Register the `search_components` tool on the given MCP server.
 *
 * @param server   - MCP server instance.
 * @param metadata - Loaded component metadata catalog.
 */
export function registerSearchComponents(server: McpServer, metadata: MetadataOutput): void {
  const lookup = createFuzzyComponentLookup(metadata.components);

  server.registerTool(
    'search_components',
    {
      description:
        'Search Enchanted Web Components by name, description, property names, or category. Uses fuzzy matching for typo tolerance.',
      inputSchema: {
        query: z
          .string()
          .min(1, 'Search query must not be empty')
          .describe('Search query to match against component names, descriptions, and properties'),
        category: z
          .string()
          .optional()
          .describe('Optional category filter, e.g. "Input", "Display", "Data display"'),
      },
    },
    async ({ query, category }) => {
      const trimmed = query.trim();
      if (!trimmed) {
        return {
          content: [{ type: 'text' as const, text: 'Search query must not be empty.' }],
          isError: true,
        };
      }

      const results = lookup.search(trimmed, category?.trim() || undefined);

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(
              {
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
