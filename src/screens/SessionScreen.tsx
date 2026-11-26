import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { levelsFor, loadWordsFor } from '../content/load';
import type { Word } from '../content/schemas';
import { db, type Settings } from '../db/db';
import { haptic } from '../lib/haptics';
import { speak } from '../lib/speech';
import { WordSessionEngine, type CardView, type SessionSummary } from '../session/engine';
import type { Fsrs } from '../srs/fsrs';
import { Screen } from '../ui/common';

interface Props {
  settings: Settings;
  fsrs: Fsrs;
  /** Rejouer seulement ces cartes (cartes ratées). */
  onlyKeys?: string[];
  onDone: (summary: SessionSummary) => void;
}

type Phase = 'question' | 'answer';

const SWIPE_THRESHOLD = 90;

export function SessionScreen({ settings, fsrs, onlyKeys, onDone }: Props) {
  const [engine, setEngine] = useState<WordSessionEngine | null>(null);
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
        const words = await loadWordsFor(levelsFor(settings.level, settings.includeLowerLevels));
        const e = await WordSessionEngine.start(
          { db, fsrs, words, settings, level: settings.level },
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

  const reveal = (ms: number | null, word: Word) => {
    setLatency(ms);
    setPhase('answer');
    if (settings.autoSpeak) speak(word.en[0]!);
  };

  // Chrono de la question : vibration 1 s avant la fin, révélation à la fin.
  useEffect(() => {
    if (!view || phase !== 'question') return;
    shownAt.current = performance.now();
    const timers = [
      window.setTimeout(() => reveal(null, view.word), view.timerMs),
      view.timerMs > 1500 && settings.haptics
        ? window.setTimeout(() => haptic('warning'), view.timerMs - 1000)
        : 0,
    ];
    return () => timers.forEach((t) => window.clearTimeout(t));
    // `seq` identifie la carte affichée ; `view` est recalculé à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq, phase]);

  const gotIt = () => {
    if (!view || phase !== 'question') return;
    if (settings.haptics) haptic('tap');
    reveal(Math.round(performance.now() - shownAt.current), view.word);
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
  const keys = useRef({ gotIt, grade, undo });
  useEffect(() => {
    keys.current = { gotIt, grade, undo };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        keys.current.gotIt();
      } else if (e.key === 'ArrowLeft') void keys.current.grade('missed');
      else if (e.key === 'ArrowRight') void keys.current.grade('found');
      else if (e.key === 'Backspace') void keys.current.undo();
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
          {phase === 'question' && (
            <div
              key={seq}
              data-testid="timer"
              className="timer-bar h-full rounded-full bg-blue-500"
              style={{ animationDuration: `${view.timerMs}ms` }}
            />
          )}
        </div>

        {phase === 'question' ? (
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

function DirectionTag({ view }: { view: CardView }) {
  return (
    <span className="flex items-center justify-center gap-2 pt-4 text-xs font-semibold tracking-wide text-slate-400 uppercase">
      {view.direction === 'fr-en' ? 'Français → anglais' : 'Anglais → français'}
      {view.isNew && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800 normal-case dark:bg-amber-500/20 dark:text-amber-300">
          nouveau
        </span>
      )}
    </span>
  );
}

function Question({ view }: { view: CardView }) {
  const w = view.word;
  const frToEn = view.direction === 'fr-en';
  return (
    <span className="flex flex-1 flex-col">
      <DirectionTag view={view} />
      <span className="flex flex-1 flex-col items-center justify-center px-5">
        <span className="text-4xl leading-tight font-bold break-words" lang={frToEn ? 'fr' : 'en'}>
          {frToEn ? w.fr : w.en[0]}
        </span>
        {(frToEn ? w.frHint : w.enHint) && (
          <span className="mt-2 text-lg text-slate-400">({frToEn ? w.frHint : w.enHint})</span>
        )}
        <span className="mt-3 text-sm text-slate-400 italic">{POS_FR[w.pos]}</span>
      </span>
    </span>
  );
}

const POS_FR: Record<string, string> = {
  noun: 'nom',
  verb: 'verbe',
  adj: 'adjectif',
  adv: 'adverbe',
  prep: 'préposition',
  pron: 'pronom',
  det: 'déterminant',
  conj: 'conjonction',
  num: 'nombre',
  interj: 'interjection',
};

function Syllables({ word }: { word: Word }) {
  if (!word.syllables || word.syllables.length < 2 || word.stress === null) return null;
  return (
    <span className="text-slate-500 dark:text-slate-400">
      {word.syllables.map((s, i) => (
        <span key={i}>
          {i > 0 && '·'}
          {i === word.stress ? (
            <strong className="text-slate-900 dark:text-white">{s.toUpperCase()}</strong>
          ) : (
            s
          )}
        </span>
      ))}
    </span>
  );
}

function Answer({ view, latency }: { view: CardView; latency: number | null }) {
  const w = view.word;
  const frToEn = view.direction === 'fr-en';
  const english = (
    <div lang="en">
      <div className="flex items-center justify-center gap-2">
        <span className="text-4xl font-bold">{w.en[0]}</span>
        <button
          type="button"
          aria-label="Écouter"
          onClick={(e) => {
            e.stopPropagation();
            speak(w.en[0]!);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-2xl active:bg-slate-200 dark:bg-slate-800 dark:active:bg-slate-700"
        >
          🔊
        </button>
      </div>
      {w.en.length > 1 && <div className="mt-1 text-lg">{w.en.slice(1).join(' · ')}</div>}
      {w.enAlt.length > 0 && (
        <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          aussi : {w.enAlt.join(', ')}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 text-sm">
        <span className="text-slate-500 dark:text-slate-400">{w.ipa}</span>
        <Syllables word={w} />
      </div>
    </div>
  );
  const french = (
    <div lang="fr">
      <span
        className={frToEn ? 'text-lg text-slate-500 dark:text-slate-400' : 'text-4xl font-bold'}
      >
        {w.fr}
      </span>
      {w.frHint && <span className="ml-2 text-slate-400">({w.frHint})</span>}
    </div>
  );

  return (
    <div className="flex h-full flex-col">
      <DirectionTag view={view} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-5 py-3 text-center">
        {frToEn ? (
          <>
            {french}
            {english}
          </>
        ) : (
          <>
            {english}
            {french}
          </>
        )}
        {w.spokenForm && (
          <div className="text-sm text-slate-500 dark:text-slate-400">
            À l'oral :{' '}
            <span lang="en" className="font-medium text-slate-700 dark:text-slate-200">
              {w.spokenForm}
            </span>
          </div>
        )}
        {w.falseFriend && (
          <div className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
            ⚠️ Faux ami : {w.falseFriend}
          </div>
        )}
        <div className="mt-1 text-sm">
          <p lang="en" className="italic">
            {w.exampleEn}
          </p>
          <p lang="fr" className="text-slate-500 dark:text-slate-400">
            {w.exampleFr}
          </p>
        </div>
      </div>
      <div className="pb-3 text-center text-xs text-slate-400 tabular-nums">
        {latency === null ? 'Temps écoulé' : `${(latency / 1000).toFixed(1).replace('.', ',')} s`}
        {' · glisse ← raté, → trouvé'}
      </div>
    </div>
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
