import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ComponentMeta, MetadataOutput } from '../index.js';

export function registerListComponents(server: McpServer, metadata: MetadataOutput) {
  server.registerTool(
    'list_components',
    {
      description: 'List all available Enchanted Web Components with their tag names and categories',
    },
    async () => {
      const list = metadata.components.map((c: ComponentMeta) => ({
        name: c.name,
        tagName: c.tagName,
        category: c.category,
        propertyCount: c.properties.length,
        eventCount: c.events.length,
      }));

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              packageName: metadata.packageName,
              version: metadata.version,
              totalComponents: metadata.totalComponents,
              components: list,
            }, null, 2),
          },
        ],
      };
    },
  );
}
