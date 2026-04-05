import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../index.js';
import { createFuzzyComponentLookup } from '../utils/fuzzy-component-lookup.js';

export function registerResources(server: McpServer, metadata: MetadataOutput) {
  const lookup = createFuzzyComponentLookup(metadata.components);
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
      const nameStr = typeof name === 'string' ? name : '';
      const component = lookup.find(nameStr);

      console.error(`component', name: ${nameStr}, found: ${JSON.stringify(component)}`); // Debug log

      if (!component) {
        const suggestions = lookup.suggest(nameStr);
        const hint = suggestions.length > 0
          ? ` Did you mean: ${suggestions.join(', ')}?`
          : '';
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: 'text/plain',
              text: `Component "${name}" not found.${hint}`,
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
