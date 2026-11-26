import { useEffect, useState } from 'react';
import { levelsFor, loadWords, loadWordsFor, WORD_LEVELS } from '../content/load';
import type { Level } from '../content/schemas';
import { db, type Settings } from '../db/db';
import { allCards, localDay, reviewsPerDay, streak } from '../db/repo';
import { prepareWordSession } from '../session/prepare';
import { isMastered } from '../srs/mastery';

export interface LevelStats {
  total: number;
  seen: number;
  mastered: number;
}

export interface Overview {
  levels: Partial<Record<Level, LevelStats>>;
  today: number;
  streak: number;
  /** Module Mots pour le(s) niveau(x) et le sens choisis. */
  words: { due: number; fresh: number; mastered: number };
}

/**
 * Chiffres de l'accueil et du choix de module. `version` force le recalcul
 * (par exemple après une séance).
 */
export function useOverview(settings: Settings | null, version: number): Overview | null {
  const [overview, setOverview] = useState<Overview | null>(null);

  useEffect(() => {
    if (!settings) return;
    let cancelled = false;
    (async () => {
      const now = new Date();
      const [cards, perDay] = await Promise.all([allCards(db), reviewsPerDay(db)]);
      const wordCards = cards.filter((c) => c.module === 'word' && c.direction === 'fr-en');

      // Maîtrise du niveau = mots maîtrisés dans le sens FR→EN ÷ mots du niveau.
      const levels: Overview['levels'] = {};
      for (const level of WORD_LEVELS) {
        const words = await loadWords(level);
        const ids = new Set(words.map((w) => w.id));
        const mine = wordCards.filter((c) => ids.has(c.entryId));
        levels[level] = {
          total: words.length,
          seen: mine.length,
          mastered: mine.filter(isMastered).length,
        };
      }

      const words = await loadWordsFor(levelsFor(settings.level, settings.includeLowerLevels));
      const prepared = prepareWordSession({
        words,
        cards,
        direction: settings.direction,
        themeFilter: [],
        now,
      });
      const ids = new Set(words.map((w) => w.id));
      const result: Overview = {
        levels,
        today: perDay.get(localDay(now)) ?? 0,
        streak: streak(perDay, settings.dailyGoalCards, now),
        words: {
          due: prepared.due.length,
          fresh: prepared.newCandidates.length,
          mastered: cards.filter((c) => c.module === 'word' && ids.has(c.entryId) && isMastered(c))
            .length,
        },
      };
      if (!cancelled) setOverview(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [settings, version]);

  return overview;
}
