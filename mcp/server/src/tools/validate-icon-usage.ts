/**
 * `validate_icon_usage` tool.
 *
 * Validates that an icon tag name used in a template matches a registered
 * custom element tag name from the icon catalog.  When the tag is invalid,
 * returns fuzzy suggestions for the correct tag name along with corrected
 * import paths.
 *
 * This tool prevents the common mistake of using directory-style names
 * (e.g. `<icon-user--follow>`) when the actual registered tag uses
 * single hyphens (`<icon-user-follow>`).
 */

import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { IconCatalogOutput } from '../types';
import { createFuzzyIconLookup } from '../utils/fuzzy-icon-lookup';
import { DEFAULT_MAX_SUGGESTIONS } from '../constants';

/** Suggestion returned when a tag name is invalid. */
interface IconSuggestion {
  /** Corrected tag name. */
  tagName: string;
  /** Directory name for the import path. */
  directoryName: string;
  /** Full import statement. */
  importPath: string;
  /** Ready-to-use HTML tag. */
  renderTag: string;
}

/**
 * Register the `validate_icon_usage` tool on the given MCP server.
 *
 * @param server      - MCP server instance.
 * @param iconCatalog - Loaded icon catalog.
 */
export function registerValidateIconUsage(
  server: McpServer,
  iconCatalog: IconCatalogOutput,
): void {
  // Build reverse map: tag name → directory name
  const tagToDir = new Map<string, string>();
  for (const [dir, tag] of Object.entries(iconCatalog.iconTagMap)) {
    tagToDir.set(tag, dir);
  }

  // Build a tag-name-based lookup for fuzzy matching invalid tags
  const tagNames = Object.values(iconCatalog.iconTagMap);
  const tagLookup = createFuzzyIconLookup(tagNames, {});

  server.registerTool(
    'validate_icon_usage',
    {
      description:
        'Validate an icon custom element tag name against the registered icon catalog. ' +
        'Returns whether the tag is valid and, if not, suggests the correct tag name with ' +
        'import path. Use this to catch mismatches between directory names (import paths) ' +
        'and actual registered tag names (e.g. "icon-user--follow" is invalid, the correct ' +
        'tag is "icon-user-follow").',
      inputSchema: {
        tagName: z
          .string()
          .min(1)
          .describe(
            'The custom element tag name to validate, e.g. "icon-user-follow" or ' +
            '"icon-user--follow". Do not include angle brackets.',
          ),
      },
    },
    async ({ tagName }) => {
      const trimmed = tagName.trim().toLowerCase();

      // Check exact match against registered tag names
      if (tagToDir.has(trimmed)) {
        const dir = tagToDir.get(trimmed)!;
        return {
          content: [
            {
              type: 'text' as const,
              text: JSON.stringify(
                {
                  valid: true,
                  tagName: trimmed,
                  directoryName: dir,
                  importPath: `@hcl-software/enchanted-icons-web-component/dist/carbon/es/${dir}`,
                  renderTag: `<${trimmed}></${trimmed}>`,
                  defaultSize: iconCatalog.defaultIconSize,
                },
                null,
                2,
              ),
            },
          ],
        };
      }

      // Not found — fuzzy match against known tag names
      const suggestions: IconSuggestion[] = [];
      const fuzzyResults = tagLookup.search(trimmed);

      for (const matchedTag of fuzzyResults.slice(0, DEFAULT_MAX_SUGGESTIONS)) {
        const dir = tagToDir.get(matchedTag);
        if (dir) {
          suggestions.push({
            tagName: matchedTag,
            directoryName: dir,
            importPath: `@hcl-software/enchanted-icons-web-component/dist/carbon/es/${dir}`,
            renderTag: `<${matchedTag}></${matchedTag}>`,
          });
        }
      }

      // Also try matching against directory names via the main catalog
      if (suggestions.length === 0) {
        const dirLookup = createFuzzyIconLookup(
          iconCatalog.allIcons,
          iconCatalog.iconTagMap,
        );
        const dirResults = dirLookup.search(trimmed);

        for (const dir of dirResults.slice(0, DEFAULT_MAX_SUGGESTIONS)) {
          const resolvedTag = iconCatalog.iconTagMap[dir];
          if (resolvedTag) {
            suggestions.push({
              tagName: resolvedTag,
              directoryName: dir,
              importPath: `@hcl-software/enchanted-icons-web-component/dist/carbon/es/${dir}`,
              renderTag: `<${resolvedTag}></${resolvedTag}>`,
            });
          }
        }
      }

      const message =
        suggestions.length > 0
          ? `Tag "${tagName}" is not a registered icon. Did you mean one of these?`
          : `Tag "${tagName}" is not a registered icon and no similar tags were found. ` +
            'Use search_icons to browse available icons.';

      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(
              {
                valid: false,
                queriedTag: tagName,
                message,
                suggestions,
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
