import type { Level } from '../content/schemas';

export type { Level };

export type Direction = 'fr-en' | 'en-fr' | 'img-en' | 'audio-fr' | 'audio-write' | 'single';

export type Module =
  'word' | 'image' | 'expression' | 'builder' | 'listening' | 'grammar' | 'pronunciation';

export type Grade = 'again' | 'hard' | 'good' | 'easy';

/** État FSRS d'une carte, sérialisable (dates au format ISO). */
export interface FsrsCard {
  cardId: string;
  stability: number;
  stabilityFast: number;
  difficulty: number;
  state: number;
  scheduleStatus: string;
  dueAt: string;
  lastReviewAt: string | null;
  reps: number;
  lapses: number;
  scheduledDays: number;
  learningStep: number;
}

/** Progression d'un couple carte × sens (table `cards`, section 5). */
export interface CardState {
  /** `${entryId}|${direction}` */
  key: string;
  /** "w_b1_0142", ou "s_a2_0004#2" pour une mini-phrase. */
  entryId: string;
  direction: Direction;
  level: Level;
  module: Module;
  fsrs: FsrsCard;
  /** 5 derniers temps de réussite, en ms. */
  lastLatencies: number[];
  lapses: number;
  starred: boolean;
  suspended: boolean;
  note?: string;
  /** Date ISO de la première révision. */
  firstSeen: string;
  /** Date ISO du premier passage en « maîtrisée » (bilan hebdo). */
  masteredAt?: string;
}

/** Journal des révisions (table `reviews`, section 5). */
export interface ReviewLog {
  id?: number;
  key: string;
  ts: string;
  grade: Grade;
  /** null = chrono écoulé sans tap. */
  latencyMs: number | null;
  timerMs: number;
  sessionId: string;
}

export const cardKey = (entryId: string, direction: Direction): string => `${entryId}|${direction}`;
