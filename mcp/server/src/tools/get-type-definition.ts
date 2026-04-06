/**
 * `get_type_definition` tool.
 *
 * Returns the full definition for an Enchanted type symbol (enum,
 * interface, constant) including import path, members/properties,
 * and back-references to components that use it.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { TypeIndexOutput } from '../types';
import { createFuzzyTypeLookup } from '../utils/fuzzy-type-lookup';

/**
 * Register the `get_type_definition` tool on the given MCP server.
 *
 * @param server    - MCP server instance.
 * @param typeIndex - Loaded global type index.
 */
export function registerGetTypeDefinition(server: McpServer, typeIndex: TypeIndexOutput): void {
  const lookup = createFuzzyTypeLookup(typeIndex);

  server.registerTool(
    'get_type_definition',
    {
      description:
        'Get the full definition for an Enchanted type, enum, interface, or constant including import path, members or properties, and the components that reference it. Use this to resolve symbol names found in event payloads, property types, or component APIs without inspecting source code.',
      inputSchema: {
        name: z
          .string()
          .min(1, 'Type name must not be empty')
          .describe(
            'Type / enum / interface / constant name, e.g. "EnchantedInputFieldType", "BUTTON_VARIANT", "ActionColumn"',
          ),
        kind: z
          .enum(['enum', 'interface', 'constant', 'any'])
          .optional()
          .describe('Filter by kind. Defaults to "any" (match any kind).'),
      },
    },
    async ({ name, kind }) => {
      const trimmed = name.trim();
      if (!trimmed) {
        return {
          content: [{ type: 'text' as const, text: 'Type name must not be empty.' }],
          isError: true,
        };
      }

      const entry = lookup.find(trimmed);

      if (!entry || (kind && kind !== 'any' && entry.definition.kind !== kind)) {
        const suggestions = lookup.suggest(trimmed);
        const hint =
          suggestions.length > 0
            ? ` Did you mean: ${suggestions.join(', ')}?`
            : ' Use search_components or get_component to find related types for a component.';
        return {
          content: [
            {
              type: 'text' as const,
              text: `Type "${name}" not found.${hint}`,
            },
          ],
          isError: true,
        };
      }

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(entry, null, 2),
          },
        ],
      };
    },
  );
}
