/**
 * Programme du niveau, examen de passage et test de placement (section 3).
 * Logique pure, testée.
 */
import { LEVELS, type Level } from '../content/schemas';
import { isMastered } from '../srs/mastery';
import type { Rng } from '../srs/queue';
import type { CardState } from '../srs/types';
import { cardKey } from '../srs/types';
import {
  drillDefs,
  expressionDefs,
  grammarDefs,
  listenDefs,
  pairDefs,
  wordDefs,
  type CardDef,
  type Content,
} from './catalog';

// ------------------------------------------------------------------ programme

export type Category =
  'words' | 'expressions' | 'builders' | 'grammar' | 'listening' | 'pronunciation';

export const CATEGORY_NAMES: Record<Category, string> = {
  words: 'Mots',
  expressions: 'Expressions',
  builders: 'Sentence builders',
  grammar: 'Grammaire',
  listening: 'Écoute',
  pronunciation: 'Prononciation',
};

export interface CategoryStats {
  total: number;
  seen: number;
  mastered: number;
}

export interface LevelProgram {
  categories: Record<Category, CategoryStats>;
  seenRatio: number;
  masteredRatio: number;
  /** Examen débloqué : 80 % du niveau vu. */
  examUnlocked: boolean;
}

/** Part du niveau à avoir vue pour débloquer l'examen. */
export const EXAM_UNLOCK_SEEN = 0.8;
/** Règle maîtrisée : 80 % de ses exercices maîtrisés. */
const RULE_MASTERED_SHARE = 0.8;

export function levelProgram(
  content: Content,
  cards: readonly CardState[],
  discovered: ReadonlySet<string>,
): LevelProgram {
  const byKey = new Map(cards.map((c) => [c.key, c]));
  const seen = (...keys: string[]) => keys.some((k) => byKey.has(k));
  const mastered = (key: string) => {
    const c = byKey.get(key);
    return !!c && isMastered(c);
  };
  const stats = <T>(items: readonly T[], isSeen: (x: T) => boolean, isMast: (x: T) => boolean) => ({
    total: items.length,
    seen: items.filter(isSeen).length,
    mastered: items.filter(isMast).length,
  });

  const drills = content.builders.flatMap((b) => b.drills.map((_, i) => `${b.id}#${i}`));
  const categories: Record<Category, CategoryStats> = {
    words: stats(
      content.words,
      (w) => seen(cardKey(w.id, 'fr-en'), cardKey(w.id, 'en-fr'), cardKey(w.id, 'img-en')),
      (w) => mastered(cardKey(w.id, 'fr-en')),
    ),
    expressions: stats(
      content.expressions,
      (x) => seen(cardKey(x.id, 'fr-en'), cardKey(x.id, 'en-fr')),
      (x) => mastered(cardKey(x.id, 'fr-en')),
    ),
    builders: stats(
      drills,
      (id) => seen(cardKey(id, 'fr-en')),
      (id) => mastered(cardKey(id, 'fr-en')),
    ),
    grammar: stats(
      content.grammar,
      (g) => discovered.has(g.id),
      (g) =>
        g.drills.filter((_, i) => mastered(cardKey(`${g.id}#${i}`, 'single'))).length >=
        Math.ceil(g.drills.length * RULE_MASTERED_SHARE),
    ),
    listening: stats(
      content.words,
      (w) => seen(cardKey(w.id, 'audio-fr'), cardKey(w.id, 'audio-write')),
      (w) => mastered(cardKey(w.id, 'audio-fr')),
    ),
    pronunciation: stats(
      content.pairs,
      (p) => seen(cardKey(p.id, 'single')),
      (p) => mastered(cardKey(p.id, 'single')),
    ),
  };
  const all = Object.values(categories);
  const total = all.reduce((n, c) => n + c.total, 0);
  const seenRatio = total ? all.reduce((n, c) => n + c.seen, 0) / total : 0;
  const masteredRatio = total ? all.reduce((n, c) => n + c.mastered, 0) / total : 0;
  return { categories, seenRatio, masteredRatio, examUnlocked: seenRatio >= EXAM_UNLOCK_SEEN };
}

// ------------------------------------------------------------------ tirages

function sample<T>(items: readonly T[], n: number, rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a.slice(0, n);
}

/** Évite deux cartes d'un même groupe côte à côte après mélange. */
function spread(defs: CardDef[], rng: Rng): CardDef[] {
  const out = sample(defs, defs.length, rng);
  for (let i = 1; i < out.length; i++) {
    if (out[i]!.group !== out[i - 1]!.group) continue;
    const j = out.findIndex((d, k) => k > i && d.group !== out[i - 1]!.group);
    if (j > 0) [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

const categoryOfDef = (d: CardDef): Category => {
  switch (d.kind) {
    case 'word':
    case 'image':
      return 'words';
    case 'expression':
      return 'expressions';
    case 'drill':
      return 'builders';
    case 'grammar':
      return 'grammar';
    case 'listen':
      return 'listening';
    default:
      return 'pronunciation';
  }
};
export { categoryOfDef };

// ------------------------------------------------------------------- examen

/** Composition des 60 cartes de l'examen (toutes catégories). */
export const EXAM_MIX: Record<Category, number> = {
  words: 20,
  expressions: 8,
  builders: 8,
  grammar: 10,
  listening: 8,
  pronunciation: 6,
};

export function buildExam(content: Content, rng: Rng = Math.random): CardDef[] {
  const listen = listenDefs(content, 'word', {
    dictation: false,
    listeningOnly: true,
    listeningTimerMs: 8000,
  });
  return spread(
    [
      ...sample(wordDefs(content.words, ['fr-en']), EXAM_MIX.words, rng),
      ...sample(expressionDefs(content.expressions, ['fr-en']), EXAM_MIX.expressions, rng),
      ...sample(drillDefs(content.builders), EXAM_MIX.builders, rng),
      ...sample(grammarDefs(content.grammar), EXAM_MIX.grammar, rng),
      ...sample(listen, EXAM_MIX.listening, rng),
      ...sample(pairDefs(content.pairs), EXAM_MIX.pronunciation, rng),
    ],
    rng,
  );
}

export interface TestResult {
  key: string;
  category: Category;
  level: Level;
  found: boolean;
  /** null : chrono écoulé. */
  latencyMs: number | null;
  timerMs: number;
}

export interface ExamScore {
  total: number;
  correct: number;
  accuracy: number;
  /** Temps médian de réponse (chrono écoulé = durée du chrono). */
  medianMs: number;
  passed: boolean;
  /** Cartes ratées, par catégorie. */
  weak: Partial<Record<Category, string[]>>;
}

export const EXAM_PASS_ACCURACY = 0.8;
export const EXAM_PASS_MEDIAN_MS = 3000;

export function scoreExam(results: readonly TestResult[]): ExamScore {
  const total = results.length;
  const correct = results.filter((r) => r.found).length;
  const times = results.map((r) => r.latencyMs ?? r.timerMs).sort((a, b) => a - b);
  const mid = Math.floor(times.length / 2);
  const medianMs = times.length
    ? times.length % 2
      ? times[mid]!
      : (times[mid - 1]! + times[mid]!) / 2
    : 0;
  const accuracy = total ? correct / total : 0;
  const weak: ExamScore['weak'] = {};
  for (const r of results.filter((x) => !x.found)) (weak[r.category] ??= []).push(r.key);
  return {
    total,
    correct,
    accuracy,
    medianMs,
    passed: accuracy >= EXAM_PASS_ACCURACY && medianMs < EXAM_PASS_MEDIAN_MS,
    weak,
  };
}

// ---------------------------------------------------------------- placement

export const PLACEMENT_SIZE = 40;
/** Un niveau est acquis au placement à partir de 70 % de bonnes réponses. */
export const PLACEMENT_PASS = 0.7;

/**
 * 40 cartes réparties sur les niveaux disponibles : mots de toutes fréquences,
 * expressions, exercices de grammaire « choisir ».
 */
export function buildPlacement(
  byLevel: Partial<Record<Level, Content>>,
  rng: Rng = Math.random,
): CardDef[] {
  const levels = LEVELS.filter((l) => byLevel[l]);
  const base = Math.floor(PLACEMENT_SIZE / Math.max(1, levels.length));
  const extra = PLACEMENT_SIZE - base * levels.length;
  return levels.flatMap((l, li) => {
    // Le reste de la division va aux premiers niveaux : toujours 40 cartes.
    const per = base + (li < extra ? 1 : 0);
    const c = byLevel[l]!;
    const nWords = Math.round(per * 0.6);
    const nExpr = Math.round(per * 0.2);
    const choose = grammarDefs(c.grammar).filter(
      (d) => d.kind === 'grammar' && d.drill.kind === 'choose',
    );
    return spread(
      [
        ...sample(wordDefs(c.words, ['fr-en']), nWords, rng),
        ...sample(expressionDefs(c.expressions, ['fr-en']), nExpr, rng),
        ...sample(choose, per - nWords - nExpr, rng),
      ],
      rng,
    );
  });
}

export interface PlacementScore {
  level: Level;
  perLevel: Partial<Record<Level, { total: number; correct: number }>>;
}

/**
 * Niveau proposé : le plus haut niveau tel que lui et tous ceux en dessous sont
 * réussis à 70 % ; A1 sinon.
 */
export function scorePlacement(results: readonly TestResult[]): PlacementScore {
  const perLevel: PlacementScore['perLevel'] = {};
  for (const r of results) {
    const s = (perLevel[r.level] ??= { total: 0, correct: 0 });
    s.total++;
    if (r.found) s.correct++;
  }
  let level: Level = 'A1';
  for (const l of LEVELS) {
    const s = perLevel[l];
    if (!s || s.correct / s.total < PLACEMENT_PASS) break;
    level = l;
  }
  return { level, perLevel };
}

/** Niveau suivant (pour la mise en avant après un examen réussi). */
export const nextLevel = (l: Level): Level | null => LEVELS[LEVELS.indexOf(l) + 1] ?? null;
