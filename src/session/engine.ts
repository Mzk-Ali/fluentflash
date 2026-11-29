/**
 * Moteur d'une séance : relie la file (srs/queue), FSRS, et la base locale.
 * Fonctionne pour tous les modules à partir des définitions de cartes (catalog).
 * Sans React, pour être testé directement.
 */
import type { Builder, Grammar, Level } from '../content/schemas';
import type { FluentDB, SessionRecord, Settings } from '../db/db';
import { allCards, recordAnswer, undoAnswer } from '../db/repo';
import type { Fsrs } from '../srs/fsrs';
import { computeGrade } from '../srs/grade';
import { fastSuccesses, fluencyTimerMs, isLeech, isMastered } from '../srs/mastery';
import {
  answer,
  createSession,
  nextCard,
  type CurrentCard,
  type Rng,
  type SessionState,
} from '../srs/queue';
import { applyReview, createCardState } from '../srs/review';
import type { CardState } from '../srs/types';
import { NEW_RULES_PER_DAY, type CardDef, type SessionModule } from './catalog';

/** Fiche découverte : un sentence builder ou une règle de grammaire. */
export type Discovery = { kind: 'builder'; builder: Builder } | { kind: 'grammar'; rule: Grammar };
import { prepareSession } from './prepare';

export interface EngineDeps {
  db: FluentDB;
  fsrs: Fsrs;
  /** Cartes jouables, dans l'ordre d'introduction. */
  defs: readonly CardDef[];
  module: SessionModule;
  settings: Settings;
  level: Level;
  now?: () => Date;
  rng?: Rng;
  newId?: () => string;
}

export interface CardView {
  key: string;
  def: CardDef;
  isNew: boolean;
  timerMs: number;
  /** Carte maîtrisée : en mode Fluidité, l'écoute passe à 1,2×. */
  mastered: boolean;
  /** Carte difficile (ratée 6 fois ou plus). */
  leech: boolean;
  /** Mode Fluidité : le chrono de cette carte est raccourci. */
  fluent?: boolean;
  /** Astuce mémo personnelle (Bibliothèque). */
  note?: string;
}

export interface SessionSummary {
  answered: number;
  correct: number;
  newCards: number;
  avgLatencyMs: number | null;
  missed: CardDef[];
  missedKeys: string[];
  mastered: CardDef[];
}

interface UndoEntry {
  queue: SessionState;
  key: string;
  previous: CardState | null;
  /** Id du journal, connu une fois l'écriture terminée. */
  logId: Promise<number>;
  record: SessionRecord;
  latencyMs: number | null;
  latencies: number[];
  missed: string[];
  mastered: string[];
}

export class SessionEngine {
  private queue!: SessionState;
  private current: CurrentCard | null = null;
  private cards = new Map<string, CardState>();
  private discovered = new Set<string>();
  private history: UndoEntry[] = [];
  /**
   * Écritures en base, enchaînées dans l'ordre : la carte suivante s'affiche
   * sans attendre IndexedDB (transition < 100 ms).
   */
  private writes: Promise<unknown> = Promise.resolve();
  private latencies: number[] = [];
  private missed: string[] = [];
  private mastered: string[] = [];
  private record!: SessionRecord;
  private defByKey: Map<string, CardDef>;
  private readonly now: () => Date;
  private readonly rng: Rng;
  /** Temps de la réponse annulée, pour revenir directement à l'écran de réponse. */
  restoredLatency: number | null | undefined;

  private constructor(private readonly deps: EngineDeps) {
    this.now = deps.now ?? (() => new Date());
    this.rng = deps.rng ?? Math.random;
    this.defByKey = new Map(deps.defs.map((d) => [d.key, d]));
  }

  static async start(deps: EngineDeps, opts: { onlyKeys?: string[] } = {}): Promise<SessionEngine> {
    const e = new SessionEngine(deps);
    await e.init(opts.onlyKeys);
    return e;
  }

  private async init(onlyKeys?: string[]): Promise<void> {
    const { db, settings, defs } = this.deps;
    const now = this.now();
    const [cards, discovered] = await Promise.all([allCards(db), db.discovered.toArray()]);
    for (const c of cards) this.cards.set(c.key, c);
    for (const d of discovered) this.discovered.add(d.id);
    const prepared = prepareSession({
      defs: onlyKeys ? defs : this.withRuleQuota(defs, discovered, now),
      cards,
      now,
      onlyKeys,
    });
    const size = settings.sessionSize;
    this.queue = createSession({
      ...prepared,
      settings: {
        targetCards: onlyKeys ? prepared.due.length : size.kind === 'cards' ? size.value : 999,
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
      module: this.deps.module,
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

  /**
   * Nouvelles règles de grammaire : au plus NEW_RULES_PER_DAY par jour, dans
   * l'ordre du programme. Les exercices des autres règles non découvertes
   * attendent les jours suivants.
   */
  private withRuleQuota(
    defs: readonly CardDef[],
    discovered: readonly { id: string; ts: string }[],
    now: Date,
  ): CardDef[] {
    const today = now.toDateString();
    const usedToday = discovered.filter(
      (d) => d.id.startsWith('g_') && new Date(d.ts).toDateString() === today,
    ).length;
    const allowed = new Set<string>();
    for (const d of defs) {
      if (d.kind !== 'grammar' || this.discovered.has(d.rule.id) || allowed.has(d.rule.id))
        continue;
      if (allowed.size >= Math.max(0, NEW_RULES_PER_DAY - usedToday)) break;
      allowed.add(d.rule.id);
    }
    return defs.filter(
      (d) => d.kind !== 'grammar' || this.discovered.has(d.rule.id) || allowed.has(d.rule.id),
    );
  }

  /**
   * Fiche « découverte » à montrer avant la carte en cours : première rencontre
   * d'un sentence builder ou d'une règle de grammaire (sans chrono).
   */
  get discovery(): Discovery | null {
    const def = this.current && this.defByKey.get(this.current.key);
    if (def?.kind === 'drill' && !this.discovered.has(def.builder.id))
      return { kind: 'builder', builder: def.builder };
    if (def?.kind === 'grammar' && !this.discovered.has(def.rule.id))
      return { kind: 'grammar', rule: def.rule };
    return null;
  }

  /** La fiche découverte a été lue : l'exercice peut être posé. */
  async acknowledgeDiscovery(): Promise<void> {
    const d = this.discovery;
    if (!d) return;
    const id = d.kind === 'builder' ? d.builder.id : d.rule.id;
    this.discovered.add(id);
    await this.deps.db.discovered.put({ id, ts: this.now().toISOString() });
  }

  /** Carte à afficher, ou null si la séance est terminée. */
  get view(): CardView | null {
    const cur = this.current;
    if (!cur) return null;
    const def = this.defByKey.get(cur.key);
    if (!def) return null;
    const base = (def.timerBaseMs ?? this.deps.settings.timerMs) + def.timerBonusMs;
    const card = this.cards.get(cur.key);
    const timerMs =
      this.deps.settings.fluencyMode && card
        ? fluencyTimerMs(base, fastSuccesses(card, base))
        : base;
    return {
      key: cur.key,
      def,
      isNew: cur.isNew,
      timerMs,
      mastered: !!card && isMastered(card),
      leech: !!card && isLeech(card),
      fluent: timerMs < base,
      note: card?.note || undefined,
    };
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
    const { def } = view;
    const now = this.now();
    const grade = computeGrade({ outcome, latencyMs, timerMs: view.timerMs });
    const previous = this.cards.get(cur.key) ?? null;
    const before =
      previous ??
      createCardState(
        this.deps.fsrs,
        { entryId: def.entryId, direction: def.direction, level: def.level, module: def.module },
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
    const session = this.record;
    const logId = this.writes.then(() => recordAnswer(this.deps.db, { card, log, session }));
    this.writes = logId;
    this.history.push({ ...entry, logId });
    this.restoredLatency = undefined;
    this.queue = answer(this.queue, grade, this.rng);
    this.current = null;
    this.advance();
    // L'état est déjà à jour ; la promesse se résout quand la réponse est enregistrée.
    await logId;
  }

  /** Annule la dernière note : la carte précédente revient, prête à être re-notée. */
  async undo(): Promise<void> {
    const entry = this.history.pop();
    if (!entry) return;
    const undone = this.writes.then(async () =>
      undoAnswer(this.deps.db, {
        key: entry.key,
        previous: entry.previous,
        logId: await entry.logId,
        session: entry.record,
      }),
    );
    this.writes = undone;
    await undone;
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
    await this.writes;
    this.record = { ...this.record, end: this.now().toISOString() };
    if (this.record.cards > 0) await this.deps.db.sessions.put(this.record);
    const defs = (keys: string[]) =>
      keys.map((k) => this.defByKey.get(k)).filter((d): d is CardDef => !!d);
    return {
      answered: this.record.cards,
      correct: this.record.correct,
      newCards: this.record.newCards,
      avgLatencyMs: this.latencies.length ? average(this.latencies) : null,
      missed: defs(this.missed),
      missedKeys: this.missed,
      mastered: defs(this.mastered),
    };
  }
}

const average = (xs: readonly number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;
