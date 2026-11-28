import { describe, expect, it } from 'vitest';
import a1Builders from '../data/builders/A1.json';
import a1Expressions from '../data/expressions/A1.json';
import a1Grammar from '../data/grammar/A1.json';
import a1Pairs from '../data/pairs/A1.json';
import a1Words from '../data/words/A1.json';
import a2Builders from '../data/builders/A2.json';
import a2Expressions from '../data/expressions/A2.json';
import a2Grammar from '../data/grammar/A2.json';
import a2Pairs from '../data/pairs/A2.json';
import a2Words from '../data/words/A2.json';
import type { Builder, Expression, Grammar, Pair, Word } from '../content/schemas';
import { seededRng } from '../srs/test-utils';
import type { CardState } from '../srs/types';
import {
  buildExam,
  buildPlacement,
  categoryOfDef,
  EXAM_MIX,
  levelProgram,
  nextLevel,
  scoreExam,
  scorePlacement,
  type TestResult,
} from './assess';
import type { Content } from './catalog';

const A1: Content = {
  words: a1Words as Word[],
  expressions: a1Expressions as Expression[],
  builders: a1Builders as Builder[],
  pairs: a1Pairs as Pair[],
  grammar: a1Grammar as Grammar[],
};
const A2: Content = {
  words: a2Words as Word[],
  expressions: a2Expressions as Expression[],
  builders: a2Builders as Builder[],
  pairs: a2Pairs as Pair[],
  grammar: a2Grammar as Grammar[],
};

const masteredCard = (key: string): CardState =>
  ({
    key,
    entryId: key.split('|')[0]!,
    direction: key.split('|')[1],
    level: 'A1',
    module: 'word',
    fsrs: { stability: 40 },
    lastLatencies: [1000, 1000, 1000],
    lapses: 0,
    starred: false,
    suspended: false,
    firstSeen: '2026-01-01T00:00:00.000Z',
  }) as unknown as CardState;

describe('programme du niveau', () => {
  it('rien vu : 0 %, examen verrouillé', () => {
    const p = levelProgram(A1, [], new Set());
    expect(p.seenRatio).toBe(0);
    expect(p.examUnlocked).toBe(false);
    expect(p.categories.words.total).toBe(A1.words.length);
    expect(p.categories.grammar.total).toBe(A1.grammar.length);
  });

  it('compte vues et maîtrisées par catégorie ; examen débloqué à 80 % vu', () => {
    const cards = [
      ...A1.words.map((w) => masteredCard(`${w.id}|fr-en`)),
      ...A1.expressions.map((x) => masteredCard(`${x.id}|fr-en`)),
      ...A1.builders.flatMap((b) => b.drills.map((_, i) => masteredCard(`${b.id}#${i}|fr-en`))),
      ...A1.grammar.flatMap((g) => g.drills.map((_, i) => masteredCard(`${g.id}#${i}|single`))),
      ...A1.pairs.map((p) => masteredCard(`${p.id}|single`)),
    ];
    const p = levelProgram(A1, cards, new Set(A1.grammar.map((g) => g.id)));
    expect(p.categories.words).toEqual({
      total: A1.words.length,
      seen: A1.words.length,
      mastered: A1.words.length,
    });
    expect(p.categories.grammar.mastered).toBe(A1.grammar.length);
    expect(p.categories.listening.seen).toBe(0);
    // Tout vu sauf l'écoute (autant d'items que de mots) : un peu plus de 60 %.
    expect(p.examUnlocked).toBe(false);
    const withListening = [...cards, ...A1.words.map((w) => masteredCard(`${w.id}|audio-fr`))];
    expect(levelProgram(A1, withListening, new Set(A1.grammar.map((g) => g.id))).examUnlocked).toBe(
      true,
    );
  });
});

describe('examen de passage', () => {
  it('60 cartes réparties dans toutes les catégories, sans doublon', () => {
    const exam = buildExam(A1, seededRng(3));
    expect(exam).toHaveLength(60);
    expect(new Set(exam.map((d) => d.key)).size).toBe(60);
    const counts: Record<string, number> = {};
    for (const d of exam) counts[categoryOfDef(d)] = (counts[categoryOfDef(d)] ?? 0) + 1;
    expect(counts).toEqual(EXAM_MIX);
  });

  const result = (found: boolean, latencyMs: number | null, i = 0): TestResult => ({
    key: `k${i}`,
    category: i % 2 ? 'words' : 'grammar',
    level: 'A1',
    found,
    latencyMs,
    timerMs: 5000,
  });

  it('réussi : 80 % de bonnes réponses ET temps médian sous 3 s', () => {
    const ok = Array.from({ length: 60 }, (_, i) => result(i >= 12, 2000, i));
    expect(scoreExam(ok)).toMatchObject({
      correct: 48,
      accuracy: 0.8,
      medianMs: 2000,
      passed: true,
    });
  });

  it('échoué si trop lent, même avec 100 %', () => {
    const slow = Array.from({ length: 60 }, (_, i) => result(true, 3500, i));
    expect(scoreExam(slow).passed).toBe(false);
  });

  it('échoué sous 80 % ; points faibles par catégorie ; chrono écoulé = durée du chrono', () => {
    const r = [result(false, null, 0), result(false, 1000, 1), result(true, 1000, 2)];
    const s = scoreExam(r);
    expect(s.passed).toBe(false);
    expect(s.medianMs).toBe(1000);
    expect(s.weak).toEqual({ grammar: ['k0'], words: ['k1'] });
    expect(scoreExam([result(true, null)]).medianMs).toBe(5000);
  });
});

describe('test de placement', () => {
  it('40 cartes réparties sur A1 et A2', () => {
    const p = buildPlacement({ A1, A2 }, seededRng(5));
    expect(p).toHaveLength(40);
    expect(p.filter((d) => d.level === 'A1')).toHaveLength(20);
    expect(
      p.every((d) => d.kind !== 'grammar' || (d.kind === 'grammar' && d.drill.kind === 'choose')),
    ).toBe(true);
  });

  it('placement : toujours 40 cartes, même quand 40 ne se divise pas par le nombre de niveaux', () => {
    const p = buildPlacement({ A1, A2, B1: A1, B2: A2, C1: A1, C2: A2 }, seededRng(9));
    // 40 = 6 × 6 + 4 : les quatre premiers niveaux ont une carte de plus.
    expect(p).toHaveLength(40);
  });

  const r = (level: 'A1' | 'A2', found: boolean): TestResult => ({
    key: 'k',
    category: 'words',
    level,
    found,
    latencyMs: 1000,
    timerMs: 5000,
  });

  it('propose le plus haut niveau réussi à 70 %, sans trou', () => {
    const results = (a1: number, a2: number) => [
      ...Array.from({ length: 10 }, (_, i) => r('A1', i < a1)),
      ...Array.from({ length: 10 }, (_, i) => r('A2', i < a2)),
    ];
    expect(scorePlacement(results(5, 9)).level).toBe('A1'); // A1 raté : on commence en A1
    expect(scorePlacement(results(9, 5)).level).toBe('A1');
    expect(scorePlacement(results(9, 8)).level).toBe('A2');
    expect(scorePlacement(results(9, 8)).perLevel.A2).toEqual({ total: 10, correct: 8 });
  });

  it('nextLevel', () => {
    expect(nextLevel('A1')).toBe('A2');
    expect(nextLevel('C2')).toBeNull();
  });
});
