import type { Settings } from '../db/db';
import type { Overview } from '../hooks/useOverview';
import { card, Screen, TopBar } from '../ui/common';

interface ModuleTile {
  id: string;
  name: string;
  icon: string;
  /** Phase où le module arrive, s'il n'est pas encore disponible. */
  soon?: string;
}

const MODULES: ModuleTile[] = [
  { id: 'word', name: 'Mots', icon: '🔤' },
  { id: 'image', name: 'Images', icon: '🖼️', soon: 'phase 5' },
  { id: 'expression', name: 'Expressions', icon: '💬', soon: 'phase 4' },
  { id: 'builder', name: 'Sentence builders', icon: '🧱', soon: 'phase 4' },
  { id: 'listening', name: 'Écoute', icon: '🎧', soon: 'phase 5.1' },
  { id: 'grammar', name: 'Grammaire', icon: '📘', soon: 'phase 5.2' },
  { id: 'pronunciation', name: 'Prononciation', icon: '🗣️', soon: 'phase 5.1' },
  { id: 'mix', name: 'Mix', icon: '🔀', soon: 'phase 4' },
];

interface Props {
  settings: Settings;
  overview: Overview | null;
  onBack: () => void;
  onPick: (module: 'word') => void;
}

export function Modules({ settings, overview, onBack, onPick }: Props) {
  return (
    <Screen>
      <TopBar
        title={`Modules · ${settings.level}${settings.includeLowerLevels ? ' et moins' : ''}`}
        onBack={onBack}
      />
      <div className="mt-3 grid grid-cols-2 gap-3">
        {MODULES.map((m) => {
          const active = !m.soon;
          const w = overview?.words;
          return (
            <button
              key={m.id}
              type="button"
              disabled={!active}
              onClick={() => onPick('word')}
              className={`${card} flex min-h-32 flex-col items-start gap-1 p-4 text-left disabled:opacity-45`}
            >
              <span className="text-3xl" aria-hidden>
                {m.icon}
              </span>
              <span className="font-semibold">{m.name}</span>
              {active && w ? (
                <span className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {w.due} à revoir
                  <br />
                  {w.fresh} nouvelles · {w.mastered} maîtrisées
                </span>
              ) : (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Bientôt ({m.soon})
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Screen>
  );
}
