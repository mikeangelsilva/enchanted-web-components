import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../index.js';

export function registerGetComponent(server: McpServer, metadata: MetadataOutput) {
  server.registerTool(
    'get_component',
    {
      description: 'Get full details for a specific Enchanted Web Component including properties, events, slots, CSS parts, icons, and usage examples',
      inputSchema: { name: z.string().describe('Component name, e.g. "enchanted-button" or "button"') },
    },
    async ({ name }) => {
      const normalized = name.startsWith('enchanted-') ? name : `enchanted-${name}`;
      const component = metadata.components.find(
        (c) => c.name === normalized || c.tagName === normalized,
      );

      if (!component) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Component "${name}" not found. Use list_components to see all available components.`,
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(component, null, 2),
          },
        ],
      };
    },
  );
}
