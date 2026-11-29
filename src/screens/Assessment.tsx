/**
 * Test de placement et examen de passage (section 3). Les cartes passent par le
 * même lecteur que les séances, mais rien n'est noté dans la répétition espacée :
 * chaque carte n'est posée qu'une fois (pas de seconde chance).
 */
import { useEffect, useState } from 'react';
import { WORD_LEVELS } from '../content/load';
import type { Level } from '../content/schemas';
import { db, type Settings } from '../db/db';
import { stopAudio } from '../lib/audio';
import {
  buildExam,
  buildPlacement,
  CATEGORY_NAMES,
  categoryOfDef,
  EXAM_PASS_ACCURACY,
  EXAM_PASS_MEDIAN_MS,
  nextLevel,
  scoreExam,
  scorePlacement,
  type Category,
  type ExamScore,
  type PlacementScore,
  type TestResult,
} from '../session/assess';
import { defText, loadContent, type CardDef } from '../session/catalog';
import type { CardView } from '../session/engine';
import { card, primaryButton, Screen, secondaryButton, TopBar } from '../ui/common';
import { CardPlayer } from './CardPlayer';

/** Chrono « standard » des évaluations (indépendant du réglage et du mode Fluidité). */
const STANDARD_TIMER_MS = 5000;
/** Test de placement : plus de temps, on découvre l'app et on mesure le niveau, pas la vitesse. */
export const PLACEMENT_TIMER_MS = 8000;

const viewOf = (def: CardDef, baseMs: number): CardView => ({
  key: def.key,
  def,
  isNew: false,
  timerMs: (def.timerBaseMs ?? baseMs) + def.timerBonusMs,
  mastered: false,
  // Évaluation : ni badge « difficile » ni astuce (elles donneraient la réponse).
  leech: false,
});

/** Déroule une liste de cartes, une seule fois chacune, et renvoie les résultats. */
function TestRunner({
  title,
  defs,
  settings,
  onDone,
  onQuit,
  timerMs = STANDARD_TIMER_MS,
}: {
  title: string;
  defs: CardDef[];
  /** Chrono de base par carte. */
  timerMs?: number;
  settings: Settings;
  onDone: (results: TestResult[]) => void;
  onQuit: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<TestResult[]>([]);
  const def = defs[index];
  // Évaluation : vitesse normale, pas de mode Fluidité.
  const testSettings = { ...settings, fluencyMode: false, playbackRate: 1 };

  if (!def) return null;
  const view = viewOf(def, timerMs);

  const grade = (outcome: 'missed' | 'found', latencyMs: number | null) => {
    const next = [
      ...results,
      {
        key: def.key,
        category: categoryOfDef(def),
        level: def.level,
        found: outcome === 'found',
        latencyMs,
        timerMs: view.timerMs,
      },
    ];
    setResults(next);
    if (index + 1 >= defs.length) onDone(next);
    else setIndex(index + 1);
  };

  return (
    <main className="safe-area flex h-full flex-col overflow-hidden">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-2 pb-4">
        <header className="flex min-h-12 items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              stopAudio();
              onQuit();
            }}
            className="min-h-11 rounded-full px-3 text-sm font-medium text-slate-600 active:bg-slate-200 dark:text-slate-300 dark:active:bg-slate-800"
          >
            ✕ Abandonner
          </button>
          <span className="text-sm font-semibold">{title}</span>
          <span className="text-sm text-slate-500 tabular-nums dark:text-slate-400">
            {index + 1} / {defs.length}
          </span>
        </header>
        <CardPlayer
          key={index}
          view={view}
          seq={index + 1}
          settings={testSettings}
          busy={false}
          onGrade={grade}
        />
      </div>
    </main>
  );
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

// ---------------------------------------------------------------- placement

export function PlacementFlow({
  settings,
  onChooseLevel,
  onSkip,
}: {
  settings: Settings;
  onChooseLevel: (level: Level) => void;
  onSkip: () => void;
}) {
  const [stage, setStage] = useState<'intro' | 'test' | 'result'>('intro');
  const [defs, setDefs] = useState<CardDef[] | null>(null);
  const [score, setScore] = useState<PlacementScore | null>(null);

  useEffect(() => {
    void (async () => {
      const byLevel: Partial<Record<Level, Awaited<ReturnType<typeof loadContent>>>> = {};
      for (const l of WORD_LEVELS) byLevel[l] = await loadContent([l]);
      setDefs(buildPlacement(byLevel));
    })();
  }, []);

  if (stage === 'test' && defs)
    return (
      <TestRunner
        title="Test de placement"
        defs={defs}
        timerMs={PLACEMENT_TIMER_MS}
        settings={settings}
        onQuit={onSkip}
        onDone={(r) => {
          setScore(scorePlacement(r));
          setStage('result');
        }}
      />
    );

  if (stage === 'result' && score)
    return (
      <Screen>
        <h1 className="py-2 text-2xl font-bold">Résultat du test</h1>
        <section className={`${card} mt-2 p-5 text-center`}>
          <p className="text-slate-500 dark:text-slate-400">Niveau de départ proposé</p>
          <p className="text-5xl font-bold">{score.level}</p>
        </section>
        <ul className={`${card} mt-4 divide-y divide-slate-100 px-4 dark:divide-slate-800`}>
          {Object.entries(score.perLevel).map(([l, s]) => (
            <li key={l} className="flex justify-between py-3">
              <span className="font-semibold">{l}</span>
              <span>
                {s.correct} / {s.total} ({pct(s.correct / s.total)})
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
          Conseil : la vitesse vient d'abord des mots fréquents. Si tu hésites, commence au niveau
          en dessous pour « automatiser » les bases.
        </p>
        <div className="mt-auto flex flex-col gap-3 pt-6">
          <button
            type="button"
            className={primaryButton}
            onClick={() => onChooseLevel(score.level)}
          >
            Commencer en {score.level}
          </button>
          {score.level !== 'A1' && (
            <button type="button" className={secondaryButton} onClick={() => onChooseLevel('A1')}>
              Commencer en A1
            </button>
          )}
        </div>
      </Screen>
    );

  return (
    <Screen>
      <div className="flex flex-1 flex-col justify-center gap-4 text-center">
        <span className="text-6xl" aria-hidden>
          🧭
        </span>
        <h1 className="text-2xl font-bold">Test de placement</h1>
        <p className="text-slate-600 dark:text-slate-300">
          40 cartes de tous les niveaux disponibles, 8 secondes par carte, environ 5 minutes.
          Réponds comme en séance : «
          Je l'ai » puis Raté ou Trouvé, honnêtement. Je te proposerai un niveau de départ.
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <button
          type="button"
          className={primaryButton}
          disabled={!defs}
          onClick={() => setStage('test')}
        >
          Commencer le test
        </button>
        <button type="button" className={secondaryButton} onClick={onSkip}>
          Passer, commencer en A1
        </button>
      </div>
    </Screen>
  );
}

// ------------------------------------------------------------------- examen

export function ExamFlow({
  settings,
  level,
  onBack,
  onTargeted,
}: {
  settings: Settings;
  level: Level;
  onBack: () => void;
  onTargeted: (keys: string[]) => void;
}) {
  const [defs, setDefs] = useState<CardDef[] | null>(null);
  const [started, setStarted] = useState(false);
  const [score, setScore] = useState<ExamScore | null>(null);
  const [labels, setLabels] = useState(new Map<string, { fr: string; en: string }>());

  useEffect(() => {
    void loadContent([level]).then((c) => {
      const exam = buildExam(c);
      setDefs(exam);
      setLabels(new Map(exam.map((d) => [d.key, defText(d)])));
    });
  }, [level]);

  if (started && defs && !score)
    return (
      <TestRunner
        title={`Examen ${level}`}
        defs={defs}
        settings={settings}
        onQuit={onBack}
        onDone={async (results) => {
          const s = scoreExam(results);
          await db.exams.add({
            level,
            ts: new Date().toISOString(),
            total: s.total,
            correct: s.correct,
            medianMs: s.medianMs,
            passed: s.passed,
            weakKeys: Object.values(s.weak).flat(),
          });
          setScore(s);
        }}
      />
    );

  if (score) {
    const next = nextLevel(level);
    const weakKeys = Object.values(score.weak).flat();
    return (
      <Screen>
        <TopBar title={`Examen ${level}`} onBack={onBack} />
        <section className={`${card} mt-2 p-5 text-center`}>
          <span className="text-5xl" aria-hidden>
            {score.passed ? '🏅' : '📚'}
          </span>
          <p className="mt-2 text-2xl font-bold">{score.passed ? 'Réussi !' : 'Pas encore'}</p>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            {score.correct} / {score.total} ({pct(score.accuracy)}) · temps médian{' '}
            {(score.medianMs / 1000).toFixed(1).replace('.', ',')} s
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Il faut au moins {pct(EXAM_PASS_ACCURACY)} de bonnes réponses et un temps médian sous{' '}
            {EXAM_PASS_MEDIAN_MS / 1000} s.
          </p>
          {score.passed && next && (
            <p className="mt-3 font-semibold text-emerald-600">Niveau suivant : {next}</p>
          )}
        </section>
        {weakKeys.length > 0 && (
          <section className={`${card} mt-4 p-4`}>
            <h2 className="font-semibold">Points faibles ({weakKeys.length})</h2>
            {(Object.entries(score.weak) as [Category, string[]][]).map(([cat, keys]) => (
              <div key={cat} className="mt-3">
                <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                  {CATEGORY_NAMES[cat]} ({keys.length})
                </h3>
                <ul className="mt-1 space-y-1 text-sm">
                  {keys.map((k) => (
                    <li key={k} className="flex justify-between gap-3">
                      <span>{labels.get(k)?.fr}</span>
                      <span lang="en" className="text-right font-medium">
                        {labels.get(k)?.en}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}
        <div className="mt-auto flex flex-col gap-3 pt-6">
          {weakKeys.length > 0 && (
            <button type="button" className={primaryButton} onClick={() => onTargeted(weakKeys)}>
              Séance ciblée sur les points faibles
            </button>
          )}
          <button type="button" className={secondaryButton} onClick={onBack}>
            Retour au programme
          </button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar title={`Examen ${level}`} onBack={onBack} />
      <div className="flex flex-1 flex-col justify-center gap-4 text-center">
        <span className="text-6xl" aria-hidden>
          🎓
        </span>
        <p className="text-slate-600 dark:text-slate-300">
          60 cartes tirées dans toutes les catégories du niveau {level}, chrono standard, une seule
          tentative par carte. Réussi avec au moins {pct(EXAM_PASS_ACCURACY)} de bonnes réponses
          <strong> et </strong>un temps médian sous {EXAM_PASS_MEDIAN_MS / 1000} s.
        </p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          L'examen guide, il ne bloque rien : tous les niveaux restent accessibles.
        </p>
      </div>
      <button
        type="button"
        className={primaryButton}
        disabled={!defs}
        onClick={() => setStarted(true)}
      >
        Commencer l'examen
      </button>
    </Screen>
  );
}
