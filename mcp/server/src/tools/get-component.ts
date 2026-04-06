/**
 * `get_component` tool.
 *
 * Returns full metadata for a single component identified by name,
 * using fuzzy matching to tolerate typos.  Optionally includes
 * formatted usage examples with import statements and enum hints.
 * When the component has icon-related properties, includes contextual
 * icon usage guidance with correct sizing and color patterns.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput, ComponentMeta, IconCatalogOutput } from '../types';
import { PACKAGE_IMPORT_PATH } from '../constants';
import { createFuzzyComponentLookup } from '../utils/fuzzy-component-lookup';

/**
 * Build a formatted usage section for a component.
 */
function buildUsageSection(component: ComponentMeta, variant: string): string | null {
  const example = component.usageExamples[variant];
  if (!example) return null;

  const importStatement = `import '${PACKAGE_IMPORT_PATH}${component.name}';`;

  // Build type import statements for related enums/interfaces/constants
  const typeImports: string[] = [];
  if (component.relatedTypes && component.relatedTypes.length > 0) {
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
      enumHints.push(`// ${prop.name}: ${prop.options.map((o: string) => `'${o}'`).join(' | ')}`);
    }
  }

  const sections = [
    '// Import',
    importStatement,
    ...(typeImports.length > 0
      ? ['', '// Type imports (enums, interfaces, constants)', ...typeImports]
      : []),
    ...(enumHints.length > 0 ? ['', '// Property values', ...enumHints] : []),
    '',
    `// Usage (${variant})`,
    example,
  ];

  return sections.join('\n');
}

/**
 * Register the `get_component` tool on the given MCP server.
 *
 * @param server      - MCP server instance.
 * @param metadata    - Loaded component metadata catalog.
 * @param iconCatalog - Loaded icon catalog (optional, for icon usage context).
 */
export function registerGetComponent(
  server: McpServer,
  metadata: MetadataOutput,
  iconCatalog?: IconCatalogOutput,
): void {
  const lookup = createFuzzyComponentLookup(metadata.components);

  server.registerTool(
    'get_component',
    {
      description:
        'Get full details for a specific Enchanted Web Component including properties, structured events with detail payloads, slots, CSS parts, icons, composed child components, related types (enums, interfaces, constants), and usage examples with import statements and enum hints.',
      inputSchema: {
        name: z
          .string()
          .min(1, 'Component name must not be empty')
          .describe('Component name, e.g. "enchanted-button" or "button"'),
        includeUsage: z
          .boolean()
          .optional()
          .describe(
            'Include formatted usage examples with imports and enum hints. Defaults to true.',
          ),
        variant: z
          .enum(['basic', 'allStates'])
          .optional()
          .describe('Which usage example variant to include. Defaults to "basic".'),
      },
    },
    async ({ name, includeUsage, variant }) => {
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

      const parts: Array<{ type: 'text'; text: string }> = [
        {
          type: 'text' as const,
          text: JSON.stringify(component, null, 2),
        },
      ];

      // Append usage section unless explicitly disabled
      if (includeUsage !== false) {
        const selectedVariant = variant ?? 'basic';
        const usage = buildUsageSection(component, selectedVariant);
        if (usage) {
          parts.push({ type: 'text' as const, text: usage });
        }
      }

      // Append icon usage context if the component has an icon guide entry
      if (iconCatalog?.componentIconGuide) {
        const guide = iconCatalog.componentIconGuide[component.name];
        if (guide) {
          parts.push({
            type: 'text' as const,
            text: JSON.stringify(
              {
                iconUsageContext: {
                  ...guide,
                  defaultIconSize: iconCatalog.defaultIconSize,
                  defaultIconColor: iconCatalog.defaultIconColor,
                },
              },
              null,
              2,
            ),
          });
        }
      }

      return { content: parts };
    },
  );
}
