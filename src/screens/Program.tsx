import { useEffect, useState } from 'react';
import type { Grammar, Level } from '../content/schemas';
import { db, type ExamRecord, type Settings } from '../db/db';
import { allCards } from '../db/repo';
import {
  CATEGORY_NAMES,
  EXAM_UNLOCK_SEEN,
  levelProgram,
  type Category,
  type LevelProgram,
} from '../session/assess';
import { loadContent } from '../session/catalog';
import { isMastered } from '../srs/mastery';
import { cardKey } from '../srs/types';
import { card, primaryButton, Screen, secondaryButton, TopBar } from '../ui/common';
import { RuleSheet } from './cards';

type RuleStatus = 'non vue' | 'en cours' | 'maîtrisée';

interface Data {
  program: LevelProgram;
  rules: { rule: Grammar; status: RuleStatus }[];
  exams: ExamRecord[];
}

const pct = (x: number) => `${Math.round(x * 100)} %`;

function Bar({
  label,
  stats,
}: {
  label: string;
  stats: { total: number; seen: number; mastered: number };
}) {
  const seen = stats.total ? stats.seen / stats.total : 0;
  const mastered = stats.total ? stats.mastered / stats.total : 0;
  return (
    <div className="py-2">
      <div className="flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-slate-500 tabular-nums dark:text-slate-400">
          {pct(mastered)} maîtrisé · {pct(seen)} vu
        </span>
      </div>
      <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className="absolute inset-y-0 left-0 bg-blue-300 dark:bg-blue-900"
          style={{ width: pct(seen) }}
        />
        <div className="absolute inset-y-0 left-0 bg-blue-600" style={{ width: pct(mastered) }} />
      </div>
    </div>
  );
}

/** Programme du niveau : progression par catégorie, règles, examen de passage. */
export function Program({
  settings,
  onBack,
  onExam,
  onPlacement,
}: {
  settings: Settings;
  onBack: () => void;
  onExam: (level: Level) => void;
  onPlacement: () => void;
}) {
  const level = settings.level;
  const [data, setData] = useState<Data | null>(null);
  const [shownRule, setShownRule] = useState<Grammar | null>(null);

  useEffect(() => {
    void (async () => {
      const [content, cards, discovered, exams] = await Promise.all([
        loadContent([level]),
        allCards(db),
        db.discovered.toArray(),
        db.exams.where('level').equals(level).reverse().sortBy('ts'),
      ]);
      const seen = new Set(discovered.map((d) => d.id));
      const byKey = new Map(cards.map((c) => [c.key, c]));
      const program = levelProgram(content, cards, seen);
      const rules = content.grammar.map((rule) => {
        const masteredDrills = rule.drills.filter((_, i) => {
          const c = byKey.get(cardKey(`${rule.id}#${i}`, 'single'));
          return !!c && isMastered(c);
        }).length;
        const status: RuleStatus = !seen.has(rule.id)
          ? 'non vue'
          : masteredDrills >= Math.ceil(rule.drills.length * 0.8)
            ? 'maîtrisée'
            : 'en cours';
        return { rule, status };
      });
      setData({ program, rules, exams });
    })();
  }, [level]);

  return (
    <Screen>
      <TopBar title={`Programme ${level}`} onBack={onBack} />
      {!data ? (
        <p className="m-auto text-slate-500">Calcul…</p>
      ) : (
        <>
          <section className={`${card} mt-2 p-4`}>
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">Progression</h2>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                {pct(data.program.masteredRatio)} maîtrisé · {pct(data.program.seenRatio)} vu
              </span>
            </div>
            {(
              Object.entries(data.program.categories) as [
                Category,
                LevelProgram['categories'][Category],
              ][]
            ).map(([cat, stats]) => (
              <Bar key={cat} label={CATEGORY_NAMES[cat]} stats={stats} />
            ))}
          </section>

          <section className={`${card} mt-4 p-4`}>
            <h2 className="font-semibold">Examen de passage</h2>
            {data.program.examUnlocked ? (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Tu as vu {pct(data.program.seenRatio)} du niveau : l'examen est débloqué.
              </p>
            ) : (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Débloqué quand {pct(EXAM_UNLOCK_SEEN)} du niveau a été vu (actuellement{' '}
                {pct(data.program.seenRatio)}).
              </p>
            )}
            <button
              type="button"
              className={`${primaryButton} mt-3`}
              disabled={!data.program.examUnlocked}
              onClick={() => onExam(level)}
            >
              🎓 Passer l'examen {level}
            </button>
            {data.exams.length > 0 && (
              <ul className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-800">
                {data.exams.map((x) => (
                  <li key={x.id} className="flex justify-between py-2">
                    <span>{new Date(x.ts).toLocaleDateString('fr-FR')}</span>
                    <span>
                      {x.correct}/{x.total} · {(x.medianMs / 1000).toFixed(1).replace('.', ',')} s{' '}
                      {x.passed ? '🏅' : '✗'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={`${card} mt-4 p-4`}>
            <h2 className="font-semibold">Règles du niveau</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Introduites 2 par jour au maximum, dans cet ordre. Touche une règle pour la relire.
            </p>
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {data.rules.map(({ rule, status }) => (
                <li key={rule.id}>
                  <button
                    type="button"
                    onClick={() => setShownRule(rule)}
                    className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left"
                  >
                    <span>{rule.title}</span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                        status === 'maîtrisée'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : status === 'en cours'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                      }`}
                    >
                      {status}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <button type="button" className={`${secondaryButton} mt-4`} onClick={onPlacement}>
            🧭 Refaire le test de placement
          </button>
        </>
      )}
      {shownRule && <RuleSheet rule={shownRule} onClose={() => setShownRule(null)} />}
    </Screen>
  );
}
