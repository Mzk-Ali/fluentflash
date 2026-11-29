import { beforeAll, describe, expect, it } from 'vitest';
import { createFsrs, type Fsrs } from './fsrs';
import { applyReview, createCardState } from './review';
import { at } from './test-utils';

let fsrs: Fsrs;
beforeAll(async () => {
  fsrs = await createFsrs();
});

const init = { entryId: 'w_a1_0001', direction: 'fr-en', level: 'A1', module: 'word' } as const;

describe('createCardState / applyReview', () => {
  it('crée une carte vierge avec sa clé', () => {
    const now = at('2026-01-01T09:00:00Z');
    const c = createCardState(fsrs, init, now);
    expect(c.key).toBe('w_a1_0001|fr-en');
    expect(c.firstSeen).toBe(now.toISOString());
    expect(c.lastLatencies).toEqual([]);
  });

  it('enregistre le temps des réussites (5 derniers) et non celui des échecs', () => {
    let now = at('2026-01-01T09:00:00Z');
    let c = createCardState(fsrs, init, now);
    for (const ms of [3000, 2500, 2000, 1800, 1500, 1200]) {
      c = applyReview(fsrs, c, {
        grade: 'good',
        latencyMs: ms,
        timerMs: 5000,
        sessionId: 's',
        now,
      }).card;
      now = new Date(c.fsrs.dueAt);
    }
    expect(c.lastLatencies).toEqual([2500, 2000, 1800, 1500, 1200]);
    const failed = applyReview(fsrs, c, {
      grade: 'again',
      latencyMs: 900,
      timerMs: 5000,
      sessionId: 's',
      now,
    });
    expect(failed.card.lastLatencies).toEqual(c.lastLatencies);
    expect(failed.card.lapses).toBe(1);
  });

  it('chrono écoulé : pas de temps enregistré', () => {
    const now = at('2026-01-01T09:00:00Z');
    const c = createCardState(fsrs, init, now);
    const r = applyReview(fsrs, c, {
      grade: 'hard',
      latencyMs: null,
      timerMs: 5000,
      sessionId: 's1',
      now,
    });
    expect(r.card.lastLatencies).toEqual([]);
    expect(r.log).toEqual({
      key: 'w_a1_0001|fr-en',
      ts: now.toISOString(),
      grade: 'hard',
      latencyMs: null,
      timerMs: 5000,
      sessionId: 's1',
    });
  });

  it('ne modifie pas la carte d’origine', () => {
    const now = at('2026-01-01T09:00:00Z');
    const c = createCardState(fsrs, init, now);
    const before = JSON.stringify(c);
    applyReview(fsrs, c, { grade: 'again', latencyMs: 1000, timerMs: 5000, sessionId: 's', now });
    expect(JSON.stringify(c)).toBe(before);
  });

  it('date le premier passage en « maîtrisée », sans la modifier ensuite', () => {
    let c = createCardState(fsrs, init, at('2026-01-01T09:00:00Z'));
    // Révisions espacées et rapides jusqu'à une stabilité ≥ 21 jours.
    let day = 1;
    while (!c.masteredAt && day < 400) {
      c = applyReview(fsrs, c, {
        grade: 'easy',
        latencyMs: 1000,
        timerMs: 5000,
        sessionId: 's',
        now: new Date(c.fsrs.dueAt),
      }).card;
      day++;
    }
    expect(c.masteredAt).toBeDefined();
    const first = c.masteredAt;
    c = applyReview(fsrs, c, {
      grade: 'easy',
      latencyMs: 1000,
      timerMs: 5000,
      sessionId: 's',
      now: new Date(c.fsrs.dueAt),
    }).card;
    expect(c.masteredAt).toBe(first);
  });
});
