/**
 * `use_component` MCP prompt.
 *
 * Generates a structured, human-readable prompt that describes how to
 * correctly use a specific Enchanted Web Component, including import
 * statements, properties, events, slots, and usage examples.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../types';
import { COMPONENT_PREFIX, PACKAGE_IMPORT_PATH } from '../constants';

/**
 * Register the `use_component` prompt on the given MCP server.
 *
 * @param server   - MCP server instance to register the prompt on.
 * @param metadata - Loaded component metadata catalog.
 */
export function registerUseComponentPrompt(server: McpServer, metadata: MetadataOutput): void {
  server.registerPrompt(
    'use_component',
    {
      description:
        'Generate a structured prompt for using a specific Enchanted Web Component correctly',
      argsSchema: {
        name: z
          .string()
          .min(1, 'Component name must not be empty')
          .describe('Component name, e.g. "enchanted-button" or "button"'),
        context: z
          .string()
          .optional()
          .describe('Additional context about how the component will be used'),
      },
    },
    async ({ name, context }) => {
      const trimmed = name.trim();
      if (!trimmed) {
        return {
          messages: [
            {
              role: 'user' as const,
              content: {
                type: 'text' as const,
                text: 'Component name must not be empty. Provide a name like "enchanted-button" or "button".',
              },
            },
          ],
        };
      }

      const normalized = trimmed.startsWith(COMPONENT_PREFIX)
        ? trimmed
        : `${COMPONENT_PREFIX}${trimmed}`;
      const component = metadata.components.find(
        (c) => c.name === normalized || c.tagName === normalized,
      );

      if (!component) {
        return {
          messages: [
            {
              role: 'user' as const,
              content: {
                type: 'text' as const,
                text: `Component "${name}" not found. Available components: ${metadata.components.map((c) => c.name).join(', ')}`,
              },
            },
          ],
        };
      }

      const promptText = buildPromptText(component, metadata, context);

      return {
        messages: [
          {
            role: 'user' as const,
            content: {
              type: 'text' as const,
              text: promptText,
            },
          },
        ],
      };
    },
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Assemble the full markdown prompt describing a component.
 *
 * @param component - The resolved component metadata.
 * @param metadata  - Top-level metadata (for package name / version).
 * @param context   - Optional user-supplied context string.
 * @returns Multi-line markdown string.
 */
function buildPromptText(
  component: MetadataOutput['components'][number],
  metadata: MetadataOutput,
  context?: string,
): string {
  return [
    `# Using ${component.name}`,
    '',
    `**Tag**: \`<${component.tagName}>\``,
    `**Category**: ${component.category}`,
    `**Package**: ${metadata.packageName}@${metadata.version}`,
    '',
    component.description ? `## Description\n${component.description}` : '',
    '',
    `## Import`,
    '```typescript',
    `import '${PACKAGE_IMPORT_PATH}${component.name}';`,
    '```',
    '',
    '## Properties',
    ...component.properties.map(
      (p) =>
        `- **${p.name}** (\`${p.type}\`)${p.default ? ` = \`${p.default}\`` : ''}: ${p.description || 'No description'}`,
    ),
    '',
    component.events.length > 0 ? '## Events' : '',
    ...component.events.map((e) => {
      const detailStr =
        e.detail && e.detail.length > 0
          ? `: \`{ ${e.detail.map((d) => `${d.name}: ${d.type}`).join(', ')} }\``
          : '';
      return `- **${e.name}**${detailStr}`;
    }),
    '',
    component.slots.length > 0 ? '## Slots' : '',
    ...component.slots.map((s) => `- \`${s}\``),
    '',
    component.icons.length > 0
      ? `## Icons Used\n${component.icons.map((i) => `- ${i}`).join('\n')}`
      : '',
    '',
    component.usageExamples.basic
      ? `## Basic Usage\n\`\`\`html\n${component.usageExamples.basic}\n\`\`\``
      : '',
    '',
    context ? `## Context\n${context}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
