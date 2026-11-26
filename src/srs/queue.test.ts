import { describe, expect, it } from 'vitest';
import { MAX_IN_FLIGHT, NEW_SPACING } from './config';
import {
  answer,
  createSession,
  inFlight,
  isFinished,
  nextCard,
  shuffleInChunks,
  type CurrentCard,
  type QueueItem,
  type SessionSettings,
  type SessionState,
} from './queue';
import { at, items, seededRng } from './test-utils';
import type { Grade } from './types';

const NOW = at('2026-01-01T09:00:00Z');

const settings = (o: Partial<SessionSettings> = {}): SessionSettings => ({
  targetCards: 50,
  targetMs: null,
  newPerSession: 10,
  dailyNewLimit: 25,
  ...o,
});

type Policy = (item: CurrentCard, seen: number) => Grade;

interface Run {
  shown: CurrentCard[];
  states: SessionState[];
  end: SessionState;
}

/** Déroule une séance complète avec une politique de réponse. */
function run(
  init: {
    due?: QueueItem[];
    newCandidates?: QueueItem[];
    newToday?: number;
    dueBacklog?: number;
    settings?: Partial<SessionSettings>;
  },
  policy: Policy,
  seed = 1,
  clock: (i: number) => Date = () => NOW,
): Run {
  const rng = seededRng(seed);
  let state = createSession({
    due: init.due ?? [],
    newCandidates: init.newCandidates ?? [],
    newToday: init.newToday ?? 0,
    dueBacklog: init.dueBacklog,
    settings: settings(init.settings),
    now: NOW,
    rng,
  });
  const shown: CurrentCard[] = [];
  const states: SessionState[] = [];
  const seenCount = new Map<string, number>();
  for (let i = 0; i < 2000; i++) {
    const r = nextCard(state, clock(i), rng);
    if (!r) break;
    shown.push(r.item);
    const n = seenCount.get(r.item.key) ?? 0;
    seenCount.set(r.item.key, n + 1);
    state = answer(r.state, policy(r.item, n), rng);
    states.push(state);
  }
  return { shown, states, end: state };
}

const positionsOf = (shown: CurrentCard[], key: string) =>
  shown.flatMap((s, i) => (s.key === key ? [i] : []));

describe('raté → réapparition rapide', () => {
  it('une carte ratée revient 3 à 5 cartes plus loin, puis 8 à 12 après sa 1re réussite, puis sort', () => {
    for (let seed = 1; seed <= 60; seed++) {
      // Une carte ratée toutes les 20 positions, à sa première apparition.
      const policy: Policy = (item, seen) =>
        item.shownAt % 20 === 0 && seen === 0 ? 'again' : 'good';
      const { shown } = run({ due: items('w', 120), settings: { targetCards: 100 } }, policy, seed);
      const failed = shown.filter((s, i) => i % 20 === 0 && i < 80 && s.source === 'due');
      expect(failed.length).toBeGreaterThan(0);
      for (const f of failed) {
        const pos = positionsOf(shown, f.key);
        expect(pos).toHaveLength(3); // échec, 1re réussite, 2e réussite → sortie
        const [p0, p1, p2] = pos as [number, number, number];
        expect(p1 - p0).toBeGreaterThanOrEqual(3);
        expect(p1 - p0).toBeLessThanOrEqual(5);
        expect(p2 - p1).toBeGreaterThanOrEqual(8);
        expect(p2 - p1).toBeLessThanOrEqual(12);
      }
    }
  });

  it('un nouvel échec remet le compteur à zéro', () => {
    let fails = 0;
    const policy: Policy = (item) => (item.entryId === 'w_0001' && fails++ < 2 ? 'again' : 'good');
    const { shown } = run({ due: items('w', 60), settings: { targetCards: 40 } }, policy);
    // échec, échec, réussite, réussite
    expect(positionsOf(shown, 'w_0001|fr-en')).toHaveLength(4);
  });
});

describe('Hard sur une carte nouvelle', () => {
  it('revient exactement 10 cartes plus loin, une seule fois', () => {
    const policy: Policy = (item, seen) => (item.isNew && seen === 0 ? 'hard' : 'good');
    const { shown } = run(
      { due: items('d', 140), newCandidates: items('n', 40), settings: { targetCards: 80 } },
      policy,
      7,
    );
    const firstNew = shown.filter((s) => s.source === 'new');
    expect(firstNew.length).toBeGreaterThan(3);
    for (const n of firstNew) {
      const pos = positionsOf(shown, n.key);
      expect(pos).toHaveLength(2);
      expect(pos[1]! - pos[0]!).toBe(10);
    }
  });

  it('Hard sur une carte déjà connue ne la réinsère pas', () => {
    const { shown } = run({ due: items('d', 30), settings: { targetCards: 20 } }, () => 'hard');
    expect(new Set(shown.map((s) => s.key)).size).toBe(shown.length);
  });
});

describe('plafond de cartes en cours', () => {
  it(`aucune nouvelle carte n'entre quand ${MAX_IN_FLIGHT} cartes sont en réapprentissage`, () => {
    // Tout est raté 3 fois : le réservoir se remplit vite.
    const policy: Policy = (_item, seen) => (seen < 3 ? 'again' : 'good');
    const { states, shown, end } = run(
      {
        due: items('d', 100),
        newCandidates: items('n', 300),
        settings: { targetCards: 150, newPerSession: 100, dailyNewLimit: 100 },
      },
      policy,
      3,
    );
    const newAt = shown.flatMap((s, i) => (s.source === 'new' ? [i] : []));
    expect(newAt.length).toBeGreaterThan(0);
    for (const i of newAt) {
      const before = i === 0 ? 0 : inFlight(states[i - 1]!);
      expect(before).toBeLessThan(MAX_IN_FLIGHT);
    }
    expect(isFinished(end, NOW)).toBe(true);
  });

  it(`réservoir plein (${MAX_IN_FLIGHT}) : les cartes dues passent, aucune nouvelle`, () => {
    let s = createSession({
      due: items('d', 40),
      newCandidates: items('n', 40),
      newToday: 0,
      settings: settings(),
      now: NOW,
    });
    const full = items('l', MAX_IN_FLIGHT).map((l) => ({
      ...l,
      isNew: false,
      reappearAt: 1000,
      streak: 0,
      needed: 2,
    }));
    s = { ...s, learning: full };
    const rng = seededRng(2);
    for (let i = 0; i < 30; i++) {
      const r = nextCard(s, NOW, rng)!;
      expect(r.item.source).toBe('due');
      s = answer(r.state, 'good', rng);
    }
  });

  it('avec seulement des nouvelles cartes, le réservoir ne dépasse jamais 12', () => {
    const policy: Policy = (_item, seen) => (seen < 3 ? 'again' : 'good');
    const { states } = run(
      {
        newCandidates: items('n', 300),
        settings: { targetCards: 200, newPerSession: 100, dailyNewLimit: 100 },
      },
      policy,
      9,
    );
    for (const s of states) expect(inFlight(s)).toBeLessThanOrEqual(MAX_IN_FLIGHT);
  });
});

describe('dosage des nouvelles', () => {
  it('au plus newPerSession nouvelles, espacées d’au moins 4 cartes quand des dues attendent', () => {
    const { shown } = run(
      { due: items('d', 140), newCandidates: items('n', 200), settings: { targetCards: 130 } },
      () => 'good',
      11,
    );
    const news = shown.flatMap((s, i) => (s.source === 'new' ? [i] : []));
    expect(news.length).toBe(10);
    for (let i = 1; i < news.length; i++)
      expect(news[i]! - news[i - 1]!).toBeGreaterThanOrEqual(NEW_SPACING);
  });

  it('respecte la limite quotidienne (tous modules confondus)', () => {
    const { shown } = run(
      {
        due: items('d', 140),
        newCandidates: items('n', 200),
        newToday: 22,
        settings: { targetCards: 130 },
      },
      () => 'good',
    );
    expect(shown.filter((s) => s.source === 'new')).toHaveLength(3);
  });

  it('tire les nouvelles parmi les 30 plus fréquentes', () => {
    const { shown } = run(
      {
        due: items('d', 140),
        newCandidates: items('n', 200),
        settings: { targetCards: 135, newPerSession: 25 },
      },
      () => 'good',
      5,
    );
    const ranks = shown.filter((s) => s.source === 'new').map((s) => Number(s.entryId.slice(2)));
    expect(Math.max(...ranks)).toBeLessThanOrEqual(30 + 25);
    expect(ranks.slice(0, 1).every((r) => r <= 30)).toBe(true);
  });

  it('sans carte due, enchaîne les nouvelles jusqu’au plafond de séance', () => {
    const { shown, end } = run({ newCandidates: items('n', 100) }, () => 'good');
    expect(shown).toHaveLength(10);
    expect(shown.every((s) => s.source === 'new')).toBe(true);
    expect(nextCard(end, NOW)).toBeNull();
  });
});

describe('frein automatique', () => {
  it('aucune nouvelle carte avec 150 cartes dues ou plus', () => {
    const { shown } = run(
      {
        due: items('d', 100),
        dueBacklog: 400,
        newCandidates: items('n', 50),
        settings: { targetCards: 80 },
      },
      () => 'good',
    );
    expect(shown.some((s) => s.source === 'new')).toBe(false);
  });

  it('les nouvelles reprennent quand le retard passe sous 150', () => {
    const { shown } = run(
      { due: items('d', 160), newCandidates: items('n', 50), settings: { targetCards: 60 } },
      () => 'good',
    );
    const firstNew = shown.findIndex((s) => s.source === 'new');
    expect(firstNew).toBeGreaterThanOrEqual(11); // 160 - 11 = 149
  });
});

describe('ordre des cartes', () => {
  it('jamais deux fois la même carte d’affilée, ni ses deux sens côte à côte', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const due = [...items('w', 40, 'fr-en'), ...items('w', 40, 'en-fr')];
      const rng = seededRng(seed * 31);
      const { shown, states } = run(
        {
          due,
          newCandidates: [...items('n', 30, 'fr-en'), ...items('n', 30, 'en-fr')],
          settings: { targetCards: 90 },
        },
        () => (rng() < 0.3 ? 'again' : 'good'),
        seed,
      );
      let checked = 0;
      for (let i = 1; i < shown.length; i++) {
        const prev = shown[i - 1]!;
        const before = states[i - 1]!;
        // Répétition inévitable seulement s'il ne restait que des cartes de la même entrée.
        // Une fois la taille atteinte, seules les cartes en réapprentissage restent proposables.
        const candidates =
          before.position < 90 ? [...before.learning, ...before.due] : before.learning;
        const alternative = candidates.some((c) => c.entryId !== prev.entryId);
        if (!alternative) continue;
        checked++;
        expect(shown[i]!.entryId).not.toBe(prev.entryId);
      }
      expect(checked).toBeGreaterThan(80);
    }
  });

  it('deux cartes du même groupe (mini-phrases d’un builder) ne se suivent pas', () => {
    // 6 builders × 5 mini-phrases, toutes dues.
    const due = Array.from({ length: 30 }, (_, i) => {
      const b = `s_${Math.floor(i / 5)}`;
      return { key: `${b}#${i % 5}|fr-en`, entryId: `${b}#${i % 5}`, group: b };
    });
    for (let seed = 1; seed <= 20; seed++) {
      const rng = seededRng(seed);
      const { shown, states } = run({ due, settings: { targetCards: 30 } }, () =>
        rng() < 0.3 ? 'again' : 'good',
      );
      for (let i = 1; i < shown.length; i++) {
        const before = states[i - 1]!;
        const prevGroup = shown[i - 1]!.group;
        const pool = before.position < 30 ? [...before.learning, ...before.due] : before.learning;
        if (!pool.some((c) => c.group !== prevGroup)) continue;
        expect(shown[i]!.group).not.toBe(prevGroup);
      }
    }
  });

  it('shuffleInChunks mélange sans sortir les cartes de leur paquet', () => {
    const list = Array.from({ length: 25 }, (_, i) => i);
    const out = shuffleInChunks(list, 10, seededRng(4));
    expect(out.slice(0, 10).sort((a, b) => a - b)).toEqual(list.slice(0, 10));
    expect(out.slice(10, 20).sort((a, b) => a - b)).toEqual(list.slice(10, 20));
    expect(out.slice(20).sort((a, b) => a - b)).toEqual(list.slice(20));
    expect(out).not.toEqual(list);
  });

  it('une carte due n’est pas aussi proposée comme nouvelle', () => {
    const due = items('w', 3);
    const s = createSession({
      due,
      newCandidates: items('w', 5),
      newToday: 0,
      settings: settings(),
      now: NOW,
    });
    expect(s.newPool.map((n) => n.entryId)).toEqual(['w_0004', 'w_0005']);
  });
});

describe('fin de séance', () => {
  it('continue après la taille visée tant que le réapprentissage n’est pas vide', () => {
    const policy: Policy = (item, seen) => (item.shownAt === 19 && seen === 0 ? 'again' : 'good');
    const { shown, end } = run({ due: items('d', 100), settings: { targetCards: 20 } }, policy);
    expect(shown.length).toBe(22); // 20 + 2 réussites de la carte ratée
    expect(shown.slice(20).every((s) => s.source === 'learning')).toBe(true);
    expect(isFinished(end, NOW)).toBe(true);
  });

  it('séance en durée : plus de nouvelle carte due après le temps imparti', () => {
    const clock = (i: number) => new Date(NOW.getTime() + i * 10_000); // 10 s par carte
    const { shown } = run(
      { due: items('d', 100), settings: { targetCards: 999, targetMs: 5 * 60_000 } },
      () => 'good',
      1,
      clock,
    );
    expect(shown).toHaveLength(30);
  });

  it('se termine quand il n’y a plus rien à montrer', () => {
    const { shown, end } = run({ due: items('d', 5) }, () => 'good');
    expect(shown).toHaveLength(5);
    expect(nextCard(end, NOW)).toBeNull();
  });

  it('compte les réponses et les réussites', () => {
    const { end } = run({ due: items('d', 10) }, (item) =>
      item.entryId === 'd_0001' && item.source === 'due' ? 'again' : 'good',
    );
    expect(end.answered).toBe(12);
    expect(end.correct).toBe(11);
  });
});

describe('garde-fous', () => {
  it('refuse de tirer une carte avant d’avoir noté la précédente, et l’inverse', () => {
    const s = createSession({
      due: items('d', 3),
      newCandidates: [],
      newToday: 0,
      settings: settings(),
      now: NOW,
    });
    const r = nextCard(s, NOW)!;
    expect(() => nextCard(r.state, NOW)).toThrow();
    expect(() => answer(s, 'good')).toThrow();
  });

  it('les fonctions ne modifient pas l’état reçu (Annuler = garder l’état précédent)', () => {
    const s = createSession({
      due: items('d', 5),
      newCandidates: items('n', 5),
      newToday: 0,
      settings: settings(),
      now: NOW,
    });
    const before = JSON.stringify(s);
    const r = nextCard(s, NOW, seededRng(1))!;
    answer(r.state, 'again', seededRng(1));
    expect(JSON.stringify(s)).toBe(before);
  });

  it('une carte isolée qui reste seule est répétée plutôt que perdue', () => {
    let fails = 0;
    const { shown, end } = run({ due: items('d', 1) }, () => (fails++ < 1 ? 'again' : 'good'));
    expect(shown.map((s) => s.key)).toEqual(['d_0001|fr-en', 'd_0001|fr-en', 'd_0001|fr-en']);
    expect(isFinished(end, NOW)).toBe(false); // taille de 50 non atteinte : plus rien à montrer
    expect(nextCard(end, NOW)).toBeNull();
  });
});
