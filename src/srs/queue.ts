/**
 * File de session : décide quelle carte montrer, carte après carte, à l'intérieur
 * d'une séance (section 4). FSRS décide quel jour une carte revient ; la file
 * décide dans combien de cartes.
 *
 * Fonctions pures : chaque appel renvoie un nouvel état sans modifier l'ancien.
 * Pour « Annuler », l'interface garde simplement l'état précédent.
 */
import {
  BACKLOG_BRAKE,
  CONFIRM_GAP,
  DUE_SHUFFLE_CHUNK,
  HARD_NEW_GAP,
  MAX_IN_FLIGHT,
  NEW_POOL_SIZE,
  NEW_PROBABILITY,
  NEW_SPACING,
  RELEARN_GAP,
  STREAK_TO_EXIT,
} from './config';
import { isSuccess } from './grade';
import type { Grade } from './types';

export type Rng = () => number;

/** Une carte candidate (couple entrée × sens). */
export interface QueueItem {
  key: string;
  entryId: string;
  /**
   * Groupe de cartes qui ne doivent pas se suivre (par défaut : l'entrée).
   * Ex. : les mini-phrases d'un même sentence builder.
   */
  group?: string;
}

const groupOf = (item: QueueItem) => item.group ?? item.entryId;
const pick = ({ key, entryId, group }: QueueItem): QueueItem =>
  group === undefined ? { key, entryId } : { key, entryId, group };

interface LearningItem extends QueueItem {
  isNew: boolean;
  /** Position à partir de laquelle la carte peut revenir. */
  reappearAt: number;
  /** Réussites consécutives depuis le dernier échec. */
  streak: number;
  /** Réussites consécutives nécessaires pour sortir. */
  needed: number;
}

export type Source = 'learning' | 'due' | 'new';

export interface CurrentCard extends QueueItem {
  source: Source;
  isNew: boolean;
  /** Index de la carte dans la séance (0 = première carte). */
  shownAt: number;
  streak: number;
  needed: number;
}

export interface SessionSettings {
  /** Nombre de cartes visé. */
  targetCards: number;
  /** Durée visée en ms (prioritaire si atteinte avant le nombre de cartes). */
  targetMs: number | null;
  newPerSession: number;
  dailyNewLimit: number;
}

export interface SessionState {
  settings: SessionSettings;
  startedAt: number;
  /** Nombre de cartes déjà montrées. */
  position: number;
  learning: LearningItem[];
  due: QueueItem[];
  newPool: QueueItem[];
  newThisSession: number;
  newToday: number;
  lastNewAt: number;
  /** Cartes dues restantes (toutes, pas seulement celles de la file). */
  dueBacklog: number;
  current: CurrentCard | null;
  lastShown: QueueItem | null;
  answered: number;
  correct: number;
}

export interface CreateSessionInput {
  /** Cartes dues, les plus en retard d'abord. */
  due: QueueItem[];
  /** Nouvelles cartes possibles, les plus fréquentes d'abord. */
  newCandidates: QueueItem[];
  /** Nouvelles cartes déjà introduites aujourd'hui (tous modules). */
  newToday: number;
  /** Nombre total de cartes dues (par défaut : due.length). */
  dueBacklog?: number;
  settings: SessionSettings;
  now: Date;
  rng?: Rng;
}

const randInt = (rng: Rng, [min, max]: readonly [number, number]) =>
  min + Math.floor(rng() * (max - min + 1));

function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Mélange par paquets : garde l'ordre global (plus en retard d'abord) avec de l'aléatoire. */
export function shuffleInChunks<T>(items: readonly T[], size: number, rng: Rng): T[] {
  const out: T[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...shuffle(items.slice(i, i + size), rng));
  return out;
}

export function createSession(input: CreateSessionInput): SessionState {
  const rng = input.rng ?? Math.random;
  const dueKeys = new Set(input.due.map((d) => d.key));
  return {
    settings: input.settings,
    startedAt: input.now.getTime(),
    position: 0,
    learning: [],
    due: shuffleInChunks(input.due, DUE_SHUFFLE_CHUNK, rng),
    newPool: input.newCandidates.filter((c) => !dueKeys.has(c.key)),
    newThisSession: 0,
    newToday: input.newToday,
    // Valeur finie (sérialisable) qui autorise une nouvelle carte dès le début.
    lastNewAt: -NEW_SPACING,
    dueBacklog: input.dueBacklog ?? input.due.length,
    current: null,
    lastShown: null,
    answered: 0,
    correct: 0,
  };
}

export function targetReached(state: SessionState, now: Date): boolean {
  const { targetCards, targetMs } = state.settings;
  if (state.position >= targetCards) return true;
  return targetMs !== null && now.getTime() - state.startedAt >= targetMs;
}

/** Une carte ne suit jamais la même carte, ni l'autre sens de la même entrée. */
const conflicts = (state: SessionState, item: QueueItem) =>
  state.lastShown !== null &&
  (item.key === state.lastShown.key || groupOf(item) === groupOf(state.lastShown));

/** La carte en réapprentissage qui attend depuis le plus longtemps. */
function oldest(items: readonly LearningItem[]): LearningItem | undefined {
  return items.reduce<LearningItem | undefined>(
    (best, c) => (best === undefined || c.reappearAt < best.reappearAt ? c : best),
    undefined,
  );
}

/** Plafonds sur les nouvelles cartes (hors espacement de 4 cartes). */
function newAllowedByCaps(state: SessionState): boolean {
  return (
    state.newPool.length > 0 &&
    state.learning.length < MAX_IN_FLIGHT &&
    state.newToday < state.settings.dailyNewLimit &&
    state.newThisSession < state.settings.newPerSession &&
    state.dueBacklog < BACKLOG_BRAKE
  );
}

function serve(
  state: SessionState,
  item: QueueItem,
  source: Source,
  extra: { isNew: boolean; streak: number; needed: number },
): { state: SessionState; item: CurrentCard } {
  const current: CurrentCard = {
    ...pick(item),
    source,
    shownAt: state.position,
    ...extra,
  };
  const next: SessionState = {
    ...state,
    position: state.position + 1,
    current,
    lastShown: pick(item),
    learning:
      source === 'learning' ? state.learning.filter((l) => l.key !== item.key) : state.learning,
    due: source === 'due' ? state.due.filter((d) => d.key !== item.key) : state.due,
    dueBacklog: source === 'due' ? Math.max(0, state.dueBacklog - 1) : state.dueBacklog,
  };
  if (source === 'new') {
    next.newPool = state.newPool.filter((n) => n.key !== item.key);
    next.newThisSession = state.newThisSession + 1;
    next.newToday = state.newToday + 1;
    next.lastNewAt = state.position;
  }
  return { state: next, item: current };
}

const fromLearning = (state: SessionState, l: LearningItem) =>
  serve(state, l, 'learning', { isNew: l.isNew, streak: l.streak, needed: l.needed });

function takeNew(state: SessionState, rng: Rng) {
  const pool = state.newPool.slice(0, NEW_POOL_SIZE).filter((n) => !conflicts(state, n));
  if (pool.length === 0) return null;
  const pick = pool[Math.floor(rng() * pool.length)]!;
  return serve(state, pick, 'new', { isNew: true, streak: 0, needed: STREAK_TO_EXIT });
}

/**
 * Carte suivante, ou null quand la séance est terminée (taille atteinte et
 * réapprentissage vide, ou plus rien à montrer).
 */
export function nextCard(
  state: SessionState,
  now: Date,
  rng: Rng = Math.random,
): { state: SessionState; item: CurrentCard } | null {
  if (state.current) throw new Error('nextCard : la carte en cours n’a pas été notée');

  // 1. Cartes ratées dont le tour est venu.
  const learningDue = state.learning.filter(
    (l) => l.reappearAt <= state.position && !conflicts(state, l),
  );
  const ready = oldest(learningDue);
  if (ready) return fromLearning(state, ready);

  const free = state.learning.filter((l) => !conflicts(state, l));

  // 2. Taille atteinte : on vide seulement le réapprentissage.
  if (targetReached(state, now)) {
    const last = oldest(free) ?? oldest(state.learning);
    return last ? fromLearning(state, last) : null;
  }

  // 3. Cartes dues, avec une nouvelle de temps en temps.
  const caps = newAllowedByCaps(state);
  const spaced = state.position - state.lastNewAt >= NEW_SPACING;
  const due = state.due.find((d) => !conflicts(state, d));
  if (caps && spaced && (!due || rng() < NEW_PROBABILITY)) {
    const n = takeNew(state, rng);
    if (n) return n;
  }
  if (due) return serve(state, due, 'due', { isNew: false, streak: 0, needed: STREAK_TO_EXIT });

  // 4. Plus rien de dû : on avance le réapprentissage avant de finir.
  const early = oldest(free);
  if (early) return fromLearning(state, early);

  // 5. Rien d'autre à montrer : une nouvelle carte même si l'espacement de 4
  //    cartes n'est pas respecté (les plafonds restent appliqués).
  if (caps) {
    const n = takeNew(state, rng);
    if (n) return n;
  }

  // 6. Dernier recours : répéter une carte en conflit plutôt que finir trop tôt.
  const fallback = oldest(state.learning);
  if (fallback) return fromLearning(state, fallback);
  if (state.due[0])
    return serve(state, state.due[0], 'due', { isNew: false, streak: 0, needed: STREAK_TO_EXIT });
  return null;
}

/** Enregistre la note de la carte en cours et la réinsère si besoin. */
export function answer(state: SessionState, grade: Grade, rng: Rng = Math.random): SessionState {
  const cur = state.current;
  if (!cur) throw new Error('answer : aucune carte en cours');
  const p = cur.shownAt;
  const base = { ...pick(cur), isNew: cur.isNew };
  let requeue: LearningItem | null = null;

  if (grade === 'again') {
    // Raté → 3 à 5 cartes plus loin, 2 réussites de suite pour sortir.
    requeue = {
      ...base,
      reappearAt: p + randInt(rng, RELEARN_GAP),
      streak: 0,
      needed: STREAK_TO_EXIT,
    };
  } else if (cur.source === 'learning') {
    const streak = cur.streak + 1;
    if (streak < cur.needed)
      requeue = { ...base, reappearAt: p + randInt(rng, CONFIRM_GAP), streak, needed: cur.needed };
  } else if (grade === 'hard' && cur.isNew) {
    // Hard sur une nouvelle → revient 10 cartes plus loin, une seule fois.
    requeue = { ...base, reappearAt: p + HARD_NEW_GAP, streak: 0, needed: 1 };
  }

  return {
    ...state,
    current: null,
    learning: requeue ? [...state.learning, requeue] : state.learning,
    answered: state.answered + 1,
    correct: state.correct + (isSuccess(grade) ? 1 : 0),
  };
}

/** Nombre de cartes « en cours » (réapprentissage). */
export const inFlight = (state: SessionState): number => state.learning.length;

export function isFinished(state: SessionState, now: Date): boolean {
  return state.current === null && targetReached(state, now) && state.learning.length === 0;
}
