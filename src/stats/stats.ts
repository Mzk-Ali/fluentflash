/**
 * Indicateurs de l'écran Statistiques (SPEC.md, section 6). Logique pure :
 * tout est calculé depuis les cartes et le journal des révisions, avec une
 * date « maintenant » injectée. Les jours sont des jours locaux, les semaines
 * commencent le lundi.
 */
import type { Level } from '../content/schemas';
import { isLeech, isMastered, median } from '../srs/mastery';
import { MASTERY_LATENCY_MS } from '../srs/config';
import type { CardState, Module, ReviewLog } from '../srs/types';

// ------------------------------------------------------------------ dates

const DAY_MS = 86_400_000;

/** Date locale AAAA-MM-JJ. */
export const dayKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Minuit local du jour de `d`. */
export const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Lundi (minuit local) de la semaine de `d`. */
export function startOfWeek(d: Date): Date {
  const s = startOfDay(d);
  const back = (s.getDay() + 6) % 7; // lundi = 0
  return new Date(s.getFullYear(), s.getMonth(), s.getDate() - back);
}

const addDays = (d: Date, n: number): Date =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Nombre de jours locaux entre deux dates (b − a). */
const daysBetween = (a: Date, b: Date): number =>
  Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY_MS);

/** Réussite chronométrée : une réponse trouvée avec un temps mesuré. */
const timedSuccess = (r: ReviewLog): r is ReviewLog & { latencyMs: number } =>
  r.grade !== 'again' && r.latencyMs !== null;

const ratio = (a: number, b: number): number | null => (b === 0 ? null : a / b);

// ------------------------------------------------------- statut des cartes

export type CardStatus = 'new' | 'learning' | 'review' | 'mastered';

/** Statut d'une carte enregistrée (une carte jamais révisée est « nouvelle »). */
export function cardStatus(card: CardState): CardStatus {
  if (card.fsrs.reps === 0) return 'new';
  if (isMastered(card)) return 'mastered';
  // États FSRS : 0 nouvelle, 1 apprentissage, 2 révision, 3 réapprentissage.
  return card.fsrs.state === 2 ? 'review' : 'learning';
}

export type StatusCounts = Record<CardStatus, number>;

const emptyCounts = (): StatusCounts => ({ new: 0, learning: 0, review: 0, mastered: 0 });

/**
 * Statuts des mots d'un niveau, dans le sens FR→EN (comme l'anneau de
 * l'Accueil) : « nouvelles » = mots du niveau jamais vus dans ce sens.
 */
export function wordStatusByLevel(
  cards: readonly CardState[],
  totals: Partial<Record<Level, number>>,
): Partial<Record<Level, StatusCounts>> {
  const out: Partial<Record<Level, StatusCounts>> = {};
  for (const [level, total] of Object.entries(totals) as [Level, number][]) {
    const counts = emptyCounts();
    for (const c of cards) {
      if (c.level !== level || c.module !== 'word' || c.direction !== 'fr-en') continue;
      const s = cardStatus(c);
      if (s !== 'new') counts[s]++;
    }
    counts.new = Math.max(0, total - counts.learning - counts.review - counts.mastered);
    out[level] = counts;
  }
  return out;
}

/** Statuts des cartes vues, par module (tous niveaux). */
export function statusByModule(cards: readonly CardState[]): Partial<Record<Module, StatusCounts>> {
  const out: Partial<Record<Module, StatusCounts>> = {};
  for (const c of cards) {
    const counts = (out[c.module] ??= emptyCounts());
    counts[cardStatus(c)]++;
  }
  return out;
}

/** Vocabulaire actif estimé : cartes FR→EN maîtrisées (mots, expressions, builders). */
export const activeVocabulary = (cards: readonly CardState[]): number =>
  cards.filter((c) => c.direction === 'fr-en' && isMastered(c)).length;

// ----------------------------------------------------------- vitesse

export interface WeekPoint {
  /** Lundi de la semaine (AAAA-MM-JJ). */
  week: string;
  /** Temps médian des réussites, en ms (null : aucune réussite). */
  medianMs: number | null;
  count: number;
}

/**
 * Temps de réponse médian des réussites, semaine par semaine (de la plus
 * ancienne à la semaine en cours). `keep` filtre les révisions (ex. un module).
 */
export function weeklyMedianLatency(
  reviews: readonly ReviewLog[],
  now: Date,
  weeks = 12,
  keep: (r: ReviewLog) => boolean = () => true,
): WeekPoint[] {
  const first = addDays(startOfWeek(now), -7 * (weeks - 1));
  const buckets: number[][] = Array.from({ length: weeks }, () => []);
  for (const r of reviews) {
    if (!timedSuccess(r) || !keep(r)) continue;
    const i = Math.floor(daysBetween(first, new Date(r.ts)) / 7);
    if (i >= 0 && i < weeks) buckets[i]!.push(r.latencyMs);
  }
  return buckets.map((b, i) => ({
    week: dayKey(addDays(first, 7 * i)),
    medianMs: median(b),
    count: b.length,
  }));
}

export interface DayRate {
  day: string;
  /** Réussites ÷ révisions (null : aucune révision ce jour-là). */
  rate: number | null;
  count: number;
}

/**
 * Taux de réussite des cartes « en révision » sur les `days` derniers jours.
 * Le journal ne garde pas l'état FSRS : on écarte les révisions faites le jour
 * même de la découverte de la carte (phase d'apprentissage).
 */
export function dailySuccessRate(
  reviews: readonly ReviewLog[],
  cards: readonly CardState[],
  now: Date,
  days = 30,
): DayRate[] {
  const firstDay = new Map(cards.map((c) => [c.key, dayKey(new Date(c.firstSeen))]));
  const first = addDays(startOfDay(now), -(days - 1));
  const ok = new Array<number>(days).fill(0);
  const all = new Array<number>(days).fill(0);
  for (const r of reviews) {
    const d = new Date(r.ts);
    const i = daysBetween(first, d);
    if (i < 0 || i >= days) continue;
    if (firstDay.get(r.key) === dayKey(d)) continue;
    all[i]!++;
    if (r.grade !== 'again') ok[i]!++;
  }
  return all.map((n, i) => ({ day: dayKey(addDays(first, i)), rate: ratio(ok[i]!, n), count: n }));
}

/** Seuil des « cartes rapides ». */
export const FAST_MS = 2000;

export interface FastShare {
  /** Part des réussites en moins de 2 s, 7 derniers jours. */
  current: number | null;
  /** Même chiffre, 7 jours précédents (tendance). */
  previous: number | null;
}

export function fastShare(reviews: readonly ReviewLog[], now: Date, days = 7): FastShare {
  const today = startOfDay(now);
  const window = (fromDaysAgo: number) => {
    let fast = 0;
    let n = 0;
    for (const r of reviews) {
      if (!timedSuccess(r)) continue;
      const ago = daysBetween(new Date(r.ts), today);
      if (ago < fromDaysAgo || ago >= fromDaysAgo + days) continue;
      n++;
      if (r.latencyMs < FAST_MS) fast++;
    }
    return ratio(fast, n);
  };
  return { current: window(0), previous: window(days) };
}

// -------------------------------------------------------- régularité

export interface CalendarDay {
  day: string;
  count: number;
  met: boolean;
  /** Jour à venir dans la semaine en cours (case vide). */
  future: boolean;
}

/**
 * Calendrier façon GitHub : `weeks` semaines complètes (lundi → dimanche),
 * la dernière étant la semaine en cours.
 */
export function goalCalendar(
  perDay: ReadonlyMap<string, number>,
  goal: number,
  now: Date,
  weeks = 12,
): CalendarDay[] {
  const first = addDays(startOfWeek(now), -7 * (weeks - 1));
  const today = startOfDay(now);
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const d = addDays(first, i);
    const day = dayKey(d);
    const count = perDay.get(day) ?? 0;
    return { day, count, met: count >= goal, future: d > today };
  });
}

/** Révisions par jour local. */
export function countPerDay(reviews: readonly ReviewLog[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of reviews) {
    const k = dayKey(new Date(r.ts));
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

// --------------------------------------------------------- prévisions

/**
 * Cartes dues par jour sur `days` jours ; l'indice 0 (aujourd'hui) inclut les
 * cartes en retard. Les cartes suspendues sont ignorées.
 */
export function forecast(cards: readonly CardState[], now: Date, days = 14): number[] {
  const out = new Array<number>(days).fill(0);
  for (const c of cards) {
    if (c.suspended) continue;
    const i = Math.max(0, daysBetween(now, new Date(c.fsrs.dueAt)));
    if (i < days) out[i]!++;
  }
  return out;
}

// ------------------------------------------------------- points faibles

export interface WeakPoint {
  key: string;
  reviews: number;
  failRate: number;
  /** Temps médian des réussites (ms), null si aucune. */
  medianMs: number | null;
  leech: boolean;
}

/**
 * Points faibles : cartes (non suspendues, vues au moins 2 fois) ratées le plus
 * souvent, puis les plus lentes par rapport au seuil de maîtrise du module.
 */
export function weakPoints(
  cards: readonly CardState[],
  reviews: readonly ReviewLog[],
  limit = 20,
): WeakPoint[] {
  const byKey = new Map(cards.map((c) => [c.key, c]));
  const acc = new Map<string, { n: number; fails: number; ms: number[] }>();
  for (const r of reviews) {
    const a = acc.get(r.key) ?? { n: 0, fails: 0, ms: [] };
    a.n++;
    if (r.grade === 'again') a.fails++;
    if (timedSuccess(r)) a.ms.push(r.latencyMs);
    acc.set(r.key, a);
  }
  const out: (WeakPoint & { slowness: number })[] = [];
  for (const [key, a] of acc) {
    const card = byKey.get(key);
    if (!card || card.suspended || a.n < 2) continue;
    const medianMs = median(a.ms);
    const slowness = medianMs === null ? 0 : medianMs / MASTERY_LATENCY_MS[card.module];
    const failRate = a.fails / a.n;
    if (failRate === 0 && slowness <= 1) continue;
    out.push({ key, reviews: a.n, failRate, medianMs, leech: isLeech(card), slowness });
  }
  return out
    .sort((x, y) => y.failRate - x.failRate || y.slowness - x.slowness)
    .slice(0, limit)
    .map((w) => ({
      key: w.key,
      reviews: w.reviews,
      failRate: w.failRate,
      medianMs: w.medianMs,
      leech: w.leech,
    }));
}

// ------------------------------------------------------- compétences

export type Skill = 'production' | 'reading' | 'listening' | 'grammar' | 'pronunciation';

export const SKILLS: readonly Skill[] = [
  'production',
  'reading',
  'listening',
  'grammar',
  'pronunciation',
];

const skillOf = (c: Pick<CardState, 'module' | 'direction'>): Skill | null => {
  if (c.module === 'grammar') return 'grammar';
  if (c.module === 'pronunciation') return 'pronunciation';
  if (c.module === 'listening' || c.direction === 'audio-fr' || c.direction === 'audio-write')
    return 'listening';
  if (c.direction === 'fr-en') return 'production';
  if (c.direction === 'en-fr' || c.direction === 'img-en') return 'reading';
  return null;
};

export interface SkillStats {
  seen: number;
  mastered: number;
  /** Maîtrisées ÷ vues (0 si rien de vu) : la branche du radar. */
  score: number;
  /** Réussites ÷ révisions. */
  successRate: number | null;
  medianMs: number | null;
}

export interface SkillReport {
  skills: Record<Skill, SkillStats>;
  /** Prononciation : taux de réussite par son (contraste d'une paire minimale). */
  bySound: { contrast: string; rate: number; count: number }[];
  /** Grammaire : règles les plus ratées (id de règle). */
  hardRules: { ruleId: string; failRate: number; count: number }[];
}

/**
 * Radar à 5 branches pour un niveau. `contrastOf` donne le contraste d'une
 * paire minimale à partir de son id (p_a1_0001 → « /ɪ/ vs /iː/ »).
 */
export function skillReport(
  cards: readonly CardState[],
  reviews: readonly ReviewLog[],
  level: Level,
  contrastOf: (entryId: string) => string | undefined,
): SkillReport {
  const mine = cards.filter((c) => c.level === level);
  const byKey = new Map(mine.map((c) => [c.key, c]));
  const skills = {} as Record<Skill, SkillStats>;
  const acc = {} as Record<Skill, { ok: number; n: number; ms: number[] }>;
  for (const s of SKILLS) acc[s] = { ok: 0, n: 0, ms: [] };
  const sound = new Map<string, { ok: number; n: number }>();
  const rule = new Map<string, { fails: number; n: number }>();

  for (const r of reviews) {
    const c = byKey.get(r.key);
    if (!c) continue;
    const s = skillOf(c);
    if (!s) continue;
    const a = acc[s];
    a.n++;
    if (r.grade !== 'again') a.ok++;
    if (timedSuccess(r)) a.ms.push(r.latencyMs);
    if (s === 'pronunciation') {
      const contrast = contrastOf(c.entryId);
      if (contrast) {
        const v = sound.get(contrast) ?? { ok: 0, n: 0 };
        v.n++;
        if (r.grade !== 'again') v.ok++;
        sound.set(contrast, v);
      }
    }
    if (s === 'grammar') {
      const id = c.entryId.split('#')[0]!;
      const v = rule.get(id) ?? { fails: 0, n: 0 };
      v.n++;
      if (r.grade === 'again') v.fails++;
      rule.set(id, v);
    }
  }

  for (const s of SKILLS) {
    const group = mine.filter((c) => skillOf(c) === s && c.fsrs.reps > 0);
    const mastered = group.filter(isMastered).length;
    skills[s] = {
      seen: group.length,
      mastered,
      score: group.length ? mastered / group.length : 0,
      successRate: ratio(acc[s].ok, acc[s].n),
      medianMs: median(acc[s].ms),
    };
  }

  return {
    skills,
    bySound: [...sound]
      .map(([contrast, v]) => ({ contrast, rate: v.ok / v.n, count: v.n }))
      .sort((a, b) => a.rate - b.rate),
    hardRules: [...rule]
      .filter(([, v]) => v.fails > 0)
      .map(([ruleId, v]) => ({ ruleId, failRate: v.fails / v.n, count: v.n }))
      .sort((a, b) => b.failRate - a.failRate)
      .slice(0, 3),
  };
}

// --------------------------------------------------------- bilan hebdo

export interface WeeklyReport {
  /** Lundi de la semaine écoulée. */
  week: string;
  reviews: number;
  /** Cartes passées en « maîtrisée » pendant la semaine. */
  newlyMastered: number;
  medianMs: number | null;
  /** Temps médian de la semaine d'avant (évolution). */
  previousMedianMs: number | null;
  /** Niveau le plus travaillé (nombre de révisions). */
  topLevel: Level | null;
}

/** Bilan de la semaine écoulée (lundi → dimanche précédents). */
export function weeklyReport(
  cards: readonly CardState[],
  reviews: readonly ReviewLog[],
  now: Date,
): WeeklyReport {
  const thisWeek = startOfWeek(now);
  const start = addDays(thisWeek, -7);
  const before = addDays(thisWeek, -14);
  const inRange = (iso: string, from: Date, to: Date) => {
    const d = new Date(iso);
    return d >= from && d < to;
  };
  const levelOf = new Map(cards.map((c) => [c.key, c.level]));
  const week = reviews.filter((r) => inRange(r.ts, start, thisWeek));
  const prev = reviews.filter((r) => inRange(r.ts, before, start));
  const perLevel = new Map<Level, number>();
  for (const r of week) {
    const l = levelOf.get(r.key);
    if (l) perLevel.set(l, (perLevel.get(l) ?? 0) + 1);
  }
  const top = [...perLevel].sort((a, b) => b[1] - a[1])[0];
  const ms = (rs: ReviewLog[]) => median(rs.filter(timedSuccess).map((r) => r.latencyMs));
  return {
    week: dayKey(start),
    reviews: week.length,
    newlyMastered: cards.filter((c) => c.masteredAt && inRange(c.masteredAt, start, thisWeek))
      .length,
    medianMs: ms(week),
    previousMedianMs: ms(prev),
    topLevel: top ? top[0] : null,
  };
}

// ------------------------------------------------------------- utilitaires

/** Niveau d'une entrée d'après son id (w_b1_0001 → B1). */
export function levelOfEntry(entryId: string): Level | null {
  const m = /^[a-z]_([abc][12])_/.exec(entryId);
  return m ? (m[1]!.toUpperCase() as Level) : null;
}
