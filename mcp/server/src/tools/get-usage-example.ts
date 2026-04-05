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

      // Build type import statements for related enums/interfaces/constants
      const typeImports: string[] = [];
      if (component.relatedTypes && component.relatedTypes.length > 0) {
        // Group by importPath
        const byPath = new Map<string, string[]>();
        for (const t of component.relatedTypes) {
          const names = byPath.get(t.importPath) ?? [];
          names.push(t.name);
          byPath.set(t.importPath, names);
        }
        for (const [path, names] of byPath) {
          typeImports.push(`import { ${names.join(', ')} } from '${path}';`);
        }
      }

      // Build enum value hints for properties with options
      const enumHints: string[] = [];
      for (const prop of component.properties) {
        if (prop.options && prop.options.length > 0 && prop.enumSource) {
          enumHints.push(
            `// ${prop.name}: ${prop.options.map((o: string) => `'${o}'`).join(' | ')}  (from ${prop.enumSource.enumName})`,
          );
        } else if (prop.options && prop.options.length > 0) {
          enumHints.push(
            `// ${prop.name}: ${prop.options.map((o: string) => `'${o}'`).join(' | ')}`,
          );
        }
      }

      const sections = [
        '// Import',
        importStatement,
        ...(typeImports.length > 0 ? ['', '// Type imports (enums, interfaces, constants)', ...typeImports] : []),
        ...(enumHints.length > 0 ? ['', '// Property values', ...enumHints] : []),
        '',
        `// Usage (${selectedVariant})`,
        example,
      ];

      return {
        content: [
          {
            type: 'text' as const,
            text: sections.join('\n'),
          },
        ],
      };
    },
  );
}
