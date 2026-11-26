/**
 * Simulation de 30 jours d'usage avec un apprenant fictif : 3 séances par jour,
 * 400 mots dans les deux sens (EN→FR seulement après FR→EN).
 * Vérifie que les règles de la section 4 tiennent sur la durée.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { BACKLOG_BRAKE, MAX_IN_FLIGHT, MAXIMUM_INTERVAL_DAYS } from './config';
import { createFsrs, type Fsrs } from './fsrs';
import { computeGrade } from './grade';
import { isMastered } from './mastery';
import {
  countDue,
  countNewToday,
  selectDue,
  selectNewCandidates,
  type NewCandidate,
} from './planner';
import { answer, createSession, inFlight, isFinished, nextCard, type CurrentCard } from './queue';
import { applyReview, createCardState } from './review';
import { seededRng } from './test-utils';
import type { CardState } from './types';

const DAYS = 30;
const SESSIONS = ['09:00', '13:00', '20:00'];
const TIMER = 5000;
const SETTINGS = { targetCards: 40, targetMs: null, newPerSession: 10, dailyNewLimit: 25 };

interface DayStats {
  day: number;
  shown: number;
  newCards: number;
  dueAtStart: number;
  success: number;
}

interface SimResult {
  days: DayStats[];
  cards: Map<string, CardState>;
  violations: string[];
  end: Date;
}

let fsrs: Fsrs;
let sim: SimResult;

function simulate(seed: number): SimResult {
  const rng = seededRng(seed);
  const entries = Array.from({ length: 400 }, (_, i) => `w_a1_${String(i + 1).padStart(4, '0')}`);
  const ordered: NewCandidate[] = entries.flatMap((id) => [
    { key: `${id}|fr-en`, entryId: id },
    { key: `${id}|en-fr`, entryId: id, requires: [`${id}|fr-en`] },
  ]);
  const difficulty = new Map(entries.map((id) => [id, rng()]));
  const successes = new Map<string, number>();
  const cards = new Map<string, CardState>();
  const days: DayStats[] = [];
  const violations: string[] = [];
  let clock = new Date('2026-01-01T00:00:00');

  for (let day = 0; day < DAYS; day++) {
    const stats: DayStats = { day, shown: 0, newCards: 0, dueAtStart: 0, success: 0 };
    for (const [si, hhmm] of SESSIONS.entries()) {
      const [h, m] = hhmm.split(':').map(Number) as [number, number];
      clock = new Date(2026, 0, 1 + day, h, m);
      const all = [...cards.values()];
      if (si === 0) stats.dueAtStart = countDue(all, clock);
      let state = createSession({
        due: selectDue(all, clock),
        newCandidates: selectNewCandidates(ordered, new Set(cards.keys())),
        newToday: countNewToday(all, clock),
        dueBacklog: countDue(all, clock),
        settings: SETTINGS,
        now: clock,
        rng,
      });
      let prev: CurrentCard | null = null;
      let newThisSession = 0;
      for (let i = 0; i < 500; i++) {
        const before = state;
        const r = nextCard(state, clock, rng);
        if (!r) break;
        const item = r.item;
        const where = `jour ${day + 1}, séance ${si + 1}, carte ${i + 1}`;

        // --- Règles vérifiées à chaque carte ---
        if (item.source === 'new') {
          newThisSession++;
          if (inFlight(before) >= MAX_IN_FLIGHT)
            violations.push(`${where} : nouvelle avec réservoir plein`);
          if (before.dueBacklog >= BACKLOG_BRAKE)
            violations.push(`${where} : nouvelle malgré le frein`);
        }
        if (prev && prev.entryId === item.entryId) {
          const pool =
            before.position < SETTINGS.targetCards
              ? [...before.learning, ...before.due]
              : before.learning;
          if (pool.some((c) => c.entryId !== prev!.entryId))
            violations.push(`${where} : même entrée d'affilée`);
        }
        prev = item;

        // --- Réponse de l'apprenant fictif ---
        let card = cards.get(item.key);
        if (!card) {
          card = createCardState(
            fsrs,
            {
              entryId: item.entryId,
              direction: item.key.endsWith('en-fr') ? 'en-fr' : 'fr-en',
              level: 'A1',
              module: 'word',
            },
            clock,
          );
          stats.newCards++;
        }
        const k = successes.get(item.key) ?? 0;
        const d = difficulty.get(item.entryId)!;
        const pFound = Math.min(0.97, Math.max(0.1, 0.5 + 0.12 * k - 0.3 * d));
        const found = rng() < pFound;
        const ratio = Math.max(0.1, 0.9 - 0.12 * k + 0.3 * d + (rng() - 0.5) * 0.3);
        const latencyMs = found && ratio <= 1 ? Math.round(ratio * TIMER) : null;
        const grade = computeGrade({
          outcome: found ? 'found' : 'missed',
          latencyMs,
          timerMs: TIMER,
        });
        if (found) {
          successes.set(item.key, k + 1);
          stats.success++;
        }
        card = applyReview(fsrs, card, {
          grade,
          latencyMs,
          timerMs: TIMER,
          sessionId: `${day}-${si}`,
          now: clock,
        }).card;
        cards.set(item.key, card);
        state = answer(r.state, grade, rng);
        stats.shown++;
        clock = new Date(clock.getTime() + 6000);
      }
      if (newThisSession > SETTINGS.newPerSession)
        violations.push(`jour ${day + 1}, séance ${si + 1} : ${newThisSession} nouvelles`);
      if (
        state.learning.length > 0 &&
        state.position >= SETTINGS.targetCards &&
        !isFinished(state, clock)
      )
        violations.push(`jour ${day + 1}, séance ${si + 1} : séance non terminée`);
    }
    if (stats.newCards > SETTINGS.dailyNewLimit)
      violations.push(`jour ${day + 1} : ${stats.newCards} nouvelles`);
    days.push(stats);
  }
  return { days, cards, violations, end: clock };
}

beforeAll(async () => {
  fsrs = await createFsrs();
  sim = simulate(2026);
});

describe('simulation de 30 jours', () => {
  it('aucune règle de la file n’est enfreinte', () => {
    expect(sim.violations).toEqual([]);
  });

  it('introduit régulièrement des nouvelles cartes, sans dépasser 25 par jour', () => {
    const total = sim.days.reduce((n, d) => n + d.newCards, 0);
    expect(total).toBeGreaterThan(300);
    expect(total).toBeLessThanOrEqual(25 * DAYS);
    expect(sim.days.every((d) => d.newCards <= 25)).toBe(true);
  });

  it('le sens EN→FR n’arrive qu’après le sens FR→EN', () => {
    for (const c of sim.cards.values()) {
      if (c.direction !== 'en-fr') continue;
      const frEn = sim.cards.get(c.key.replace('en-fr', 'fr-en'))!;
      expect(frEn).toBeDefined();
      expect(new Date(frEn.firstSeen).getTime()).toBeLessThan(new Date(c.firstSeen).getTime());
    }
  });

  it('le frein stabilise le retard autour de 150 cartes dues', () => {
    // Le retard plafonne au lieu de s'envoler…
    expect(Math.max(...sim.days.map((d) => d.dueAtStart))).toBeLessThan(BACKLOG_BRAKE * 1.25);
    // …parce que les jours de gros retard, moins de nouvelles entrent (la règle
    // stricte « aucune nouvelle à 150 dues » est vérifiée carte par carte plus haut).
    const avg = (d: DayStats[]) => d.reduce((n, x) => n + x.newCards, 0) / d.length;
    const braked = sim.days.filter((d) => d.dueAtStart >= BACKLOG_BRAKE);
    const normal = sim.days.filter((d) => d.dueAtStart < BACKLOG_BRAKE / 2);
    expect(braked.length).toBeGreaterThan(0);
    expect(avg(braked)).toBeLessThan(avg(normal));
  });

  it('les intervalles restent sous le maximum et des cartes deviennent maîtrisées', () => {
    const cards = [...sim.cards.values()];
    expect(cards.every((c) => c.fsrs.scheduledDays <= MAXIMUM_INTERVAL_DAYS)).toBe(true);
    expect(cards.filter(isMastered).length).toBeGreaterThan(0);
  });

  it('le taux de réussite progresse au fil du mois', () => {
    const rate = (d: DayStats[]) =>
      d.reduce((n, x) => n + x.success, 0) / d.reduce((n, x) => n + x.shown, 0);
    expect(rate(sim.days.slice(-7))).toBeGreaterThan(rate(sim.days.slice(0, 7)));
  });

  it('est reproductible (même graine → même résultat)', () => {
    const again = simulate(2026);
    expect(again.days).toEqual(sim.days);
  });
});
