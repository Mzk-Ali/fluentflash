import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTENT_KINDS, LEVELS, type ContentKind, type Level } from '../../src/content/schemas.ts';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DATA_DIR = path.join(ROOT, 'src', 'data');

export type ContentFile = { kind: ContentKind; level: Level; file: string; entries: unknown[] };

/** Charge tous les fichiers src/data/<type>/<NIVEAU>.json existants. */
export async function loadAllContent(dataDir = DATA_DIR): Promise<ContentFile[]> {
  const out: ContentFile[] = [];
  for (const kind of CONTENT_KINDS) {
    const dir = path.join(dataDir, kind);
    if (!existsSync(dir)) continue;
    const files = await readdir(dir);
    for (const name of files.filter((f) => f.endsWith('.json'))) {
      const level = name.replace('.json', '') as Level;
      const file = path.relative(ROOT, path.join(dir, name));
      if (!LEVELS.includes(level)) {
        out.push({ kind, level, file, entries: [] });
        continue;
      }
      const entries = JSON.parse(await readFile(path.join(dir, name), 'utf8')) as unknown[];
      out.push({ kind, level, file, entries });
    }
  }
  return out;
}
