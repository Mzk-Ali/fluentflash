/**
 * Types et constantes du contenu, sans dépendance : c'est ce module que l'app
 * importe. Les schémas de validation (zod) sont dans `zod.ts`, réservés aux
 * scripts ; ils sont vérifiés identiques à ces types à la compilation.
 */

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type Level = (typeof LEVELS)[number];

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
export type Theme = (typeof THEMES)[number];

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
export type Pos = (typeof POS)[number];

/** Champs de prononciation communs (section 2, « Champs de prononciation »). */
interface Pronunciation {
  audio: string;
  falseFriend: string | null;
  spokenForm: string | null;
}

export interface Word extends Pronunciation {
  id: string;
  level: Level;
  type: 'word';
  pos: Pos;
  fr: string;
  /** Indice de contexte affiché en gris quand le mot français est ambigu. */
  frHint: string | null;
  /** Traductions principales acceptées ; en[0] est la forme de référence. */
  en: string[];
  /** Indice affiché côté anglais quand le mot anglais est ambigu (sens EN→FR). */
  enHint: string | null;
  enAlt: string[];
  exampleEn: string;
  exampleFr: string;
  themes: Theme[];
  freqRank: number;
  imageable: boolean;
  image: string | null;
  ipa: string;
  /** Découpage en syllabes de en[0] (null pour une forme de plusieurs mots). */
  syllables: string[] | null;
  /** Index de la syllabe accentuée dans `syllables`. */
  stress: number | null;
}

export interface Expression extends Pronunciation {
  id: string;
  level: Level;
  type: 'expression';
  kind: 'expression' | 'phrasal' | 'collocation' | 'idiom';
  fr: string;
  frHint: string | null;
  en: string[];
  register: 'informal' | 'neutral' | 'formal';
  exampleEn: string;
  exampleFr: string;
  themes: Theme[];
  ipa: string | null;
}

export interface Builder {
  id: string;
  level: Level;
  type: 'builder';
  fr: string;
  en: string[];
  note: string;
  spokenForm: string | null;
  audio: string;
  /** Mini-phrases : chacune est une carte (id `${builder.id}#${index}`). */
  drills: { fr: string; en: string[] }[];
}

export type GrammarDrill =
  | { kind: 'translate'; fr: string; en: string[] }
  | { kind: 'choose'; prompt: string; options: string[]; answer: string }
  | { kind: 'fix'; prompt: string; answer: string };

export interface Grammar {
  id: string;
  level: Level;
  type: 'grammar';
  title: string;
  rule: string;
  frTrap: string | null;
  examples: { en: string; fr: string }[];
  /** Exercices : chacun est une carte (id `${rule.id}#${index}`). */
  drills: GrammarDrill[];
  relatedBuilders: string[];
}

export interface Pair {
  id: string;
  level: Level;
  type: 'pair';
  /** Opposition travaillée, ex. « /ɪ/ vs /iː/ ». */
  contrast: string;
  a: { word: string; ipa: string; audio: string };
  b: { word: string; ipa: string; audio: string };
}

export const CONTENT_KINDS = ['words', 'expressions', 'builders', 'grammar', 'pairs'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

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
