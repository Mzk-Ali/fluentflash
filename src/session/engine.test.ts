import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import a1Builders from '../data/builders/A1.json';
import a1Expressions from '../data/expressions/A1.json';
import a1Grammar from '../data/grammar/A1.json';
import a1Pairs from '../data/pairs/A1.json';
import a1Words from '../data/words/A1.json';
import type { Builder, Expression, Grammar, Pair, Word } from '../content/schemas';
import { DEFAULT_SETTINGS, FluentDB, type Settings } from '../db/db';
import { localDay, reviewsPerDay, streak } from '../db/repo';
import { createFsrs, type Fsrs } from '../srs/fsrs';
import { seededRng } from '../srs/test-utils';
import { buildDefs, defText, interleave, type SessionModule } from './catalog';
import { SessionEngine } from './engine';
import { prepareSession } from './prepare';

const content = {
  words: a1Words as Word[],
  expressions: a1Expressions as Expression[],
  builders: a1Builders as Builder[],
  pairs: a1Pairs as Pair[],
  grammar: a1Grammar as Grammar[],
};

/** Identifiant d'une fiche découverte. */
const discId = (d: { kind: 'builder'; builder: Builder } | { kind: 'grammar'; rule: Grammar }) =>
  d.kind === 'builder' ? d.builder.id : d.rule.id;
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

async function start(
  o: Partial<Settings> = {},
  onlyKeys?: string[],
  module: SessionModule = 'word',
) {
  const s = settings(o);
  const defs = buildDefs(module, content, s);
  return SessionEngine.start(
    {
      db,
      fsrs,
      defs,
      module,
      settings: s,
      level: 'A1',
      now: clock,
      rng: seededRng(1),
      newId: () => `s${t}`,
    },
    { onlyKeys },
  );
}

/** Répond à toute la séance (en validant les fiches découverte). */
async function playAll(e: SessionEngine, miss: (key: string, n: number) => boolean = () => false) {
  let n = 0;
  while (!e.finished && n < 300) {
    if (e.discovery) await e.acknowledgeDiscovery();
    const v = e.view!;
    t += 4000;
    await e.grade(miss(v.key, n) ? 'missed' : 'found', 1500);
    n++;
  }
  return n;
}

describe('SessionEngine — écritures en arrière-plan (transition < 100 ms)', () => {
  it('passe à la carte suivante sans attendre la base ; annuler et terminer attendent', async () => {
    const e = await start();
    const first = e.view!.key;
    // Plusieurs réponses à la suite, sans attendre les écritures.
    const w1 = e.grade('found', 1200);
    expect(e.view!.key).not.toBe(first);
    expect(e.progress.done).toBe(1);
    const second = e.view!.key;
    const w2 = e.grade('missed', 900);
    expect(e.progress.done).toBe(2);
    // Annuler pendant que les écritures sont en cours : la 2e carte revient.
    await e.undo();
    expect(e.view!.key).toBe(second);
    await Promise.all([w1, w2]);
    expect(await db.reviews.count()).toBe(1);
    const s = await e.finish();
    expect(s.answered).toBe(1);
    expect(s.missed).toHaveLength(0);
    expect((await db.sessions.toArray())[0]!.cards).toBe(1);
  });
});

describe('SessionEngine — module Mots', () => {
  it('première séance : des nouvelles cartes FR→EN, du plus fréquent au moins fréquent', async () => {
    const e = await start();
    const v = e.view!;
    expect(v.def.kind).toBe('word');
    expect(v.def.direction).toBe('fr-en');
    expect(v.isNew).toBe(true);
    expect(v.def.kind === 'word' && v.def.word.freqRank).toBeLessThanOrEqual(30);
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
    expect(session.module).toBe('word');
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
        shown.push({ key: e.view!.def.entryId, dir: e.view!.def.direction });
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

describe('SessionEngine — Expressions et Sentence builders', () => {
  it('expressions : chrono de base + 3 s', async () => {
    const e = await start({}, undefined, 'expression');
    expect(e.view!.def.kind).toBe('expression');
    expect(e.view!.timerMs).toBe(8000);
  });

  it('builders : fiche découverte à la 1re rencontre, une seule fois par builder', async () => {
    const e = await start({ sessionSize: { kind: 'cards', value: 15 } }, undefined, 'builder');
    expect(e.view!.def.kind).toBe('drill');
    const first = e.discovery!;
    expect(first).not.toBeNull();
    await e.acknowledgeDiscovery();
    expect(e.discovery).toBeNull();
    expect(await db.discovered.get(discId(first))).toBeDefined();

    // Toute la séance : chaque builder n'a sa fiche qu'une fois.
    const fiches: string[] = [discId(first)];
    while (!e.finished) {
      if (e.discovery) {
        fiches.push(discId(e.discovery));
        await e.acknowledgeDiscovery();
      }
      await e.grade('found', 2000);
    }
    expect(new Set(fiches).size).toBe(fiches.length);

    // Séance suivante : plus de fiche pour ces builders.
    t += 90 * 86_400_000;
    const next = await start({}, undefined, 'builder');
    while (!next.finished) {
      if (next.discovery) expect(fiches).not.toContain(discId(next.discovery));
      if (next.discovery) await next.acknowledgeDiscovery();
      await next.grade('found', 2000);
    }
  });

  it('builders : les mini-phrases alternent entre structures', async () => {
    const e = await start(
      { sessionSize: { kind: 'cards', value: 30 }, newPerSession: 20 },
      undefined,
      'builder',
    );
    const groups: string[] = [];
    while (!e.finished) {
      if (e.discovery) await e.acknowledgeDiscovery();
      groups.push(e.view!.def.group);
      await e.grade('found', 2000);
    }
    expect(groups.length).toBeGreaterThan(10);
    for (let i = 1; i < groups.length; i++) expect(groups[i]).not.toBe(groups[i - 1]);
  });

  it('Séance du jour (mix) : mots, expressions et mini-phrases', async () => {
    const e = await start(
      { sessionSize: { kind: 'cards', value: 40 }, newPerSession: 20, dailyNewLimit: 40 },
      undefined,
      'mix',
    );
    const kinds = new Set<string>();
    await (async () => {
      while (!e.finished) {
        if (e.discovery) await e.acknowledgeDiscovery();
        kinds.add(e.view!.def.kind);
        await e.grade('found', 2000);
      }
    })();
    // + quelques paires minimales ; l'écoute n'entre qu'après les mots vus à l'écrit.
    expect([...kinds]).toEqual(expect.arrayContaining(['drill', 'expression', 'word']));
    expect(
      [...kinds].every((k) =>
        ['drill', 'expression', 'image', 'word', 'pair', 'listen', 'grammar'].includes(k),
      ),
    ).toBe(true);
    const summary = await e.finish();
    expect(summary.answered).toBeGreaterThan(0);
    expect((await db.sessions.toArray())[0]!.module).toBe('mix');
  });
});

describe('SessionEngine — Images', () => {
  it('ne propose que les mots qui ont une image, dans le sens image → anglais', async () => {
    const defs = buildDefs('image', content, { direction: 'mixed', themeFilter: [] });
    const withImage = content.words.filter((w) => w.image);
    expect(withImage.length).toBeGreaterThan(150);
    expect(defs).toHaveLength(withImage.length);
    expect(defs.every((d) => d.direction === 'img-en' && d.key.endsWith('|img-en'))).toBe(true);

    const e = await start({}, undefined, 'image');
    const v = e.view!;
    expect(v.def.kind).toBe('image');
    expect(v.timerMs).toBe(5000);
    await e.grade('found', 1000);
    const card = (await db.cards.toArray())[0]!;
    expect(card.module).toBe('image');
    expect(card.direction).toBe('img-en');
  });

  it('la Séance du jour inclut des images', () => {
    const defs = buildDefs('mix', content, { direction: 'fr-en', themeFilter: [] });
    const first100 = defs.slice(0, 100).map((d) => d.kind);
    expect(first100).toContain('image');
    expect(first100.filter((k) => k === 'word').length).toBeGreaterThan(
      first100.filter((k) => k === 'image').length,
    );
  });
});

describe('SessionEngine — Écoute', () => {
  it('un mot n’entre en Écoute qu’après avoir été vu à l’écrit', async () => {
    const first = await start({ listeningSource: 'word' }, undefined, 'listening');
    expect(first.finished).toBe(true); // rien vu à l'écrit : rien à écouter

    const words = await start({ sessionSize: { kind: 'cards', value: 5 }, newPerSession: 5 });
    const seenIds: string[] = [];
    while (!words.finished) {
      seenIds.push(words.view!.def.entryId);
      await words.grade('found', 1000);
    }
    const e = await start({ listeningSource: 'word' }, undefined, 'listening');
    const v = e.view!;
    expect(v.def.kind).toBe('listen');
    expect(seenIds).toContain(v.def.entryId);
    expect(v.def.direction).toBe('audio-fr');
    expect(v.timerMs).toBe(8000);
  });

  it('« Écoute seule » et dictée : pas de prérequis, chrono de dictée', async () => {
    const e = await start(
      { listeningSource: 'example', listeningOnly: true, dictation: true },
      undefined,
      'listening',
    );
    const v = e.view!;
    expect(v.def.kind === 'listen' && v.def.source).toBe('example');
    expect(v.def.direction).toBe('audio-write');
    expect(v.timerMs).toBe(25_000);
    expect(v.def.kind === 'listen' && v.def.clip.src).toMatch(/^audio\/en_US\/w_a1_\d{4}_ex\.mp3$/);
  });
});

describe('SessionEngine — Grammaire', () => {
  it('fiche découverte, puis 2 nouvelles règles par jour au maximum, dans l’ordre', async () => {
    const play = async () => {
      const e = await start(
        { sessionSize: { kind: 'cards', value: 40 }, newPerSession: 20 },
        undefined,
        'grammar',
      );
      const rules = new Set<string>();
      while (!e.finished) {
        if (e.discovery) {
          expect(e.discovery.kind).toBe('grammar');
          await e.acknowledgeDiscovery();
        }
        const d = e.view!.def;
        if (d.kind === 'grammar') rules.add(d.rule.id);
        await e.grade('found', 1500);
      }
      return rules;
    };
    const day1 = await play();
    expect([...day1].sort()).toEqual(
      content.grammar
        .slice(0, 2)
        .map((g) => g.id)
        .sort(),
    );
    // Même jour : aucune nouvelle règle.
    const again = await play();
    expect([...again].every((id) => day1.has(id))).toBe(true);
    // Lendemain : les deux règles suivantes du programme.
    t += 86_400_000;
    const day2 = await play();
    const fresh = [...day2].filter((id) => !day1.has(id)).sort();
    expect(fresh).toEqual(
      content.grammar
        .slice(2, 4)
        .map((g) => g.id)
        .sort(),
    );
  });

  it('exercices : chrono +3 s pour traduire et corriger, base pour choisir', () => {
    const defs = buildDefs('grammar', content, { direction: 'fr-en', themeFilter: [] });
    const total = content.grammar.reduce((n, g) => n + g.drills.length, 0);
    expect(defs).toHaveLength(total);
    for (const d of defs)
      if (d.kind === 'grammar') expect(d.timerBonusMs).toBe(d.drill.kind === 'choose' ? 0 : 3000);
  });
});

describe('Prononciation — catalogue', () => {
  it('paires, syllabe accentuée et formes orales', () => {
    const opts = { direction: 'fr-en' as const, themeFilter: [] };
    const pairs = buildDefs('pronunciation', content, { ...opts, pronunciationExercise: 'pairs' });
    expect(pairs).toHaveLength(content.pairs.length);
    const stress = buildDefs('pronunciation', content, {
      ...opts,
      pronunciationExercise: 'stress',
    });
    expect(stress.length).toBeGreaterThan(100);
    for (const d of stress)
      expect(d.kind === 'stress' && d.word.syllables.length).toBeGreaterThan(1);
    const spoken = buildDefs('pronunciation', content, {
      ...opts,
      pronunciationExercise: 'spoken',
    });
    expect(spoken.length).toBeGreaterThan(5);
    const gonna = spoken.find((d) => d.kind === 'spoken' && d.spoken.includes('gonna'));
    expect(gonna && defText(gonna).fr).toMatch(/going to/);
  });
});

describe('catalogue et préparation', () => {
  it('filtre les mots et expressions par thème, pas les builders', () => {
    const defs = buildDefs('mix', content, { direction: 'fr-en', themeFilter: ['nourriture'] });
    for (const d of defs) {
      if (d.kind === 'word') expect(d.word.themes).toContain('nourriture');
      if (d.kind === 'expression') expect(d.expression.themes).toContain('nourriture');
    }
    expect(defs.some((d) => d.kind === 'drill')).toBe(true);
  });

  it('mini-phrases : une carte par phrase, groupées par builder', () => {
    const defs = buildDefs('builder', content, { direction: 'mixed', themeFilter: [] });
    const total = content.builders.reduce((n, b) => n + b.drills.length, 0);
    expect(defs).toHaveLength(total);
    expect(defs.every((d) => d.direction === 'fr-en')).toBe(true);
    const b = content.builders[0]!;
    const mine = defs.filter((x) => x.group === b.id);
    // Les 2 exemples de la fiche découverte (#0, #1) passent en dernier.
    expect(mine.map((x) => x.key)).toEqual(
      [...b.drills.keys()]
        .slice(2)
        .concat([0, 1])
        .map((i) => `${b.id}#${i}|fr-en`),
    );
    const d = mine[0]!;
    expect(defText(d).en).toBe(b.drills[2]!.en[0]);
  });

  it('interleave respecte les poids', () => {
    const out = interleave([
      { items: ['w1', 'w2', 'w3', 'w4'], weight: 2 },
      { items: ['x1', 'x2'], weight: 1 },
    ]);
    expect(out).toEqual(['w1', 'w2', 'x1', 'w3', 'w4', 'x2']);
  });

  it('prepareSession ignore les cartes d’autres modules et les clés inconnues', () => {
    const defs = buildDefs('expression', content, { direction: 'fr-en', themeFilter: [] });
    const p = prepareSession({
      defs,
      cards: [],
      now: new Date(),
      onlyKeys: ['inconnue|fr-en', defs[0]!.key],
    });
    expect(p.due.map((d) => d.key)).toEqual([defs[0]!.key]);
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
