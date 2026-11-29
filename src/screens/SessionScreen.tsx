import { useEffect, useRef, useState } from 'react';
import { levelsFor } from '../content/load';
import { LEVELS, type Grammar } from '../content/schemas';
import { levelOfEntry } from '../stats/stats';
import { db, type Settings } from '../db/db';
import { stopAudio } from '../lib/audio';
import { haptic } from '../lib/haptics';
import { markGrade } from '../lib/perf';
import {
  allDefs,
  buildDefs,
  loadContent,
  rulesByBuilder,
  type CardDef,
  type SessionModule,
} from '../session/catalog';
import { SessionEngine, type SessionSummary } from '../session/engine';
import { interactionOf } from '../session/interaction';
import type { Fsrs } from '../srs/fsrs';
import { Screen } from '../ui/common';
import { CardPlayer } from './CardPlayer';
import { Discovery, RuleDiscovery } from './cards';

interface Props {
  settings: Settings;
  fsrs: Fsrs;
  module: SessionModule;
  /** Rejouer seulement ces cartes (cartes ratées, points faibles d'un examen). */
  onlyKeys?: string[];
  onDone: (summary: SessionSummary) => void;
}

export function SessionScreen({ settings, fsrs, module, onlyKeys, onDone }: Props) {
  const [engine, setEngine] = useState<SessionEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Change à chaque carte affichée : le lecteur de carte repart de zéro. */
  const [seq, setSeq] = useState(0);
  const [busy, setBusy] = useState(false);
  const [restored, setRestored] = useState<number | null | undefined>(undefined);
  const [ruleMap, setRuleMap] = useState(new Map<string, Grammar[]>());

  // Démarrage de la séance.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const replay = !!onlyKeys;
        // Cartes à rejouer (points faibles, ratées, étoilées) : leurs niveaux sont
        // chargés aussi, même s'ils ne sont pas le niveau choisi.
        const levels = levelsFor(settings.level, settings.includeLowerLevels);
        const keyLevels = new Set((onlyKeys ?? []).flatMap((k) => levelOfEntry(k) ?? []));
        const content = await loadContent(
          LEVELS.filter((l) => levels.includes(l) || keyLevels.has(l)),
        );
        setRuleMap(rulesByBuilder(content.grammar));
        // Rejeu : toutes les variantes de cartes, pour retrouver chaque clé.
        const defs = replay
          ? allDefs(content, settings.listeningTimerMs)
          : buildDefs(module, content, {
              direction: settings.direction,
              themeFilter: settings.themeFilter,
              listeningSource: settings.listeningSource,
              dictation: settings.dictation,
              listeningOnly: settings.listeningOnly,
              listeningTimerMs: settings.listeningTimerMs,
              pronunciationExercise: settings.pronunciationExercise,
            });
        const e = await SessionEngine.start(
          { db, fsrs, defs, module, settings, level: settings.level },
          { onlyKeys },
        );
        if (cancelled) return;
        if (e.finished) onDone(await e.finish());
        else {
          setEngine(e);
          setSeq(1);
        }
      } catch (err) {
        setError(String(err));
      }
    })();
    return () => {
      cancelled = true;
      stopAudio();
    };
    // La séance démarre une seule fois avec les réglages du moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const view = engine?.view ?? null;
  const discovery = engine?.discovery ?? null;

  const rulesFor = (def: CardDef): Grammar[] => {
    if (def.kind === 'grammar') return [def.rule];
    if (def.kind === 'drill') return ruleMap.get(def.builder.id) ?? [];
    return [];
  };

  const continueAfterDiscovery = async () => {
    if (!engine) return;
    if (settings.haptics) haptic('tap');
    // La transition se mesure depuis « Compris », pas depuis la note précédente.
    markGrade();
    await engine.acknowledgeDiscovery();
    setSeq((s) => s + 1);
  };

  const grade = (outcome: 'missed' | 'found', latencyMs: number | null) => {
    if (!engine || busy) return;
    markGrade();
    // Le moteur passe à la carte suivante tout de suite ; l'écriture en base suit.
    const written = engine.grade(outcome, latencyMs);
    if (engine.finished) {
      setBusy(true);
      void written
        .then(async () => onDone(await engine.finish()))
        .catch((e) => setError(String(e)));
      return;
    }
    written.catch((e) => setError(String(e)));
    setRestored(undefined);
    setSeq((s) => s + 1);
  };

  const undo = async () => {
    if (!engine?.canUndo || busy) return;
    setBusy(true);
    await engine.undo();
    setBusy(false);
    const v = engine.view;
    // Carte « Je l'ai » : retour à la réponse ; carte à choix ou dictée : on la repose.
    setRestored(v && interactionOf(v.def) === 'tap' ? (engine.restoredLatency ?? null) : undefined);
    setSeq((s) => s + 1);
  };

  const quit = async () => {
    if (!engine) return;
    stopAudio();
    onDone(await engine.finish());
  };

  // Raccourcis clavier propres à la séance : Retour arrière (annuler), espace (fiche).
  const keys = useRef({ undo, continueAfterDiscovery, discovery });
  useEffect(() => {
    keys.current = { undo, continueAfterDiscovery, discovery };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'Backspace') void keys.current.undo();
      else if ((e.key === ' ' || e.key === 'Enter') && keys.current.discovery) {
        e.preventDefault();
        void keys.current.continueAfterDiscovery();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (error) {
    return (
      <Screen>
        <p className="m-auto text-center text-red-600">
          Impossible de démarrer la séance : {error}
        </p>
      </Screen>
    );
  }
  if (!engine || !view) {
    return (
      <Screen>
        <p className="m-auto text-slate-500">Préparation de la séance…</p>
      </Screen>
    );
  }

  const { done, target } = engine.progress;

  return (
    <main className="safe-area flex h-full flex-col overflow-hidden">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-2 pb-4">
        <header className="flex min-h-12 items-center justify-between gap-2">
          <button
            type="button"
            onClick={quit}
            className="min-h-11 rounded-full px-3 text-sm font-medium text-slate-600 active:bg-slate-200 dark:text-slate-300 dark:active:bg-slate-800"
          >
            ✕ Terminer
          </button>
          <span className="text-sm text-slate-500 tabular-nums dark:text-slate-400">
            {Math.min(done + 1, Math.max(target, done + 1))} / {target}
          </span>
          <button
            type="button"
            onClick={undo}
            disabled={!engine.canUndo || busy}
            className="min-h-11 rounded-full px-3 text-sm font-medium text-slate-600 active:bg-slate-200 disabled:opacity-30 dark:text-slate-300 dark:active:bg-slate-800"
          >
            ↶ Annuler
          </button>
        </header>

        {discovery?.kind === 'builder' ? (
          <Discovery builder={discovery.builder} onContinue={() => void continueAfterDiscovery()} />
        ) : discovery?.kind === 'grammar' ? (
          <RuleDiscovery rule={discovery.rule} onContinue={() => void continueAfterDiscovery()} />
        ) : (
          <CardPlayer
            key={seq}
            view={view}
            seq={seq}
            settings={settings}
            busy={busy}
            restoredLatency={restored}
            rules={rulesFor(view.def)}
            onGrade={grade}
          />
        )}
      </div>
    </main>
  );
}
