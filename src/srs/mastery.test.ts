import { describe, expect, it } from 'vitest';
import {
  fastSuccesses,
  fluencyTimerMs,
  isLeech,
  isMastered,
  levelProgress,
  median,
  shouldSuggestNextLevel,
} from './mastery';
import type { CardState, Module } from './types';

function card(
  stability: number,
  lastLatencies: number[],
  module: Module = 'word',
  lapses = 0,
): CardState {
  return {
    key: 'k',
    entryId: 'e',
    direction: 'fr-en',
    level: 'A1',
    module,
    fsrs: {
      cardId: 'c',
      stability,
      stabilityFast: 0,
      difficulty: 5,
      state: 2,
      scheduleStatus: 'review',
      dueAt: '2026-01-01T00:00:00.000Z',
      lastReviewAt: null,
      reps: 5,
      lapses,
      scheduledDays: 10,
      learningStep: 0,
    },
    lastLatencies,
    lapses,
    starred: false,
    suspended: false,
    firstSeen: '2026-01-01T00:00:00.000Z',
  };
}

describe('median', () => {
  it('impair, pair, vide', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('isMastered', () => {
  it('stabilité ≥ 21 j et médiane des 3 dernières ≤ 2,5 s pour un mot', () => {
    expect(isMastered(card(21, [9000, 2000, 2400, 2600]))).toBe(true);
    expect(isMastered(card(21, [2000, 2600, 2700]))).toBe(false);
  });
  it('« su mais lent » n’est pas maîtrisé', () => {
    expect(isMastered(card(60, [3000, 3200, 3100]))).toBe(false);
  });
  it('stabilité insuffisante', () => {
    expect(isMastered(card(20.9, [1000, 1000, 1000]))).toBe(false);
  });
  it('moins de 3 réussites enregistrées', () => {
    expect(isMastered(card(30, [1000, 1000]))).toBe(false);
  });
  it('seuil de 4 s pour expressions et builders', () => {
    expect(isMastered(card(30, [3500, 3800, 3900], 'expression'))).toBe(true);
    expect(isMastered(card(30, [3500, 3800, 3900], 'word'))).toBe(false);
  });
});

describe('leech, fluidité, niveau suivant', () => {
  it('carte difficile à partir de 6 échecs', () => {
    expect(isLeech(card(1, [], 'word', 5))).toBe(false);
    expect(isLeech(card(1, [], 'word', 6))).toBe(true);
  });
  it('chrono Fluidité : 8 s → 2 s au fil des réussites rapides', () => {
    expect(fluencyTimerMs(8000, 0)).toBe(8000);
    expect(fluencyTimerMs(8000, 1)).toBe(6800);
    expect(fluencyTimerMs(8000, 5)).toBe(Math.round(8000 * 0.85 ** 5));
    expect(fluencyTimerMs(8000, 20)).toBe(2000);
  });
  it('compte les réussites rapides', () => {
    expect(fastSuccesses(card(1, [1000, 2800, 2000, 5000]), 8000)).toBe(3);
  });
  it('suggère le niveau suivant à 80 % vues et 60 % maîtrisées', () => {
    expect(shouldSuggestNextLevel({ total: 100, seen: 80, mastered: 60 })).toBe(true);
    expect(shouldSuggestNextLevel({ total: 100, seen: 79, mastered: 70 })).toBe(false);
    expect(shouldSuggestNextLevel({ total: 100, seen: 90, mastered: 59 })).toBe(false);
    expect(shouldSuggestNextLevel({ total: 0, seen: 0, mastered: 0 })).toBe(false);
  });
  it('levelProgress', () => {
    const cards = [card(30, [1000, 1000, 1000]), card(2, [])];
    expect(levelProgress(cards, 10)).toEqual({ total: 10, seen: 2, mastered: 1 });
  });
});
