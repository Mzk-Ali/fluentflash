import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { levelsFor } from '../content/load';
import { db, type Settings } from '../db/db';
import { play, stopAudio, wait } from '../lib/audio';
import { haptic } from '../lib/haptics';
import { defClip, loadDefs, type SessionModule } from '../session/catalog';
import { checkDictation } from '../session/dictation';
import { SessionEngine, type CardView, type SessionSummary } from '../session/engine';
import type { Fsrs } from '../srs/fsrs';
import { Screen } from '../ui/common';
import { interactionOf } from '../session/interaction';
import { Answer, Discovery, Question, type AnswerExtra } from './cards';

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

/** Mot joué pour une paire minimale : tiré à l'affichage, stable pendant la carte. */
const heardSide = (key: string, seq: number): 'a' | 'b' => {
  let h = seq;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 2 ? 'b' : 'a';
};

export function SessionScreen({ settings, fsrs, module, onlyKeys, onDone }: Props) {
  const [engine, setEngine] = useState<SessionEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('question');
  const [latency, setLatency] = useState<number | null>(null);
  const [extra, setExtra] = useState<AnswerExtra>({});
  const [typed, setTyped] = useState('');
  /** Change à chaque nouvelle carte affichée (relance chrono, son et animations). */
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
  const interaction = view ? interactionOf(view.def) : 'tap';
  /** Vitesse : réglage, ou 1,2× en mode Fluidité pour une carte d'écoute maîtrisée. */
  const rate = (v: CardView) =>
    settings.fluencyMode && v.mastered && v.def.kind === 'listen' ? 1.2 : settings.playbackRate;

  const toAnswer = (ms: number | null, ex: AnswerExtra, v: CardView) => {
    stopAudio();
    setLatency(ms);
    setExtra(ex);
    setPhase('answer');
    const listening = v.def.kind === 'listen' || v.def.kind === 'spoken' || v.def.kind === 'pair';
    if (settings.autoSpeak && !listening) void play(defClip(v.def), rate(v));
  };

  /** Réponse de l'utilisateur pendant la question (selon l'interaction). */
  const submit = (v: CardView, choice?: number | 'a' | 'b' | null, timedOut = false) => {
    const ms = timedOut ? null : Math.round(performance.now() - shownAt.current);
    const def = v.def;
    if (def.kind === 'pair') {
      toAnswer(
        ms,
        { pair: { heard: heardSide(v.key, seq), chosen: (choice as 'a' | 'b') ?? null } },
        v,
      );
    } else if (def.kind === 'stress') {
      toAnswer(ms, { stressChoice: typeof choice === 'number' ? choice : -1 }, v);
    } else if (def.kind === 'listen' && def.dictation) {
      toAnswer(ms, { typed: { text: typed, result: checkDictation(typed, def.en) } }, v);
    } else {
      toAnswer(ms, {}, v);
    }
  };

  // Question : chrono (vibration 1 s avant la fin, réponse à la fin) et son.
  useEffect(() => {
    if (!view || phase !== 'question' || discovery) return;
    shownAt.current = performance.now();
    const v = view;
    const timers = [
      window.setTimeout(() => submit(v, null, true), v.timerMs),
      v.timerMs > 1500 && settings.haptics
        ? window.setTimeout(() => haptic('warning'), v.timerMs - 1000)
        : 0,
    ];
    // Son de la question : répété toutes les N secondes (écoute, formes orales).
    let alive = true;
    const def = v.def;
    if (def.kind === 'listen' || def.kind === 'spoken') {
      void (async () => {
        while (alive) {
          await play(def.clip, rate(v));
          if (!alive) break;
          await wait(settings.repeatMs);
        }
      })();
    } else if (def.kind === 'pair') {
      const side = def.pair[heardSide(v.key, seq)];
      void play({ src: side.audio, text: side.word }, rate(v));
    }
    return () => {
      alive = false;
      timers.forEach((t) => window.clearTimeout(t));
    };
    // `seq` identifie la carte affichée ; `view` est recalculé à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, phase, discovery]);

  const gotIt = () => {
    if (!view || phase !== 'question' || discovery || interaction !== 'tap') return;
    if (settings.haptics) haptic('tap');
    submit(view);
  };

  const continueAfterDiscovery = async () => {
    if (!engine) return;
    if (settings.haptics) haptic('tap');
    await engine.acknowledgeDiscovery();
    setSeq((s) => s + 1);
  };

  const next = () => {
    setLatency(null);
    setExtra({});
    setTyped('');
    setPhase('question');
    setSeq((s) => s + 1);
  };

  const grade = async (outcome: 'missed' | 'found') => {
    if (!engine || busy || phase !== 'answer') return;
    setBusy(true);
    stopAudio();
    if (settings.haptics) haptic(outcome === 'found' ? 'success' : 'error');
    await engine.grade(outcome, latency);
    setBusy(false);
    if (engine.finished) {
      onDone(await engine.finish());
      return;
    }
    next();
  };

  /** Résultat déterminé automatiquement (paire minimale, syllabe accentuée). */
  const autoOutcome = (): 'found' | 'missed' | null => {
    if (!view) return null;
    if (view.def.kind === 'pair' && extra.pair)
      return extra.pair.chosen === extra.pair.heard ? 'found' : 'missed';
    if (view.def.kind === 'stress')
      return extra.stressChoice === view.def.word.stress ? 'found' : 'missed';
    return null;
  };

  const undo = async () => {
    if (!engine?.canUndo || busy) return;
    setBusy(true);
    await engine.undo();
    setBusy(false);
    const v = engine.view;
    if (v && interactionOf(v.def) === 'tap') {
      setLatency(engine.restoredLatency ?? null);
      setExtra({});
      setPhase('answer');
      setSeq((s) => s + 1);
    } else {
      next(); // carte à choix ou dictée : on la repose
    }
  };

  const quit = async () => {
    if (!engine) return;
    stopAudio();
    onDone(await engine.finish());
  };

  // Raccourcis clavier (utile sur ordinateur) : espace, ←, →, Retour arrière.
  const keys = useRef({ gotIt, grade, undo, continueAfterDiscovery, discovery, autoOutcome });
  useEffect(() => {
    keys.current = { gotIt, grade, undo, continueAfterDiscovery, discovery, autoOutcome };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = keys.current;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        const auto = k.autoOutcome();
        if (k.discovery) void k.continueAfterDiscovery();
        else if (auto) void k.grade(auto);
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
  const auto = phase === 'answer' ? autoOutcome() : null;
  const suggested = extra.typed ? (extra.typed.result.ok ? 'found' : 'missed') : null;
  const def = view.def;

  const cardFrame =
    'mt-3 flex flex-1 flex-col rounded-3xl bg-white text-center shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800';

  let question: React.ReactNode;
  if (interaction === 'tap') {
    question = (
      <button
        type="button"
        onClick={gotIt}
        className={`${cardFrame} active:bg-slate-50 dark:active:bg-slate-800`}
      >
        <Question view={view} rate={rate(view)} />
        <span className="mx-4 mb-4 flex min-h-20 items-center justify-center rounded-2xl bg-blue-600 text-2xl font-bold text-white">
          Je l'ai
        </span>
      </button>
    );
  } else {
    question = (
      <div className={cardFrame}>
        <Question view={view} rate={rate(view)} />
        <div className="mx-4 mb-4 flex flex-col gap-3">
          {(def.kind === 'listen' || def.kind === 'pair') && (
            <button
              type="button"
              className="mx-auto min-h-11 rounded-full bg-slate-100 px-4 text-sm font-medium dark:bg-slate-800"
              onClick={() => {
                const clip =
                  def.kind === 'pair'
                    ? {
                        src: def.pair[heardSide(view.key, seq)].audio,
                        text: def.pair[heardSide(view.key, seq)].word,
                      }
                    : def.clip;
                void play(clip, rate(view));
              }}
            >
              🔊 Réécouter
            </button>
          )}
          {def.kind === 'pair' && (
            <div className="grid grid-cols-2 gap-3">
              {(['a', 'b'] as const).map((side) => (
                <button
                  key={side}
                  type="button"
                  lang="en"
                  onClick={() => submit(view, side)}
                  className="min-h-20 rounded-2xl bg-blue-600 text-2xl font-bold text-white active:bg-blue-700"
                >
                  {def.pair[side].word}
                </button>
              ))}
            </div>
          )}
          {def.kind === 'stress' && (
            <div lang="en" className="flex flex-wrap justify-center gap-2">
              {def.word.syllables.map((s, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => submit(view, i)}
                  className="min-h-16 min-w-16 rounded-2xl bg-blue-600 px-4 text-2xl font-bold text-white active:bg-blue-700"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          {def.kind === 'listen' && def.dictation && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit(view);
              }}
            >
              <input
                type="text"
                lang="en"
                autoFocus
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Écris ce que tu entends"
                aria-label="Ce que tu entends"
                className="min-h-14 flex-1 rounded-2xl bg-slate-100 px-4 text-lg outline-none focus:ring-2 focus:ring-blue-500 dark:bg-slate-800"
              />
              <button
                type="submit"
                className="min-h-14 rounded-2xl bg-blue-600 px-5 font-bold text-white"
              >
                Valider
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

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
          question
        ) : auto ? (
          <>
            <div className="mt-3 flex-1 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
              <Answer view={view} latency={latency} rate={rate(view)} extra={extra} />
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void grade(auto)}
              className="mt-3 min-h-20 rounded-2xl bg-blue-600 text-xl font-bold text-white active:bg-blue-700 disabled:opacity-60"
            >
              Suivant
            </button>
          </>
        ) : (
          <>
            <SwipeCard
              key={seq}
              onSwipe={(dir) => void grade(dir === 'right' ? 'found' : 'missed')}
            >
              <Answer view={view} latency={latency} rate={rate(view)} extra={extra} />
            </SwipeCard>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void grade('missed')}
                className={`min-h-20 rounded-2xl bg-red-600 text-xl font-bold text-white active:bg-red-700 disabled:opacity-60 ${
                  suggested === 'missed' ? 'ring-4 ring-red-300' : ''
                }`}
              >
                ✗ Raté
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void grade('found')}
                className={`min-h-20 rounded-2xl bg-emerald-600 text-xl font-bold text-white active:bg-emerald-700 disabled:opacity-60 ${
                  suggested === 'found' ? 'ring-4 ring-emerald-300' : ''
                }`}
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
