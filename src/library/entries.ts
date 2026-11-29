import type { Level } from '../content/schemas';
import type { Content } from '../session/catalog';

/** Une entrée du contenu (mot, expression, builder, règle, paire). */
export interface LibraryEntry {
  id: string;
  level: Level;
  kind: string;
  fr: string;
  en: string;
}

/** Minuscules, sans accents : « Élève » et « eleve » se trouvent. */
export const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Toutes les entrées consultables de la Bibliothèque. */
export function buildEntries(content: Content): LibraryEntry[] {
  return [
    ...content.words.map((w) => ({
      id: w.id,
      level: w.level,
      kind: 'Mot',
      fr: w.fr,
      en: w.en.join(' · '),
    })),
    ...content.expressions.map((x) => ({
      id: x.id,
      level: x.level,
      kind: 'Expression',
      fr: x.fr,
      en: x.en.join(' · '),
    })),
    ...content.builders.map((b) => ({
      id: b.id,
      level: b.level,
      kind: 'Builder',
      fr: b.fr,
      en: b.en.join(' · '),
    })),
    ...content.grammar.map((g) => ({
      id: g.id,
      level: g.level,
      kind: 'Grammaire',
      fr: g.title,
      en: `${g.drills.length} exercices`,
    })),
    ...content.pairs.map((p) => ({
      id: p.id,
      level: p.level,
      kind: 'Paire',
      fr: p.contrast,
      en: `${p.a.word} / ${p.b.word}`,
    })),
  ];
}

/** Recherche plein texte (FR ou EN, sans accents). */
export const matches = (e: LibraryEntry, query: string) => {
  const q = normalize(query.trim());
  return !q || normalize(`${e.fr} ${e.en}`).includes(q);
};
