import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { levelsFor } from '../content/load';
import { db, type Settings } from '../db/db';
import { haptic } from '../lib/haptics';
import { speak } from '../lib/speech';
import { defSpeech, loadDefs, type SessionModule } from '../session/catalog';
import { SessionEngine, type SessionSummary } from '../session/engine';
import type { Fsrs } from '../srs/fsrs';
import { Screen } from '../ui/common';
import { Answer, Discovery, Question } from './cards';

interface Props {
  settings: Settings;
  fsrs: Fsrs;
  module: SessionModule;
  /** Rejouer seulement ces cartes (cartes ratées). */
  onlyKeys?: string[];
  onDone: (summary: SessionSummary) => void;
}

type Phase = 'question' | 'answer';

const SWIPE_THRESHOLD = 90;

export function SessionScreen({ settings, fsrs, module, onlyKeys, onDone }: Props) {
  const [engine, setEngine] = useState<SessionEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('question');
  const [latency, setLatency] = useState<number | null>(null);
  /** Change à chaque nouvelle carte affichée (relance chrono et animations). */
  const [seq, setSeq] = useState(0);
  const [busy, setBusy] = useState(false);
  const shownAt = useRef(0);

  // Démarrage de la séance.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const defs = await loadDefs(module, {
          levels: levelsFor(settings.level, settings.includeLowerLevels),
          direction: settings.direction,
          themeFilter: settings.themeFilter,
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
    };
    // La séance démarre une seule fois avec les réglages du moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const view = engine?.view ?? null;
  const discovery = engine?.discovery ?? null;

  const reveal = (ms: number | null, text: string) => {
    setLatency(ms);
    setPhase('answer');
    if (settings.autoSpeak) speak(text);
  };

  // Chrono de la question : vibration 1 s avant la fin, révélation à la fin.
  // Pas de chrono pendant une fiche découverte.
  useEffect(() => {
    if (!view || phase !== 'question' || discovery) return;
    shownAt.current = performance.now();
    const text = defSpeech(view.def);
    const timers = [
      window.setTimeout(() => reveal(null, text), view.timerMs),
      view.timerMs > 1500 && settings.haptics
        ? window.setTimeout(() => haptic('warning'), view.timerMs - 1000)
        : 0,
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
    // `seq` identifie la carte affichée ; `view` est recalculé à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, phase]);

  const gotIt = () => {
    if (!view || phase !== 'question' || discovery) return;
    if (settings.haptics) haptic('tap');
    reveal(Math.round(performance.now() - shownAt.current), defSpeech(view.def));
  };

  const continueAfterDiscovery = async () => {
    if (!engine) return;
    if (settings.haptics) haptic('tap');
    await engine.acknowledgeDiscovery();
    setSeq((s) => s + 1);
  };

  const grade = async (outcome: 'missed' | 'found') => {
    if (!engine || busy || phase !== 'answer') return;
    setBusy(true);
    if (settings.haptics) haptic(outcome === 'found' ? 'success' : 'error');
    await engine.grade(outcome, latency);
    setBusy(false);
    if (engine.finished) {
      onDone(await engine.finish());
      return;
    }
    setLatency(null);
    setPhase('question');
    setSeq((s) => s + 1);
  };

  const undo = async () => {
    if (!engine?.canUndo || busy) return;
    setBusy(true);
    await engine.undo();
    setBusy(false);
    setLatency(engine.restoredLatency ?? null);
    setPhase('answer');
    setSeq((s) => s + 1);
  };

  const quit = async () => {
    if (!engine) return;
    onDone(await engine.finish());
  };

  // Raccourcis clavier (utile sur ordinateur) : espace, ←, →, Retour arrière.
  const keys = useRef({ gotIt, grade, undo, continueAfterDiscovery, discovery });
  useEffect(() => {
    keys.current = { gotIt, grade, undo, continueAfterDiscovery, discovery };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = keys.current;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (k.discovery) void k.continueAfterDiscovery();
        else k.gotIt();
      } else if (e.key === 'ArrowLeft') void k.grade('missed');
      else if (e.key === 'ArrowRight') void k.grade('found');
      else if (e.key === 'Backspace') void k.undo();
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

        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          {phase === 'question' && !discovery && (
            <div
              key={seq}
              data-testid="timer"
              className="timer-bar h-full rounded-full bg-blue-500"
              style={{ animationDuration: `${view.timerMs}ms` }}
            />
          )}
        </div>

        {discovery ? (
          <Discovery builder={discovery} onContinue={() => void continueAfterDiscovery()} />
        ) : phase === 'question' ? (
          <button
            type="button"
            onClick={gotIt}
            className="mt-3 flex flex-1 flex-col rounded-3xl bg-white text-center shadow-sm ring-1 ring-slate-200 active:bg-slate-50 dark:bg-slate-900 dark:ring-slate-800 dark:active:bg-slate-800"
          >
            <Question view={view} />
            <span className="mx-4 mb-4 flex min-h-20 items-center justify-center rounded-2xl bg-blue-600 text-2xl font-bold text-white">
              Je l'ai
            </span>
          </button>
        ) : (
          <>
            <SwipeCard
              key={seq}
              onSwipe={(dir) => void grade(dir === 'right' ? 'found' : 'missed')}
            >
              <Answer view={view} latency={latency} />
            </SwipeCard>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void grade('missed')}
                className="min-h-20 rounded-2xl bg-red-600 text-xl font-bold text-white active:bg-red-700 disabled:opacity-60"
              >
                ✗ Raté
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void grade('found')}
                className="min-h-20 rounded-2xl bg-emerald-600 text-xl font-bold text-white active:bg-emerald-700 disabled:opacity-60"
              >
                ✓ Trouvé
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

/** Carte que l'on peut glisser à gauche (raté) ou à droite (trouvé). */
function SwipeCard({
  children,
  onSwipe,
}: {
  children: React.ReactNode;
  onSwipe: (dir: 'left' | 'right') => void;
}) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  const down = (e: ReactPointerEvent) => {
    start.current = { x: e.clientX, y: e.clientY };
    setDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const move = (e: ReactPointerEvent) => {
    if (!start.current) return;
    const ddx = e.clientX - start.current.x;
    if (Math.abs(ddx) > Math.abs(e.clientY - start.current.y)) setDx(ddx);
  };
  const up = () => {
    if (!start.current) return;
    start.current = null;
    setDragging(false);
    if (dx > SWIPE_THRESHOLD) onSwipe('right');
    else if (dx < -SWIPE_THRESHOLD) onSwipe('left');
    setDx(0);
  };

  const tint =
    dx > 30 ? 'ring-emerald-500' : dx < -30 ? 'ring-red-500' : 'ring-slate-200 dark:ring-slate-800';

  return (
    <div
      data-testid="answer-card"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null;
        setDragging(false);
        setDx(0);
      }}
      style={{
        transform: `translateX(${dx}px) rotate(${dx / 30}deg)`,
        transition: dragging ? 'none' : 'transform 150ms ease-out',
        touchAction: 'pan-y',
      }}
      className={`mt-3 flex-1 overflow-hidden rounded-3xl bg-white shadow-sm ring-2 dark:bg-slate-900 ${tint}`}
    >
      {children}
    </div>
  );
}
