import { useState } from 'react';
import { THEMES } from '../content/schemas';
import type {
  DirectionSetting,
  ListeningSource,
  PronunciationExercise,
  SessionSize,
  Settings,
} from '../db/db';
import { MODULE_NAMES, type SessionModule } from '../session/catalog';
import { Chip, primaryButton, Toggle } from '../ui/common';

interface Props {
  settings: Settings;
  module: SessionModule;
  onClose: () => void;
  onStart: (patch: Partial<Settings>) => void;
}

const TIMERS = [2, 3, 5, 8, 10];
const SIZES: SessionSize[] = [
  { kind: 'cards', value: 20 },
  { kind: 'cards', value: 50 },
  { kind: 'cards', value: 100 },
  { kind: 'minutes', value: 5 },
  { kind: 'minutes', value: 10 },
  { kind: 'minutes', value: 15 },
];
const NEW_PER_SESSION = [0, 5, 10, 15, 20];
const LISTEN_SOURCES: { id: ListeningSource; label: string }[] = [
  { id: 'word', label: 'Mots' },
  { id: 'expression', label: 'Expressions' },
  { id: 'builder', label: 'Mini-phrases' },
  { id: 'example', label: "Phrases d'exemple" },
  { id: 'mix', label: 'Mix' },
];
const EXERCISES: { id: PronunciationExercise; label: string }[] = [
  { id: 'pairs', label: 'Paires minimales' },
  { id: 'stress', label: 'Syllabe accentuée' },
  { id: 'spoken', label: 'Formes orales' },
  { id: 'mix', label: 'Mix' },
];
const DIRECTIONS: { id: DirectionSetting; label: string }[] = [
  { id: 'fr-en', label: 'FR → EN' },
  { id: 'en-fr', label: 'EN → FR' },
  { id: 'mixed', label: 'Mixte' },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-2 text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Réglages de séance (feuille en bas d'écran), valeurs mémorisées. */
export function SessionSheet({ settings, module, onClose, onStart }: Props) {
  const [s, setS] = useState(settings);
  const set = (patch: Partial<Settings>) => setS((prev) => ({ ...prev, ...patch }));
  const timerS = Math.round(s.timerMs / 1000);

  return (
    <div className="fixed inset-0 z-20 flex items-end bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Réglages de séance"
        className="anim-sheet-in safe-area mx-auto max-h-[92%] w-full max-w-md overflow-y-auto rounded-t-3xl bg-slate-50 px-5 pt-3 pb-6 dark:bg-slate-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        <h2 className="text-xl font-bold">Séance · {MODULE_NAMES[module]}</h2>
        {module === 'builder' && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Mini-phrases à traduire en anglais. Dis-les à voix haute : c'est ce qui donne la
            fluidité.
          </p>
        )}

        {module === 'image' && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Une image, trouve le mot anglais. Illustrations OpenMoji (CC BY-SA 4.0).
          </p>
        )}

        {module === 'listening' && (
          <>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Aucun texte : le son se répète jusqu'à ce que tu trouves. Un mot n'arrive ici qu'après
              l'avoir vu à l'écrit.
            </p>
            <Section title="Source">
              <div className="flex flex-wrap gap-2">
                {LISTEN_SOURCES.map((o) => (
                  <Chip
                    key={o.id}
                    selected={s.listeningSource === o.id}
                    onClick={() => set({ listeningSource: o.id })}
                  >
                    {o.label}
                  </Chip>
                ))}
              </div>
              <Toggle
                label="Variante Dictée"
                hint="Écrire ce que tu entends (une faute de frappe tolérée)."
                checked={s.dictation}
                onChange={(dictation) => set({ dictation })}
              />
              <Toggle
                label="Écoute seule"
                hint="Ne pas attendre d'avoir vu le mot à l'écrit."
                checked={s.listeningOnly}
                onChange={(listeningOnly) => set({ listeningOnly })}
              />
            </Section>
            <Section
              title={`Répéter le son toutes les ${(s.repeatMs / 1000).toString().replace('.', ',')} s`}
            >
              <div className="flex flex-wrap gap-2">
                {[1500, 2500, 3500, 5000].map((ms) => (
                  <Chip key={ms} selected={s.repeatMs === ms} onClick={() => set({ repeatMs: ms })}>
                    {(ms / 1000).toString().replace('.', ',')} s
                  </Chip>
                ))}
              </div>
            </Section>
            {!s.dictation && (
              <Section title={`Chrono d'écoute : ${s.listeningTimerMs / 1000} s`}>
                <div className="flex flex-wrap gap-2">
                  {[5000, 8000, 10000, 15000].map((ms) => (
                    <Chip
                      key={ms}
                      selected={s.listeningTimerMs === ms}
                      onClick={() => set({ listeningTimerMs: ms })}
                    >
                      {ms / 1000} s
                    </Chip>
                  ))}
                </div>
              </Section>
            )}
          </>
        )}

        {module === 'pronunciation' && (
          <Section title="Exercice">
            <div className="flex flex-wrap gap-2">
              {EXERCISES.map((o) => (
                <Chip
                  key={o.id}
                  selected={s.pronunciationExercise === o.id}
                  onClick={() => set({ pronunciationExercise: o.id })}
                >
                  {o.label}
                </Chip>
              ))}
            </div>
          </Section>
        )}

        {(module === 'listening' || module === 'pronunciation' || module === 'mix') && (
          <Section title="Vitesse de la voix">
            <div className="flex flex-wrap gap-2">
              {[0.7, 1, 1.2].map((r) => (
                <Chip
                  key={r}
                  selected={s.playbackRate === r}
                  onClick={() => set({ playbackRate: r })}
                >
                  {r.toString().replace('.', ',')}×
                </Chip>
              ))}
            </div>
          </Section>
        )}

        {!['builder', 'image', 'listening', 'pronunciation'].includes(module) && (
          <Section title="Sens">
            <div className="flex flex-wrap gap-2">
              {DIRECTIONS.map((d) => (
                <Chip
                  key={d.id}
                  selected={s.direction === d.id}
                  onClick={() => set({ direction: d.id })}
                >
                  {d.label}
                </Chip>
              ))}
            </div>
          </Section>
        )}

        {module !== 'listening' && (
          <Section
            title={`Chrono : ${timerS} s${module === 'word' || module === 'image' ? '' : ' (+3 s pour expressions et phrases)'}`}
          >
            <div className="flex flex-wrap gap-2">
              {TIMERS.map((t) => (
                <Chip key={t} selected={timerS === t} onClick={() => set({ timerMs: t * 1000 })}>
                  {t} s
                </Chip>
              ))}
            </div>
            <input
              type="range"
              min={1}
              max={20}
              value={timerS}
              onChange={(e) => set({ timerMs: Number(e.target.value) * 1000 })}
              aria-label="Durée du chrono en secondes"
              className="mt-3 w-full accent-blue-600"
            />
            <Toggle
              label="Mode Fluidité"
              hint="Le chrono raccourcit pour les cartes que tu trouves vite (jusqu'à 2 s)."
              checked={s.fluencyMode}
              onChange={(fluencyMode) => set({ fluencyMode })}
            />
          </Section>
        )}

        <Section title="Taille de séance">
          <div className="flex flex-wrap gap-2">
            {SIZES.map((z) => (
              <Chip
                key={`${z.kind}${z.value}`}
                selected={s.sessionSize.kind === z.kind && s.sessionSize.value === z.value}
                onClick={() => set({ sessionSize: z })}
              >
                {z.value} {z.kind === 'cards' ? 'cartes' : 'min'}
              </Chip>
            ))}
          </div>
        </Section>

        <Section title="Nouvelles cartes max">
          <div className="flex flex-wrap gap-2">
            {NEW_PER_SESSION.map((n) => (
              <Chip
                key={n}
                selected={s.newPerSession === n}
                onClick={() => set({ newPerSession: n })}
              >
                {n}
              </Chip>
            ))}
          </div>
        </Section>

        <Section title="Thèmes (optionnel)">
          <div className="flex flex-wrap gap-2">
            {THEMES.map((t) => {
              const on = s.themeFilter.includes(t);
              return (
                <Chip
                  key={t}
                  selected={on}
                  onClick={() =>
                    set({
                      themeFilter: on
                        ? s.themeFilter.filter((x) => x !== t)
                        : [...s.themeFilter, t],
                    })
                  }
                >
                  {t}
                </Chip>
              );
            })}
          </div>
        </Section>

        <div className="sticky bottom-0 mt-6 bg-slate-50 pt-2 dark:bg-slate-950">
          <button
            type="button"
            className={primaryButton}
            onClick={() =>
              onStart({
                direction: s.direction,
                timerMs: s.timerMs,
                fluencyMode: s.fluencyMode,
                sessionSize: s.sessionSize,
                newPerSession: s.newPerSession,
                themeFilter: s.themeFilter,
                listeningSource: s.listeningSource,
                dictation: s.dictation,
                listeningOnly: s.listeningOnly,
                repeatMs: s.repeatMs,
                listeningTimerMs: s.listeningTimerMs,
                playbackRate: s.playbackRate,
                pronunciationExercise: s.pronunciationExercise,
              })
            }
          >
            Commencer
          </button>
        </div>
      </div>
    </div>
  );
}
