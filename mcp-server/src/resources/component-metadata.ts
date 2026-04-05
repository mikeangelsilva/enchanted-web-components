import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../index.js';

export function registerResources(server: McpServer, metadata: MetadataOutput) {
  // Full metadata resource
  server.registerResource(
    'components-metadata',
    'enchanted://components',
    { description: 'Full Enchanted Web Components metadata catalog', mimeType: 'application/json' },
    async () => ({
      contents: [
        {
          uri: 'enchanted://components',
          mimeType: 'application/json',
          text: JSON.stringify(metadata, null, 2),
        },
      ],
    }),
  );

  // Individual component resource template
  const componentTemplate = new ResourceTemplate('enchanted://component/{name}', { list: undefined });
  server.registerResource(
    'component-by-name',
    componentTemplate,
    { description: 'Get metadata for a specific component by name', mimeType: 'application/json' },
    async (uri, { name }) => {
      const normalized = typeof name === 'string'
        ? (name.startsWith('enchanted-') ? name : `enchanted-${name}`)
        : '';
      const component = metadata.components.find(
        (c) => c.name === normalized || c.tagName === normalized,
      );

      if (!component) {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: 'text/plain',
              text: `Component "${name}" not found.`,
            },
          ],
        };
      }

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(component, null, 2),
          },
        ],
      };
    },
  );
}
