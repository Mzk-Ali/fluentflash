import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { CardState, ReviewLog } from '../srs/types';
import { FluentDB } from './db';
import {
  backupDue,
  backupFileName,
  BackupError,
  exportBackup,
  importBackup,
  parseBackup,
  resetProgress,
} from './backup';
import Dexie from 'dexie';
import {
  loadSettings,
  localDay,
  pruneHistory,
  recordAnswer,
  reviewsPerDay,
  saveSettings,
  undoAnswer,
} from './repo';

let n = 0;
const dbs: FluentDB[] = [];
const freshDb = () => {
  const d = new FluentDB(`backup-test-${++n}`);
  dbs.push(d);
  return d;
};
afterEach(async () => {
  await Promise.all(dbs.splice(0).map((d) => d.delete()));
});

const card = (key: string, lastReviewAt: string | null, stability = 1): CardState => ({
  key,
  entryId: key.split('|')[0]!,
  direction: 'fr-en',
  level: 'A1',
  module: 'word',
  fsrs: {
    cardId: key,
    stability,
    stabilityFast: 0,
    difficulty: 5,
    state: 2,
    scheduleStatus: '',
    dueAt: '2026-03-20T00:00:00.000Z',
    lastReviewAt,
    reps: 3,
    lapses: 0,
    scheduledDays: 3,
    learningStep: 0,
  },
  lastLatencies: [1000],
  lapses: 0,
  starred: false,
  suspended: false,
  firstSeen: '2026-03-01T00:00:00.000Z',
});

const review = (key: string, ts: string): ReviewLog => ({
  key,
  ts,
  grade: 'good',
  latencyMs: 1000,
  timerMs: 5000,
  sessionId: 's1',
});

describe('sauvegarde', () => {
  it('export puis import sur une app vierge : tout est restauré', async () => {
    const a = freshDb();
    await a.cards.bulkPut([card('w_a1_0001|fr-en', '2026-03-10T00:00:00Z')]);
    await a.reviews.bulkAdd([review('w_a1_0001|fr-en', '2026-03-10T00:00:00Z')]);
    await a.sessions.put({
      id: 's1',
      start: '2026-03-10T00:00:00Z',
      level: 'A1',
      module: 'word',
      direction: 'fr-en',
      cards: 1,
      correct: 1,
      newCards: 0,
      avgLatencyMs: 1000,
    });
    await a.discovered.put({ id: 's_a1_0001', ts: '2026-03-10T00:00:00Z' });
    await a.exams.add({
      level: 'A1',
      ts: '2026-03-10T00:00:00Z',
      total: 60,
      correct: 55,
      medianMs: 2000,
      passed: true,
      weakKeys: [],
    });
    await saveSettings(a, { dailyGoalCards: 70, level: 'A2' });

    const text = JSON.stringify(await exportBackup(a, new Date('2026-03-11T12:00:00Z')));
    const b = freshDb();
    const r = await importBackup(b, parseBackup(text));
    expect(r).toEqual({ cardsAdded: 1, cardsUpdated: 0, reviewsAdded: 1 });
    expect(await b.cards.count()).toBe(1);
    expect(await b.reviews.count()).toBe(1);
    expect(await b.sessions.count()).toBe(1);
    expect(await b.discovered.count()).toBe(1);
    expect(await b.exams.count()).toBe(1);
    const s = await loadSettings(b);
    expect(s.dailyGoalCards).toBe(70);
    expect(s.level).toBe('A2');
    expect(s.placementDone).toBe(true);
  });

  it('fusion : la révision la plus récente gagne, pas de doublon de journal', async () => {
    const local = freshDb();
    await local.cards.bulkPut([
      card('a|fr-en', '2026-03-10T00:00:00Z', 5), // plus récente en local
      card('b|fr-en', '2026-03-01T00:00:00Z', 1), // plus ancienne en local
    ]);
    await local.reviews.bulkAdd([review('a|fr-en', '2026-03-10T00:00:00Z')]);
    await saveSettings(local, { dailyGoalCards: 40 });

    const other = freshDb();
    await other.cards.bulkPut([
      card('a|fr-en', '2026-03-05T00:00:00Z', 2),
      card('b|fr-en', '2026-03-08T00:00:00Z', 9),
      card('c|fr-en', '2026-03-07T00:00:00Z', 3),
    ]);
    await other.reviews.bulkAdd([
      review('a|fr-en', '2026-03-10T00:00:00Z'), // déjà présente
      review('b|fr-en', '2026-03-08T00:00:00Z'),
    ]);
    await saveSettings(other, { dailyGoalCards: 200 });

    const r = await importBackup(local, await exportBackup(other));
    expect(r).toEqual({ cardsAdded: 1, cardsUpdated: 1, reviewsAdded: 1 });
    expect((await local.cards.get('a|fr-en'))!.fsrs.stability).toBe(5);
    expect((await local.cards.get('b|fr-en'))!.fsrs.stability).toBe(9);
    expect(await local.cards.count()).toBe(3);
    expect(await local.reviews.count()).toBe(2);
    // App déjà utilisée : on garde ses réglages.
    expect((await loadSettings(local)).dailyGoalCards).toBe(40);
  });

  it('refuse un fichier invalide', () => {
    expect(() => parseBackup('pas du json')).toThrow(BackupError);
    expect(() => parseBackup('{"foo":1}')).toThrow(/sauvegarde FluentFlash/);
    expect(() => parseBackup('{"version":99,"cards":[],"reviews":[]}')).toThrow(/plus récente/);
    expect(() => parseBackup('{"version":1,"cards":[{"x":1}],"reviews":[]}')).toThrow(/abîmée/);
    expect(parseBackup('{"version":1,"cards":[],"reviews":[]}').sessions).toEqual([]);
  });

  it('nom de fichier et rappel tous les 7 jours', async () => {
    expect(backupFileName(new Date(2026, 2, 11))).toBe('fluentflash-backup-2026-03-11.json');
    const s = await loadSettings(freshDb());
    const now = new Date('2026-03-11T12:00:00Z');
    expect(backupDue(s, false, now)).toBe(false);
    expect(backupDue(s, true, now)).toBe(true);
    expect(backupDue({ ...s, lastBackupAt: '2026-03-06T12:00:00Z' }, true, now)).toBe(false);
    expect(backupDue({ ...s, lastBackupAt: '2026-03-04T12:00:00Z' }, true, now)).toBe(true);
  });

  it('les compteurs par jour suivent la sauvegarde, sans double comptage', async () => {
    const a = freshDb();
    await a.reviews.bulkAdd([review('a|fr-en', '2026-03-10T10:00:00Z')]);
    // Jour ancien dont le détail a été élagué : seul le compteur reste.
    await a.days.bulkPut([
      { day: '2025-01-05', n: 120 },
      { day: localDay(new Date('2026-03-10T10:00:00Z')), n: 1 },
    ]);
    const b = freshDb();
    await importBackup(b, parseBackup(JSON.stringify(await exportBackup(a))));
    await importBackup(b, await exportBackup(a)); // deuxième import : rien ne double
    const perDay = await reviewsPerDay(b);
    expect(perDay.get('2025-01-05')).toBe(120);
    expect(perDay.get(localDay(new Date('2026-03-10T10:00:00Z')))).toBe(1);
    // Ancienne sauvegarde sans compteurs : recalculés depuis le journal.
    expect(parseBackup('{"version":1,"cards":[],"reviews":[]}').days).toEqual([]);
  });

  it('réinitialisation : tout est effacé', async () => {
    const d = freshDb();
    await d.cards.bulkPut([card('a|fr-en', null)]);
    await d.reviews.bulkAdd([review('a|fr-en', '2026-03-10T00:00:00Z')]);
    await saveSettings(d, { dailyGoalCards: 10 });
    await d.days.put({ day: '2026-03-10', n: 1 });
    await resetProgress(d);
    expect(await d.cards.count()).toBe(0);
    expect(await d.reviews.count()).toBe(0);
    expect(await d.days.count()).toBe(0);
    expect((await loadSettings(d)).dailyGoalCards).toBe(100);
  });
});

describe('stockage borné', () => {
  const session = {
    id: 's1',
    start: '2026-03-10T10:00:00Z',
    level: 'A1',
    module: 'word',
    direction: 'fr-en',
    cards: 1,
    correct: 1,
    newCards: 0,
    avgLatencyMs: 1000,
  };

  it('réponse et annulation tiennent le compteur du jour à jour', async () => {
    const d = freshDb();
    const log = () => review('a|fr-en', '2026-03-10T10:00:00Z');
    const c = card('a|fr-en', '2026-03-10T10:00:00Z');
    const id = await recordAnswer(d, { card: c, log: log(), session });
    await recordAnswer(d, { card: c, log: log(), session });
    const day = localDay(new Date(log().ts));
    expect((await reviewsPerDay(d)).get(day)).toBe(2);
    await undoAnswer(d, { key: 'a|fr-en', previous: null, logId: id, session });
    expect((await reviewsPerDay(d)).get(day)).toBe(1);
  });

  it("l'élagage garde un an de journal, 90 jours d'écoutes, et les compteurs", async () => {
    const d = freshDb();
    const now = new Date('2026-03-10T12:00:00Z');
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
    await d.reviews.bulkAdd([review('a|fr-en', ago(400)), review('a|fr-en', ago(10))]);
    await d.exposures.bulkAdd([
      { key: 'a', ts: ago(100) },
      { key: 'a', ts: ago(5) },
    ]);
    await d.sessions.bulkPut([
      { ...session, id: 'old', start: ago(400) },
      { ...session, id: 'new', start: ago(10) },
    ]);
    await d.days.put({ day: '2025-02-03', n: 50 });
    expect(await pruneHistory(d, now)).toEqual({ reviews: 1, exposures: 1, sessions: 1 });
    expect(await d.reviews.count()).toBe(1);
    expect(await d.exposures.count()).toBe(1);
    expect((await d.sessions.toArray()).map((s) => s.id)).toEqual(['new']);
    expect((await reviewsPerDay(d)).get('2025-02-03')).toBe(50);
  });

  it('mise à niveau v5 : compteurs calculés depuis le journal existant', async () => {
    const name = `upgrade-test-${++n}`;
    const old = new Dexie(name);
    old.version(4).stores({
      cards: 'key, level, module, fsrs.dueAt, [level+module]',
      reviews: '++id, key, ts, sessionId',
      sessions: 'id, start',
      settings: 'id',
      discovered: 'id',
      exposures: '++id, key, ts',
      exams: '++id, level, ts',
    });
    await old.table('reviews').bulkAdd([
      review('a|fr-en', '2026-03-10T10:00:00Z'),
      review('b|fr-en', '2026-03-10T11:00:00Z'),
    ]);
    old.close();
    const d = new FluentDB(name);
    dbs.push(d);
    expect((await reviewsPerDay(d)).get(localDay(new Date('2026-03-10T10:00:00Z')))).toBe(2);
  });
});
