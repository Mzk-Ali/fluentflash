/**
 * Prépare une séance : cartes dues, nouvelles candidates, compteurs pour les
 * plafonds. Logique pure, testée.
 */
import { countDue, countNewToday, selectNewCandidates } from '../srs/planner';
import { isDue, overdueDays } from '../srs/fsrs';
import type { QueueItem } from '../srs/queue';
import type { CardState } from '../srs/types';
import type { CardDef } from './catalog';

export interface PrepareInput {
  /** Cartes jouables, dans l'ordre d'introduction. */
  defs: readonly CardDef[];
  /** Toutes les cartes enregistrées (tous modules). */
  cards: readonly CardState[];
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

const toItem = (d: CardDef): QueueItem => ({ key: d.key, entryId: d.entryId, group: d.group });

export function prepareSession({ defs, cards, now, onlyKeys }: PrepareInput): PreparedSession {
  const byKey = new Map(defs.map((d) => [d.key, d]));

  if (onlyKeys) {
    const items = [...new Set(onlyKeys)].flatMap((k) => {
      const d = byKey.get(k);
      return d ? [toItem(d)] : [];
    });
    return { due: items, newCandidates: [], newToday: 0, dueBacklog: 0 };
  }

  const due = cards
    .filter((c) => byKey.has(c.key) && !c.suspended && isDue(c.fsrs, now))
    .sort((a, b) => overdueDays(b.fsrs, now) - overdueDays(a.fsrs, now))
    .map((c) => toItem(byKey.get(c.key)!));

  const seen = new Set(cards.map((c) => c.key));
  const fresh = selectNewCandidates(
    defs.map((d) => ({ ...toItem(d), requires: d.requires, requiresAnyOf: d.requiresAnyOf })),
    seen,
  ).map((c) => toItem(byKey.get(c.key)!));

  return {
    due,
    newCandidates: fresh,
    // Plafond quotidien et frein : tous modules confondus.
    newToday: countNewToday(cards, now),
    dueBacklog: countDue(cards, now),
  };
}
