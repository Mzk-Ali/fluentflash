import type { CardState, Module, ReviewLog } from '../srs/types';
import { DEFAULT_SETTINGS, localDay, type FluentDB, type SessionRecord, type Settings } from './db';

export { localDay } from './db';

/** Ajoute `delta` au compteur du jour de `ts` (dans une transaction ouverte sur db.days). */
async function bumpDay(db: FluentDB, ts: string, delta: number): Promise<void> {
  const day = localDay(new Date(ts));
  const n = ((await db.days.get(day))?.n ?? 0) + delta;
  if (n > 0) await db.days.put({ day, n });
  else await db.days.delete(day);
}

export async function loadSettings(db: FluentDB): Promise<Settings> {
  const stored = await db.settings.get('me');
  return { ...DEFAULT_SETTINGS, ...stored, id: 'me' };
}

export async function saveSettings(db: FluentDB, patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings(db)), ...patch, id: 'me' as const };
  await db.settings.put(next);
  return next;
}

export const cardsForModule = (db: FluentDB, module: Module): Promise<CardState[]> =>
  db.cards.where('module').equals(module).toArray();

export const allCards = (db: FluentDB): Promise<CardState[]> => db.cards.toArray();

/**
 * Enregistre une réponse en une transaction : nouvel état de la carte, ligne de
 * journal, et bilan de séance à jour. Renvoie l'id du journal (pour Annuler).
 */
export async function recordAnswer(
  db: FluentDB,
  input: { card: CardState; log: ReviewLog; session: SessionRecord },
): Promise<number> {
  return db.transaction('rw', [db.cards, db.reviews, db.sessions, db.days], async () => {
    await db.cards.put(input.card);
    await db.sessions.put(input.session);
    await bumpDay(db, input.log.ts, 1);
    return (await db.reviews.add(input.log)) as number;
  });
}

/** Annule la dernière réponse : restaure la carte (ou la supprime si elle était nouvelle). */
export async function undoAnswer(
  db: FluentDB,
  input: { key: string; previous: CardState | null; logId: number; session: SessionRecord },
): Promise<void> {
  await db.transaction('rw', [db.cards, db.reviews, db.sessions, db.days], async () => {
    if (input.previous) await db.cards.put(input.previous);
    else await db.cards.delete(input.key);
    const log = await db.reviews.get(input.logId);
    if (log) await bumpDay(db, log.ts, -1);
    await db.reviews.delete(input.logId);
    await db.sessions.put(input.session);
  });
}

/** Nombre de révisions par jour local (une ligne par jour, pas le journal entier). */
export async function reviewsPerDay(db: FluentDB): Promise<Map<string, number>> {
  return new Map((await db.days.toArray()).map((d) => [d.day, d.n]));
}

/** Durées de conservation du détail (les compteurs par jour, eux, restent). */
export const KEEP_REVIEWS_DAYS = 365;
export const KEEP_EXPOSURES_DAYS = 90;

/**
 * Élague l'historique détaillé : journal des révisions et bilans de séance de
 * plus d'un an, écoutes du Baladeur de plus de 90 jours. L'état des cartes
 * (FSRS, maîtrise), la série et le calendrier ne dépendent pas de ce détail.
 * Sans élagage, une utilisation quotidienne ajouterait des dizaines de milliers
 * de lignes par an.
 */
export async function pruneHistory(
  db: FluentDB,
  now = new Date(),
): Promise<{ reviews: number; exposures: number; sessions: number }> {
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  return db.transaction('rw', [db.reviews, db.exposures, db.sessions], async () => ({
    reviews: await db.reviews.where('ts').below(ago(KEEP_REVIEWS_DAYS)).delete(),
    exposures: await db.exposures.where('ts').below(ago(KEEP_EXPOSURES_DAYS)).delete(),
    sessions: await db.sessions.where('start').below(ago(KEEP_REVIEWS_DAYS)).delete(),
  }));
}

/**
 * Série de jours consécutifs où l'objectif quotidien est atteint, en partant
 * d'aujourd'hui (ou d'hier si l'objectif du jour n'est pas encore atteint).
 */
export function streak(perDay: ReadonlyMap<string, number>, goal: number, today: Date): number {
  const d = new Date(today);
  if ((perDay.get(localDay(d)) ?? 0) < goal) d.setDate(d.getDate() - 1);
  let n = 0;
  while ((perDay.get(localDay(d)) ?? 0) >= goal) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
