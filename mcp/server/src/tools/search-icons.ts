/**
 * `search_icons` tool.
 *
 * Searches icon names with fuzzy matching and typo tolerance, returning
 * a ranked list of matches with resolved custom element tag names.
 * When called without a query, returns the full icon catalog, curated
 * icons, usage patterns, and component-to-icon mappings.
 *
 * Each result includes the directory name (for imports) and the actual
 * registered tag name (for rendering), preventing mismatches between
 * import paths and template tag names.
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { IconCatalogOutput } from '../types';
import { createFuzzyIconLookup } from '../utils/fuzzy-icon-lookup';

/** Per-icon detail with resolved tag name and ready-to-use code snippets. */
interface IconDetail {
  /** Icon directory name (used in import paths), e.g. `"user--follow"`. */
  name: string;
  /** Registered custom element tag name, e.g. `"icon-user-follow"`. */
  tagName: string;
  /** Full import statement. */
  importPath: string;
  /** HTML tag for rendering, e.g. `"<icon-user-follow></icon-user-follow>"`. */
  renderTag: string;
}

/**
 * Build an {@link IconDetail} object for a given icon directory name.
 */
function buildIconDetail(
  iconName: string,
  iconCatalog: IconCatalogOutput,
): IconDetail {
  const tagName =
    iconCatalog.iconTagMap[iconName] ?? `icon-${iconName.replace(/--/g, '-')}`;
  return {
    name: iconName,
    tagName,
    importPath: `@hcl-software/enchanted-icons-web-component/dist/carbon/es/${iconName}`,
    renderTag: `<${tagName}></${tagName}>`,
  };
}

/**
 * Register the `search_icons` tool on the given MCP server.
 *
 * @param server      - MCP server instance.
 * @param iconCatalog - Loaded icon catalog.
 */
export function registerSearchIcons(server: McpServer, iconCatalog: IconCatalogOutput): void {
  const allIconsLookup = createFuzzyIconLookup(
    iconCatalog.allIcons,
    iconCatalog.iconTagMap,
  );
  const curatedIconsLookup = createFuzzyIconLookup(
    iconCatalog.curatedIcons,
    iconCatalog.iconTagMap,
  );

  server.registerTool(
    'search_icons',
    {
      description:
        'Search or browse Enchanted icons. Returns fuzzy-matched icon names with resolved ' +
        'custom element tag names and usage patterns. Without a query, returns the full icon ' +
        'catalog. Each result includes the correct tag name for rendering — do NOT assume ' +
        'the directory name equals the tag name (e.g. directory "user--follow" registers as ' +
        'tag "icon-user-follow").',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe(
            'Search query to match against icon names or tag names, e.g. "search", "add", ' +
            '"close", "icon-user-follow". Omit to browse the full catalog.',
          ),
        curatedOnly: z
          .boolean()
          .optional()
          .describe('If true, only search/return curated/recommended icons. Defaults to false.'),
      },
    },
    async ({ query, curatedOnly }) => {
      const trimmedQuery = query?.trim();

      // No query → return full catalog with usage patterns and component mappings
      if (!trimmedQuery) {
        const icons = curatedOnly ? iconCatalog.curatedIcons : iconCatalog.allIcons;
        const iconDetails = icons.map((name) => buildIconDetail(name, iconCatalog));
        const payload = {
          usagePattern: iconCatalog.usagePattern,
          defaultIconSize: iconCatalog.defaultIconSize,
          defaultIconColor: iconCatalog.defaultIconColor,
          iconPrefixNote: iconCatalog.iconPrefixNote,
          componentIconGuide: iconCatalog.componentIconGuide,
          totalIcons: curatedOnly ? iconCatalog.curatedCount : iconCatalog.totalIcons,
          allIcons: curatedOnly ? undefined : iconCatalog.allIcons,
          curatedIcons: iconCatalog.curatedIcons,
          curatedCount: iconCatalog.curatedCount,
          iconDetails,
          ...(curatedOnly ? {} : { componentIconMappings: iconCatalog.componentIcons }),
        };

        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(payload, null, 2),
            },
          ],
        };
      }

      // Query provided → fuzzy search
      const lookup = curatedOnly ? curatedIconsLookup : allIconsLookup;
      const results = lookup.search(trimmedQuery);

      if (results.length === 0) {
        const scope = curatedOnly ? 'curated icons' : 'icons';
        return {
          content: [
            {
              type: 'text' as const,
              text: `No ${scope} found matching "${query}". Try a different search term, or call search_icons without a query to browse all icons.`,
            },
          ],
        };
      }

      const iconDetails = results.map((name) => buildIconDetail(name, iconCatalog));

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(
              {
                query,
                curatedOnly: curatedOnly ?? false,
                resultCount: results.length,
                icons: results,
                iconDetails,
                defaultIconSize: iconCatalog.defaultIconSize,
                iconPrefixNote: iconCatalog.iconPrefixNote,
                usagePattern: iconCatalog.usagePattern,
                componentIconGuide: iconCatalog.componentIconGuide,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );
}
