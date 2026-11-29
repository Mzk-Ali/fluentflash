/**
 * Compile les fichiers de saisie content/<type>/<NIVEAU>*.txt en JSON
 * dans src/data/<type>/<NIVEAU>.json.
 *
 * Les ids existants sont conservés (rapprochement par clé naturelle), pour que
 * la progression enregistrée sur le téléphone reste valable quand le contenu
 * est corrigé. Les nouvelles entrées reçoivent le numéro libre suivant.
 *
 * Usage : npm run content
 */
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { LEVELS, audioPath, type ContentKind, type Level } from '../src/content/schemas.ts';
import {
  ParseError,
  parseBuilders,
  parseExpressions,
  parseGrammar,
  parsePairs,
  parseWords,
} from './lib/parse.ts';
import { ROOT, DATA_DIR } from './lib/load.ts';

const SRC_DIR = path.join(ROOT, 'content');

const PREFIX: Record<ContentKind, string> = {
  words: 'w',
  expressions: 'x',
  builders: 's',
  grammar: 'g',
  pairs: 'p',
};

/** Clé naturelle servant à retrouver l'id d'une entrée entre deux builds. */
const KEY: Record<ContentKind, (e: Record<string, unknown>) => string> = {
  words: (e) => `${(e.en as string[])[0]!.toLowerCase()}|${e.pos}|${e.enHint ?? ''}`,
  expressions: (e) => `${(e.fr as string).toLowerCase()}|${e.frHint ?? ''}`,
  builders: (e) => (e.en as string[])[0]!.toLowerCase(),
  grammar: (e) => (e.title as string).toLowerCase(),
  pairs: (e) => {
    const p = e as { a: { word: string }; b: { word: string } };
    return `${p.a.word}|${p.b.word}`.toLowerCase();
  },
};

async function sourceFiles(kind: ContentKind, level: Level): Promise<string[]> {
  const dir = path.join(SRC_DIR, kind);
  if (!existsSync(dir)) return [];
  return (await readdir(dir))
    .filter((f) => f.startsWith(level) && f.endsWith('.txt'))
    .sort()
    .map((f) => path.join(dir, f));
}

async function parseKind(kind: ContentKind, level: Level): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (const file of await sourceFiles(kind, level)) {
    const text = await readFile(file, 'utf8');
    const rel = path.relative(ROOT, file);
    const parsers = {
      words: parseWords,
      expressions: parseExpressions,
      builders: parseBuilders,
      grammar: parseGrammar,
      pairs: parsePairs,
    };
    out.push(...(parsers[kind](text, rel) as Record<string, unknown>[]));
  }
  return out;
}

/** Associe à chaque entrée un id stable. */
async function assignIds(
  kind: ContentKind,
  level: Level,
  entries: Record<string, unknown>[],
): Promise<Record<string, unknown>[]> {
  const file = path.join(DATA_DIR, kind, `${level}.json`);
  const previous: { id: string }[] = existsSync(file)
    ? JSON.parse(await readFile(file, 'utf8'))
    : [];
  const known = new Map(previous.map((e) => [KEY[kind](e as Record<string, unknown>), e.id]));
  let next = Math.max(0, ...previous.map((e) => Number(e.id.slice(-4)))) + 1;
  const prefix = `${PREFIX[kind]}_${level.toLowerCase()}_`;
  const seen = new Set<string>();
  const current = new Set(entries.map((e) => KEY[kind](e)));
  /** Ajouter ou modifier un indice FR ne doit pas changer l'id (progression conservée) :
   *  on retombe sur l'ancienne entrée de même texte FR, si elle était unique et a disparu. */
  const byFr = new Map<string, string[]>();
  if (kind === 'expressions') {
    for (const k of known.keys()) {
      const fr = k.slice(0, k.lastIndexOf('|'));
      byFr.set(fr, [...(byFr.get(fr) ?? []), k]);
    }
  }
  const fallback = (e: Record<string, unknown>): string | undefined => {
    if (kind !== 'expressions') return undefined;
    const olds = byFr.get((e.fr as string).toLowerCase()) ?? [];
    return olds.length === 1 && !current.has(olds[0]!) ? known.get(olds[0]!) : undefined;
  };
  return entries.map((e) => {
    const key = KEY[kind](e);
    if (seen.has(key)) throw new ParseError(`${kind} ${level} : entrée en double « ${key} »`);
    seen.add(key);
    const id = known.get(key) ?? fallback(e) ?? `${prefix}${String(next++).padStart(4, '0')}`;
    return { id, ...e };
  });
}

async function main() {
  const built: Partial<Record<ContentKind, Partial<Record<Level, Record<string, unknown>[]>>>> = {};
  const builderIdByText = new Map<string, string>();
  let freqRank = 0;

  // Ordre important : les builders avant la grammaire (références croisées).
  for (const kind of ['words', 'expressions', 'builders', 'grammar', 'pairs'] as const) {
    built[kind] = {};
    for (const level of LEVELS) {
      const raw = await parseKind(kind, level);
      if (raw.length === 0) continue;
      const withIds = await assignIds(kind, level, raw);

      built[kind]![level] = withIds.map((e) => {
        const id = e.id as string;
        switch (kind) {
          case 'words':
            // L'ordre de saisie est l'ordre de fréquence.
            return {
              id,
              level,
              type: 'word',
              pos: e.pos,
              fr: e.fr,
              frHint: e.frHint,
              en: e.en,
              enHint: e.enHint,
              enAlt: e.enAlt,
              exampleEn: e.exampleEn,
              exampleFr: e.exampleFr,
              themes: e.themes,
              freqRank: ++freqRank,
              imageable: e.imageable,
              // Image copiée par build-images.ts (OpenMoji), si elle existe.
              image: existsSync(path.join(ROOT, 'public', 'images', `${id}.svg`))
                ? `images/${id}.svg`
                : null,
              ipa: e.ipa,
              syllables: e.syllables,
              stress: e.stress,
              audio: audioPath(id),
              falseFriend: e.falseFriend,
              spokenForm: e.spokenForm,
            };
          case 'expressions':
            return {
              id,
              level,
              type: 'expression',
              kind: e.kind,
              fr: e.fr,
              frHint: e.frHint,
              en: e.en,
              register: e.register,
              exampleEn: e.exampleEn,
              exampleFr: e.exampleFr,
              themes: e.themes,
              ipa: null,
              audio: audioPath(id),
              falseFriend: e.falseFriend,
              spokenForm: e.spokenForm,
            };
          case 'builders':
            builderIdByText.set((e.en as string[])[0]!.toLowerCase(), id);
            return {
              id,
              level,
              type: 'builder',
              fr: e.fr,
              en: e.en,
              note: e.note,
              spokenForm: e.spokenForm,
              audio: audioPath(id),
              drills: e.drills,
            };
          case 'grammar': {
            const rel = (e.rel as string[]).map((r) => {
              if (/^s_[a-c][12]_\d{4}$/.test(r)) return r;
              const found = builderIdByText.get(r.toLowerCase());
              if (!found)
                throw new ParseError(`grammaire « ${e.title} » : builder « ${r} » introuvable`);
              return found;
            });
            return {
              id,
              level,
              type: 'grammar',
              title: e.title,
              rule: e.rule,
              frTrap: e.frTrap,
              examples: e.examples,
              drills: e.drills,
              relatedBuilders: rel,
            };
          }
          case 'pairs': {
            const p = e as unknown as {
              contrast: string;
              a: { word: string; ipa: string };
              b: { word: string; ipa: string };
            };
            return {
              id,
              level,
              type: 'pair',
              contrast: p.contrast,
              a: { ...p.a, audio: audioPath(`${id}#a`) },
              b: { ...p.b, audio: audioPath(`${id}#b`) },
            };
          }
        }
      });
    }
  }

  for (const [kind, byLevel] of Object.entries(built)) {
    for (const [level, entries] of Object.entries(byLevel ?? {})) {
      const dir = path.join(DATA_DIR, kind);
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, `${level}.json`), JSON.stringify(entries, null, 2) + '\n');
      console.log(`${kind.padEnd(12)} ${level}  ${String(entries.length).padStart(5)} entrées`);
    }
  }
}

main().catch((err) => {
  console.error(err instanceof ParseError ? `✖ ${err.message}` : err);
  process.exit(1);
});
