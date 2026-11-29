/**
 * Petits graphiques SVG faits maison (pas de dépendance) : ils s'adaptent à la
 * largeur de l'écran via viewBox et suivent le thème clair/sombre.
 */
import type { CalendarDay, StatusCounts } from '../stats/stats';

const W = 320;

/** Courbe ; les points null sont des trous (aucune donnée). */
export function LineChart({
  values,
  labels,
  format,
  target,
  height = 120,
  label,
}: {
  values: readonly (number | null)[];
  labels?: [string, string];
  format: (v: number) => string;
  /** Ligne horizontale de référence (ex. 90 %). */
  target?: number;
  height?: number;
  label: string;
}) {
  const defined = values.filter((v): v is number => v !== null);
  if (defined.length === 0)
    return <p className="py-6 text-center text-sm text-slate-500">Pas encore de données.</p>;
  const pad = 22;
  const max = Math.max(...defined, target ?? 0) * 1.1 || 1;
  const step = values.length > 1 ? (W - pad * 2) / (values.length - 1) : 0;
  const x = (i: number) => pad + i * step;
  const y = (v: number) => height - 18 - (v / max) * (height - 30);
  // Les jours ou semaines sans donnée sont sautés : la courbe relie les points connus.
  let cur = '';
  values.forEach((v, i) => {
    if (v !== null) cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
  });
  const paths = cur ? [cur] : [];
  const last = [...values].reverse().find((v) => v !== null) ?? null;
  const lastIndex = values.lastIndexOf(last);

  return (
    <figure aria-label={label}>
      <svg viewBox={`0 0 ${W} ${height}`} className="w-full" role="img" aria-label={label}>
        {target !== undefined && (
          <line
            x1={pad}
            x2={W - pad}
            y1={y(target)}
            y2={y(target)}
            strokeDasharray="4 4"
            className="stroke-emerald-500/60"
          />
        )}
        {paths.map((d, i) => (
          <path
            key={i}
            d={d}
            className="fill-none stroke-blue-500"
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        ))}
        {values.map((v, i) =>
          v === null ? null : (
            <circle key={i} cx={x(i)} cy={y(v)} r={2.5} className="fill-blue-500" />
          ),
        )}
        {last !== null && (
          <text
            x={Math.min(x(lastIndex), W - pad)}
            y={y(last) - 8}
            textAnchor="end"
            className="fill-slate-700 text-[11px] font-semibold dark:fill-slate-200"
          >
            {format(last)}
          </text>
        )}
        {labels && (
          <>
            <text x={pad} y={height - 2} className="fill-slate-400 text-[10px]">
              {labels[0]}
            </text>
            <text
              x={W - pad}
              y={height - 2}
              textAnchor="end"
              className="fill-slate-400 text-[10px]"
            >
              {labels[1]}
            </text>
          </>
        )}
      </svg>
    </figure>
  );
}

/** Barres verticales avec étiquette sous chaque barre. */
export function Bars({
  values,
  labels,
  label,
  height = 110,
}: {
  values: readonly number[];
  labels: readonly string[];
  label: string;
  height?: number;
}) {
  const max = Math.max(1, ...values);
  const slot = W / values.length;
  const bw = Math.max(4, slot * 0.62);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} className="w-full" role="img" aria-label={label}>
      {values.map((v, i) => {
        const h = (v / max) * (height - 34);
        const cx = slot * i + slot / 2;
        return (
          <g key={i}>
            <rect
              x={cx - bw / 2}
              y={height - 18 - h}
              width={bw}
              height={Math.max(h, v > 0 ? 2 : 0)}
              rx={2}
              className={i === 0 ? 'fill-amber-500' : 'fill-blue-500'}
            />
            {v > 0 && (
              <text
                x={cx}
                y={height - 22 - h}
                textAnchor="middle"
                className="fill-slate-600 text-[9px] dark:fill-slate-300"
              >
                {v}
              </text>
            )}
            <text x={cx} y={height - 4} textAnchor="middle" className="fill-slate-400 text-[9px]">
              {labels[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const STATUS_STYLE: Record<keyof StatusCounts, { label: string; cls: string }> = {
  mastered: { label: 'Maîtrisées', cls: 'bg-emerald-500' },
  review: { label: 'En révision', cls: 'bg-blue-500' },
  learning: { label: 'En apprentissage', cls: 'bg-amber-400' },
  new: { label: 'Nouvelles', cls: 'bg-slate-200 dark:bg-slate-700' },
};
const STATUS_ORDER: (keyof StatusCounts)[] = ['mastered', 'review', 'learning', 'new'];

/** Barre horizontale empilée par statut. */
export function StackedBar({ counts, label }: { counts: StatusCounts; label: string }) {
  const total = STATUS_ORDER.reduce((n, k) => n + counts[k], 0);
  return (
    <div
      className="flex h-3.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
      role="img"
      aria-label={`${label} : ${STATUS_ORDER.map((k) => `${counts[k]} ${STATUS_STYLE[k].label.toLowerCase()}`).join(', ')}`}
    >
      {total > 0 &&
        STATUS_ORDER.map((k) =>
          counts[k] ? (
            <div
              key={k}
              className={STATUS_STYLE[k].cls}
              style={{ width: `${(counts[k] / total) * 100}%` }}
            />
          ) : null,
        )}
    </div>
  );
}

export function StatusLegend() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
      {STATUS_ORDER.map((k) => (
        <span key={k} className="flex items-center gap-1">
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${STATUS_STYLE[k].cls}`} />
          {STATUS_STYLE[k].label}
        </span>
      ))}
    </div>
  );
}

/** Radar : valeurs entre 0 et 1. */
export function Radar({
  axes,
  label,
}: {
  axes: readonly { label: string; value: number }[];
  label: string;
}) {
  const size = 240;
  const c = size / 2;
  const r = 78;
  const n = axes.length;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [c + Math.cos(a) * r * v, c + Math.sin(a) * r * v] as const;
  };
  const poly = (v: (i: number) => number) =>
    axes
      .map((_, i) =>
        pt(i, v(i))
          .map((x) => x.toFixed(1))
          .join(','),
      )
      .join(' ');
  return (
    <svg
      viewBox={`-40 0 ${size + 80} ${size}`}
      className="mx-auto w-full max-w-80"
      role="img"
      aria-label={label}
    >
      {[0.25, 0.5, 0.75, 1].map((s) => (
        <polygon
          key={s}
          points={poly(() => s)}
          className="fill-none stroke-slate-200 dark:stroke-slate-700"
        />
      ))}
      {axes.map((_, i) => {
        const [x, y] = pt(i, 1);
        return (
          <line
            key={i}
            x1={c}
            y1={c}
            x2={x}
            y2={y}
            className="stroke-slate-200 dark:stroke-slate-700"
          />
        );
      })}
      <polygon
        points={poly((i) => Math.max(0.02, axes[i]!.value))}
        className="fill-blue-500/25 stroke-blue-500"
        strokeWidth={2}
      />
      {axes.map((a, i) => {
        const [x, y] = pt(i, 1.32);
        return (
          <text
            key={a.label}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-slate-600 text-[10px] font-medium dark:fill-slate-300"
          >
            <tspan x={x}>{a.label}</tspan>
            <tspan x={x} dy={12} className="fill-slate-400 font-normal">
              {Math.round(a.value * 100)} %
            </tspan>
          </text>
        );
      })}
    </svg>
  );
}

/** Calendrier de régularité : colonnes = semaines, lignes = lundi → dimanche. */
export function GoalCalendar({ days }: { days: readonly CalendarDay[] }) {
  const weeks = Math.ceil(days.length / 7);
  const cell = 12;
  const gap = 3;
  const width = weeks * (cell + gap);
  return (
    <svg
      viewBox={`0 0 ${width} ${7 * (cell + gap)}`}
      className="w-full"
      role="img"
      aria-label={`Régularité : objectif atteint ${days.filter((d) => d.met).length} jours sur ${days.filter((d) => !d.future).length}`}
    >
      {days.map((d, i) => (
        <rect
          key={d.day}
          x={Math.floor(i / 7) * (cell + gap)}
          y={(i % 7) * (cell + gap)}
          width={cell}
          height={cell}
          rx={2.5}
          className={
            d.future
              ? 'fill-transparent'
              : d.met
                ? 'fill-emerald-500'
                : d.count > 0
                  ? 'fill-emerald-200 dark:fill-emerald-900'
                  : 'fill-slate-200 dark:fill-slate-800'
          }
        >
          <title>
            {d.day} : {d.count} cartes
          </title>
        </rect>
      ))}
    </svg>
  );
}
