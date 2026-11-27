/**
 * Chargement du contenu embarqué, un niveau à la fois (import dynamique).
 */
import {
  LEVELS,
  type Builder,
  type Expression,
  type Grammar,
  type Level,
  type Pair,
  type Word,
} from './schemas';

type Files<T> = Record<string, () => Promise<{ default: T[] }>>;

const FILES = {
  words: import.meta.glob<{ default: Word[] }>('../data/words/*.json') as Files<Word>,
  expressions: import.meta.glob<{ default: Expression[] }>(
    '../data/expressions/*.json',
  ) as Files<Expression>,
  builders: import.meta.glob<{ default: Builder[] }>('../data/builders/*.json') as Files<Builder>,
  pairs: import.meta.glob<{ default: Pair[] }>('../data/pairs/*.json') as Files<Pair>,
  grammar: import.meta.glob<{ default: Grammar[] }>('../data/grammar/*.json') as Files<Grammar>,
};
type Kind = keyof typeof FILES;
type ItemOf<K extends Kind> = K extends 'words'
  ? Word
  : K extends 'expressions'
    ? Expression
    : K extends 'builders'
      ? Builder
      : K extends 'pairs'
        ? Pair
        : Grammar;

const levelOf = (path: string) => path.split('/').pop()!.replace('.json', '') as Level;

/** Niveaux qui ont du contenu « mots ». */
export const WORD_LEVELS: readonly Level[] = LEVELS.filter((l) =>
  Object.keys(FILES.words).some((p) => levelOf(p) === l),
);

const cache = new Map<string, Promise<unknown[]>>();

function load<K extends Kind>(kind: K, level: Level): Promise<ItemOf<K>[]> {
  const files = FILES[kind] as Files<ItemOf<K>>;
  const path = Object.keys(files).find((p) => levelOf(p) === level);
  if (!path) return Promise.resolve([]);
  const id = `${kind}/${level}`;
  let p = cache.get(id);
  if (!p) {
    p = files[path]!().then((m) => m.default);
    cache.set(id, p);
  }
  return p as Promise<ItemOf<K>[]>;
}

export const loadWords = (level: Level) => load('words', level);
export const loadExpressions = (level: Level) => load('expressions', level);
export const loadBuilders = (level: Level) => load('builders', level);
export const loadPairs = (level: Level) => load('pairs', level);
export const loadGrammar = (level: Level) => load('grammar', level);

/** Niveaux pris en compte : le niveau choisi, et les inférieurs si demandé. */
export function levelsFor(level: Level, includeLower: boolean): Level[] {
  const i = LEVELS.indexOf(level);
  return includeLower ? LEVELS.slice(0, i + 1) : [level];
}

const many =
  <T>(fn: (l: Level) => Promise<T[]>) =>
  async (levels: readonly Level[]): Promise<T[]> =>
    (await Promise.all(levels.map(fn))).flat();

export const loadWordsFor = many(loadWords);
export const loadExpressionsFor = many(loadExpressions);
export const loadBuildersFor = many(loadBuilders);
export const loadPairsFor = many(loadPairs);
export const loadGrammarFor = many(loadGrammar);
