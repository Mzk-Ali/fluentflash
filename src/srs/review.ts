import { LATENCY_HISTORY } from './config';
import type { Fsrs } from './fsrs';
import { isSuccess } from './grade';
import { isMastered } from './mastery';
import type { CardState, Direction, Grade, Level, Module, ReviewLog } from './types';
import { cardKey } from './types';

/** Nouvelle carte, jamais révisée. */
export function createCardState(
  fsrs: Fsrs,
  init: { entryId: string; direction: Direction; level: Level; module: Module },
  now: Date,
): CardState {
  return {
    key: cardKey(init.entryId, init.direction),
    ...init,
    fsrs: fsrs.newCard(now),
    lastLatencies: [],
    lapses: 0,
    starred: false,
    suspended: false,
    firstSeen: now.toISOString(),
  };
}

export interface ReviewInput {
  grade: Grade;
  latencyMs: number | null;
  timerMs: number;
  sessionId: string;
  now: Date;
}

/**
 * Applique une note à une carte : mise à jour FSRS, temps de réussite, échecs,
 * et ligne de journal. Ne modifie pas la carte d'origine.
 */
export function applyReview(
  fsrs: Fsrs,
  card: CardState,
  input: ReviewInput,
): { card: CardState; log: ReviewLog } {
  const { grade, latencyMs, timerMs, sessionId, now } = input;
  const lastLatencies =
    isSuccess(grade) && latencyMs !== null
      ? [...card.lastLatencies, latencyMs].slice(-LATENCY_HISTORY)
      : card.lastLatencies;
  const next: CardState = {
    ...card,
    fsrs: fsrs.review(card.fsrs, grade, now),
    lastLatencies,
    lapses: grade === 'again' ? card.lapses + 1 : card.lapses,
  };
  if (!next.masteredAt && isMastered(next)) next.masteredAt = now.toISOString();
  return {
    card: next,
    log: { key: card.key, ts: now.toISOString(), grade, latencyMs, timerMs, sessionId },
  };
}
