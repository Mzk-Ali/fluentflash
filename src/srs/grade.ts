import { EASY_MAX_MS, EASY_RATIO, HARD_RATIO } from './config';
import type { Grade } from './types';

export interface Answer {
  /** Choix de l'utilisateur : « Raté » ou « Trouvé ». */
  outcome: 'missed' | 'found';
  /** Temps jusqu'au tap « Je l'ai » ; null si le chrono s'est écoulé. */
  latencyMs: number | null;
  /** Durée du chrono de la carte. */
  timerMs: number;
}

/**
 * Note FSRS = choix + temps de réponse (tableau de la section 4).
 * Cas non couvert par la spec (réponse très rapide en ratio mais > 2,5 s,
 * possible avec un chrono long) : Good.
 */
export function computeGrade({ outcome, latencyMs, timerMs }: Answer): Grade {
  if (outcome === 'missed') return 'again';
  if (latencyMs === null) return 'hard';
  const r = latencyMs / timerMs;
  if (r > HARD_RATIO) return 'hard';
  if (r <= EASY_RATIO && latencyMs <= EASY_MAX_MS) return 'easy';
  return 'good';
}

export const isSuccess = (grade: Grade): boolean => grade !== 'again';
