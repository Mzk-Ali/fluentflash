/**
 * Une carte, de la question à la note : chrono, son, interaction (Je l'ai,
 * dictée, choix), réponse, Raté/Trouvé ou Suivant, glissements, clavier.
 * Utilisé par les séances, le test de placement et l'examen de passage.
 * Le parent le recrée à chaque carte (`key`) : l'état repart de zéro.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Grammar } from '../content/schemas';
import type { Settings } from '../db/db';
import { play, stopAudio, wait } from '../lib/audio';
import { haptic } from '../lib/haptics';
import { markCardShown } from '../lib/perf';
import { defClip } from '../session/catalog';
import { checkDictation } from '../session/dictation';
import type { CardView } from '../session/engine';
import { heardSide, interactionOf, isAutoGraded } from '../session/interaction';
import { Answer, Question, RuleSheet, type AnswerExtra } from './cards';

const SWIPE_THRESHOLD = 90;

interface Props {
  view: CardView;
  /** Numéro d'affichage (tirage du mot entendu pour une paire). */
  seq: number;
  settings: Settings;
  busy: boolean;
  /** Revenir directement à la réponse (après Annuler), avec ce temps. */
  restoredLatency?: number | null;
  /** Règles liées à la carte (bouton « Voir la règle »). */
  rules?: Grammar[];
  onGrade: (outcome: 'missed' | 'found', latencyMs: number | null) => void;
}

export function CardPlayer({
  view,
  seq,
  settings,
  busy,
  restoredLatency,
  rules = [],
  onGrade,
}: Props) {
  // Fin de la transition : nouvelle carte peinte à l'écran.
  useEffect(() => {
    const id = requestAnimationFrame(markCardShown);
    return () => cancelAnimationFrame(id);
  }, []);
  const restored = restoredLatency !== undefined;
  const [phase, setPhase] = useState<'question' | 'answer'>(restored ? 'answer' : 'question');
  const [latency, setLatency] = useState<number | null>(restored ? restoredLatency : null);
  const [extra, setExtra] = useState<AnswerExtra>({});
  const [typed, setTyped] = useState('');
  const [shownRule, setShownRule] = useState<Grammar | null>(null);
  const shownAt = useRef(0);
  const def = view.def;
  const interaction = interactionOf(def);
  /** Vitesse : réglage, ou 1,2× en mode Fluidité pour une carte d'écoute maîtrisée. */
  const rate =
    settings.fluencyMode && view.mastered && def.kind === 'listen' ? 1.2 : settings.playbackRate;

  const toAnswer = (ms: number | null, ex: AnswerExtra) => {
    stopAudio();
    setLatency(ms);
    setExtra(ex);
    setPhase('answer');
    const listening = def.kind === 'listen' || def.kind === 'spoken' || def.kind === 'pair';
    if (settings.autoSpeak && !listening) void play(defClip(def), rate);
  };

  /** Réponse de l'utilisateur pendant la question (selon l'interaction). */
  const submit = (choice?: number | 'a' | 'b' | null, timedOut = false) => {
    if (phase !== 'question') return;
    const ms = timedOut ? null : Math.round(performance.now() - shownAt.current);
    if (def.kind === 'pair') {
      toAnswer(ms, {
        pair: { heard: heardSide(view.key, seq), chosen: (choice as 'a' | 'b') ?? null },
      });
    } else if (def.kind === 'stress' || interaction === 'choose') {
      toAnswer(ms, { choice: typeof choice === 'number' ? choice : -1 });
    } else if (def.kind === 'listen' && def.dictation) {
      toAnswer(ms, { typed: { text: typed, result: checkDictation(typed, def.en) } });
    } else {
      toAnswer(ms, {});
    }
  };

  // Question : chrono (vibration 1 s avant la fin, réponse à la fin) et son.
  useEffect(() => {
    if (phase !== 'question') return;
    shownAt.current = performance.now();
    const timers = [
      window.setTimeout(() => submit(null, true), view.timerMs),
      view.timerMs > 1500 && settings.haptics
        ? window.setTimeout(() => haptic('warning'), view.timerMs - 1000)
        : 0,
    ];
    let alive = true;
    if (def.kind === 'listen' || def.kind === 'spoken') {
      // Son répété toutes les N secondes jusqu'à la réponse.
      void (async () => {
        while (alive) {
          await play(def.clip, rate);
          if (!alive) break;
          await wait(settings.repeatMs);
        }
      })();
    } else if (def.kind === 'pair') {
      const side = def.pair[heardSide(view.key, seq)];
      void play({ src: side.audio, text: side.word }, rate);
    }
    return () => {
      alive = false;
      timers.forEach((t) => window.clearTimeout(t));
    };
    // Une seule fois par carte (le composant est recréé à chaque carte).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => () => stopAudio(), []);

  /** Résultat déterminé automatiquement (paire, syllabe, choix de grammaire). */
  const auto: 'found' | 'missed' | null = (() => {
    if (phase !== 'answer' || !isAutoGraded(interaction)) return null;
    if (def.kind === 'pair') return extra.pair?.chosen === extra.pair?.heard ? 'found' : 'missed';
    if (def.kind === 'stress') return extra.choice === def.word.stress ? 'found' : 'missed';
    if (def.kind === 'grammar' && def.drill.kind === 'choose')
      return def.drill.options[extra.choice ?? -1] === def.drill.answer ? 'found' : 'missed';
    return null;
  })();

  const grade = (outcome: 'missed' | 'found') => {
    if (busy || phase !== 'answer') return;
    stopAudio();
    if (settings.haptics) haptic(outcome === 'found' ? 'success' : 'error');
    onGrade(outcome, latency);
  };

  const gotIt = () => {
    if (phase !== 'question' || interaction !== 'tap') return;
    if (settings.haptics) haptic('tap');
    submit();
  };

  // Raccourcis clavier : espace / Entrée, ← raté, → trouvé.
  const keys = useRef({ gotIt, grade, auto });
  useEffect(() => {
    keys.current = { gotIt, grade, auto };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = keys.current;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (k.auto) k.grade(k.auto);
        else k.gotIt();
      } else if (e.key === 'ArrowLeft') k.grade('missed');
      else if (e.key === 'ArrowRight') k.grade('found');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const suggested = extra.typed ? (extra.typed.result.ok ? 'found' : 'missed') : null;
  const cardFrame =
    'anim-card-in mt-3 flex flex-1 flex-col rounded-3xl bg-white text-center shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800';
  const choiceBtn =
    'min-h-16 rounded-2xl bg-blue-600 px-4 text-xl font-bold text-white active:bg-blue-700';

  let question: React.ReactNode;
  if (interaction === 'tap') {
    question = (
      <button
        type="button"
        onClick={gotIt}
        className={`${cardFrame} active:bg-slate-50 dark:active:bg-slate-800`}
      >
        <Question view={view} />
        <span className="mx-4 mb-4 flex min-h-20 items-center justify-center rounded-2xl bg-blue-600 text-2xl font-bold text-white">
          Je l'ai
        </span>
      </button>
    );
  } else {
    question = (
      <div className={cardFrame}>
        <Question view={view} />
        <div className="mx-4 mb-4 flex flex-col gap-3">
          {(def.kind === 'listen' || def.kind === 'pair') && (
            <button
              type="button"
              className="mx-auto min-h-11 rounded-full bg-slate-100 px-4 text-sm font-medium dark:bg-slate-800"
              onClick={() => {
                if (def.kind === 'pair') {
                  const side = def.pair[heardSide(view.key, seq)];
                  void play({ src: side.audio, text: side.word }, rate);
                } else if (def.kind === 'listen') {
                  void play(def.clip, rate);
                }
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
                  onClick={() => submit(side)}
                  className={`${choiceBtn} min-h-20 text-2xl`}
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
                  onClick={() => submit(i)}
                  className={`${choiceBtn} min-w-16 text-2xl`}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          {def.kind === 'grammar' && def.drill.kind === 'choose' && (
            <div lang="en" className="grid grid-cols-2 gap-3">
              {def.drill.options.map((o, i) => (
                <button key={o} type="button" onClick={() => submit(i)} className={choiceBtn}>
                  {o}
                </button>
              ))}
            </div>
          )}
          {def.kind === 'listen' && def.dictation && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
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

  const answer = (
    <Answer
      view={view}
      latency={latency}
      rate={rate}
      extra={extra}
      rules={rules}
      onShowRule={setShownRule}
    />
  );

  return (
    <>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        {phase === 'question' && (
          <div
            data-testid="timer"
            className="timer-bar h-full rounded-full bg-blue-500"
            style={{ animationDuration: `${view.timerMs}ms` }}
          />
        )}
      </div>

      {phase === 'question' ? (
        question
      ) : auto ? (
        <>
          <div className="anim-fade-in mt-3 flex-1 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            {answer}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => grade(auto)}
            className="mt-3 min-h-20 rounded-2xl bg-blue-600 text-xl font-bold text-white active:bg-blue-700 disabled:opacity-60"
          >
            Suivant
          </button>
        </>
      ) : (
        <>
          <SwipeCard onSwipe={(dir) => grade(dir === 'right' ? 'found' : 'missed')}>
            {answer}
          </SwipeCard>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => grade('missed')}
              className={`min-h-20 rounded-2xl bg-red-600 text-xl font-bold text-white active:bg-red-700 disabled:opacity-60 ${
                suggested === 'missed' ? 'ring-4 ring-red-300' : ''
              }`}
            >
              ✗ Raté
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => grade('found')}
              className={`min-h-20 rounded-2xl bg-emerald-600 text-xl font-bold text-white active:bg-emerald-700 disabled:opacity-60 ${
                suggested === 'found' ? 'ring-4 ring-emerald-300' : ''
              }`}
            >
              ✓ Trouvé
            </button>
          </div>
        </>
      )}
      {shownRule && <RuleSheet rule={shownRule} onClose={() => setShownRule(null)} />}
    </>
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
      className={`anim-fade-in mt-3 flex-1 overflow-hidden rounded-3xl bg-white shadow-sm ring-2 dark:bg-slate-900 ${tint}`}
    >
      {children}
    </div>
  );
}
