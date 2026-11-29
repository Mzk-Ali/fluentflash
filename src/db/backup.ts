/**
 * Sauvegarde de la progression (SPEC.md, section 5) : export JSON complet,
 * import par fusion (la révision la plus récente gagne), rappel tous les 7 jours.
 */
import type { CardState, ReviewLog } from '../srs/types';
import type {
  DayCount,
  Discovery,
  ExamRecord,
  Exposure,
  FluentDB,
  SessionRecord,
  Settings,
} from './db';
import { loadSettings, localDay } from './repo';

export const BACKUP_VERSION = 1;
export const BACKUP_REMINDER_DAYS = 7;

export interface Backup {
  app: 'fluentflash';
  version: number;
  exportedAt: string;
  cards: CardState[];
  reviews: ReviewLog[];
  sessions: SessionRecord[];
  settings: Settings;
  discovered: Discovery[];
  exposures: Exposure[];
  exams: ExamRecord[];
  /** Révisions par jour (garde la série même quand le journal ancien est élagué). */
  days: DayCount[];
}

export async function exportBackup(db: FluentDB, now = new Date()): Promise<Backup> {
  const [cards, reviews, sessions, settings, discovered, exposures, exams, days] =
    await Promise.all([
      db.cards.toArray(),
      db.reviews.toArray(),
      db.sessions.toArray(),
      loadSettings(db),
      db.discovered.toArray(),
      db.exposures.toArray(),
      db.exams.toArray(),
      db.days.toArray(),
    ]);
  return {
    app: 'fluentflash',
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    cards,
    reviews,
    sessions,
    settings,
    discovered,
    exposures,
    exams,
    days,
  };
}

export const backupFileName = (now = new Date()) => `fluentflash-backup-${localDay(now)}.json`;

export class BackupError extends Error {}

/** Vérifie la forme d'un fichier de sauvegarde (sans faire confiance à son contenu). */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError("Ce fichier n'est pas un JSON valide.");
  }
  const b = data as Partial<Backup> | null;
  if (!b || typeof b !== 'object' || !Array.isArray(b.cards) || !Array.isArray(b.reviews))
    throw new BackupError("Ce fichier n'est pas une sauvegarde FluentFlash.");
  if (typeof b.version !== 'number' || b.version > BACKUP_VERSION)
    throw new BackupError('Sauvegarde d’une version plus récente de l’app : mets l’app à jour.');
  const okCard = (c: Partial<CardState>) =>
    typeof c?.key === 'string' && typeof c.entryId === 'string' && typeof c.fsrs === 'object';
  const okReview = (r: Partial<ReviewLog>) =>
    typeof r?.key === 'string' && typeof r.ts === 'string' && typeof r.grade === 'string';
  if (!b.cards.every(okCard) || !b.reviews.every(okReview))
    throw new BackupError('Sauvegarde abîmée : certaines cartes sont illisibles.');
  return {
    app: 'fluentflash',
    version: b.version,
    exportedAt: String(b.exportedAt ?? ''),
    cards: b.cards,
    reviews: b.reviews,
    sessions: Array.isArray(b.sessions) ? b.sessions : [],
    settings: (b.settings ?? {}) as Settings,
    discovered: Array.isArray(b.discovered) ? b.discovered : [],
    exposures: Array.isArray(b.exposures) ? b.exposures : [],
    exams: Array.isArray(b.exams) ? b.exams : [],
    days: Array.isArray(b.days)
      ? b.days.filter((d) => typeof d?.day === 'string' && typeof d.n === 'number')
      : [],
  };
}

export interface ImportResult {
  cardsAdded: number;
  cardsUpdated: number;
  reviewsAdded: number;
}

const lastReview = (c: CardState) => c.fsrs.lastReviewAt ?? '';

/** Copie sans clé auto-incrémentée (la base en attribue une nouvelle). */
function withoutId<T extends { id?: number }>(x: T): T {
  const copy = { ...x };
  delete copy.id;
  return copy;
}

/**
 * Fusionne une sauvegarde dans la base : pour chaque carte, la version révisée
 * le plus récemment gagne ; journaux et historiques sont réunis sans doublon.
 * Les réglages de la sauvegarde ne sont repris que sur une app vierge.
 */
export async function importBackup(db: FluentDB, backup: Backup): Promise<ImportResult> {
  const result: ImportResult = { cardsAdded: 0, cardsUpdated: 0, reviewsAdded: 0 };
  await db.transaction(
    'rw',
    [
      db.cards,
      db.reviews,
      db.sessions,
      db.settings,
      db.discovered,
      db.exposures,
      db.exams,
      db.days,
    ],
    async () => {
      const fresh = (await db.reviews.count()) === 0 && (await db.cards.count()) === 0;

      const local = new Map((await db.cards.toArray()).map((c) => [c.key, c]));
      const cards: CardState[] = [];
      for (const c of backup.cards) {
        const mine = local.get(c.key);
        if (!mine) result.cardsAdded++;
        else if (lastReview(c) > lastReview(mine)) result.cardsUpdated++;
        else continue;
        cards.push(c);
      }
      await db.cards.bulkPut(cards);

      const seen = new Set((await db.reviews.toArray()).map((r) => `${r.key}|${r.ts}`));
      const reviews = backup.reviews.filter((r) => !seen.has(`${r.key}|${r.ts}`)).map(withoutId);
      result.reviewsAdded = reviews.length;
      await db.reviews.bulkAdd(reviews);

      // Compteurs par jour : le plus grand entre la base, la sauvegarde et le
      // journal fusionné (une révision n'est jamais comptée deux fois).
      const merged = new Map((await db.days.toArray()).map((d) => [d.day, d.n]));
      const keep = (day: string, n: number) => merged.set(day, Math.max(merged.get(day) ?? 0, n));
      for (const d of backup.days) keep(d.day, d.n);
      const fromLog = new Map<string, number>();
      await db.reviews.each((r) => {
        const day = localDay(new Date(r.ts));
        fromLog.set(day, (fromLog.get(day) ?? 0) + 1);
      });
      for (const [day, n] of fromLog) keep(day, n);
      await db.days.bulkPut([...merged].map(([day, n]) => ({ day, n })));

      const sessions = new Map((await db.sessions.toArray()).map((s) => [s.id, s]));
      await db.sessions.bulkPut(
        backup.sessions.filter((s) => {
          const mine = sessions.get(s.id);
          return !mine || (s.end ?? '') > (mine.end ?? '');
        }),
      );

      const disc = new Set((await db.discovered.toArray()).map((d) => d.id));
      await db.discovered.bulkPut(backup.discovered.filter((d) => !disc.has(d.id)));

      const exp = new Set((await db.exposures.toArray()).map((e) => `${e.key}|${e.ts}`));
      await db.exposures.bulkAdd(
        backup.exposures.filter((e) => !exp.has(`${e.key}|${e.ts}`)).map(withoutId),
      );

      const exams = new Set((await db.exams.toArray()).map((e) => `${e.level}|${e.ts}`));
      await db.exams.bulkAdd(
        backup.exams.filter((e) => !exams.has(`${e.level}|${e.ts}`)).map(withoutId),
      );

      const current = await loadSettings(db);
      await db.settings.put(
        fresh
          ? { ...current, ...backup.settings, id: 'me', placementDone: true }
          : { ...current, placementDone: true },
      );
    },
  );
  return result;
}

/** Rappel d'export : progression présente et aucun export depuis 7 jours. */
export function backupDue(settings: Settings, hasProgress: boolean, now = new Date()): boolean {
  if (!hasProgress) return false;
  if (!settings.lastBackupAt) return true;
  const days = (now.getTime() - new Date(settings.lastBackupAt).getTime()) / 86_400_000;
  return days >= BACKUP_REMINDER_DAYS;
}

/** Efface toute la progression (les réglages repartent des valeurs par défaut). */
export async function resetProgress(db: FluentDB): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.cards,
      db.reviews,
      db.sessions,
      db.settings,
      db.discovered,
      db.exposures,
      db.exams,
      db.days,
    ],
    async () => {
      await Promise.all([
        db.days.clear(),
        db.cards.clear(),
        db.reviews.clear(),
        db.sessions.clear(),
        db.settings.clear(),
        db.discovered.clear(),
        db.exposures.clear(),
        db.exams.clear(),
      ]);
    },
  );
}
