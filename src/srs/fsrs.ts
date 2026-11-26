/**
 * Enveloppe de ts-fsrs : planification entre les jours.
 * Les répétitions à l'intérieur d'une séance sont gérées par la file (queue.ts),
 * d'où enableShortTerm: false.
 */
import { DefaultScheduler, Rating } from 'ts-fsrs';
import { DESIRED_RETENTION, MAXIMUM_INTERVAL_DAYS } from './config';
import type { FsrsCard, Grade } from './types';

type Scheduler = Awaited<ReturnType<typeof DefaultScheduler>>;
type SchedulerCard = ReturnType<Scheduler['newCard']>;
type ReviewCard = Record<string, unknown>;

const RATING: Record<Grade, 1 | 2 | 3 | 4> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

export interface Fsrs {
  newCard(now: Date): FsrsCard;
  review(card: FsrsCard, grade: Grade, now: Date): FsrsCard;
}

function toPlain(card: SchedulerCard): FsrsCard {
  const c = card as unknown as Record<string, unknown>;
  const iso = (d: unknown) => (d ? new Date(d as Date).toISOString() : null);
  return {
    cardId: String(c.cardId),
    stability: Number(c.stability),
    stabilityFast: Number(c.stabilityFast ?? 0),
    difficulty: Number(c.difficulty),
    state: Number(c.state),
    scheduleStatus: String(c.scheduleStatus),
    dueAt: iso(c.dueAt)!,
    lastReviewAt: iso(c.lastReviewAt),
    reps: Number(c.reps),
    lapses: Number(c.lapses),
    scheduledDays: Number(c.scheduledDays),
    learningStep: Number(c.learningStep ?? 0),
  };
}

function fromPlain(card: FsrsCard): ReviewCard {
  return {
    ...card,
    dueAt: new Date(card.dueAt),
    lastReviewAt: card.lastReviewAt ? new Date(card.lastReviewAt) : null,
  } as unknown as ReviewCard;
}

/** Crée le planificateur (asynchrone : chargement du modèle FSRS). */
export async function createFsrs(): Promise<Fsrs> {
  const scheduler = await DefaultScheduler({
    desiredRetention: DESIRED_RETENTION,
    maximumInterval: MAXIMUM_INTERVAL_DAYS,
    enableShortTerm: false,
    enableFuzz: false,
  });
  return {
    newCard: (now) => toPlain(scheduler.newCard({ now })),
    review: (card, grade, now) =>
      toPlain(
        scheduler.review({
          // Le type public de DefaultScheduler est une union de modèles FSRS
          // incompatible avec lui-même ; la forme réelle est testée (fsrs.test.ts).
          card: fromPlain(card) as never,
          grade: RATING[grade],
          now,
        }).card as SchedulerCard,
      ),
  };
}

export const isDue = (card: FsrsCard, now: Date): boolean =>
  new Date(card.dueAt).getTime() <= now.getTime();

/** Retard en jours (négatif si la carte n'est pas encore due). */
export const overdueDays = (card: FsrsCard, now: Date): number =>
  (now.getTime() - new Date(card.dueAt).getTime()) / 86_400_000;
