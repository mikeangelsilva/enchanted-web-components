/**
 * `get_usage_example` tool.
 *
 * Returns HTML usage examples (with import statements) for a component,
 * optionally selecting a specific variant.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../types';
import { PACKAGE_IMPORT_PATH } from '../constants';
import { createFuzzyComponentLookup } from '../utils/fuzzy-component-lookup';

/**
 * Register the `get_usage_example` tool on the given MCP server.
 *
 * @param server   - MCP server instance.
 * @param metadata - Loaded component metadata catalog.
 */
export function registerGetUsageExample(server: McpServer, metadata: MetadataOutput): void {
  const lookup = createFuzzyComponentLookup(metadata.components);

  server.registerTool(
    'get_usage_example',
    {
      description: 'Get HTML usage examples for a specific Enchanted Web Component',
      inputSchema: {
        name: z
          .string()
          .min(1, 'Component name must not be empty')
          .describe('Component name, e.g. "enchanted-button" or "button"'),
        variant: z
          .enum(['basic', 'allStates'])
          .optional()
          .describe('Which usage example to return. Defaults to "basic"'),
      },
    },
    async ({ name, variant }) => {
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

      const selectedVariant = variant ?? 'basic';
      const example = component.usageExamples[selectedVariant];

      if (!example) {
        const available = Object.keys(component.usageExamples);
        return {
          content: [
            {
              type: 'text' as const,
              text: `No "${selectedVariant}" example available for ${component.name}. Available: ${available.join(', ') || 'none'}`,
            },
          ],
        };
      }

      const importStatement = `import '${PACKAGE_IMPORT_PATH}${component.name}';`;

      return {
        content: [
          {
            type: 'text' as const,
            text: [`// Import`, importStatement, '', `// Usage (${selectedVariant})`, example].join(
              '\n',
            ),
          },
        ],
      };
    },
  );
}
