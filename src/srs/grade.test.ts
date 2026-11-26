import { describe, expect, it } from 'vitest';
import { computeGrade, isSuccess } from './grade';

const T = 5000;

describe('computeGrade (choix + temps)', () => {
  it('Raté → Again, quel que soit le temps', () => {
    expect(computeGrade({ outcome: 'missed', latencyMs: 500, timerMs: T })).toBe('again');
    expect(computeGrade({ outcome: 'missed', latencyMs: null, timerMs: T })).toBe('again');
  });
  it('Trouvé après la fin du chrono → Hard', () => {
    expect(computeGrade({ outcome: 'found', latencyMs: null, timerMs: T })).toBe('hard');
  });
  it('Trouvé, r > 0,7 → Hard', () => {
    expect(computeGrade({ outcome: 'found', latencyMs: 3600, timerMs: T })).toBe('hard');
  });
  it('Trouvé, 0,35 < r ≤ 0,7 → Good (bornes comprises)', () => {
    expect(computeGrade({ outcome: 'found', latencyMs: 3500, timerMs: T })).toBe('good');
    expect(computeGrade({ outcome: 'found', latencyMs: 1800, timerMs: T })).toBe('good');
  });
  it('Trouvé, r ≤ 0,35 et ≤ 2,5 s → Easy', () => {
    expect(computeGrade({ outcome: 'found', latencyMs: 1750, timerMs: T })).toBe('easy');
    expect(computeGrade({ outcome: 'found', latencyMs: 400, timerMs: 2000 })).toBe('easy');
  });
  it('r ≤ 0,35 mais plus de 2,5 s (chrono long) → Good', () => {
    expect(computeGrade({ outcome: 'found', latencyMs: 3000, timerMs: 10_000 })).toBe('good');
  });
  it('isSuccess', () => {
    expect(isSuccess('again')).toBe(false);
    expect(isSuccess('hard')).toBe(true);
  });
});
