import { SCHEMA_BY_KIND } from '../../src/content/zod.ts';
import {
  LEVELS,
  type Builder,
  type ContentKind,
  type Expression,
  type Grammar,
  type Level,
  type Pair,
  type Word,
} from '../../src/content/schemas.ts';
import type { ContentFile } from './load.ts';

/** `images` : mots avec une image ; `imageable` : mots marqués illustrables. */
export type Counts = Record<Level, Record<ContentKind | 'images' | 'imageable', number>>;

export interface CheckOptions {
  /** Vérifie qu'un fichier image (chemin relatif à public/) existe. */
  imageExists?: (relPath: string) => boolean;
}
export type Report = { errors: string[]; warnings: string[]; counts: Counts };

/** Nombre approximatif de noyaux vocaliques dans une transcription IPA. */
export function ipaSyllableCount(ipa: string): number {
  const s = ipa.replace(/[/ˈˌ.]/g, '');
  const nuclei = s.match(/eɪ|aɪ|ɔɪ|aʊ|oʊ|əʊ|ɪə|eə|ʊə|[iɪeɛæɑɒɔoʊuʌəɝɚa]ː?|[lnm]̩/g);
  return nuclei?.length ?? 0;
}

const sentenceOk = (s: string) => /^(?:[“"'¿¡(]|« )?[\p{Lu}\d]/u.test(s) && /[.!?…»"”)]$/.test(s);

export function checkContent(files: ContentFile[], options: CheckOptions = {}): Report {
  const errors: string[] = [];
  const warnings: string[] = [];
  const counts = Object.fromEntries(
    LEVELS.map((l) => [
      l,
      { words: 0, expressions: 0, builders: 0, grammar: 0, pairs: 0, images: 0, imageable: 0 },
    ]),
  ) as Counts;

  const ids = new Map<string, string>();
  const valid: { [K in ContentKind]: { file: string; e: unknown }[] } = {
    words: [],
    expressions: [],
    builders: [],
    grammar: [],
    pairs: [],
  };

  // 1. Schéma, niveau, unicité des ids.
  for (const { kind, level, file, entries } of files) {
    if (!LEVELS.includes(level)) {
      errors.push(`${file} : nom de fichier inattendu (niveau A1…C2 attendu)`);
      continue;
    }
    entries.forEach((raw, i) => {
      const res = SCHEMA_BY_KIND[kind].safeParse(raw);
      const label = `${file} #${i} (${(raw as { id?: string })?.id ?? '?'})`;
      if (!res.success) {
        for (const issue of res.error.issues)
          errors.push(`${label} : ${issue.path.join('.') || '(entrée)'} — ${issue.message}`);
        return;
      }
      const e = res.data;
      if (e.level !== level) errors.push(`${label} : niveau ${e.level} dans le fichier ${level}`);
      if (!e.id.includes(`_${level.toLowerCase()}_`))
        errors.push(`${label} : l'id ne correspond pas au niveau ${level}`);
      const prev = ids.get(e.id);
      if (prev) errors.push(`${label} : id déjà utilisé dans ${prev}`);
      ids.set(e.id, file);
      valid[kind].push({ file, e });
      counts[level][kind]++;
      if (kind === 'words') {
        const w = e as Word;
        if (w.imageable) counts[level].imageable++;
        if (w.image) {
          counts[level].images++;
          if (options.imageExists && !options.imageExists(w.image))
            errors.push(`${label} : image ${w.image} introuvable dans public/`);
        }
      }
    });
  }

  const dup = (map: Map<string, string>, key: string, where: string, what: string) => {
    const prev = map.get(key);
    if (prev) errors.push(`${where} : doublon ${what} « ${key} » (déjà dans ${prev})`);
    else map.set(key, where);
  };

  // 2. Mots.
  const frKeys = new Map<string, string>();
  const enKeys = new Map<string, string>();
  for (const { file, e } of valid.words) {
    const w = e as Word;
    const where = `${file} ${w.id}`;
    dup(frKeys, `${w.fr.toLowerCase()}${w.frHint ? ` (${w.frHint})` : ''}`, where, 'FR');
    dup(
      enKeys,
      `${w.en[0]!.toLowerCase()} [${w.pos}${w.enHint ? `, ${w.enHint}` : ''}]`,
      where,
      'EN',
    );
    if (w.syllables) {
      if (w.syllables.join('').toLowerCase() !== w.en[0]!.toLowerCase())
        errors.push(`${where} : syllabes ${w.syllables.join('-')} ≠ ${w.en[0]}`);
      if (w.stress === null || w.stress >= w.syllables.length)
        errors.push(`${where} : syllabe accentuée hors limites`);
      const marked = w.ipa.includes('ˈ');
      if (w.syllables.length > 1 && !marked)
        errors.push(`${where} : mot de ${w.syllables.length} syllabes sans accent ˈ dans l'IPA`);
      if (w.syllables.length === 1 && marked)
        errors.push(
          `${where} : IPA accentuée mais mot découpé en 1 syllabe (syllabes manquantes ?)`,
        );
      const n = ipaSyllableCount(w.ipa);
      if (n !== w.syllables.length)
        warnings.push(
          `${where} : ${w.syllables.length} syllabes écrites, ${n} dans l'IPA ${w.ipa}`,
        );
    } else if (w.stress !== null) {
      errors.push(`${where} : accent sans découpage en syllabes`);
    }
    if (w.en.some((x) => w.enAlt.includes(x)))
      warnings.push(`${where} : traduction répétée dans enAlt`);
    if (w.falseFriend !== null && w.falseFriend.length < 4)
      errors.push(`${where} : faux ami « ${w.falseFriend} » trop court (colonne décalée ?)`);
    if (w.spokenForm !== null && w.spokenForm.length < 2)
      errors.push(`${where} : forme orale « ${w.spokenForm} » trop courte (colonne décalée ?)`);
    if (!sentenceOk(w.exampleEn)) warnings.push(`${where} : exampleEn mal ponctué`);
    if (!sentenceOk(w.exampleFr)) warnings.push(`${where} : exampleFr mal ponctué`);
  }

  // 3. Expressions.
  const xFr = new Map<string, string>();
  const xEn = new Map<string, string>();
  for (const { file, e } of valid.expressions) {
    const x = e as Expression;
    const where = `${file} ${x.id}`;
    dup(xFr, `${x.fr.toLowerCase()}${x.frHint ? ` (${x.frHint})` : ''}`, where, 'FR');
    dup(xEn, x.en[0]!.toLowerCase(), where, 'EN');
    if (!sentenceOk(x.exampleEn)) warnings.push(`${where} : exampleEn mal ponctué`);
    if (!sentenceOk(x.exampleFr)) warnings.push(`${where} : exampleFr mal ponctué`);
  }

  // 4. Builders.
  const sEn = new Map<string, string>();
  const builderIds = new Set<string>();
  const drillFr = new Map<string, string>();
  for (const { file, e } of valid.builders) {
    const b = e as Builder;
    const where = `${file} ${b.id}`;
    builderIds.add(b.id);
    dup(sEn, b.en[0]!.toLowerCase(), where, 'structure EN');
    b.drills.forEach((d, i) => {
      dup(drillFr, d.fr.toLowerCase(), `${where}#${i}`, 'mini-phrase FR');
      if (!sentenceOk(d.fr)) warnings.push(`${where}#${i} : mini-phrase FR mal ponctuée`);
      for (const en of d.en)
        if (!sentenceOk(en)) warnings.push(`${where}#${i} : mini-phrase EN mal ponctuée « ${en} »`);
    });
  }

  // 5. Grammaire.
  const gTitle = new Map<string, string>();
  for (const { file, e } of valid.grammar) {
    const g = e as Grammar;
    const where = `${file} ${g.id}`;
    dup(gTitle, g.title.toLowerCase(), where, 'titre');
    for (const id of g.relatedBuilders)
      if (!builderIds.has(id)) errors.push(`${where} : builder lié ${id} introuvable`);
    const kinds = new Set(g.drills.map((d) => d.kind));
    if (kinds.size < 2) warnings.push(`${where} : un seul type d'exercice (${[...kinds].join()})`);
    g.drills.forEach((d, i) => {
      if (d.kind === 'choose') {
        if (!d.options.includes(d.answer))
          errors.push(`${where}#${i} : réponse « ${d.answer} » absente des options`);
        if (new Set(d.options).size !== d.options.length)
          errors.push(`${where}#${i} : options en double`);
        if (!d.prompt.includes('___')) errors.push(`${where}#${i} : prompt sans « ___ »`);
      }
      if (d.kind === 'fix' && d.prompt === d.answer)
        errors.push(`${where}#${i} : exercice « fix » sans erreur à corriger`);
    });
  }

  // 6. Paires minimales.
  const pKeys = new Map<string, string>();
  for (const { file, e } of valid.pairs) {
    const p = e as Pair;
    const where = `${file} ${p.id}`;
    if (p.a.word.toLowerCase() === p.b.word.toLowerCase())
      errors.push(`${where} : paire identique`);
    if (p.a.ipa === p.b.ipa) errors.push(`${where} : IPA identiques`);
    const key = [p.a.word, p.b.word]
      .map((w) => w.toLowerCase())
      .sort()
      .join('/');
    dup(pKeys, key, where, 'paire');
  }

  return { errors, warnings, counts };
}
