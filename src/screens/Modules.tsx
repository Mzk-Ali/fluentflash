import type { Settings } from '../db/db';
import type { Overview } from '../hooks/useOverview';
import type { SessionModule } from '../session/catalog';
import { card, Screen, TopBar } from '../ui/common';

export type ExtraScreen = 'baladeur' | 'shadowing';

interface ModuleTile {
  id: SessionModule | 'grammar' | ExtraScreen;
  name: string;
  icon: string;
  hint?: string;
  /** Phase où le module arrive, s'il n'est pas encore disponible. */
  soon?: string;
}

const MODULES: ModuleTile[] = [
  { id: 'word', name: 'Mots', icon: '🔤' },
  { id: 'image', name: 'Images', icon: '🖼️' },
  { id: 'expression', name: 'Expressions', icon: '💬' },
  { id: 'builder', name: 'Sentence builders', icon: '🧱' },
  { id: 'listening', name: 'Écoute', icon: '🎧' },
  { id: 'pronunciation', name: 'Prononciation', icon: '🗣️' },
  { id: 'grammar', name: 'Grammaire', icon: '📘', soon: 'phase 5.2' },
  { id: 'mix', name: 'Mix', icon: '🔀' },
  { id: 'baladeur', name: 'Baladeur', icon: '🚶', hint: 'Écoute passive en boucle' },
  { id: 'shadowing', name: 'Shadowing', icon: '🎙️', hint: 'Répéter et s’enregistrer' },
];

const isExtra = (id: ModuleTile['id']): id is ExtraScreen =>
  id === 'baladeur' || id === 'shadowing';

interface Props {
  settings: Settings;
  overview: Overview | null;
  onBack: () => void;
  onPick: (module: SessionModule) => void;
  onOpen: (screen: ExtraScreen) => void;
}

export function Modules({ settings, overview, onBack, onPick, onOpen }: Props) {
  return (
    <Screen>
      <TopBar
        title={`Modules · ${settings.level}${settings.includeLowerLevels ? ' et moins' : ''}`}
        onBack={onBack}
      />
      <div className="mt-3 grid grid-cols-2 gap-3">
        {MODULES.map((m) => {
          const stats =
            m.soon || isExtra(m.id) ? undefined : overview?.modules[m.id as SessionModule];
          let detail: React.ReactNode;
          if (m.soon) detail = `Bientôt (${m.soon})`;
          else if (m.hint) detail = m.hint;
          else if (stats)
            detail = (
              <>
                {stats.due} à revoir
                <br />
                {stats.fresh} nouvelles · {stats.mastered} maîtrisées
              </>
            );
          else detail = '…';
          return (
            <button
              key={m.id}
              type="button"
              disabled={!!m.soon}
              onClick={() => (isExtra(m.id) ? onOpen(m.id) : onPick(m.id as SessionModule))}
              className={`${card} flex min-h-32 flex-col items-start gap-1 p-4 text-left disabled:opacity-45`}
            >
              <span className="text-3xl" aria-hidden>
                {m.icon}
              </span>
              <span className="font-semibold">{m.name}</span>
              <span className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {detail}
              </span>
            </button>
          );
        })}
      </div>
    </Screen>
  );
}
