import type { Settings } from '../db/db';
import type { Overview } from '../hooks/useOverview';
import type { SessionModule } from '../session/catalog';
import { card, Screen, TopBar } from '../ui/common';

interface ModuleTile {
  id: SessionModule | 'image' | 'listening' | 'grammar' | 'pronunciation';
  name: string;
  icon: string;
  /** Phase où le module arrive, s'il n'est pas encore disponible. */
  soon?: string;
}

const MODULES: ModuleTile[] = [
  { id: 'word', name: 'Mots', icon: '🔤' },
  { id: 'image', name: 'Images', icon: '🖼️', soon: 'phase 5' },
  { id: 'expression', name: 'Expressions', icon: '💬' },
  { id: 'builder', name: 'Sentence builders', icon: '🧱' },
  { id: 'listening', name: 'Écoute', icon: '🎧', soon: 'phase 5.1' },
  { id: 'grammar', name: 'Grammaire', icon: '📘', soon: 'phase 5.2' },
  { id: 'pronunciation', name: 'Prononciation', icon: '🗣️', soon: 'phase 5.1' },
  { id: 'mix', name: 'Mix', icon: '🔀' },
];

interface Props {
  settings: Settings;
  overview: Overview | null;
  onBack: () => void;
  onPick: (module: SessionModule) => void;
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
          const stats = m.soon ? undefined : overview?.modules[m.id as SessionModule];
          return (
            <button
              key={m.id}
              type="button"
              disabled={!!m.soon}
              onClick={() => onPick(m.id as SessionModule)}
              className={`${card} flex min-h-32 flex-col items-start gap-1 p-4 text-left disabled:opacity-45`}
            >
              <span className="text-3xl" aria-hidden>
                {m.icon}
              </span>
              <span className="font-semibold">{m.name}</span>
              {m.soon ? (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Bientôt ({m.soon})
                </span>
              ) : stats ? (
                <span className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {stats.due} à revoir
                  <br />
                  {stats.fresh} nouvelles · {stats.mastered} maîtrisées
                </span>
              ) : (
                <span className="text-xs text-slate-400">…</span>
              )}
            </button>
          );
        })}
      </div>
    </Screen>
  );
}
