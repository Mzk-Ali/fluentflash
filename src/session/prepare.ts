/**
 * Prépare une séance du module Mots : cartes dues, nouvelles candidates,
 * compteurs pour les plafonds. Logique pure, testée.
 */
import type { Word } from '../content/schemas';
import type { DirectionSetting } from '../db/db';
import {
  countDue,
  countNewToday,
  selectDue,
  selectNewCandidates,
  type NewCandidate,
} from '../srs/planner';
import type { QueueItem } from '../srs/queue';
import type { CardState, Direction } from '../srs/types';
import { cardKey } from '../srs/types';

export const directionsFor = (d: DirectionSetting): Direction[] =>
  d === 'mixed' ? ['fr-en', 'en-fr'] : [d];

export interface PrepareInput {
  words: readonly Word[];
  /** Toutes les cartes enregistrées (tous modules). */
  cards: readonly CardState[];
  direction: DirectionSetting;
  themeFilter: readonly string[];
  now: Date;
  /** Rejouer uniquement ces cartes (ex. cartes ratées du résumé). */
  onlyKeys?: readonly string[];
}

export interface PreparedSession {
  due: QueueItem[];
  newCandidates: QueueItem[];
  newToday: number;
  dueBacklog: number;
}

export function prepareWordSession(input: PrepareInput): PreparedSession {
  const { words, cards, direction, themeFilter, now, onlyKeys } = input;
  const dirs = directionsFor(direction);
  const inTheme = (w: Word) =>
    themeFilter.length === 0 || w.themes.some((t) => themeFilter.includes(t));
  const pool = words.filter(inTheme);
  const entryIds = new Set(pool.map((w) => w.id));

  const wordCards = cards.filter(
    (c) => c.module === 'word' && entryIds.has(c.entryId) && dirs.includes(c.direction),
  );

  if (onlyKeys) {
    const keys = new Set(onlyKeys);
    const items = [...keys].map((key) => ({ key, entryId: key.split('|')[0]! }));
    return { due: items, newCandidates: [], newToday: 0, dueBacklog: 0 };
  }

  // Ordre de fréquence ; en mode mixte, EN→FR seulement après FR→EN.
  const ordered: NewCandidate[] = [...pool]
    .sort((a, b) => a.freqRank - b.freqRank)
    .flatMap((w) =>
      dirs.map((d) => ({
        key: cardKey(w.id, d),
        entryId: w.id,
        requires: d === 'en-fr' && dirs.includes('fr-en') ? [cardKey(w.id, 'fr-en')] : undefined,
      })),
    );

  const seen = new Set(cards.map((c) => c.key));
  return {
    due: selectDue(wordCards, now),
    newCandidates: selectNewCandidates(ordered, seen),
    // Plafond quotidien et frein : tous modules confondus.
    newToday: countNewToday(cards, now),
    dueBacklog: countDue(cards, now),
  };
}
