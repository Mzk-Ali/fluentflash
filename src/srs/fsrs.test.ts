import { beforeAll, describe, expect, it } from 'vitest';
import { MAXIMUM_INTERVAL_DAYS } from './config';
import { createFsrs, isDue, overdueDays, type Fsrs } from './fsrs';
import { at } from './test-utils';

let fsrs: Fsrs;
beforeAll(async () => {
  fsrs = await createFsrs();
});

const DAY = 86_400_000;

describe('createFsrs', () => {
  it('une nouvelle carte est due immédiatement', () => {
    const now = at('2026-01-01T09:00:00Z');
    const c = fsrs.newCard(now);
    expect(isDue(c, now)).toBe(true);
    expect(c.reps).toBe(0);
    expect(c.lastReviewAt).toBeNull();
  });

  it('Good repousse la carte de plusieurs jours, Again la rapproche', () => {
    const now = at('2026-01-01T09:00:00Z');
    const good = fsrs.review(fsrs.newCard(now), 'good', now);
    expect(isDue(good, now)).toBe(false);
    expect(new Date(good.dueAt).getTime() - now.getTime()).toBeGreaterThan(DAY);

    const later = new Date(good.dueAt);
    const again = fsrs.review(good, 'again', later);
    const good2 = fsrs.review(good, 'good', later);
    expect(new Date(again.dueAt).getTime()).toBeLessThan(new Date(good2.dueAt).getTime());
    expect(again.lapses).toBe(1);
  });

  it('Easy > Good > Hard en intervalle', () => {
    const now = at('2026-01-01T09:00:00Z');
    const c = fsrs.newCard(now);
    const d = (g: 'hard' | 'good' | 'easy') => new Date(fsrs.review(c, g, now).dueAt).getTime();
    expect(d('easy')).toBeGreaterThan(d('good'));
    expect(d('good')).toBeGreaterThan(d('hard'));
  });

  it('survit à un aller-retour JSON (stockage IndexedDB / export)', () => {
    const now = at('2026-01-01T09:00:00Z');
    const c = fsrs.review(fsrs.newCard(now), 'good', now);
    const copy = JSON.parse(JSON.stringify(c));
    const later = new Date(c.dueAt);
    expect(fsrs.review(copy, 'good', later)).toEqual(fsrs.review(c, 'good', later));
  });

  it(`intervalle plafonné à ${MAXIMUM_INTERVAL_DAYS} jours`, () => {
    let now = at('2026-01-01T09:00:00Z');
    let c = fsrs.newCard(now);
    for (let i = 0; i < 15; i++) {
      c = fsrs.review(c, 'easy', now);
      now = new Date(c.dueAt);
    }
    expect(c.scheduledDays).toBeLessThanOrEqual(MAXIMUM_INTERVAL_DAYS);
    expect(c.scheduledDays).toBeGreaterThan(MAXIMUM_INTERVAL_DAYS - 1);
  });

  it('overdueDays', () => {
    const now = at('2026-01-01T09:00:00Z');
    const c = fsrs.newCard(now);
    expect(overdueDays(c, new Date(now.getTime() + 2 * DAY))).toBeCloseTo(2);
  });
});
