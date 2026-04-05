import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../index.js';

export function registerGetIconUsage(server: McpServer, metadata: MetadataOutput) {
  server.registerTool(
    'get_icon_usage',
    {
      description: 'Get the Enchanted icon catalog and usage patterns. Optionally filter icons by name.',
      inputSchema: {
        query: z.string().optional().describe('Optional search query to filter icon names'),
      },
    },
    async ({ query }) => {
      let icons = metadata.iconCatalog.curated ?? [];

      if (query) {
        const q = query.toLowerCase();
        icons = icons.filter((icon: string) => icon.toLowerCase().includes(q));
      }

      // Gather per-component icon mappings
      const componentIcons: Record<string, string[]> = {};
      for (const c of metadata.components) {
        if (c.icons.length > 0) {
          componentIcons[c.name] = c.icons;
        }
      }

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              usagePattern: metadata.iconUsagePattern,
              curatedIcons: icons,
              curatedCount: icons.length,
              componentIconMappings: componentIcons,
            }, null, 2),
          },
        ],
      };
    },
  );
}
