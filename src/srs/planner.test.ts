import { beforeAll, describe, expect, it } from 'vitest';
import { createFsrs, type Fsrs } from './fsrs';
import { countDue, countNewToday, selectDue, selectNewCandidates } from './planner';
import { createCardState } from './review';
import { at } from './test-utils';
import type { CardState } from './types';

let fsrs: Fsrs;
beforeAll(async () => {
  fsrs = await createFsrs();
});

function cardDueAt(id: string, dueIso: string, suspended = false): CardState {
  const c = createCardState(
    fsrs,
    { entryId: id, direction: 'fr-en', level: 'A1', module: 'word' },
    at('2026-01-01T00:00:00Z'),
  );
  return { ...c, suspended, fsrs: { ...c.fsrs, dueAt: dueIso } };
}

describe('selectDue', () => {
  it('garde les cartes dues non suspendues, les plus en retard d’abord', () => {
    const now = at('2026-01-10T09:00:00Z');
    const cards = [
      cardDueAt('a', '2026-01-09T00:00:00Z'),
      cardDueAt('b', '2026-01-02T00:00:00Z'),
      cardDueAt('c', '2026-01-11T00:00:00Z'),
      cardDueAt('d', '2026-01-01T00:00:00Z', true),
    ];
    expect(selectDue(cards, now).map((c) => c.entryId)).toEqual(['b', 'a']);
    expect(countDue(cards, now)).toBe(2);
  });
});

describe('selectNewCandidates', () => {
  it('exclut les cartes vues et celles dont les prérequis manquent', () => {
    const ordered = [
      { key: 'w1|fr-en', entryId: 'w1' },
      { key: 'w1|audio-fr', entryId: 'w1', requires: ['w1|fr-en'] },
      { key: 'w2|fr-en', entryId: 'w2' },
      { key: 'w2|audio-fr', entryId: 'w2', requires: ['w2|fr-en'] },
    ];
    const seen = new Set(['w1|fr-en']);
    expect(selectNewCandidates(ordered, seen).map((c) => c.key)).toEqual([
      'w1|audio-fr',
      'w2|fr-en',
    ]);
  });
});

describe('selectNewCandidates — requiresAnyOf', () => {
  it('une carte d’écoute entre dès que le mot a été vu dans un sens quelconque', () => {
    const ordered = [
      { key: 'w1|audio-fr', entryId: 'w1', requiresAnyOf: ['w1|fr-en', 'w1|en-fr'] },
      { key: 'w2|audio-fr', entryId: 'w2', requiresAnyOf: ['w2|fr-en', 'w2|en-fr'] },
      { key: 'w3|audio-fr', entryId: 'w3', requiresAnyOf: [] },
    ];
    const seen = new Set(['w1|en-fr']);
    expect(selectNewCandidates(ordered, seen).map((c) => c.key)).toEqual([
      'w1|audio-fr',
      'w3|audio-fr',
    ]);
  });
});

describe('countNewToday', () => {
  it('compte les cartes vues pour la première fois aujourd’hui', () => {
    const now = at('2026-01-10T15:00:00');
    const cards = [
      {
        ...cardDueAt('a', '2026-01-10T00:00:00Z'),
        firstSeen: new Date('2026-01-10T08:00:00').toISOString(),
      },
      {
        ...cardDueAt('b', '2026-01-10T00:00:00Z'),
        firstSeen: new Date('2026-01-09T08:00:00').toISOString(),
      },
    ];
    expect(countNewToday(cards, now)).toBe(1);
  });
});
