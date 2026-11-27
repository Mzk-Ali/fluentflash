import { z } from 'zod';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const Level = z.enum(LEVELS);
export type Level = z.infer<typeof Level>;

export const THEMES = [
  'quotidien',
  'personnes',
  'famille',
  'corps',
  'santé',
  'émotions',
  'caractère',
  'maison',
  'nourriture',
  'vêtements',
  'couleurs',
  'nombres',
  'temps',
  'météo',
  'nature',
  'animaux',
  'ville',
  'transports',
  'voyage',
  'travail',
  'école',
  'argent',
  'shopping',
  'loisirs',
  'sport',
  'tech',
  'communication',
  'description',
  'mouvement',
  'grammaire',
] as const;
export const Theme = z.enum(THEMES);
export type Theme = z.infer<typeof Theme>;

export const POS = [
  'noun',
  'verb',
  'adj',
  'adv',
  'prep',
  'pron',
  'det',
  'conj',
  'num',
  'interj',
] as const;
export const Pos = z.enum(POS);

const text = z.string().trim().min(1);
const translations = z.array(text).min(1);
const ipa = z.string().regex(/^\/[^/]+\/$/, 'IPA attendue entre barres obliques : /.../');
const levelId = (prefix: string) =>
  z.string().regex(new RegExp(`^${prefix}_(a1|a2|b1|b2|c1|c2)_\\d{4}$`), `id ${prefix}_xx_0000`);

/** Champs de prononciation communs (section 2, « Champs de prononciation »). */
const pronunciation = {
  audio: text,
  falseFriend: text.nullable(),
  spokenForm: text.nullable(),
};

export const WordSchema = z.object({
  id: levelId('w'),
  level: Level,
  type: z.literal('word'),
  pos: Pos,
  fr: text,
  /** Indice de contexte affiché en gris quand le mot français est ambigu. */
  frHint: text.nullable(),
  /** Traductions principales acceptées ; en[0] est la forme de référence. */
  en: translations,
  /** Indice affiché côté anglais quand le mot anglais est ambigu (sens EN→FR). */
  enHint: text.nullable(),
  enAlt: z.array(text),
  exampleEn: text,
  exampleFr: text,
  themes: z.array(Theme).min(1),
  freqRank: z.number().int().positive(),
  imageable: z.boolean(),
  image: text.nullable(),
  ipa,
  /** Découpage en syllabes de en[0] (null pour une forme de plusieurs mots). */
  syllables: z.array(text).min(1).nullable(),
  /** Index de la syllabe accentuée dans `syllables`. */
  stress: z.number().int().min(0).nullable(),
  ...pronunciation,
});
export type Word = z.infer<typeof WordSchema>;

export const ExpressionSchema = z.object({
  id: levelId('x'),
  level: Level,
  type: z.literal('expression'),
  kind: z.enum(['expression', 'phrasal', 'collocation', 'idiom']),
  fr: text,
  frHint: text.nullable(),
  en: translations,
  register: z.enum(['informal', 'neutral', 'formal']),
  exampleEn: text,
  exampleFr: text,
  themes: z.array(Theme).min(1),
  ipa: ipa.nullable(),
  ...pronunciation,
});
export type Expression = z.infer<typeof ExpressionSchema>;

export const BuilderDrillSchema = z.object({
  fr: text,
  en: translations,
});

export const BuilderSchema = z.object({
  id: levelId('s'),
  level: Level,
  type: z.literal('builder'),
  fr: text,
  en: translations,
  note: text,
  spokenForm: text.nullable(),
  audio: text,
  /** Mini-phrases : chacune est une carte (id `${builder.id}#${index}`). */
  drills: z.array(BuilderDrillSchema).min(4).max(6),
});
export type Builder = z.infer<typeof BuilderSchema>;

export const GrammarDrillSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('translate'), fr: text, en: translations }),
  z.object({
    kind: z.literal('choose'),
    prompt: text,
    options: z.array(text).min(2).max(4),
    answer: text,
  }),
  z.object({ kind: z.literal('fix'), prompt: text, answer: text }),
]);
export type GrammarDrill = z.infer<typeof GrammarDrillSchema>;

export const GrammarSchema = z.object({
  id: levelId('g'),
  level: Level,
  type: z.literal('grammar'),
  title: text,
  rule: text,
  frTrap: text.nullable(),
  examples: z.array(z.object({ en: text, fr: text })).min(2),
  /** Exercices : chacun est une carte (id `${rule.id}#${index}`). */
  drills: z.array(GrammarDrillSchema).min(6).max(10),
  relatedBuilders: z.array(levelId('s')),
});
export type Grammar = z.infer<typeof GrammarSchema>;

const pairWord = z.object({ word: text, ipa, audio: text });

export const PairSchema = z.object({
  id: levelId('p'),
  level: Level,
  type: z.literal('pair'),
  /** Opposition travaillée, ex. « /ɪ/ vs /iː/ ». */
  contrast: text,
  a: pairWord,
  b: pairWord,
});
export type Pair = z.infer<typeof PairSchema>;

export const CONTENT_KINDS = ['words', 'expressions', 'builders', 'grammar', 'pairs'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

export const SCHEMA_BY_KIND = {
  words: WordSchema,
  expressions: ExpressionSchema,
  builders: BuilderSchema,
  grammar: GrammarSchema,
  pairs: PairSchema,
} as const;

/** Volumes cibles par niveau (section 2). */
export const TARGETS: Record<Level, Record<ContentKind, number> & { images: number }> = {
  A1: { words: 500, expressions: 60, builders: 30, grammar: 15, pairs: 30, images: 300 },
  A2: { words: 700, expressions: 100, builders: 30, grammar: 20, pairs: 30, images: 250 },
  B1: { words: 1000, expressions: 150, builders: 30, grammar: 25, pairs: 20, images: 150 },
  B2: { words: 1200, expressions: 150, builders: 25, grammar: 25, pairs: 20, images: 80 },
  C1: { words: 1000, expressions: 120, builders: 20, grammar: 20, pairs: 0, images: 20 },
  C2: { words: 800, expressions: 80, builders: 15, grammar: 12, pairs: 0, images: 0 },
};

/**
 * Chemin du fichier audio d'un clip (généré par scripts/generate-audio.ts).
 * Identifiants de clip : id de l'entrée ; `${id}#ex` (phrase d'exemple) ;
 * `${builderId}#2` (mini-phrase) ; `${id}#sf` (forme orale) ;
 * `${grammarId}#ex0` (exemple de grammaire) ; `${pairId}#a` / `#b`.
 */
export function audioPath(id: string, accent: 'en_US' | 'en_GB' = 'en_US'): string {
  return `audio/${accent}/${id.replace('#', '_')}.mp3`;
}

/** Texte prononçable : retire les points de suspension et les notations (+ -ing). */
export function speakable(text: string): string {
  return text
    .replace(/\s*\+\s*-ing/g, '')
    .replace(/…|\.\.\./g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
