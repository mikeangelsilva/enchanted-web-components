import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MetadataOutput } from '../index.js';

export function registerGetUsageExample(server: McpServer, metadata: MetadataOutput) {
  server.registerTool(
    'get_usage_example',
    {
      description: 'Get HTML usage examples for a specific Enchanted Web Component',
      inputSchema: {
        name: z.string().describe('Component name, e.g. "enchanted-button" or "button"'),
        variant: z.enum(['basic', 'allStates']).optional().describe('Which usage example to return. Defaults to "basic"'),
      },
    },
    async ({ name, variant }) => {
      const normalized = name.startsWith('enchanted-') ? name : `enchanted-${name}`;
      const component = metadata.components.find(
        (c) => c.name === normalized || c.tagName === normalized,
      );

      if (!component) {
        return {
          content: [
            {
              type: 'text' as const,
              text: `Component "${name}" not found. Use list_components to see all available components.`,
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

      const importStatement = `import '@hcl-software/enchanted-web-components/dist/components/ac/${component.name}';`;

      return {
        content: [
          {
            type: 'text' as const,
            text: [
              `// Import`,
              importStatement,
              '',
              `// Usage (${selectedVariant})`,
              example,
            ].join('\n'),
          },
        ],
      };
    },
  );
}
