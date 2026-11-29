import { levelsFor, WORD_LEVELS } from '../content/load';
import { LEVELS, type Level } from '../content/schemas';
import { AudioPacks } from '../ui/AudioPacks';
import type { Settings } from '../db/db';
import type { Overview } from '../hooks/useOverview';
import { card, primaryButton, Ring, Screen, secondaryButton, Toggle } from '../ui/common';
import { formatMs } from '../ui/format';
import { useEffect } from 'react';
import { markHomeReady } from '../lib/perf';
import { shouldSuggestNextLevel } from '../srs/mastery';

const LEVEL_NAMES: Record<Level, string> = {
  A1: 'Débutant',
  A2: 'Élémentaire',
  B1: 'Intermédiaire',
  B2: 'Avancé',
  C1: 'Autonome',
  C2: 'Maîtrise',
};

interface Props {
  settings: Settings;
  overview: Overview | null;
  onSettings: (patch: Partial<Settings>) => void;
  onDailySession: () => void;
  onModules: () => void;
  onProgram: () => void;
  onStats: () => void;
  onLibrary: () => void;
  onSettingsScreen: () => void;
  onDismissWeekly: (week: string) => void;
}

const iconButton =
  'flex h-12 w-12 items-center justify-center rounded-full text-xl active:bg-slate-200 dark:active:bg-slate-800';

export function Home({
  settings,
  overview,
  onSettings,
  onDailySession,
  onModules,
  onProgram,
  onStats,
  onLibrary,
  onSettingsScreen,
  onDismissWeekly,
}: Props) {
  // Repère de démarrage : accueil peint avec ses chiffres.
  useEffect(() => {
    if (!overview) return;
    const id = requestAnimationFrame(markHomeReady);
    return () => cancelAnimationFrame(id);
  }, [overview]);
  const goal = settings.dailyGoalCards;
  const today = overview?.today ?? 0;
  const available = overview ? overview.modules.mix.due + overview.modules.mix.fresh : 0;
  const weekly = overview?.weekly;

  /**
   * Niveau suivant mis en avant : examen du niveau précédent réussi, ou niveau
   * précédent bien avancé (80 % des mots vus, 60 % maîtrisés).
   */
  const readyFor = (level: Level): boolean => {
    const prev = LEVELS[LEVELS.indexOf(level) - 1];
    if (!prev || !overview?.levels[level]) return false;
    const p = overview.levels[prev];
    return overview.passed.includes(prev) || (!!p && shouldSuggestNextLevel(p));
  };
  const next = LEVELS[LEVELS.indexOf(settings.level) + 1];
  const current = overview?.levels[settings.level];
  const suggestNext = !!next && !!current && readyFor(next);

  return (
    <Screen>
      <header className="flex flex-wrap items-center justify-between gap-1 py-2">
        <h1 className="text-2xl font-bold tracking-tight">FluentFlash</h1>
        <div className="flex items-center">
          <div className="mr-1 flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-sm font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-300">
            <span aria-hidden>🔥</span>
            <span>
              {overview?.streak ?? 0} jour{(overview?.streak ?? 0) > 1 ? 's' : ''}
            </span>
          </div>
          <button type="button" aria-label="Statistiques" className={iconButton} onClick={onStats}>
            📊
          </button>
          <button
            type="button"
            aria-label="Bibliothèque"
            className={iconButton}
            onClick={onLibrary}
          >
            📚
          </button>
          <button
            type="button"
            aria-label="Réglages"
            className={iconButton}
            onClick={onSettingsScreen}
          >
            ⚙️
          </button>
        </div>
      </header>

      {overview?.backupDue && (
        <button
          type="button"
          onClick={onSettingsScreen}
          className="mt-2 w-full rounded-2xl bg-blue-50 px-4 py-3 text-left text-sm text-blue-950 ring-1 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-100 dark:ring-blue-500/30"
        >
          <span className="font-semibold">💾 Pense à sauvegarder ta progression</span>
          <span className="block">
            {settings.lastBackupAt
              ? 'Ton dernier export date de plus de 7 jours.'
              : 'Aucun export pour l’instant.'}{' '}
            Toucher pour exporter.
          </span>
        </button>
      )}

      {suggestNext && current && next && (
        <section
          className="mt-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:ring-emerald-500/30"
          aria-label="Niveau suivant"
        >
          <h2 className="font-semibold text-emerald-950 dark:text-emerald-100">
            🎯 Prêt pour le niveau {next} ?
          </h2>
          <p className="mt-1 text-sm text-emerald-900 dark:text-emerald-200">
            {overview?.passed.includes(settings.level)
              ? `Examen ${settings.level} réussi.`
              : `Tu as vu ${Math.round((current.seen / current.total) * 100)} % des mots ${settings.level} et tu en maîtrises ${Math.round((current.mastered / current.total) * 100)} %.`}{' '}
            Tes révisions {settings.level} continuent si tu inclus les niveaux inférieurs.
          </p>
          <button
            type="button"
            className="mt-3 min-h-12 w-full rounded-xl bg-emerald-600 font-semibold text-white active:bg-emerald-700"
            onClick={() => onSettings({ level: next, includeLowerLevels: true })}
          >
            Passer en {next}
          </button>
        </section>
      )}

      {weekly && (
        <section className={`${card} mt-3 p-4`} aria-label="Bilan de la semaine">
          <div className="flex items-start justify-between gap-2">
            <h2 className="font-semibold">Bilan de la semaine</h2>
            <button
              type="button"
              aria-label="Fermer le bilan"
              className="-mt-2 -mr-2 h-10 w-10 rounded-full text-slate-500"
              onClick={() => onDismissWeekly(weekly.week)}
            >
              ✕
            </button>
          </div>
          <ul className="mt-1 space-y-0.5 text-sm text-slate-600 dark:text-slate-300">
            <li>
              {weekly.reviews} révisions · {weekly.newlyMastered} nouvelle
              {weekly.newlyMastered > 1 ? 's' : ''} carte{weekly.newlyMastered > 1 ? 's' : ''}{' '}
              maîtrisée{weekly.newlyMastered > 1 ? 's' : ''}
            </li>
            {weekly.medianMs !== null && (
              <li>
                Temps médian {formatMs(weekly.medianMs)}
                {weekly.previousMedianMs !== null &&
                  (weekly.medianMs < weekly.previousMedianMs
                    ? ` (▼ ${formatMs(weekly.previousMedianMs - weekly.medianMs)} plus rapide)`
                    : weekly.medianMs > weekly.previousMedianMs
                      ? ` (▲ ${formatMs(weekly.medianMs - weekly.previousMedianMs)} plus lent)`
                      : ' (stable)')}
              </li>
            )}
            {weekly.topLevel && <li>Niveau le plus travaillé : {weekly.topLevel}</li>}
          </ul>
        </section>
      )}

      <section className={`${card} mt-3 p-4`} aria-label="Objectif du jour">
        <div className="flex items-baseline justify-between">
          <span className="font-semibold">Objectif du jour</span>
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {today} / {goal} cartes
          </span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width]"
            style={{ width: `${Math.min(100, (today / goal) * 100)}%` }}
          />
        </div>
      </section>

      <section className="mt-5" aria-label="Niveaux">
        <h2 className="mb-2 text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
          Niveau
        </h2>
        <div className="grid grid-cols-2 gap-3">
          {LEVELS.map((level) => {
            const stats = overview?.levels[level];
            const selected = settings.level === level;
            const ratio = stats && stats.total ? stats.mastered / stats.total : 0;
            const passed = overview?.passed.includes(level) ?? false;
            // Niveau suivant mis en avant après un examen réussi (ou un niveau bien avancé).
            const suggested = !passed && !!stats && !selected && readyFor(level);
            return (
              <button
                key={level}
                type="button"
                disabled={!stats}
                aria-pressed={selected}
                onClick={() => onSettings({ level })}
                className={`flex min-h-24 items-center gap-3 rounded-2xl p-3 text-left shadow-sm disabled:opacity-45 ${
                  selected
                    ? 'bg-blue-50 ring-2 ring-blue-500 dark:bg-blue-500/10'
                    : 'bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800'
                }`}
              >
                <Ring value={ratio}>
                  <span className="text-base font-bold">{level}</span>
                </Ring>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">
                    {LEVEL_NAMES[level]}
                    {passed && (
                      <span aria-label="examen réussi" className="ml-1">
                        🏅
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {stats ? `${Math.round(ratio * 100)} % maîtrisé` : 'Bientôt'}
                  </span>
                  {suggested && (
                    <span className="block text-xs font-semibold text-emerald-600">
                      → niveau suivant
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-2">
          <Toggle
            label="Inclure les niveaux inférieurs"
            checked={settings.includeLowerLevels}
            onChange={(includeLowerLevels) => onSettings({ includeLowerLevels })}
          />
        </div>
      </section>

      <AudioPacks
        levels={levelsFor(settings.level, settings.includeLowerLevels).filter((l) =>
          WORD_LEVELS.includes(l),
        )}
      />

      <div className="mt-auto flex flex-col gap-3 pt-6">
        <button
          type="button"
          className={primaryButton}
          onClick={onDailySession}
          disabled={!overview}
        >
          Séance du jour
          {overview && (
            <span className="ml-2 text-sm font-normal opacity-80">
              {overview.modules.mix.due} à revoir ·{' '}
              {Math.min(overview.modules.mix.fresh, settings.newPerSession)} nouvelles
            </span>
          )}
        </button>
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className={secondaryButton} onClick={onModules}>
            Choisir un module
          </button>
          <button type="button" className={secondaryButton} onClick={onProgram}>
            Programme {settings.level}
          </button>
        </div>
        {overview && available === 0 && (
          <p className="text-center text-sm text-slate-500">Tout est à jour pour ce niveau.</p>
        )}
      </div>
      <footer className="pt-4 text-center text-xs text-slate-400">
        Illustrations{' '}
        <a href="https://openmoji.org" className="underline" target="_blank" rel="noreferrer">
          OpenMoji
        </a>{' '}
        – licence CC BY-SA 4.0
      </footer>
    </Screen>
  );
}
