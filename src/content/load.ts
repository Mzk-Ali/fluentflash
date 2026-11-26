/**
 * Chargement du contenu embarqué, un niveau à la fois (import dynamique).
 */
import { LEVELS, type Level, type Word } from './schemas';

const wordFiles = import.meta.glob<{ default: Word[] }>('../data/words/*.json');

const levelOf = (path: string) => path.split('/').pop()!.replace('.json', '') as Level;

/** Niveaux qui ont du contenu « mots ». */
export const WORD_LEVELS: readonly Level[] = LEVELS.filter((l) =>
  Object.keys(wordFiles).some((p) => levelOf(p) === l),
);

const cache = new Map<Level, Promise<Word[]>>();

export function loadWords(level: Level): Promise<Word[]> {
  const path = Object.keys(wordFiles).find((p) => levelOf(p) === level);
  if (!path) return Promise.resolve([]);
  let p = cache.get(level);
  if (!p) {
    p = wordFiles[path]!().then((m) => m.default);
    cache.set(level, p);
  }
  return p;
}

/** Niveaux pris en compte : le niveau choisi, et les inférieurs si demandé. */
export function levelsFor(level: Level, includeLower: boolean): Level[] {
  const i = LEVELS.indexOf(level);
  return includeLower ? LEVELS.slice(0, i + 1) : [level];
}

export async function loadWordsFor(levels: readonly Level[]): Promise<Word[]> {
  return (await Promise.all(levels.map(loadWords))).flat();
}
