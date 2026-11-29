/**
 * Schémas zod du contenu, pour les scripts de validation uniquement (ils ne
 * sont pas embarqués dans l'app). Les types de l'app sont écrits à la main dans
 * `schemas.ts` ; les assertions en bas de fichier garantissent qu'ils restent
 * identiques aux schémas.
 */
import { z } from 'zod';
import {
  LEVELS,
  POS,
  THEMES,
  type Builder,
  type ContentKind,
  type Expression,
  type Grammar,
  type Pair,
  type Word,
} from './schemas';

export const Level = z.enum(LEVELS);
export const Theme = z.enum(THEMES);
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
  frHint: text.nullable(),
  en: translations,
  enHint: text.nullable(),
  enAlt: z.array(text),
  exampleEn: text,
  exampleFr: text,
  themes: z.array(Theme).min(1),
  freqRank: z.number().int().positive(),
  imageable: z.boolean(),
  image: text.nullable(),
  ipa,
  syllables: z.array(text).min(1).nullable(),
  stress: z.number().int().min(0).nullable(),
  ...pronunciation,
});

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

export const BuilderDrillSchema = z.object({ fr: text, en: translations });

export const BuilderSchema = z.object({
  id: levelId('s'),
  level: Level,
  type: z.literal('builder'),
  fr: text,
  en: translations,
  note: text,
  spokenForm: text.nullable(),
  audio: text,
  drills: z.array(BuilderDrillSchema).min(4).max(6),
});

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

export const GrammarSchema = z.object({
  id: levelId('g'),
  level: Level,
  type: z.literal('grammar'),
  title: text,
  rule: text,
  frTrap: text.nullable(),
  examples: z.array(z.object({ en: text, fr: text })).min(2),
  drills: z.array(GrammarDrillSchema).min(6).max(10),
  relatedBuilders: z.array(levelId('s')),
});

const pairWord = z.object({ word: text, ipa, audio: text });

export const PairSchema = z.object({
  id: levelId('p'),
  level: Level,
  type: z.literal('pair'),
  contrast: text,
  a: pairWord,
  b: pairWord,
});

export const SCHEMA_BY_KIND = {
  words: WordSchema,
  expressions: ExpressionSchema,
  builders: BuilderSchema,
  grammar: GrammarSchema,
  pairs: PairSchema,
} as const satisfies Record<ContentKind, z.ZodType>;

// --- Types de l'app = types des schémas (erreur de compilation sinon).
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const same = <T extends true>(): T => true as T;
same<Same<z.infer<typeof WordSchema>, Word>>();
same<Same<z.infer<typeof ExpressionSchema>, Expression>>();
same<Same<z.infer<typeof BuilderSchema>, Builder>>();
same<Same<z.infer<typeof GrammarSchema>, Grammar>>();
same<Same<z.infer<typeof PairSchema>, Pair>>();
