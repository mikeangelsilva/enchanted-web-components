/**
 * `get_icon_svg` tool.
 *
 * Extracts the raw SVG markup from a Carbon icon descriptor and returns it
 * in multiple formats: raw SVG string, SVG with black fill (for imgurl use
 * with CSS filter recoloring), and base64 data URIs ready for direct use
 * in component properties that expect string URLs.
 *
 * This tool is essential for components like `enchanted-data-grid-generic`
 * where `actions[].icon` is typed as `string` (URL), not `TemplateResult`.
 * Instead of manually extracting SVG paths from icon JS files, use this
 * tool to get a ready-to-use data URI.
 */

import { z } from 'zod';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { IconCatalogOutput } from '../types';
import { createFuzzyIconLookup } from '../utils/fuzzy-icon-lookup';

// ─── Carbon Icon Descriptor ─────────────────────────────────────────────────

/** Shape of a Carbon icon descriptor object exported from `@carbon/icons`. */
interface CarbonIconDescriptor {
  elem: string;
  attrs: Record<string, string | number>;
  content?: CarbonIconDescriptor[];
  name?: string;
  size?: number;
}

/**
 * Convert a Carbon icon descriptor to an SVG string.
 *
 * @param descriptor - Parsed Carbon icon descriptor.
 * @param options    - Optional overrides for fill color and dimensions.
 */
function descriptorToSvg(
  descriptor: CarbonIconDescriptor,
  options?: { fill?: string; width?: number; height?: number },
): string {
  function renderElement(el: CarbonIconDescriptor): string {
    const attrs = { ...el.attrs };

    // Apply overrides on the root <svg> element
    if (el.elem === 'svg') {
      if (options?.fill) attrs.fill = options.fill;
      if (options?.width !== undefined) attrs.width = options.width;
      if (options?.height !== undefined) attrs.height = options.height;
      attrs.preserveAspectRatio = 'xMidYMid';
    }

    const attrStr = Object.entries(attrs)
      .map(([k, v]) => `${k}="${String(v)}"`)
      .join(' ');

    const children = (el.content || []).map(renderElement).join('');
    if (children) {
      return `<${el.elem} ${attrStr}>${children}</${el.elem}>`;
    }
    return `<${el.elem} ${attrStr}/>`;
  }

  return renderElement(descriptor);
}

/**
 * Convert an SVG string to a base64 data URI.
 */
function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/**
 * Parse a Carbon icon descriptor from a JS module file.
 *
 * Handles the format: `var _32 = { "elem": "svg", ... }; export { _32 as default };`
 */
function parseIconDescriptor(jsContent: string): CarbonIconDescriptor | null {
  // Match the object literal assigned to var _NN
  const match = jsContent.match(/var\s+_\d+\s*=\s*(\{[\s\S]*?\});\s*\n/);
  if (!match) return null;

  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

// ─── Tool Registration ──────────────────────────────────────────────────────

/**
 * Register the `get_icon_svg` tool on the given MCP server.
 *
 * @param server      - MCP server instance.
 * @param iconCatalog - Loaded icon catalog.
 */
export function registerGetIconSvg(
  server: McpServer,
  iconCatalog: IconCatalogOutput,
): void {
  // Build reverse map: tag name → directory name
  const tagToDir = new Map<string, string>();
  for (const [dir, tag] of Object.entries(iconCatalog.iconTagMap)) {
    tagToDir.set(tag, dir);
  }

  const fuzzyLookup = createFuzzyIconLookup(
    iconCatalog.allIcons,
    iconCatalog.iconTagMap,
  );

  // Resolve path to @carbon/icons/es/ relative to dist/
  // dist/ → server/ → mcp/ → workspace root → node_modules/...
  const CARBON_ICONS_DIR = join(
    import.meta.dir,
    '..', '..', '..', '..',
    'node_modules/@carbon/icons/es',
  );

  server.registerTool(
    'get_icon_svg',
    {
      description:
        'Extract raw SVG markup from an icon and return it as a string and base64 data URI. ' +
        'ESSENTIAL for components that require string URLs for icons, not TemplateResult: ' +
        'enchanted-data-grid-generic actions[].icon, enchanted-avatar iconUrl, ' +
        'enchanted-link imgurl. The returned dataUri.blackFill can be used directly as the ' +
        'icon/imgurl value. For components with CSS filter recoloring (enchanted-button, ' +
        'enchanted-icon-button), use blackFill — the CSS filter converts black to themed blue. ' +
        'For components without CSS filter (enchanted-link, enchanted-avatar), use customFill ' +
        'with the desired color.',
      inputSchema: {
        name: z
          .string()
          .min(1)
          .describe(
            'Icon name: directory name (e.g. "edit", "trash-can", "user--follow"), ' +
            'tag name (e.g. "icon-edit"), or descriptive query (e.g. "delete", "search").',
          ),
        fill: z
          .string()
          .optional()
          .describe(
            'Custom fill color for the SVG. Defaults to "#000000" (black). ' +
            'Use black for imgurl in components with CSS filter recoloring ' +
            '(enchanted-button, enchanted-icon-button, enchanted-data-grid-generic actions). ' +
            'For components without CSS filter, specify the desired color directly (e.g. "#0550DC").',
          ),
        size: z
          .number()
          .optional()
          .describe(
            'Override icon width and height in pixels. Default is 16 (suitable for most component contexts).',
          ),
      },
    },
    async ({ name, fill, size }) => {
      const trimmed = name.trim();

      // ── Resolve to directory name ──────────────────────────────────────
      let dirName: string | undefined;

      // Direct directory name match
      if (iconCatalog.allIcons.includes(trimmed)) {
        dirName = trimmed;
      }
      // Exact tag name match
      else if (tagToDir.has(trimmed)) {
        dirName = tagToDir.get(trimmed);
      }
      // Tag name without icon- prefix
      else if (tagToDir.has(`icon-${trimmed}`)) {
        dirName = tagToDir.get(`icon-${trimmed}`);
      }
      // Fuzzy search fallback
      else {
        const results = fuzzyLookup.search(trimmed);
        if (results.length > 0) {
          dirName = results[0];
        }
      }

      if (!dirName) {
        return {
          content: [{
            type: 'text' as const,
            text: `No icon found matching "${name}". Use search_icons to browse available icons.`,
          }],
          isError: true,
        };
      }

      const tagName =
        iconCatalog.iconTagMap[dirName] ?? `icon-${dirName.replace(/--/g, '-')}`;

      // ── Read Carbon icon descriptor ────────────────────────────────────
      const iconPath = join(CARBON_ICONS_DIR, dirName, '32.js');

      if (!existsSync(iconPath)) {
        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              icon: { name: dirName, tagName },
              error:
                'Carbon icon descriptor not found. The @carbon/icons package may not be installed.',
              fallback:
                `Use the tag name directly in html templates: html\`<${tagName}></${tagName}>\``,
            }, null, 2),
          }],
          isError: true,
        };
      }

      let jsContent: string;
      try {
        jsContent = await readFile(iconPath, 'utf-8');
      } catch (err) {
        return {
          content: [{
            type: 'text' as const,
            text: `Failed to read icon file: ${err instanceof Error ? err.message : String(err)}`,
          }],
          isError: true,
        };
      }

      const descriptor = parseIconDescriptor(jsContent);
      if (!descriptor) {
        return {
          content: [{
            type: 'text' as const,
            text: 'Failed to parse icon descriptor. The file format may have changed.',
          }],
          isError: true,
        };
      }

      // ── Generate SVG variants ──────────────────────────────────────────
      const iconSize = size ?? 16;
      const fillColor = fill ?? '#000000';

      const svgRaw = descriptorToSvg(descriptor, {
        width: iconSize,
        height: iconSize,
      });
      const svgBlackFill = descriptorToSvg(descriptor, {
        fill: '#000000',
        width: iconSize,
        height: iconSize,
      });
      const svgCustomFill =
        fillColor !== '#000000'
          ? descriptorToSvg(descriptor, {
              fill: fillColor,
              width: iconSize,
              height: iconSize,
            })
          : undefined;

      const dataUriBlack = svgToDataUri(svgBlackFill);
      const dataUriCustom = svgCustomFill ? svgToDataUri(svgCustomFill) : undefined;

      // ── Build response ─────────────────────────────────────────────────
      const result = {
        icon: {
          name: dirName,
          tagName,
          importPath:
            `@hcl-software/enchanted-icons-web-component/dist/carbon/es/${dirName}`,
        },
        svg: {
          raw: svgRaw,
          blackFill: svgBlackFill,
          ...(svgCustomFill ? { customFill: svgCustomFill } : {}),
        },
        dataUri: {
          blackFill: dataUriBlack,
          ...(dataUriCustom ? { customFill: dataUriCustom } : {}),
        },
        size: iconSize,
        usage: {
          asTemplateResult:
            `html\`<${tagName}></${tagName}>\``,
          asImgUrl:
            'Use the dataUri.blackFill value directly as the imgurl or actions[].icon property value.',
          cssFilterNote:
            'When used as imgurl in enchanted-button, enchanted-icon-button, or ' +
            'enchanted-data-grid-generic actions, use the blackFill data URI. ' +
            'The button SCSS applies a CSS filter (invert/sepia/saturate/hue-rotate) ' +
            'that converts black (#000000) SVGs to the themed blue color automatically. ' +
            'Do NOT use fill="currentColor" — in <img> tags, currentColor always resolves ' +
            'to black (no CSS cascade into image elements), which produces the same visual ' +
            'result but is semantically incorrect.',
          avatarNote:
            'For enchanted-avatar iconUrl, use dataUri.customFill with the desired color, ' +
            'since avatar renders <img> tags without CSS filter recoloring.',
        },
      };

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(result, null, 2),
        }],
      };
    },
  );
}
