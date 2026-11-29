/**
 * Jeu de données de test construit à la main : chaque valeur attendue est
 * calculée à la main dans les commentaires (critère de fin de la phase 7).
 * « Maintenant » = mercredi 11 mars 2026, 12 h (heure locale).
 */
import { describe, expect, it } from 'vitest';
import type { CardState, FsrsCard, Grade, Module, ReviewLog } from '../srs/types';
import {
  activeVocabulary,
  cardStatus,
  countPerDay,
  dailySuccessRate,
  fastShare,
  forecast,
  goalCalendar,
  levelOfEntry,
  skillReport,
  startOfWeek,
  statusByModule,
  weakPoints,
  weeklyMedianLatency,
  weeklyReport,
  wordStatusByLevel,
} from './stats';

/** Date locale : day(11, 12) = 11 mars 2026 à 12 h. */
const day = (d: number, h = 12, month = 2) => new Date(2026, month, d, h);
const NOW = day(11);

const fsrs = (p: Partial<FsrsCard> = {}): FsrsCard => ({
  cardId: 'x',
  stability: 1,
  stabilityFast: 0,
  difficulty: 5,
  state: 1,
  scheduleStatus: '',
  dueAt: NOW.toISOString(),
  lastReviewAt: null,
  reps: 1,
  lapses: 0,
  scheduledDays: 0,
  learningStep: 0,
  ...p,
});

function card(
  key: string,
  p: Partial<Omit<CardState, 'fsrs'>> & { fsrs?: Partial<FsrsCard> } = {},
): CardState {
  const [entryId, direction] = key.split('|') as [string, CardState['direction']];
  const { fsrs: f, ...rest } = p;
  return {
    key,
    entryId,
    direction,
    level: levelOfEntry(entryId) ?? 'A1',
    module: 'word' as Module,
    fsrs: fsrs(f),
    lastLatencies: [],
    lapses: 0,
    starred: false,
    suspended: false,
    firstSeen: day(1).toISOString(),
    ...rest,
  };
}

/** Carte maîtrisée : stabilité ≥ 21 j et 3 réussites rapides. */
const masteredFsrs = { stability: 30, state: 2 };
const fastTimes = [1000, 1200, 900];

let id = 0;
const rev = (
  key: string,
  when: Date,
  grade: Grade,
  latencyMs: number | null = 1000,
): ReviewLog => ({
  id: ++id,
  key,
  ts: when.toISOString(),
  grade,
  latencyMs,
  timerMs: 5000,
  sessionId: 's',
});

describe('dates', () => {
  it('la semaine commence le lundi', () => {
    // 11 mars 2026 = mercredi → lundi 9 mars.
    expect(startOfWeek(NOW).getDate()).toBe(9);
    // Dimanche 15 mars → lundi 9 mars aussi.
    expect(startOfWeek(day(15)).getDate()).toBe(9);
  });
  it("niveau d'une entrée d'après son id", () => {
    expect(levelOfEntry('w_b1_0001')).toBe('B1');
    expect(levelOfEntry('s_c2_0003#2')).toBe('C2');
    expect(levelOfEntry('autre')).toBeNull();
  });
});

describe('statut des cartes', () => {
  const learning = card('w_a1_0001|fr-en');
  const review = card('w_a1_0002|fr-en', { fsrs: { state: 2, stability: 10 } });
  const mastered = card('w_a1_0003|fr-en', { fsrs: masteredFsrs, lastLatencies: fastTimes });
  const fresh = card('w_a1_0004|fr-en', { fsrs: { reps: 0, state: 0 } });
  const reverse = card('w_a1_0001|en-fr', { fsrs: masteredFsrs, lastLatencies: fastTimes });
  const learning2 = card('w_a1_0005|fr-en', { fsrs: { state: 3 } });
  const expr = card('x_a1_0001|fr-en', {
    module: 'expression',
    fsrs: masteredFsrs,
    lastLatencies: [3000, 3500, 3900],
  });

  it('nouvelle, apprentissage, révision, maîtrisée', () => {
    expect(cardStatus(fresh)).toBe('new');
    expect(cardStatus(learning)).toBe('learning');
    expect(cardStatus(learning2)).toBe('learning'); // réapprentissage
    expect(cardStatus(review)).toBe('review');
    expect(cardStatus(mastered)).toBe('mastered');
  });

  it('mots par niveau (FR→EN) : nouvelles = total − vues', () => {
    const cards = [learning, learning2, review, mastered, fresh, reverse, expr];
    // A1 : 10 mots ; vus en FR→EN : 2 en apprentissage, 1 en révision, 1 maîtrisé
    // (la carte jamais révisée et la carte EN→FR ne comptent pas) → 10 − 4 = 6 nouvelles.
    expect(wordStatusByLevel(cards, { A1: 10, A2: 3 })).toEqual({
      A1: { new: 6, learning: 2, review: 1, mastered: 1 },
      A2: { new: 3, learning: 0, review: 0, mastered: 0 },
    });
  });

  it('par module et vocabulaire actif', () => {
    const cards = [learning, review, mastered, reverse, expr];
    expect(statusByModule(cards)).toEqual({
      word: { new: 0, learning: 1, review: 1, mastered: 2 },
      expression: { new: 0, learning: 0, review: 0, mastered: 1 },
    });
    // FR→EN maîtrisées : le mot 3 et l'expression (seuil 4 s) ; EN→FR exclue → 2.
    expect(activeVocabulary(cards)).toBe(2);
  });
});

describe('vitesse et réussite', () => {
  const A = 'w_a1_0001|fr-en';
  const B = 'w_a1_0002|fr-en';
  const reviews = [
    // Semaine du 9 mars : réussites 1000 et 3000 → médiane 2000.
    rev(A, day(9), 'good', 1000),
    rev(A, day(10), 'hard', 3000),
    rev(A, day(10, 13), 'again', 500), // ratée : ignorée pour le temps
    rev(B, day(11), 'hard', null), // chrono écoulé : ignorée pour le temps
    // Semaine du 2 mars : une réussite à 1500.
    rev(B, day(4), 'good', 1500),
    // Semaine du 23 février : aucune.
  ];

  it('temps médian par semaine (3 semaines)', () => {
    expect(weeklyMedianLatency(reviews, NOW, 3)).toEqual([
      { week: '2026-02-23', medianMs: null, count: 0 },
      { week: '2026-03-02', medianMs: 1500, count: 1 },
      { week: '2026-03-09', medianMs: 2000, count: 2 },
    ]);
    // Filtre : seulement la carte B.
    expect(weeklyMedianLatency(reviews, NOW, 1, (r) => r.key === B)).toEqual([
      { week: '2026-03-09', medianMs: null, count: 0 },
    ]);
  });

  it('taux de réussite par jour, hors jour de découverte', () => {
    const cards = [
      card(A, { firstSeen: day(10, 8).toISOString() }), // découverte le 10
      card(B, { firstSeen: day(1).toISOString() }),
    ];
    // 9 mars : A (good) — A découverte le 10 ? non, le 9 compte : 1/1.
    // 10 mars : A découverte ce jour-là → 2 révisions écartées ; aucune autre → null.
    // 11 mars : B chrono écoulé (hard = réussite) → 1/1.
    expect(dailySuccessRate(reviews, cards, NOW, 3)).toEqual([
      { day: '2026-03-09', rate: 1, count: 1 },
      { day: '2026-03-10', rate: null, count: 0 },
      { day: '2026-03-11', rate: 1, count: 1 },
    ]);
    const more = [...reviews, rev(B, day(11, 14), 'again')];
    // 11 mars : 1 réussite sur 2 → 50 %.
    expect(dailySuccessRate(more, cards, NOW, 1)).toEqual([
      { day: '2026-03-11', rate: 0.5, count: 2 },
    ]);
  });

  it('cartes rapides : 7 derniers jours et 7 jours précédents', () => {
    // 7 derniers jours (5 → 11 mars) : réussites 1000, 3000 → 1 sur 2 sous 2 s = 50 %.
    // 7 jours d'avant (26 fév → 4 mars) : 1500 → 100 %.
    expect(fastShare(reviews, NOW)).toEqual({ current: 0.5, previous: 1 });
    expect(fastShare([], NOW)).toEqual({ current: null, previous: null });
  });
});

describe('régularité et prévisions', () => {
  it('calendrier de la semaine en cours (objectif 2)', () => {
    const per = countPerDay([
      rev('a', day(9), 'good'),
      rev('a', day(9, 15), 'good'),
      rev('a', day(10), 'good'),
      rev('a', day(11), 'good'),
      rev('a', day(11, 13), 'again'),
    ]);
    const cal = goalCalendar(per, 2, NOW, 1);
    expect(cal.map((d) => [d.day, d.count, d.met, d.future])).toEqual([
      ['2026-03-09', 2, true, false],
      ['2026-03-10', 1, false, false],
      ['2026-03-11', 2, true, false],
      ['2026-03-12', 0, false, true],
      ['2026-03-13', 0, false, true],
      ['2026-03-14', 0, false, true],
      ['2026-03-15', 0, false, true],
    ]);
  });

  it('cartes dues par jour (retard compté aujourd’hui, suspendues ignorées)', () => {
    const cards = [
      card('a|fr-en', { fsrs: { dueAt: day(10).toISOString() } }), // en retard → J0
      card('b|fr-en', { fsrs: { dueAt: day(11, 20).toISOString() } }), // ce soir → J0
      card('c|fr-en', { fsrs: { dueAt: day(13, 9).toISOString() } }), // J+2
      card('d|fr-en', { fsrs: { dueAt: day(13).toISOString() }, suspended: true }),
      card('e|fr-en', { fsrs: { dueAt: day(31).toISOString() } }), // hors fenêtre
    ];
    expect(forecast(cards, NOW, 4)).toEqual([2, 0, 1, 0]);
  });
});

describe('points faibles', () => {
  it('ratées d’abord, puis lentes ; ni rapides, ni vues une fois, ni suspendues', () => {
    const X = 'w_a1_0001|fr-en';
    const Y = 'w_a1_0002|fr-en';
    const Z = 'w_a1_0003|fr-en';
    const W = 'w_a1_0004|fr-en';
    const S = 'w_a1_0005|fr-en';
    const cards = [card(X, { lapses: 6 }), card(Y), card(Z), card(W), card(S, { suspended: true })];
    const reviews = [
      // X : 2 échecs sur 3 → 66,7 %.
      rev(X, day(1), 'again'),
      rev(X, day(2), 'again'),
      rev(X, day(3), 'good', 1000),
      // Y : jamais ratée mais lente : médiane 4000 > 2500 (seuil des mots).
      rev(Y, day(1), 'good', 4000),
      rev(Y, day(2), 'good', 3800),
      rev(Y, day(3), 'good', 4200),
      // Z : rapide et jamais ratée → absente.
      rev(Z, day(1), 'good', 900),
      rev(Z, day(2), 'good', 800),
      // W : une seule révision → absente.
      rev(W, day(1), 'again'),
      // S : suspendue → absente.
      rev(S, day(1), 'again'),
      rev(S, day(2), 'again'),
    ];
    expect(weakPoints(cards, reviews)).toEqual([
      { key: X, reviews: 3, failRate: 2 / 3, medianMs: 1000, leech: true },
      { key: Y, reviews: 3, failRate: 0, medianMs: 4000, leech: false },
    ]);
    expect(weakPoints(cards, reviews, 1)).toHaveLength(1);
  });
});

describe('radar des compétences', () => {
  it('branches, réussite par son et règles les plus ratées', () => {
    const cards = [
      card('w_a1_0001|fr-en', { fsrs: masteredFsrs, lastLatencies: fastTimes }),
      card('w_a1_0002|fr-en'),
      card('w_a1_0001|en-fr'),
      card('w_a1_0001|audio-fr', { module: 'listening' }),
      card('p_a1_0001|single', { module: 'pronunciation' }),
      card('p_a1_0002|single', { module: 'pronunciation' }),
      card('g_a1_0002#1|single', { module: 'grammar' }),
      card('w_a2_0001|fr-en'), // autre niveau : ignorée
    ];
    const reviews = [
      rev('w_a1_0001|fr-en', day(1), 'good', 1000),
      rev('w_a1_0002|fr-en', day(1), 'again'),
      rev('w_a1_0002|fr-en', day(2), 'good', 2000),
      rev('p_a1_0001|single', day(1), 'good'),
      rev('p_a1_0001|single', day(2), 'again'),
      rev('p_a1_0002|single', day(1), 'good'),
      rev('g_a1_0002#1|single', day(1), 'again'),
      rev('g_a1_0002#1|single', day(2), 'good'),
      rev('w_a2_0001|fr-en', day(1), 'again'),
    ];
    const contrast = (id: string) => ({ p_a1_0001: '/ɪ/ vs /iː/', p_a1_0002: '/θ/ vs /s/' })[id];
    const r = skillReport(cards, reviews, 'A1', contrast);
    // Production : 2 cartes vues, 1 maîtrisée → 0,5 ; réussite 2/3 ; médiane (1000, 2000) = 1500.
    expect(r.skills.production).toEqual({
      seen: 2,
      mastered: 1,
      score: 0.5,
      successRate: 2 / 3,
      medianMs: 1500,
    });
    expect(r.skills.reading).toMatchObject({ seen: 1, mastered: 0, score: 0, successRate: null });
    expect(r.skills.listening).toMatchObject({ seen: 1, score: 0 });
    expect(r.skills.pronunciation).toMatchObject({ seen: 2, successRate: 2 / 3 });
    // Par son : /ɪ/ vs /iː/ 1/2 = 50 %, /θ/ vs /s/ 1/1 ; le plus faible en premier.
    expect(r.bySound).toEqual([
      { contrast: '/ɪ/ vs /iː/', rate: 0.5, count: 2 },
      { contrast: '/θ/ vs /s/', rate: 1, count: 1 },
    ]);
    expect(r.hardRules).toEqual([{ ruleId: 'g_a1_0002', failRate: 0.5, count: 2 }]);
  });
});

describe('bilan hebdo', () => {
  it('semaine écoulée : révisions, maîtrisées, temps médian, niveau le plus travaillé', () => {
    const cards = [
      card('w_a1_0001|fr-en', { masteredAt: day(3).toISOString() }), // pendant la semaine
      card('w_a1_0002|fr-en', { masteredAt: day(9).toISOString() }), // cette semaine : non
      card('w_a2_0001|fr-en', { masteredAt: day(25, 12, 1).toISOString() }), // avant : non
      card('w_a1_0003|fr-en'),
    ];
    const reviews = [
      // Semaine du 2 au 8 mars : 3 révisions (A1 ×2, A2 ×1) ; réussites 1000, 3000.
      rev('w_a1_0001|fr-en', day(2), 'good', 1000),
      rev('w_a1_0003|fr-en', day(8, 20), 'again'),
      rev('w_a2_0001|fr-en', day(5), 'good', 3000),
      // Semaine d'avant : une réussite à 4000.
      rev('w_a1_0001|fr-en', day(25, 12, 1), 'good', 4000),
      // Semaine en cours : ignorée.
      rev('w_a2_0001|fr-en', day(10), 'good', 500),
    ];
    expect(weeklyReport(cards, reviews, NOW)).toEqual({
      week: '2026-03-02',
      reviews: 3,
      newlyMastered: 1,
      medianMs: 2000,
      previousMedianMs: 4000,
      topLevel: 'A1',
    });
  });
});
