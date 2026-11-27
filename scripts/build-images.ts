/**
 * Images des mots à partir d'OpenMoji (CC BY-SA 4.0, paquet npm `openmoji`).
 *
 * Lit content/images/openmoji.txt (mot → emoji), copie le SVG OpenMoji
 * correspondant dans public/images/<id du mot>.svg et écrit les crédits dans
 * src/data/images/credits.json. Les images retirées de la liste sont supprimées.
 * build-content.ts renseigne ensuite le champ `image` des mots.
 *
 * Usage : npm run images
 */
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { LEVELS, type Word } from '../src/content/schemas.ts';
import { DATA_DIR, ROOT } from './lib/load.ts';

const OPENMOJI = path.join(ROOT, 'node_modules', 'openmoji');
const MAPPING = path.join(ROOT, 'content', 'images', 'openmoji.txt');
const OUT_DIR = path.join(ROOT, 'public', 'images');
const CREDITS = path.join(DATA_DIR, 'images', 'credits.json');

interface OpenMojiEntry {
  emoji: string;
  hexcode: string;
  annotation: string;
  openmoji_author: string;
}

/** Comparaison d'emoji sans les sélecteurs de variation (FE0E / FE0F). */
const norm = (s: string) => s.replace(/[︎️]/g, '');

/** Clé d'un mot dans la liste : en[0] + [indice] + /nature. */
const wordKey = (w: Word) => `${w.en[0]}${w.enHint ? `[${w.enHint}]` : ''}/${w.pos}`;

async function main() {
  if (!existsSync(OPENMOJI)) throw new Error('Paquet openmoji absent : lancer `npm install`.');
  const data = JSON.parse(
    await readFile(path.join(OPENMOJI, 'data', 'openmoji.json'), 'utf8'),
  ) as OpenMojiEntry[];
  const byEmoji = new Map(data.map((d) => [norm(d.emoji), d]));

  const words = new Map<string, Word>();
  for (const level of LEVELS) {
    const file = path.join(DATA_DIR, 'words', `${level}.json`);
    if (!existsSync(file)) continue;
    for (const w of JSON.parse(await readFile(file, 'utf8')) as Word[]) words.set(wordKey(w), w);
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  const usedEmoji = new Map<string, string>();
  const credits: Record<string, unknown>[] = [];
  const keep = new Set<string>();
  await mkdir(OUT_DIR, { recursive: true });

  const lines = (await readFile(MAPPING, 'utf8')).split(/\r?\n/);
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const where = `openmoji.txt:${i + 1}`;
    const [key, emoji] = line.split('|').map((s) => s.trim());
    if (!key || !emoji) {
      errors.push(`${where} — format attendu « mot/nature | emoji »`);
      continue;
    }
    const word = words.get(key);
    if (!word) {
      errors.push(`${where} — mot inconnu « ${key} »`);
      continue;
    }
    const entry = byEmoji.get(norm(emoji));
    if (!entry) {
      errors.push(`${where} — ${emoji} absent d'OpenMoji`);
      continue;
    }
    const prev = usedEmoji.get(entry.hexcode);
    if (prev) errors.push(`${where} — ${emoji} déjà utilisé pour « ${prev} »`);
    usedEmoji.set(entry.hexcode, key);
    if (!word.imageable) warnings.push(`${where} — « ${key} » n'est pas marqué illustrable`);

    const src = path.join(OPENMOJI, 'color', 'svg', `${entry.hexcode}.svg`);
    if (!existsSync(src)) {
      errors.push(`${where} — fichier ${entry.hexcode}.svg introuvable`);
      continue;
    }
    await copyFile(src, path.join(OUT_DIR, `${word.id}.svg`));
    keep.add(`${word.id}.svg`);
    credits.push({
      id: word.id,
      word: key,
      emoji: entry.emoji,
      hexcode: entry.hexcode,
      annotation: entry.annotation,
      author: entry.openmoji_author,
      source: 'OpenMoji',
      license: 'CC BY-SA 4.0',
    });
  }

  // Supprime les images de mots retirés de la liste.
  for (const f of await readdir(OUT_DIR)) {
    if (/^w_[a-c][12]_\d{4}\.svg$/.test(f) && !keep.has(f)) await rm(path.join(OUT_DIR, f));
  }

  await mkdir(path.dirname(CREDITS), { recursive: true });
  await writeFile(CREDITS, JSON.stringify(credits, null, 2) + '\n');

  for (const w of warnings) console.log(`⚠ ${w}`);
  if (errors.length) {
    for (const e of errors) console.log(`✖ ${e}`);
    process.exit(1);
  }
  console.log(`✓ ${credits.length} images OpenMoji copiées dans public/images/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
