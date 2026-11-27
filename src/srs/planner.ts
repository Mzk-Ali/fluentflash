/**
 * Préparation d'une séance : quelles cartes sont dues, quelles nouvelles cartes
 * peuvent entrer.
 */
import { isDue, overdueDays } from './fsrs';
import type { QueueItem } from './queue';
import type { CardState } from './types';

/** Cartes dues (non suspendues), les plus en retard d'abord. */
export function selectDue(cards: readonly CardState[], now: Date): QueueItem[] {
  return cards
    .filter((c) => !c.suspended && isDue(c.fsrs, now))
    .sort((a, b) => overdueDays(b.fsrs, now) - overdueDays(a.fsrs, now))
    .map(({ key, entryId }) => ({ key, entryId }));
}

export const countDue = (cards: readonly CardState[], now: Date): number =>
  cards.reduce((n, c) => n + (!c.suspended && isDue(c.fsrs, now) ? 1 : 0), 0);

export interface NewCandidate extends QueueItem {
  /**
   * Clés de cartes qui doivent avoir été vues avant celle-ci : une carte
   * d'écoute après le même mot à l'écrit, un exercice de grammaire après la
   * fiche découverte de sa règle.
   */
  requires?: readonly string[];
  /** Au moins une de ces cartes doit avoir été vue (ex. le mot, dans n'importe quel sens). */
  requiresAnyOf?: readonly string[];
}

/**
 * Nouvelles cartes possibles, dans l'ordre de fréquence fourni : jamais vues,
 * et dont les prérequis ont été vus.
 */
export function selectNewCandidates(
  ordered: readonly NewCandidate[],
  seenKeys: ReadonlySet<string>,
): QueueItem[] {
  return ordered
    .filter(
      (c) =>
        !seenKeys.has(c.key) &&
        (c.requires ?? []).every((k) => seenKeys.has(k)) &&
        (!c.requiresAnyOf?.length || c.requiresAnyOf.some((k) => seenKeys.has(k))),
    )
    .map(({ key, entryId }) => ({ key, entryId }));
}

/** Nouvelles cartes introduites aujourd'hui (date locale de `now`). */
export function countNewToday(cards: readonly CardState[], now: Date): number {
  const day = now.toDateString();
  return cards.filter((c) => new Date(c.firstSeen).toDateString() === day).length;
}
