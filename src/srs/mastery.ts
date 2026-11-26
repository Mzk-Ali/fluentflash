import {
  EASY_RATIO,
  FLUENCY_FACTOR,
  FLUENCY_MIN_MS,
  LEECH_LAPSES,
  MASTERY_LATENCY_MS,
  MASTERY_LATENCY_SAMPLES,
  MASTERY_STABILITY_DAYS,
  NEXT_LEVEL_MASTERED_RATIO,
  NEXT_LEVEL_SEEN_RATIO,
} from './config';
import type { CardState } from './types';

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * Maîtrisée = stabilité FSRS ≥ 21 jours ET médiane des 3 dernières réussites
 * sous le seuil du module (2,5 s mots/images, 4 s expressions/builders).
 */
export function isMastered(card: CardState): boolean {
  if (card.fsrs.stability < MASTERY_STABILITY_DAYS) return false;
  const recent = card.lastLatencies.slice(-MASTERY_LATENCY_SAMPLES);
  if (recent.length < MASTERY_LATENCY_SAMPLES) return false;
  return median(recent)! <= MASTERY_LATENCY_MS[card.module];
}

/** Carte difficile : ratée 6 fois ou plus. */
export const isLeech = (card: CardState): boolean => card.lapses >= LEECH_LAPSES;

/**
 * Nombre de réussites rapides d'une carte (temps ≤ EASY_RATIO × chrono de base),
 * parmi les temps conservés.
 */
export const fastSuccesses = (card: CardState, baseTimerMs: number): number =>
  card.lastLatencies.filter((ms) => ms <= baseTimerMs * EASY_RATIO).length;

/** Mode Fluidité : chrono = max(2 s, base × 0,85 ^ réussites rapides). */
export function fluencyTimerMs(baseTimerMs: number, fastCount: number): number {
  return Math.max(FLUENCY_MIN_MS, Math.round(baseTimerMs * FLUENCY_FACTOR ** fastCount));
}

export interface LevelProgress {
  total: number;
  seen: number;
  mastered: number;
}

/** Progression d'un niveau à partir des cartes enregistrées et du nombre total de cartes. */
export function levelProgress(cards: readonly CardState[], total: number): LevelProgress {
  return {
    total,
    seen: cards.length,
    mastered: cards.filter(isMastered).length,
  };
}

/** Niveau suivant suggéré : 80 % des cartes vues et 60 % maîtrisées. */
export function shouldSuggestNextLevel({ total, seen, mastered }: LevelProgress): boolean {
  if (total === 0) return false;
  return seen / total >= NEXT_LEVEL_SEEN_RATIO && mastered / total >= NEXT_LEVEL_MASTERED_RATIO;
}
