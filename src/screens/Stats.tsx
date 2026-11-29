import { useEffect, useMemo, useState } from 'react';
import { loadGrammar, loadPairs, loadWords, WORD_LEVELS } from '../content/load';
import { LEVELS, type Level } from '../content/schemas';
import { db, type ExamRecord, type Settings } from '../db/db';
import { allDefs, defText, loadContent } from '../session/catalog';
import {
  activeVocabulary,
  dailySuccessRate,
  fastShare,
  forecast,
  goalCalendar,
  levelOfEntry,
  skillReport,
  startOfWeek,
  statusByModule,
  weakPoints,
  weeklyMedianLatency,
  wordStatusByLevel,
  type SkillReport,
  type StatusCounts,
  type WeakPoint,
} from '../stats/stats';
import { reviewsPerDay, streak } from '../db/repo';

/** Les graphiques remontent au plus 12 semaines avant la semaine en cours. */
const STATS_WINDOW_MS = 12 * 7 * 86_400_000;
import type { CardState, Module, ReviewLog } from '../srs/types';
import { Bars, GoalCalendar, LineChart, Radar, StackedBar, StatusLegend } from '../ui/charts';
import { card, Chip, primaryButton, Screen, TopBar } from '../ui/common';
import { formatMs, formatPct, MODULE_LABELS } from '../ui/format';

interface Data {
  cards: CardState[];
  reviews: ReviewLog[];
  /** Révisions par jour, sur toute l'histoire (série, calendrier). */
  perDay: Map<string, number>;
  exams: ExamRecord[];
  totals: Partial<Record<Level, number>>;
  weak: (WeakPoint & { fr: string; en: string })[];
  skills: SkillReport;
  ruleTitles: Map<string, string>;
}

interface Props {
  settings: Settings;
  onBack: () => void;
  onTargeted: (keys: string[]) => void;
}

export function Stats({ settings, onBack, onTargeted }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [moduleFilter, setModuleFilter] = useState<Module | 'all'>('all');
  const [now] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [cards, reviews, exams, perDay] = await Promise.all([
        db.cards.toArray(),
        // Les graphiques couvrent au plus 12 semaines : inutile de charger tout le journal.
        db.reviews
          .where('ts')
          .aboveOrEqual(new Date(startOfWeek(now).getTime() - STATS_WINDOW_MS).toISOString())
          .toArray(),
        db.exams.orderBy('ts').reverse().toArray(),
        reviewsPerDay(db),
      ]);
      const totals: Partial<Record<Level, number>> = {};
      for (const l of WORD_LEVELS) totals[l] = (await loadWords(l)).length;

      // Textes des points faibles : on charge les niveaux concernés.
      const weakRaw = weakPoints(cards, reviews);
      const levels = new Set(weakRaw.flatMap((w) => levelOfEntry(w.key) ?? []));
      const defs = new Map(
        allDefs(await loadContent(LEVELS.filter((l) => levels.has(l)))).map((d) => [d.key, d]),
      );
      const weak = weakRaw.map((w) => {
        const d = defs.get(w.key);
        return { ...w, ...(d ? defText(d) : { fr: w.key, en: '' }) };
      });

      const [pairs, grammar] = await Promise.all([
        loadPairs(settings.level),
        loadGrammar(settings.level),
      ]);
      const contrast = new Map(pairs.map((p) => [p.id, p.contrast]));
      const skills = skillReport(cards, reviews, settings.level, (id) => contrast.get(id));
      if (!cancelled)
        setData({
          cards,
          reviews,
          perDay,
          exams,
          totals,
          weak,
          skills,
          ruleTitles: new Map(grammar.map((g) => [g.id, g.title])),
        });
    })();
    return () => {
      cancelled = true;
    };
  }, [settings.level, now]);

  const derived = useMemo(() => {
    if (!data) return null;
    const moduleOf = new Map(data.cards.map((c) => [c.key, c.module]));
    const perDay = data.perDay;
    return {
      vocabulary: activeVocabulary(data.cards),
      fast: fastShare(data.reviews, now),
      weekly: weeklyMedianLatency(
        data.reviews,
        now,
        12,
        moduleFilter === 'all' ? undefined : (r) => moduleOf.get(r.key) === moduleFilter,
      ),
      success: dailySuccessRate(data.reviews, data.cards, now, 30),
      calendar: goalCalendar(perDay, settings.dailyGoalCards, now, 12),
      streak: streak(perDay, settings.dailyGoalCards, now),
      forecast: forecast(data.cards, now, 14),
      byLevel: wordStatusByLevel(data.cards, data.totals),
      byModule: statusByModule(data.cards),
      modules: [...new Set(data.cards.map((c) => c.module))],
    };
  }, [data, moduleFilter, now, settings.dailyGoalCards]);

  if (!data || !derived)
    return (
      <Screen>
        <TopBar title="Statistiques" onBack={onBack} />
        <p className="mt-10 text-center text-slate-500">Calcul…</p>
      </Screen>
    );

  const empty = data.reviews.length === 0;
  const { fast } = derived;
  const trend =
    fast.current !== null && fast.previous !== null ? fast.current - fast.previous : null;
  const sk = data.skills.skills;

  return (
    <Screen>
      <TopBar title="Statistiques" onBack={onBack} />

      <section className={`${card} mt-2 p-4 text-center`} aria-label="Vocabulaire actif">
        <div className="text-5xl font-bold tracking-tight text-blue-600 dark:text-blue-400">
          {derived.vocabulary}
        </div>
        <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          cartes FR→EN maîtrisées (vocabulaire actif)
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 text-left">
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <div className="text-xs text-slate-500 dark:text-slate-400">Série</div>
            <div className="text-lg font-semibold">
              🔥 {derived.streak} jour{derived.streak > 1 ? 's' : ''}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Réponses en moins de 2 s
            </div>
            <div className="text-lg font-semibold">
              {fast.current === null ? '—' : formatPct(fast.current)}
              {trend !== null && Math.abs(trend) >= 0.01 && (
                <span
                  className={`ml-1 text-sm ${trend > 0 ? 'text-emerald-600' : 'text-red-600'}`}
                  aria-label={`${trend > 0 ? 'en hausse' : 'en baisse'} de ${Math.round(Math.abs(trend) * 100)} points sur 7 jours`}
                >
                  {trend > 0 ? '▲' : '▼'} {Math.round(Math.abs(trend) * 100)}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {empty && (
        <p className="mt-4 text-center text-sm text-slate-500">
          Fais une première séance : les courbes se rempliront au fil des jours.
        </p>
      )}

      <Section title="Points faibles">
        {data.weak.length === 0 ? (
          <p className="text-sm text-slate-500">Aucun point faible pour l’instant. 👍</p>
        ) : (
          <>
            <ol className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.weak.map((w) => (
                <li key={w.key} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{w.fr}</span>
                    <span
                      lang="en"
                      className="block truncate text-sm text-slate-500 dark:text-slate-400"
                    >
                      {w.en}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-slate-500 dark:text-slate-400">
                    {w.leech && (
                      <span className="block font-semibold text-amber-600">difficile</span>
                    )}
                    {w.failRate > 0 && (
                      <span className="block">{formatPct(w.failRate)} ratées</span>
                    )}
                    {w.medianMs !== null && <span className="block">{formatMs(w.medianMs)}</span>}
                  </span>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className={`${primaryButton} mt-3`}
              onClick={() => onTargeted(data.weak.map((w) => w.key))}
            >
              Séance ciblée ({data.weak.length})
            </button>
          </>
        )}
      </Section>

      <Section title="Temps de réponse médian (12 semaines)">
        <div className="-mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1">
          <Chip selected={moduleFilter === 'all'} onClick={() => setModuleFilter('all')}>
            Tout
          </Chip>
          {derived.modules.map((m) => (
            <Chip key={m} selected={moduleFilter === m} onClick={() => setModuleFilter(m)}>
              {MODULE_LABELS[m]}
            </Chip>
          ))}
        </div>
        <LineChart
          label="Temps de réponse médian par semaine"
          values={derived.weekly.map((w) => w.medianMs)}
          labels={['il y a 12 sem.', 'cette sem.']}
          format={formatMs}
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">La courbe doit baisser.</p>
      </Section>

      <Section title="Taux de réussite (30 jours)">
        <LineChart
          label="Taux de réussite des cartes en révision, par jour"
          values={derived.success.map((d) => d.rate)}
          labels={['il y a 30 j', 'aujourd’hui']}
          format={formatPct}
          target={0.9}
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Cartes en révision seulement. Cible : environ 90 % (pointillés).
        </p>
      </Section>

      <Section title="Régularité">
        <GoalCalendar days={derived.calendar} />
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Vert foncé : objectif de {settings.dailyGoalCards} cartes atteint. 12 dernières semaines,
          du lundi au dimanche.
        </p>
      </Section>

      <Section title="Prévisions (14 jours)">
        <Bars
          label="Cartes à réviser par jour sur 14 jours"
          values={derived.forecast}
          labels={derived.forecast.map((_, i) => (i === 0 ? 'auj.' : `+${i}`))}
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Aujourd’hui inclut les cartes en retard.
        </p>
      </Section>

      <Section title="Cartes par statut">
        <StatusLegend />
        <h3 className="mt-3 text-sm font-semibold">Mots par niveau (FR→EN)</h3>
        <ul className="mt-1 space-y-2">
          {(Object.entries(derived.byLevel) as [Level, StatusCounts][]).map(([level, c]) => (
            <StatusRow key={level} label={level} counts={c} />
          ))}
        </ul>
        {derived.modules.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold">Cartes vues, par module</h3>
            <ul className="mt-1 space-y-2">
              {(Object.entries(derived.byModule) as [Module, StatusCounts][]).map(([m, c]) => (
                <StatusRow key={m} label={MODULE_LABELS[m]} counts={c} />
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title={`Compétences — ${settings.level}`}>
        <Radar
          label={`Compétences du niveau ${settings.level}`}
          axes={[
            { label: 'Production', value: sk.production.score },
            { label: 'Lecture', value: sk.reading.score },
            { label: 'Écoute', value: sk.listening.score },
            { label: 'Grammaire', value: sk.grammar.score },
            { label: 'Prononciation', value: sk.pronunciation.score },
          ]}
        />
        <dl className="mt-2 space-y-1 text-sm">
          <SkillLine name="Production (FR→EN, builders)" s={sk.production} />
          <SkillLine name="Compréhension écrite (EN→FR, images)" s={sk.reading} />
          <SkillLine name="Compréhension orale" s={sk.listening} />
          <SkillLine name="Grammaire" s={sk.grammar} />
          <SkillLine name="Prononciation" s={sk.pronunciation} />
        </dl>
        {data.skills.hardRules.length > 0 && (
          <div className="mt-3">
            <h3 className="text-sm font-semibold">Règles les plus ratées</h3>
            <ul className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {data.skills.hardRules.map((r) => (
                <li key={r.ruleId}>
                  {data.ruleTitles.get(r.ruleId) ?? r.ruleId} — {formatPct(r.failRate)} ratées
                </li>
              ))}
            </ul>
          </div>
        )}
        {data.skills.bySound.length > 0 && (
          <div className="mt-3">
            <h3 className="text-sm font-semibold">Réussite par son</h3>
            <ul className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              {data.skills.bySound.map((s) => (
                <li key={s.contrast}>
                  {s.contrast} : {formatPct(s.rate)}{' '}
                  <span className="text-slate-400">({s.count})</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section title="Examens de passage">
        {data.exams.length === 0 ? (
          <p className="text-sm text-slate-500">Aucun examen passé (voir Programme).</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {data.exams.map((x) => (
              <li key={x.id ?? x.ts} className="flex justify-between gap-2 py-2">
                <span>
                  {x.passed ? '🏅' : '·'} {x.level} — {new Date(x.ts).toLocaleDateString('fr-FR')}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {formatPct(x.correct / x.total)} · {formatMs(x.medianMs)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={`${card} mt-4 p-4`} aria-label={title}>
      <h2 className="mb-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function StatusRow({ label, counts }: { label: string; counts: StatusCounts }) {
  const seen = counts.learning + counts.review + counts.mastered;
  return (
    <li>
      <div className="mb-1 flex justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="text-slate-500 dark:text-slate-400">
          {counts.mastered} maîtrisées · {seen} vues
          {counts.new > 0 && ` · ${counts.new} nouvelles`}
        </span>
      </div>
      <StackedBar counts={counts} label={label} />
    </li>
  );
}

function SkillLine({ name, s }: { name: string; s: SkillReport['skills']['production'] }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-slate-600 dark:text-slate-300">{name}</dt>
      <dd className="shrink-0 text-right text-slate-500 dark:text-slate-400">
        {s.seen === 0
          ? 'pas encore vu'
          : `${formatPct(s.score)} maîtrisé${s.successRate !== null ? ` · ${formatPct(s.successRate)} réussi` : ''}${s.medianMs !== null ? ` · ${formatMs(s.medianMs)}` : ''}`}
      </dd>
    </div>
  );
}
