import type { CardState, Module, ReviewLog } from '../srs/types';
import { DEFAULT_SETTINGS, type FluentDB, type SessionRecord, type Settings } from './db';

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
  return db.transaction('rw', db.cards, db.reviews, db.sessions, async () => {
    await db.cards.put(input.card);
    await db.sessions.put(input.session);
    return (await db.reviews.add(input.log)) as number;
  });
}

/** Annule la dernière réponse : restaure la carte (ou la supprime si elle était nouvelle). */
export async function undoAnswer(
  db: FluentDB,
  input: { key: string; previous: CardState | null; logId: number; session: SessionRecord },
): Promise<void> {
  await db.transaction('rw', db.cards, db.reviews, db.sessions, async () => {
    if (input.previous) await db.cards.put(input.previous);
    else await db.cards.delete(input.key);
    await db.reviews.delete(input.logId);
    await db.sessions.put(input.session);
  });
}

/** Date locale AAAA-MM-JJ. */
export const localDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Nombre de révisions par jour local. */
export async function reviewsPerDay(db: FluentDB): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  await db.reviews.each((r) => {
    const day = localDay(new Date(r.ts));
    counts.set(day, (counts.get(day) ?? 0) + 1);
  });
  return counts;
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
