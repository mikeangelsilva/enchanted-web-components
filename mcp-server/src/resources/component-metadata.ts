/**
 * MCP resource registrations.
 *
 * Exposes component metadata as browsable MCP resources:
 * - `enchanted://components`        – full catalog
 * - `enchanted://component/{name}`  – individual component by name
 */

import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../types';
import { RESOURCE_URI_COMPONENTS, RESOURCE_URI_COMPONENT_BY_NAME } from '../constants';
import { createFuzzyComponentLookup } from '../utils/fuzzy-component-lookup';

/**
 * Register component metadata resources on the given MCP server.
 *
 * @param server   - MCP server instance.
 * @param metadata - Loaded component metadata catalog.
 */
export function registerResources(server: McpServer, metadata: MetadataOutput): void {
  const lookup = createFuzzyComponentLookup(metadata.components);

  // Full metadata resource
  server.registerResource(
    'components-metadata',
    RESOURCE_URI_COMPONENTS,
    { description: 'Full Enchanted Web Components metadata catalog', mimeType: 'application/json' },
    async () => ({
      contents: [
        {
          uri: RESOURCE_URI_COMPONENTS,
          mimeType: 'application/json',
          text: JSON.stringify(metadata, null, 2),
        },
      ],
    }),
  );

  // Individual component resource template
  const componentTemplate = new ResourceTemplate(RESOURCE_URI_COMPONENT_BY_NAME, {
    list: undefined,
  });
  server.registerResource(
    'component-by-name',
    componentTemplate,
    { description: 'Get metadata for a specific component by name', mimeType: 'application/json' },
    async (uri, { name }) => {
      const nameStr = typeof name === 'string' ? name : '';
      const component = lookup.find(nameStr);

      if (!component) {
        const suggestions = lookup.suggest(nameStr);
        const hint = suggestions.length > 0 ? ` Did you mean: ${suggestions.join(', ')}?` : '';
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
