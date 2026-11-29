import type { ReactNode } from 'react';

export function Screen({ children }: { children: ReactNode }) {
  return (
    <main className="safe-area flex min-h-full flex-col">
      <div className="anim-fade-in mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-4 pb-6">
        {children}
      </div>
    </main>
  );
}

export function TopBar({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  return (
    <header className="flex min-h-12 items-center gap-2">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label="Retour"
          className="-ml-2 flex h-12 w-12 items-center justify-center rounded-full text-2xl active:bg-slate-200 dark:active:bg-slate-800"
        >
          ‹
        </button>
      )}
      <h1 className="flex-1 text-xl font-bold tracking-tight">{title}</h1>
      {right}
    </header>
  );
}

/** Anneau de progression (0 → 1). */
export function Ring({
  value,
  size = 56,
  children,
}: {
  value: number;
  size?: number;
  children?: ReactNode;
}) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={6}
          className="fill-none stroke-slate-200 dark:stroke-slate-700"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, Math.max(0, value)))}
          className="fill-none stroke-blue-500"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

export function Chip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors ${
        selected
          ? 'bg-blue-600 text-white'
          : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-sm text-slate-500 dark:text-slate-400">{hint}</span>}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-slate-300 transition-colors before:block before:h-5 before:w-5 before:translate-x-0.5 before:translate-y-0.5 before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-blue-600 checked:before:translate-x-5.5 dark:bg-slate-700"
      />
    </label>
  );
}

export const primaryButton =
  'flex min-h-14 w-full items-center justify-center rounded-2xl bg-blue-600 px-4 text-lg font-semibold text-white active:bg-blue-700 disabled:opacity-40';
export const secondaryButton =
  'flex min-h-14 w-full items-center justify-center rounded-2xl bg-slate-200 px-4 text-lg font-semibold text-slate-900 active:bg-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:active:bg-slate-700';
export const card =
  'rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800';
