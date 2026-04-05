import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../index.js';
import { createFuzzyComponentLookup } from '../utils/fuzzy-component-lookup.js';

export function registerGetComponent(server: McpServer, metadata: MetadataOutput) {
  const lookup = createFuzzyComponentLookup(metadata.components);

  server.registerTool(
    'get_component',
    {
      description: 'Get full details for a specific Enchanted Web Component including properties, events, slots, CSS parts, icons, and usage examples',
      inputSchema: { name: z.string().describe('Component name, e.g. "enchanted-button" or "button"') },
    },
    async ({ name }) => {
      const component = lookup.find(name);

      if (!component) {
        const suggestions = lookup.suggest(name);
        const hint = suggestions.length > 0
          ? ` Did you mean: ${suggestions.join(', ')}?`
          : ' Use list_components to see all available components.';
        return {
          content: [
            {
              type: 'text' as const,
              text: `Component "${name}" not found.${hint}`,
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
