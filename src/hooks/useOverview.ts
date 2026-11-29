import { useEffect, useState } from 'react';
import { levelsFor, loadWords, WORD_LEVELS } from '../content/load';
import type { Level } from '../content/schemas';
import { db, type Settings } from '../db/db';
import { allCards, localDay, reviewsPerDay, streak } from '../db/repo';
import { loadDefs, type SessionModule } from '../session/catalog';
import { prepareSession } from '../session/prepare';
import { isMastered } from '../srs/mastery';
import { backupDue } from '../db/backup';
import { startOfWeek, weeklyReport, type WeeklyReport } from '../stats/stats';

export interface LevelStats {
  total: number;
  seen: number;
  mastered: number;
}

export interface ModuleStats {
  due: number;
  fresh: number;
  mastered: number;
}

export interface Overview {
  levels: Partial<Record<Level, LevelStats>>;
  today: number;
  streak: number;
  /** Par module, pour le(s) niveau(x) et le sens choisis. */
  modules: Record<SessionModule, ModuleStats>;
  /** Niveaux dont l'examen de passage est réussi. */
  passed: Level[];
  /** Bilan de la semaine écoulée, tant qu'il n'a pas été fermé. */
  weekly: WeeklyReport | null;
  /** Rappel d'export (aucun export depuis 7 jours). */
  backupDue: boolean;
}

const MODULES: SessionModule[] = [
  'word',
  'image',
  'expression',
  'builder',
  'listening',
  'grammar',
  'pronunciation',
  'mix',
];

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
      const [cards, perDay, exams, reviews] = await Promise.all([
        allCards(db),
        reviewsPerDay(db),
        db.exams.toArray(),
        // Bilan hebdo : les deux dernières semaines suffisent.
        db.reviews
          .where('ts')
          .aboveOrEqual(new Date(startOfWeek(now).getTime() - 14 * 86_400_000).toISOString())
          .toArray(),
      ]);
      const report = weeklyReport(cards, reviews, now);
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

      const opts = {
        levels: levelsFor(settings.level, settings.includeLowerLevels),
        direction: settings.direction,
        themeFilter: [],
      };
      const modules = {} as Record<SessionModule, ModuleStats>;
      for (const m of MODULES) {
        const defs = await loadDefs(m, opts);
        const keys = new Set(defs.map((d) => d.key));
        const p = prepareSession({ defs, cards, now });
        modules[m] = {
          due: p.due.length,
          fresh: p.newCandidates.length,
          mastered: cards.filter((c) => keys.has(c.key) && isMastered(c)).length,
        };
      }

      const result: Overview = {
        levels,
        today: perDay.get(localDay(now)) ?? 0,
        streak: streak(perDay, settings.dailyGoalCards, now),
        modules,
        passed: [...new Set(exams.filter((x) => x.passed).map((x) => x.level))],
        weekly: report.reviews > 0 && settings.weeklyReportSeen !== report.week ? report : null,
        backupDue: backupDue(settings, cards.length > 0, now),
      };
      if (!cancelled) setOverview(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [settings, version]);

  return overview;
}
