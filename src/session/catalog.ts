/**
 * Catalogue des cartes jouables : transforme le contenu (mots, expressions,
 * mini-phrases de builders) en définitions de cartes pour la file de séance.
 */
import { loadBuildersFor, loadExpressionsFor, loadWordsFor } from '../content/load';
import type { Builder, Expression, Level, Word } from '../content/schemas';
import type { DirectionSetting } from '../db/db';
import type { Direction, Module } from '../srs/types';
import { cardKey } from '../srs/types';

export type SessionModule = 'word' | 'image' | 'expression' | 'builder' | 'mix';

export const MODULE_NAMES: Record<SessionModule, string> = {
  word: 'Mots',
  image: 'Images',
  expression: 'Expressions',
  builder: 'Sentence builders',
  mix: 'Séance du jour',
};

/** Bonus de chrono des cartes longues (expressions, mini-phrases), section 3. */
export const LONG_CARD_BONUS_MS = 3000;

interface DefBase {
  key: string;
  entryId: string;
  /** Les cartes d'un même groupe ne se suivent pas. */
  group: string;
  direction: Direction;
  level: Level;
  module: Module;
  /** Prérequis (clés) avant qu'elle puisse entrer comme nouvelle carte. */
  requires?: string[];
  timerBonusMs: number;
}

export type CardDef =
  | (DefBase & { kind: 'word'; word: Word })
  | (DefBase & { kind: 'image'; word: Word & { image: string } })
  | (DefBase & { kind: 'expression'; expression: Expression })
  | (DefBase & { kind: 'drill'; builder: Builder; index: number });

export const directionsFor = (d: DirectionSetting): Direction[] =>
  d === 'mixed' ? ['fr-en', 'en-fr'] : [d];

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

export function wordDefs(words: readonly Word[], dirs: Direction[]): CardDef[] {
  return [...words]
    .sort((a, b) => a.freqRank - b.freqRank)
    .flatMap((word) =>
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
  return [...words]
    .filter((w): w is Word & { image: string } => w.image !== null)
    .sort((a, b) => a.freqRank - b.freqRank)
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

/** Nombre de mini-phrases montrées en exemple sur la fiche découverte. */
export const DISCOVERY_EXAMPLES = 2;

/**
 * Mini-phrases des builders (FR→EN, la production), groupées par builder.
 * Les exemples de la fiche découverte passent en dernier : juste après la
 * fiche, ils seraient trop faciles.
 */
export function drillDefs(builders: readonly Builder[]): CardDef[] {
  return builders.flatMap((builder) => {
    const order = builder.drills.map((_, i) => i);
    const sorted = [...order.slice(DISCOVERY_EXAMPLES), ...order.slice(0, DISCOVERY_EXAMPLES)];
    return sorted.map((index) => {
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
    });
  });
}

/**
 * Fusion pondérée de listes ordonnées : pour la Séance du jour, environ 2 mots
 * pour 1 expression et 1 mini-phrase (l'équilibre fin arrive en phase 5.2).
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

export interface CatalogOptions {
  levels: readonly Level[];
  direction: DirectionSetting;
  themeFilter: readonly string[];
}

const themed =
  (filter: readonly string[]) =>
  (x: { themes: readonly string[] }): boolean =>
    filter.length === 0 || x.themes.some((t) => filter.includes(t));

/** Construit les cartes d'un module, dans l'ordre d'introduction. */
export function buildDefs(
  module: SessionModule,
  content: {
    words: readonly Word[];
    expressions: readonly Expression[];
    builders: readonly Builder[];
  },
  { direction, themeFilter }: Omit<CatalogOptions, 'levels'>,
): CardDef[] {
  const dirs = directionsFor(direction);
  const inTheme = themed(themeFilter);
  const words = () => wordDefs(content.words.filter(inTheme), dirs);
  const expressions = () => expressionDefs(content.expressions.filter(inTheme), dirs);
  // Les builders n'ont pas de thème : le filtre ne s'applique pas.
  const drills = () => drillDefs(content.builders);
  const images = () => imageDefs(content.words.filter(inTheme));
  switch (module) {
    case 'word':
      return words();
    case 'image':
      return images();
    case 'expression':
      return expressions();
    case 'builder':
      return drills();
    case 'mix':
      // Environ 40 % mots et images, le reste en expressions et mini-phrases.
      return interleave([
        { items: words(), weight: 1.5 },
        { items: images(), weight: 0.5 },
        { items: expressions(), weight: 1 },
        { items: drills(), weight: 1 },
      ]);
  }
}

export async function loadDefs(module: SessionModule, opts: CatalogOptions): Promise<CardDef[]> {
  const need = (m: SessionModule) => module === m || module === 'mix';
  const [words, expressions, builders] = await Promise.all([
    need('word') || need('image') ? loadWordsFor(opts.levels) : [],
    need('expression') ? loadExpressionsFor(opts.levels) : [],
    need('builder') ? loadBuildersFor(opts.levels) : [],
  ]);
  return buildDefs(module, { words, expressions, builders }, opts);
}

/** Texte court d'une carte, pour les listes (résumé, points faibles). */
export function defText(def: CardDef): { fr: string; en: string } {
  switch (def.kind) {
    case 'word':
    case 'image':
      return { fr: def.word.fr, en: def.word.en[0]! };
    case 'expression':
      return { fr: def.expression.fr, en: def.expression.en[0]! };
    case 'drill': {
      const d = def.builder.drills[def.index]!;
      return { fr: d.fr, en: d.en[0]! };
    }
  }
}

/** Texte anglais à lire à voix haute. */
export const defSpeech = (def: CardDef): string => defText(def).en;
