import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

import { registerListComponents } from './tools/list-components.js';
import { registerGetComponent } from './tools/get-component.js';
import { registerSearchComponents } from './tools/search-components.js';
import { registerGetUsageExample } from './tools/get-usage-example.js';
import { registerGetIconUsage } from './tools/get-icon-usage.js';
import { registerSearchIcons } from './tools/search-icons.js';
import { registerResources } from './resources/component-metadata.js';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface PropertyMeta {
  name: string;
  type: string;
  default: string;
  description: string;
  category: string;
  control: string;
  options?: string[];
  reflect?: boolean;
}

export interface EventMeta {
  name: string;
  detail: string;
}

export interface ComponentMeta {
  name: string;
  tagName: string;
  category: string;
  description: string;
  properties: PropertyMeta[];
  events: EventMeta[];
  slots: string[];
  cssParts: string[];
  icons: string[];
  usageExamples: Record<string, string>;
}

export interface MetadataOutput {
  packageName: string;
  version: string;
  generatedAt: string;
  totalComponents: number;
  components: ComponentMeta[];
}

export interface IconCatalogOutput {
  generatedAt: string;
  totalIcons: number;
  curatedCount: number;
  allIcons: string[];
  curatedIcons: string[];
  componentIcons: Record<string, string[]>;
  usagePattern: {
    importPattern: string;
    renderPattern: string;
    svgIconPattern: string;
  };
}

// ─── Load Metadata ──────────────────────────────────────────────────────────

async function loadMetadata(): Promise<MetadataOutput> {
  const metadataPath = join(import.meta.dir, 'data', 'components-metadata.json');
  const content = await readFile(metadataPath, 'utf-8');
  return JSON.parse(content) as MetadataOutput;
}

async function loadIconCatalog(): Promise<IconCatalogOutput> {
  const catalogPath = join(import.meta.dir, 'data', 'icon-catalog.json');
  const content = await readFile(catalogPath, 'utf-8');
  return JSON.parse(content) as IconCatalogOutput;
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const metadata = await loadMetadata();
  const iconCatalog = await loadIconCatalog();

  const server = new McpServer({
    name: 'enchanted-web-components',
    version: metadata.version,
  }, {
    capabilities: {
      tools: {},
      resources: {},
      prompts: {},
    },
  });

  // Register tools
  registerListComponents(server, metadata);
  registerGetComponent(server, metadata);
  registerSearchComponents(server, metadata);
  registerGetUsageExample(server, metadata);
  registerGetIconUsage(server, iconCatalog);
  registerSearchIcons(server, iconCatalog);

  // Register resources
  registerResources(server, metadata);

  // Register prompts
  server.registerPrompt(
    'use_component',
    {
      description: 'Generate a structured prompt for using a specific Enchanted Web Component correctly',
      argsSchema: {
        name: z.string().describe('Component name, e.g. "enchanted-button" or "button"'),
        context: z.string().optional().describe('Additional context about how the component will be used'),
      },
    },
    async ({ name, context }) => {
      const normalized = name.startsWith('enchanted-') ? name : `enchanted-${name}`;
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

      const promptText = [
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
        `import '@hcl-software/enchanted-web-components/dist/components/ac/${component.name}';`,
        '```',
        '',
        '## Properties',
        ...component.properties.map((p) =>
          `- **${p.name}** (\`${p.type}\`)${p.default ? ` = \`${p.default}\`` : ''}: ${p.description || 'No description'}`,
        ),
        '',
        component.events.length > 0 ? '## Events' : '',
        ...component.events.map((e) =>
          `- **${e.name}**${e.detail ? `: \`{ ${e.detail} }\`` : ''}`,
        ),
        '',
        component.slots.length > 0 ? '## Slots' : '',
        ...component.slots.map((s) => `- \`${s}\``),
        '',
        component.icons.length > 0 ? `## Icons Used\n${component.icons.map((i) => `- ${i}`).join('\n')}` : '',
        '',
        component.usageExamples.basic ? `## Basic Usage\n\`\`\`html\n${component.usageExamples.basic}\n\`\`\`` : '',
        '',
        context ? `## Context\n${context}` : '',
      ].filter(Boolean).join('\n');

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

  // Connect via stdio
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Failed to start MCP server:', err);
  process.exit(1);
});
