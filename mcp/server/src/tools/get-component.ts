/**
 * `get_component` tool.
 *
 * Returns full metadata for a single component identified by name,
 * using fuzzy matching to tolerate typos.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../types';
import { createFuzzyComponentLookup } from '../utils/fuzzy-component-lookup';

/**
 * Register the `get_component` tool on the given MCP server.
 *
 * @param server   - MCP server instance.
 * @param metadata - Loaded component metadata catalog.
 */
export function registerGetComponent(server: McpServer, metadata: MetadataOutput): void {
  const lookup = createFuzzyComponentLookup(metadata.components);

  server.registerTool(
    'get_component',
    {
      description:
        'Get full details for a specific Enchanted Web Component including properties, events, slots, CSS parts, icons, and usage examples',
      inputSchema: {
        name: z
          .string()
          .min(1, 'Component name must not be empty')
          .describe('Component name, e.g. "enchanted-button" or "button"'),
      },
    },
    async ({ name }) => {
      const trimmed = name.trim();
      if (!trimmed) {
        return {
          content: [{ type: 'text' as const, text: 'Component name must not be empty.' }],
          isError: true,
        };
      }

      const component = lookup.find(trimmed);

      if (!component) {
        const suggestions = lookup.suggest(trimmed);
        const hint =
          suggestions.length > 0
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
