import { levelsFor, WORD_LEVELS } from '../content/load';
import { LEVELS, type Level } from '../content/schemas';
import { AudioPacks } from '../ui/AudioPacks';
import type { Settings } from '../db/db';
import type { Overview } from '../hooks/useOverview';
import { card, primaryButton, Ring, Screen, secondaryButton, Toggle } from '../ui/common';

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
}

export function Home({
  settings,
  overview,
  onSettings,
  onDailySession,
  onModules,
  onProgram,
}: Props) {
  const goal = settings.dailyGoalCards;
  const today = overview?.today ?? 0;
  const available = overview ? overview.modules.mix.due + overview.modules.mix.fresh : 0;

  return (
    <Screen>
      <header className="flex items-center justify-between py-2">
        <h1 className="text-2xl font-bold tracking-tight">FluentFlash</h1>
        <div className="flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 text-sm font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-300">
          <span aria-hidden>🔥</span>
          <span>
            {overview?.streak ?? 0} jour{(overview?.streak ?? 0) > 1 ? 's' : ''}
          </span>
        </div>
      </header>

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
            const suggested =
              !passed &&
              !!stats &&
              !selected &&
              (overview?.passed.includes(LEVELS[LEVELS.indexOf(level) - 1]!) ?? false);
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
