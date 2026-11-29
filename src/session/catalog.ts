/**
 * Catalogue des cartes jouables : transforme le contenu en définitions de cartes
 * pour la file de séance.
 */
import {
  loadBuildersFor,
  loadExpressionsFor,
  loadGrammarFor,
  loadPairsFor,
  loadWordsFor,
} from '../content/load';
import {
  audioPath,
  type Builder,
  type Expression,
  type Grammar,
  type GrammarDrill,
  type Level,
  type Pair,
  type Word,
} from '../content/schemas';
import type { DirectionSetting, ListeningSource, PronunciationExercise } from '../db/db';
import type { Clip } from '../lib/audio';
import type { Direction, Module } from '../srs/types';
import { cardKey } from '../srs/types';

export type SessionModule =
  'word' | 'image' | 'expression' | 'builder' | 'listening' | 'grammar' | 'pronunciation' | 'mix';

export const MODULE_NAMES: Record<SessionModule, string> = {
  word: 'Mots',
  image: 'Images',
  expression: 'Expressions',
  builder: 'Sentence builders',
  listening: 'Écoute',
  grammar: 'Grammaire',
  pronunciation: 'Prononciation',
  mix: 'Séance du jour',
};

/** Bonus de chrono des cartes longues (expressions, mini-phrases), section 3. */
export const LONG_CARD_BONUS_MS = 3000;
/** Chrono d'une dictée (le temps de taper). */
export const DICTATION_TIMER_MS = 25_000;
/** Nombre de mini-phrases montrées en exemple sur la fiche découverte. */
export const DISCOVERY_EXAMPLES = 2;

interface DefBase {
  key: string;
  entryId: string;
  /** Les cartes d'un même groupe ne se suivent pas. */
  group: string;
  direction: Direction;
  level: Level;
  module: Module;
  /** Prérequis : toutes ces cartes doivent avoir été vues. */
  requires?: string[];
  /** Prérequis : au moins une de ces cartes doit avoir été vue. */
  requiresAnyOf?: string[];
  /** Chrono de base propre au type de carte (sinon : réglage « chrono »). */
  timerBaseMs?: number;
  timerBonusMs: number;
}

export type ListenSourceKind = Exclude<ListeningSource, 'mix'>;

export type CardDef =
  | (DefBase & { kind: 'word'; word: Word })
  | (DefBase & { kind: 'image'; word: Word & { image: string } })
  | (DefBase & { kind: 'expression'; expression: Expression })
  | (DefBase & { kind: 'drill'; builder: Builder; index: number })
  | (DefBase & {
      kind: 'listen';
      source: ListenSourceKind;
      dictation: boolean;
      clip: Clip;
      /** Texte entendu (réponse de la dictée). */
      en: string;
      fr: string;
      word: Word | null;
    })
  | (DefBase & { kind: 'grammar'; rule: Grammar; index: number; drill: GrammarDrill })
  | (DefBase & { kind: 'pair'; pair: Pair })
  | (DefBase & { kind: 'stress'; word: Word & { syllables: string[]; stress: number } })
  | (DefBase & {
      kind: 'spoken';
      /** Forme orale entendue (gonna). */
      spoken: string;
      /** Forme écrite complète (going to). */
      full: string;
      fr: string;
      clip: Clip;
      fullClip: Clip;
    });

export const directionsFor = (d: DirectionSetting): Direction[] =>
  d === 'mixed' ? ['fr-en', 'en-fr'] : [d];

const wordSeen = (id: string) => [
  cardKey(id, 'fr-en'),
  cardKey(id, 'en-fr'),
  cardKey(id, 'img-en'),
];

// --------------------------------------------------------- lecture / production

/** Les deux sens d'une entrée ; en mode mixte, EN→FR seulement après FR→EN. */
function withDirections<T extends Omit<DefBase, 'key' | 'direction' | 'requires'>>(
  base: T,
  dirs: Direction[],
): (T & Pick<DefBase, 'key' | 'direction' | 'requires'>)[] {
  return dirs.map((direction) => ({
    ...base,
    key: cardKey(base.entryId, direction),
    direction,
    requires:
      direction === 'en-fr' && dirs.includes('fr-en')
        ? [cardKey(base.entryId, 'fr-en')]
        : undefined,
  }));
}

const byFrequency = (words: readonly Word[]) => [...words].sort((a, b) => a.freqRank - b.freqRank);

export function wordDefs(words: readonly Word[], dirs: Direction[]): CardDef[] {
  return byFrequency(words).flatMap((word) =>
    withDirections(
      {
        kind: 'word' as const,
        entryId: word.id,
        group: word.id,
        level: word.level,
        module: 'word' as const,
        timerBonusMs: 0,
        word,
      },
      dirs,
    ),
  );
}

/**
 * Cartes Image → anglais (sens unique), pour les mots qui ont une image.
 * Même groupe que le mot : la carte image ne suit jamais la carte du mot.
 */
export function imageDefs(words: readonly Word[]): CardDef[] {
  return byFrequency(words)
    .filter((w): w is Word & { image: string } => w.image !== null)
    .map((word) => ({
      kind: 'image' as const,
      key: cardKey(word.id, 'img-en'),
      entryId: word.id,
      group: word.id,
      direction: 'img-en' as const,
      level: word.level,
      module: 'image' as const,
      timerBonusMs: 0,
      word,
    }));
}

export function expressionDefs(expressions: readonly Expression[], dirs: Direction[]): CardDef[] {
  return expressions.flatMap((expression) =>
    withDirections(
      {
        kind: 'expression' as const,
        entryId: expression.id,
        group: expression.id,
        level: expression.level,
        module: 'expression' as const,
        timerBonusMs: LONG_CARD_BONUS_MS,
        expression,
      },
      dirs,
    ),
  );
}

/** Ordre des mini-phrases : les exemples de la fiche découverte en dernier. */
const drillOrder = (b: Builder) => {
  const order = b.drills.map((_, i) => i);
  return [...order.slice(DISCOVERY_EXAMPLES), ...order.slice(0, DISCOVERY_EXAMPLES)];
};

/** Mini-phrases des builders (FR→EN, la production), groupées par builder. */
export function drillDefs(builders: readonly Builder[]): CardDef[] {
  return builders.flatMap((builder) =>
    drillOrder(builder).map((index) => {
      const entryId = `${builder.id}#${index}`;
      return {
        kind: 'drill' as const,
        key: cardKey(entryId, 'fr-en'),
        entryId,
        group: builder.id,
        direction: 'fr-en' as const,
        level: builder.level,
        module: 'builder' as const,
        timerBonusMs: LONG_CARD_BONUS_MS,
        builder,
        index,
      };
    }),
  );
}

// ------------------------------------------------------------------- écoute

interface ListenOptions {
  dictation: boolean;
  /** « Écoute seule » : pas besoin d'avoir vu la carte à l'écrit. */
  listeningOnly: boolean;
  listeningTimerMs: number;
}

export function listenDefs(
  content: {
    words: readonly Word[];
    expressions: readonly Expression[];
    builders: readonly Builder[];
  },
  source: ListeningSource,
  opts: ListenOptions,
): CardDef[] {
  const direction: Direction = opts.dictation ? 'audio-write' : 'audio-fr';
  const make = (
    s: ListenSourceKind,
    entryId: string,
    group: string,
    level: Level,
    en: string,
    fr: string,
    clip: Clip,
    seen: string[],
    word: Word | null,
  ): CardDef => ({
    kind: 'listen',
    source: s,
    dictation: opts.dictation,
    key: cardKey(entryId, direction),
    entryId,
    group,
    direction,
    level,
    module: 'listening',
    requiresAnyOf: opts.listeningOnly ? undefined : seen,
    timerBaseMs: opts.dictation ? DICTATION_TIMER_MS : opts.listeningTimerMs,
    timerBonusMs: 0,
    clip,
    en,
    fr,
    word,
  });

  const words = () =>
    byFrequency(content.words).map((w) =>
      make(
        'word',
        w.id,
        w.id,
        w.level,
        w.en[0]!,
        w.fr,
        { src: w.audio, text: w.en[0]! },
        wordSeen(w.id),
        w,
      ),
    );
  const expressions = () =>
    content.expressions.map((x) =>
      make(
        'expression',
        x.id,
        x.id,
        x.level,
        x.en[0]!,
        x.fr,
        { src: x.audio, text: x.en[0]! },
        [cardKey(x.id, 'fr-en'), cardKey(x.id, 'en-fr')],
        null,
      ),
    );
  const drills = () =>
    content.builders.flatMap((b) =>
      drillOrder(b).map((i) => {
        const id = `${b.id}#${i}`;
        const d = b.drills[i]!;
        return make(
          'builder',
          id,
          b.id,
          b.level,
          d.en[0]!,
          d.fr,
          { src: audioPath(id), text: d.en[0]! },
          [cardKey(id, 'fr-en')],
          null,
        );
      }),
    );
  const examples = () =>
    byFrequency(content.words).map((w) => {
      const id = `${w.id}#ex`;
      return make(
        'example',
        id,
        w.id,
        w.level,
        w.exampleEn,
        w.exampleFr,
        { src: audioPath(id), text: w.exampleEn },
        wordSeen(w.id),
        null,
      );
    });

  switch (source) {
    case 'word':
      return words();
    case 'expression':
      return expressions();
    case 'builder':
      return drills();
    case 'example':
      return examples();
    case 'mix':
      return interleave([
        { items: words(), weight: 2 },
        { items: expressions(), weight: 1 },
        { items: drills(), weight: 1 },
        { items: examples(), weight: 1 },
      ]);
  }
}

// ------------------------------------------------------------ prononciation

export function pairDefs(pairs: readonly Pair[]): CardDef[] {
  return pairs.map((pair) => ({
    kind: 'pair' as const,
    key: cardKey(pair.id, 'single'),
    entryId: pair.id,
    group: pair.id,
    direction: 'single' as const,
    level: pair.level,
    module: 'pronunciation' as const,
    timerBonusMs: 0,
    pair,
  }));
}

/** Syllabe accentuée : mots de 2 syllabes ou plus, déjà vus à l'écrit. */
export function stressDefs(words: readonly Word[]): CardDef[] {
  return byFrequency(words)
    .filter(
      (w): w is Word & { syllables: string[]; stress: number } =>
        !!w.syllables && w.syllables.length > 1 && w.stress !== null,
    )
    .map((word) => {
      const entryId = `${word.id}#stress`;
      return {
        kind: 'stress' as const,
        key: cardKey(entryId, 'single'),
        entryId,
        group: word.id,
        direction: 'single' as const,
        level: word.level,
        module: 'pronunciation' as const,
        requiresAnyOf: wordSeen(word.id),
        timerBonusMs: 0,
        word,
      };
    });
}

/** Formes orales (gonna, wanna, gimme…) : on entend la forme rapide, on retrouve l'écrit. */
export function spokenDefs(content: {
  words: readonly Word[];
  expressions: readonly Expression[];
  builders: readonly Builder[];
}): CardDef[] {
  const tidy = (s: string) => s.replace(/;/g, ' / ');
  const entries = [
    ...content.words.map((w) => ({
      id: w.id,
      level: w.level,
      sf: w.spokenForm,
      full: w.en[0]!,
      fr: w.fr,
      audio: w.audio,
    })),
    ...content.expressions.map((x) => ({
      id: x.id,
      level: x.level,
      sf: x.spokenForm,
      full: x.en[0]!,
      fr: x.fr,
      audio: x.audio,
    })),
    ...content.builders.map((b) => ({
      id: b.id,
      level: b.level,
      sf: b.spokenForm,
      full: b.en.join(' / '),
      fr: b.fr,
      audio: b.audio,
    })),
  ];
  return entries
    .filter((e): e is typeof e & { sf: string } => !!e.sf)
    .map((e) => {
      const entryId = `${e.id}#sf`;
      return {
        kind: 'spoken' as const,
        key: cardKey(entryId, 'single'),
        entryId,
        group: e.id,
        direction: 'single' as const,
        level: e.level,
        module: 'pronunciation' as const,
        timerBonusMs: LONG_CARD_BONUS_MS,
        spoken: tidy(e.sf),
        full: e.full,
        fr: e.fr,
        clip: { src: audioPath(entryId), text: e.sf },
        fullClip: { src: e.audio, text: e.full },
      };
    });
}

// ---------------------------------------------------------------- grammaire

/** Nouvelles règles introduites par jour au maximum (section 3). */
export const NEW_RULES_PER_DAY = 2;

/** Réponse attendue d'un exercice de grammaire. */
export function grammarAnswer(drill: GrammarDrill): string[] {
  switch (drill.kind) {
    case 'translate':
      return drill.en;
    case 'choose':
      return [drill.prompt.replace('___', drill.answer)];
    case 'fix':
      return [drill.answer];
  }
}

/**
 * Exercices de grammaire, dans l'ordre du programme du niveau (ordre des règles
 * dans le fichier). Le groupe est la règle : les exercices de règles différentes
 * se mélangent. Ils n'entrent qu'après la fiche découverte (gérée par le moteur).
 */
export function grammarDefs(rules: readonly Grammar[]): CardDef[] {
  return rules.flatMap((rule) =>
    rule.drills.map((drill, index) => {
      const entryId = `${rule.id}#${index}`;
      return {
        kind: 'grammar' as const,
        key: cardKey(entryId, 'single'),
        entryId,
        group: rule.id,
        direction: 'single' as const,
        level: rule.level,
        module: 'grammar' as const,
        timerBonusMs: drill.kind === 'choose' ? 0 : LONG_CARD_BONUS_MS,
        rule,
        index,
        drill,
      };
    }),
  );
}

/** Règles liées à chaque sentence builder (bouton « Voir la règle »). */
export function rulesByBuilder(rules: readonly Grammar[]): Map<string, Grammar[]> {
  const map = new Map<string, Grammar[]>();
  for (const r of rules) for (const b of r.relatedBuilders) map.set(b, [...(map.get(b) ?? []), r]);
  return map;
}

// ---------------------------------------------------------------- assemblage

/**
 * Fusion pondérée de listes ordonnées : chaque liste avance à proportion de son poids.
 */
export function interleave<T>(lists: { items: readonly T[]; weight: number }[]): T[] {
  const out: T[] = [];
  const pos = lists.map(() => 0);
  const credit = lists.map(() => 0);
  while (lists.some((l, i) => pos[i]! < l.items.length)) {
    lists.forEach((l, i) => {
      credit[i]! += l.weight;
      while (credit[i]! >= 1 && pos[i]! < l.items.length) {
        out.push(l.items[pos[i]!]!);
        pos[i]!++;
        credit[i]! -= 1;
      }
    });
  }
  return out;
}

export interface Content {
  words: readonly Word[];
  expressions: readonly Expression[];
  builders: readonly Builder[];
  pairs: readonly Pair[];
  grammar: readonly Grammar[];
}

/**
 * Équilibre de la Séance du jour (section 4) : environ 40 % mots et images,
 * 20 % expressions et builders, 20 % écoute, 15 % grammaire, 5 % prononciation.
 * Il ordonne les nouvelles cartes ; les cartes dues passent toujours avant.
 */
export const MIX_WEIGHTS = {
  word: 0.3,
  image: 0.1,
  expression: 0.1,
  builder: 0.1,
  listening: 0.2,
  grammar: 0.15,
  pronunciation: 0.05,
} as const;

export interface BuildOptions {
  direction: DirectionSetting;
  themeFilter: readonly string[];
  listeningSource?: ListeningSource;
  dictation?: boolean;
  listeningOnly?: boolean;
  listeningTimerMs?: number;
  pronunciationExercise?: PronunciationExercise;
}

const themed =
  (filter: readonly string[]) =>
  (x: { themes: readonly string[] }): boolean =>
    filter.length === 0 || x.themes.some((t) => filter.includes(t));

/** Construit les cartes d'un module, dans l'ordre d'introduction. */
export function buildDefs(module: SessionModule, content: Content, opts: BuildOptions): CardDef[] {
  const dirs = directionsFor(opts.direction);
  const inTheme = themed(opts.themeFilter);
  const themedContent = {
    words: content.words.filter(inTheme),
    expressions: content.expressions.filter(inTheme),
    // Les builders n'ont pas de thème : le filtre ne s'applique pas.
    builders: content.builders,
  };
  const listenOpts = {
    dictation: opts.dictation ?? false,
    listeningOnly: opts.listeningOnly ?? false,
    listeningTimerMs: opts.listeningTimerMs ?? 8000,
  };
  const words = () => wordDefs(themedContent.words, dirs);
  const images = () => imageDefs(themedContent.words);
  const expressions = () => expressionDefs(themedContent.expressions, dirs);
  const drills = () => drillDefs(content.builders);
  const pronunciation = (ex: PronunciationExercise) => {
    switch (ex) {
      case 'pairs':
        return pairDefs(content.pairs);
      case 'stress':
        return stressDefs(themedContent.words);
      case 'spoken':
        return spokenDefs(themedContent);
      case 'mix':
        return interleave([
          { items: pairDefs(content.pairs), weight: 1 },
          { items: stressDefs(themedContent.words), weight: 1 },
          { items: spokenDefs(themedContent), weight: 1 },
        ]);
    }
  };
  switch (module) {
    case 'word':
      return words();
    case 'image':
      return images();
    case 'expression':
      return expressions();
    case 'builder':
      return drills();
    case 'listening':
      return listenDefs(themedContent, opts.listeningSource ?? 'mix', listenOpts);
    case 'grammar':
      return grammarDefs(content.grammar);
    case 'pronunciation':
      return pronunciation(opts.pronunciationExercise ?? 'mix');
    case 'mix': {
      const w = MIX_WEIGHTS;
      return interleave([
        { items: words(), weight: w.word },
        { items: images(), weight: w.image },
        { items: expressions(), weight: w.expression },
        { items: drills(), weight: w.builder },
        {
          items: listenDefs(themedContent, 'mix', { ...listenOpts, dictation: false }),
          weight: w.listening,
        },
        { items: grammarDefs(content.grammar), weight: w.grammar },
        { items: pairDefs(content.pairs), weight: w.pronunciation },
      ]);
    }
  }
}

export interface CatalogOptions extends BuildOptions {
  levels: readonly Level[];
}

export async function loadDefs(module: SessionModule, opts: CatalogOptions): Promise<CardDef[]> {
  return buildDefs(module, await loadContent(opts.levels), opts);
}

export async function loadContent(levels: readonly Level[]): Promise<Content> {
  const [words, expressions, builders, pairs, grammar] = await Promise.all([
    loadWordsFor(levels),
    loadExpressionsFor(levels),
    loadBuildersFor(levels),
    loadPairsFor(levels),
    loadGrammarFor(levels),
  ]);
  return { words, expressions, builders, pairs, grammar };
}

const ALL_MODULES: SessionModule[] = [
  'word',
  'image',
  'expression',
  'builder',
  'listening',
  'grammar',
  'pronunciation',
];

/**
 * Toutes les variantes de cartes d'un contenu (deux sens, dictée, accent,
 * formes orales…), sans doublon : pour retrouver n'importe quelle clé
 * enregistrée (séance ciblée, points faibles, bibliothèque).
 */
export function allDefs(content: Content, listeningTimerMs = 8000): CardDef[] {
  const out = new Map<string, CardDef>();
  const base: BuildOptions = {
    direction: 'mixed',
    themeFilter: [],
    listeningSource: 'mix',
    listeningOnly: true,
    listeningTimerMs,
    pronunciationExercise: 'mix',
  };
  for (const dictation of [false, true])
    for (const m of ALL_MODULES)
      for (const d of buildDefs(m, content, { ...base, dictation }))
        if (!out.has(d.key)) out.set(d.key, d);
  return [...out.values()];
}

/** Texte court d'une carte, pour les listes (résumé, points faibles). */
export function defText(def: CardDef): { fr: string; en: string } {
  switch (def.kind) {
    case 'word':
    case 'image':
    case 'stress':
      return { fr: def.word.fr, en: def.word.en[0]! };
    case 'expression':
      return { fr: def.expression.fr, en: def.expression.en[0]! };
    case 'drill': {
      const d = def.builder.drills[def.index]!;
      return { fr: d.fr, en: d.en[0]! };
    }
    case 'listen':
      return { fr: def.fr, en: def.en };
    case 'pair':
      return { fr: def.pair.contrast, en: `${def.pair.a.word} / ${def.pair.b.word}` };
    case 'spoken':
      return { fr: def.full, en: def.spoken };
    case 'grammar':
      return {
        fr: def.drill.kind === 'translate' ? def.drill.fr : def.rule.title,
        en: grammarAnswer(def.drill)[0]!,
      };
  }
}

/** Clip audio de la réponse anglaise d'une carte. */
export function defClip(def: CardDef): Clip {
  switch (def.kind) {
    case 'word':
    case 'image':
    case 'stress':
      return { src: def.word.audio, text: def.word.en[0]! };
    case 'expression':
      return { src: def.expression.audio, text: def.expression.en[0]! };
    case 'drill': {
      const d = def.builder.drills[def.index]!;
      return { src: audioPath(`${def.builder.id}#${def.index}`), text: d.en[0]! };
    }
    case 'listen':
    case 'spoken':
      return def.clip;
    case 'pair':
      return { src: def.pair.a.audio, text: def.pair.a.word };
    case 'grammar':
      // Pas de fichier pour les réponses d'exercices : voix du système.
      return { src: null, text: grammarAnswer(def.drill)[0]! };
  }
}

/** Clip de la phrase d'exemple d'un mot ou d'une expression. */
export function exampleClip(def: CardDef): Clip | null {
  if (def.kind === 'word' || def.kind === 'image')
    return { src: audioPath(`${def.word.id}#ex`), text: def.word.exampleEn };
  if (def.kind === 'expression')
    return { src: audioPath(`${def.expression.id}#ex`), text: def.expression.exampleEn };
  return null;
}
