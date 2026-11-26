import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import a1 from '../data/words/A1.json';
import type { Word } from '../content/schemas';
import { DEFAULT_SETTINGS, FluentDB, type Settings } from '../db/db';
import { localDay, reviewsPerDay, streak } from '../db/repo';
import { createFsrs, type Fsrs } from '../srs/fsrs';
import { seededRng } from '../srs/test-utils';
import { WordSessionEngine } from './engine';
import { prepareWordSession } from './prepare';

const words = a1 as Word[];
let fsrs: Fsrs;
let db: FluentDB;
let t: number;
const clock = () => new Date(t);

beforeAll(async () => {
  fsrs = await createFsrs();
});

beforeEach(() => {
  db = new FluentDB(`test-${Math.random()}`);
  t = new Date('2026-03-02T09:00:00').getTime();
});

const settings = (o: Partial<Settings> = {}): Settings => ({
  ...DEFAULT_SETTINGS,
  sessionSize: { kind: 'cards', value: 20 },
  ...o,
});

async function start(o: Partial<Settings> = {}, onlyKeys?: string[]) {
  return WordSessionEngine.start(
    {
      db,
      fsrs,
      words,
      settings: settings(o),
      level: 'A1',
      now: clock,
      rng: seededRng(1),
      newId: () => `s${t}`,
    },
    { onlyKeys },
  );
}

/** Répond à toute la séance ; `miss` décide des cartes ratées. */
async function playAll(
  e: WordSessionEngine,
  miss: (key: string, n: number) => boolean = () => false,
) {
  let n = 0;
  while (!e.finished && n < 200) {
    const v = e.view!;
    t += 4000;
    await e.grade(miss(v.key, n) ? 'missed' : 'found', 1500);
    n++;
  }
  return n;
}

describe('WordSessionEngine', () => {
  it('première séance : des nouvelles cartes FR→EN, du plus fréquent au moins fréquent', async () => {
    const e = await start();
    const v = e.view!;
    expect(v.direction).toBe('fr-en');
    expect(v.isNew).toBe(true);
    expect(v.word.freqRank).toBeLessThanOrEqual(30);
    expect(v.timerMs).toBe(5000);
  });

  it('enregistre cartes, journal et bilan de séance, qui survivent à une réouverture', async () => {
    const e = await start();
    const answered = await playAll(e, (_k, n) => n === 0);
    const summary = await e.finish();
    expect(summary.answered).toBe(answered);
    expect(summary.newCards).toBe(10);
    expect(summary.missed).toHaveLength(1);

    const reopened = new FluentDB(db.name);
    expect(await reopened.cards.count()).toBe(10);
    expect(await reopened.reviews.count()).toBe(answered);
    const session = (await reopened.sessions.toArray())[0]!;
    expect(session.cards).toBe(answered);
    expect(session.correct).toBe(answered - 1);
  });

  it('Annuler restaure la carte précédente et supprime la ligne de journal', async () => {
    const e = await start();
    const first = e.view!.key;
    await e.grade('found', 1200);
    expect(await db.reviews.count()).toBe(1);
    expect(e.canUndo).toBe(true);
    await e.undo();
    expect(e.view!.key).toBe(first);
    expect(e.restoredLatency).toBe(1200);
    expect(await db.reviews.count()).toBe(0);
    expect(await db.cards.count()).toBe(0);
    await e.grade('missed', null);
    expect((await db.cards.get(first))!.lapses).toBe(1);
  });

  it('à leur date de révision, les cartes vues reviennent comme cartes dues', async () => {
    await playAll(await start());
    // Réponses rapides (Easy) : FSRS les repousse de plusieurs semaines.
    t += 90 * 86_400_000;
    const e = await start();
    let reviewed = 0;
    while (!e.finished) {
      if (!e.view!.isNew) reviewed++;
      await e.grade('found', 1000);
    }
    expect(reviewed).toBeGreaterThanOrEqual(10);
  });

  it('rejouer les ratées : seulement ces cartes', async () => {
    const e = await start();
    await playAll(e, (_k, n) => n < 2);
    const { missedKeys } = await e.finish();
    const replay = await start({}, missedKeys);
    const seen = new Set<string>();
    while (!replay.finished) {
      seen.add(replay.view!.key);
      await replay.grade('found', 1000);
    }
    expect([...seen].sort()).toEqual([...missedKeys].sort());
  });

  it('mode mixte : EN→FR seulement après FR→EN', async () => {
    let shown: { key: string; dir: string }[] = [];
    for (let day = 0; day < 3; day++) {
      const e = await start({ direction: 'mixed', sessionSize: { kind: 'cards', value: 30 } });
      while (!e.finished) {
        shown.push({ key: e.view!.word.id, dir: e.view!.direction });
        t += 3000;
        await e.grade('found', 1000);
      }
      t += 86_400_000;
    }
    shown = shown.filter(
      (s, i) => shown.findIndex((x) => x.key === s.key && x.dir === s.dir) === i,
    );
    for (const s of shown.filter((x) => x.dir === 'en-fr')) {
      const fr = shown.findIndex((x) => x.key === s.key && x.dir === 'fr-en');
      expect(fr).toBeGreaterThanOrEqual(0);
      expect(fr).toBeLessThan(shown.indexOf(s));
    }
  });

  it('mode Fluidité : le chrono raccourcit pour une carte réussie vite', async () => {
    const e = await start({ fluencyMode: true, timerMs: 8000 });
    const key = e.view!.key;
    await e.grade('found', 1000);
    t += 7 * 86_400_000;
    const again = await start({ fluencyMode: true, timerMs: 8000 }, [key]);
    expect(again.view!.timerMs).toBe(6800);
  });
});

describe('prepareWordSession', () => {
  it('filtre par thème', () => {
    const p = prepareWordSession({
      words,
      cards: [],
      direction: 'fr-en',
      themeFilter: ['animaux'],
      now: new Date(),
    });
    const ids = new Set(p.newCandidates.map((c) => c.entryId));
    for (const w of words.filter((w) => ids.has(w.id))) expect(w.themes).toContain('animaux');
    expect(ids.size).toBeGreaterThan(10);
  });
});

describe('série et compteurs', () => {
  it('compte les jours consécutifs où l’objectif est atteint', async () => {
    const today = new Date('2026-03-10T12:00:00');
    const day = (offset: number) => localDay(new Date(today.getTime() - offset * 86_400_000));
    const perDay = new Map([
      [day(1), 100],
      [day(2), 120],
      [day(3), 40],
      [day(4), 100],
    ]);
    expect(streak(perDay, 100, today)).toBe(2); // aujourd'hui pas encore atteint
    perDay.set(day(0), 100);
    expect(streak(perDay, 100, today)).toBe(3);
  });

  it('reviewsPerDay regroupe par jour local', async () => {
    const e = await start();
    await e.grade('found', 1000);
    await e.grade('found', 1000);
    expect((await reviewsPerDay(db)).get(localDay(clock()))).toBe(2);
  });
});
