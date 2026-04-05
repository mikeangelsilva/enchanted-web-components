import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../index.js';

export function registerSearchComponents(server: McpServer, metadata: MetadataOutput) {
  server.registerTool(
    'search_components',
    {
      description: 'Search Enchanted Web Components by name, description, property names, or category',
      inputSchema: {
        query: z.string().describe('Search query to match against component names, descriptions, and properties'),
        category: z.string().optional().describe('Optional category filter, e.g. "Input", "Display", "Data display"'),
      },
    },
    async ({ query, category }) => {
      const q = query.toLowerCase();
      let results = metadata.components.filter((c) => {
        const searchable = [
          c.name,
          c.tagName,
          c.category,
          c.description,
          ...c.properties.map((p) => `${p.name} ${p.description}`),
          ...c.events.map((e) => e.name),
          ...c.slots,
        ].join(' ').toLowerCase();
        return searchable.includes(q);
      });

      if (category) {
        const cat = category.toLowerCase();
        results = results.filter((c) => c.category.toLowerCase().includes(cat));
      }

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
