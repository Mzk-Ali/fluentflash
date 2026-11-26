/**
 * Moteur d'une séance : relie la file (srs/queue), FSRS, et la base locale.
 * Sans React, pour être testé directement.
 */
import type { Level, Word } from '../content/schemas';
import type { FluentDB, SessionRecord, Settings } from '../db/db';
import { allCards, recordAnswer, undoAnswer } from '../db/repo';
import type { Fsrs } from '../srs/fsrs';
import { computeGrade } from '../srs/grade';
import { fastSuccesses, fluencyTimerMs, isMastered } from '../srs/mastery';
import {
  answer,
  createSession,
  nextCard,
  type CurrentCard,
  type Rng,
  type SessionState,
} from '../srs/queue';
import { applyReview, createCardState } from '../srs/review';
import type { CardState, Direction } from '../srs/types';
import { prepareWordSession } from './prepare';

export interface EngineDeps {
  db: FluentDB;
  fsrs: Fsrs;
  words: readonly Word[];
  settings: Settings;
  level: Level;
  now?: () => Date;
  rng?: Rng;
  newId?: () => string;
}

export interface CardView {
  key: string;
  direction: Direction;
  word: Word;
  isNew: boolean;
  timerMs: number;
}

export interface SessionSummary {
  answered: number;
  correct: number;
  newCards: number;
  avgLatencyMs: number | null;
  missed: Word[];
  missedKeys: string[];
  mastered: Word[];
}

interface UndoEntry {
  queue: SessionState;
  key: string;
  previous: CardState | null;
  logId: number;
  record: SessionRecord;
  latencyMs: number | null;
  latencies: number[];
  missed: string[];
  mastered: string[];
}

export class WordSessionEngine {
  private queue!: SessionState;
  private current: CurrentCard | null = null;
  private cards = new Map<string, CardState>();
  private history: UndoEntry[] = [];
  private latencies: number[] = [];
  private missed: string[] = [];
  private mastered: string[] = [];
  private record!: SessionRecord;
  private wordById: Map<string, Word>;
  private readonly now: () => Date;
  private readonly rng: Rng;
  /** Temps de la réponse annulée, pour revenir directement à l'écran de réponse. */
  restoredLatency: number | null | undefined;

  private constructor(private readonly deps: EngineDeps) {
    this.now = deps.now ?? (() => new Date());
    this.rng = deps.rng ?? Math.random;
    this.wordById = new Map(deps.words.map((w) => [w.id, w]));
  }

  static async start(
    deps: EngineDeps,
    opts: { onlyKeys?: string[] } = {},
  ): Promise<WordSessionEngine> {
    const e = new WordSessionEngine(deps);
    await e.init(opts.onlyKeys);
    return e;
  }

  private async init(onlyKeys?: string[]): Promise<void> {
    const { db, settings, words } = this.deps;
    const now = this.now();
    const cards = await allCards(db);
    for (const c of cards) this.cards.set(c.key, c);
    const prepared = prepareWordSession({
      words,
      cards,
      direction: settings.direction,
      themeFilter: settings.themeFilter,
      now,
      onlyKeys,
    });
    const size = settings.sessionSize;
    this.queue = createSession({
      ...prepared,
      settings: {
        targetCards: onlyKeys ? onlyKeys.length : size.kind === 'cards' ? size.value : 999,
        targetMs: !onlyKeys && size.kind === 'minutes' ? size.value * 60_000 : null,
        newPerSession: settings.newPerSession,
        dailyNewLimit: settings.dailyNewLimit,
      },
      now,
      rng: this.rng,
    });
    this.record = {
      id: this.deps.newId?.() ?? crypto.randomUUID(),
      start: now.toISOString(),
      level: this.deps.level,
      module: 'word',
      direction: settings.direction,
      cards: 0,
      correct: 0,
      newCards: 0,
      avgLatencyMs: 0,
    };
    this.advance();
  }

  private advance(): void {
    const r = nextCard(this.queue, this.now(), this.rng);
    if (r) {
      this.queue = r.state;
      this.current = r.item;
    } else {
      this.current = null;
    }
  }

  /** Carte à afficher, ou null si la séance est terminée. */
  get view(): CardView | null {
    const cur = this.current;
    if (!cur) return null;
    const word = this.wordById.get(cur.entryId);
    if (!word) return null;
    const direction = cur.key.split('|')[1] as Direction;
    const base = this.deps.settings.timerMs;
    const card = this.cards.get(cur.key);
    const timerMs =
      this.deps.settings.fluencyMode && card
        ? fluencyTimerMs(base, fastSuccesses(card, base))
        : base;
    return { key: cur.key, direction, word, isNew: cur.isNew, timerMs };
  }

  get finished(): boolean {
    return this.current === null;
  }

  get progress(): { done: number; target: number } {
    return { done: this.queue.answered, target: this.queue.settings.targetCards };
  }

  get canUndo(): boolean {
    return this.history.length > 0;
  }

  /** Enregistre la réponse à la carte en cours puis passe à la suivante. */
  async grade(outcome: 'missed' | 'found', latencyMs: number | null): Promise<void> {
    const view = this.view;
    const cur = this.current;
    if (!view || !cur) return;
    const now = this.now();
    const grade = computeGrade({ outcome, latencyMs, timerMs: view.timerMs });
    const previous = this.cards.get(cur.key) ?? null;
    const before =
      previous ??
      createCardState(
        this.deps.fsrs,
        { entryId: cur.entryId, direction: view.direction, level: view.word.level, module: 'word' },
        now,
      );
    const { card, log } = applyReview(this.deps.fsrs, before, {
      grade,
      latencyMs,
      timerMs: view.timerMs,
      sessionId: this.record.id,
      now,
    });

    const entry: Omit<UndoEntry, 'logId'> = {
      queue: this.queue,
      key: cur.key,
      previous,
      record: this.record,
      latencyMs,
      latencies: this.latencies,
      missed: this.missed,
      mastered: this.mastered,
    };

    if (outcome === 'found' && latencyMs !== null) this.latencies = [...this.latencies, latencyMs];
    if (outcome === 'missed' && !this.missed.includes(cur.key))
      this.missed = [...this.missed, cur.key];
    if (!(previous && isMastered(previous)) && isMastered(card) && !this.mastered.includes(cur.key))
      this.mastered = [...this.mastered, cur.key];

    this.cards.set(card.key, card);
    this.record = {
      ...this.record,
      cards: this.record.cards + 1,
      correct: this.record.correct + (outcome === 'found' ? 1 : 0),
      newCards: this.record.newCards + (cur.source === 'new' ? 1 : 0),
      avgLatencyMs: average(this.latencies),
      end: now.toISOString(),
    };
    const logId = await recordAnswer(this.deps.db, { card, log, session: this.record });
    this.history.push({ ...entry, logId });
    this.restoredLatency = undefined;
    this.queue = answer(this.queue, grade, this.rng);
    this.current = null;
    this.advance();
  }

  /** Annule la dernière note : la carte précédente revient, prête à être re-notée. */
  async undo(): Promise<void> {
    const entry = this.history.pop();
    if (!entry) return;
    await undoAnswer(this.deps.db, {
      key: entry.key,
      previous: entry.previous,
      logId: entry.logId,
      session: entry.record,
    });
    if (entry.previous) this.cards.set(entry.key, entry.previous);
    else this.cards.delete(entry.key);
    this.queue = entry.queue;
    this.current = entry.queue.current;
    this.record = entry.record;
    this.latencies = entry.latencies;
    this.missed = entry.missed;
    this.mastered = entry.mastered;
    this.restoredLatency = entry.latencyMs;
  }

  /** Termine la séance (fin normale ou bouton « Terminer »). */
  async finish(): Promise<SessionSummary> {
    this.record = { ...this.record, end: this.now().toISOString() };
    if (this.record.cards > 0) await this.deps.db.sessions.put(this.record);
    const words = (keys: string[]) =>
      keys.map((k) => this.wordById.get(k.split('|')[0]!)).filter((w): w is Word => !!w);
    return {
      answered: this.record.cards,
      correct: this.record.correct,
      newCards: this.record.newCards,
      avgLatencyMs: this.latencies.length ? average(this.latencies) : null,
      missed: words(this.missed),
      missedKeys: this.missed,
      mastered: words(this.mastered),
    };
  }
}

const average = (xs: readonly number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;
