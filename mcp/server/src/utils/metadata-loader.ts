/**
 * Metadata loading utilities.
 *
 * Reads and parses the pre-generated JSON data files that describe
 * available Enchanted Web Components and icons.
 *
 * The caller is responsible for supplying the absolute path to the `data/`
 * directory. This is intentional: `import.meta.dir` behaves differently
 * depending on whether code runs from source (`src/utils/`) or from a Bun
 * bundle (`dist/`), so the entry-point (`index.ts`) — which is always at the
 * same level as `data/` in both cases — resolves the path and passes it in.
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { MetadataOutput, IconCatalogOutput, TypeIndexOutput } from '../types';

/**
 * Load and parse `components-metadata.json`.
 *
 * @param dataDir - Absolute path to the `data/` directory.
 * @throws {Error} If the file cannot be read or contains invalid JSON.
 * @returns Parsed component metadata catalog.
 */
export async function loadMetadata(dataDir: string): Promise<MetadataOutput> {
  const filePath = join(dataDir, 'components-metadata.json');
  try {
    const content = await readFile(filePath, 'utf-8');
    return JSON.parse(content) as MetadataOutput;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to load component metadata from "${filePath}": ${message}`, {
      cause: error,
    });
  }
}

/**
 * Load and parse `icon-catalog.json`.
 *
 * @param dataDir - Absolute path to the `data/` directory.
 * @throws {Error} If the file cannot be read or contains invalid JSON.
 * @returns Parsed icon catalog.
 */
export async function loadIconCatalog(dataDir: string): Promise<IconCatalogOutput> {
  const filePath = join(dataDir, 'icon-catalog.json');
  try {
    const content = await readFile(filePath, 'utf-8');
    return JSON.parse(content) as IconCatalogOutput;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to load icon catalog from "${filePath}": ${message}`, { cause: error });
  }
}

/**
 * Load and parse `type-index.json`.
 *
 * @param dataDir - Absolute path to the `data/` directory.
 * @throws {Error} If the file cannot be read or contains invalid JSON.
 * @returns Parsed global type index.
 */
export async function loadTypeIndex(dataDir: string): Promise<TypeIndexOutput> {
  const filePath = join(dataDir, 'type-index.json');
  try {
    const content = await readFile(filePath, 'utf-8');
    return JSON.parse(content) as TypeIndexOutput;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to load type index from "${filePath}": ${message}`, { cause: error });
  }
}
