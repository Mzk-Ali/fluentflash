import { defText } from '../session/catalog';
import type { SessionSummary } from '../session/engine';
import { card, primaryButton, Screen, secondaryButton } from '../ui/common';

interface Props {
  summary: SessionSummary;
  onHome: () => void;
  onReplayMissed: (keys: string[]) => void;
}

export function Summary({ summary, onHome, onReplayMissed }: Props) {
  const { answered, correct, avgLatencyMs, newCards, missed, mastered } = summary;
  const score = answered ? Math.round((correct / answered) * 100) : 0;

  if (answered === 0) {
    return (
      <Screen>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <span className="text-5xl" aria-hidden>
            ✅
          </span>
          <h1 className="text-2xl font-bold">Rien à réviser</h1>
          <p className="text-slate-500 dark:text-slate-400">
            Aucune carte due ni nouvelle pour ces réglages. Reviens plus tard, ou change de niveau.
          </p>
        </div>
        <button type="button" className={primaryButton} onClick={onHome}>
          Accueil
        </button>
      </Screen>
    );
  }

  return (
    <Screen>
      <h1 className="py-2 text-2xl font-bold">Séance terminée</h1>
      <div className="mt-2 grid grid-cols-3 gap-3 text-center">
        <Stat label="réussite" value={`${score} %`} />
        <Stat
          label="temps moyen"
          value={
            avgLatencyMs === null ? '—' : `${(avgLatencyMs / 1000).toFixed(1).replace('.', ',')} s`
          }
        />
        <Stat label="cartes" value={String(answered)} />
      </div>
      <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
        {newCards} nouvelle{newCards > 1 ? 's' : ''} carte{newCards > 1 ? 's' : ''} découverte
        {newCards > 1 ? 's' : ''}.
      </p>

      {mastered.length > 0 && (
        <section className={`${card} mt-4 p-4`}>
          <h2 className="font-semibold">🏆 Passées en « maîtrisé »</h2>
          <p className="mt-1 text-sm">{mastered.map((d) => defText(d).en).join(', ')}</p>
        </section>
      )}

      {missed.length > 0 && (
        <section className={`${card} mt-4 p-4`}>
          <h2 className="font-semibold">À retravailler ({missed.length})</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {missed.map((d) => (
              <li key={d.key} className="flex justify-between gap-3 py-2">
                <span>{defText(d).fr}</span>
                <span lang="en" className="text-right font-medium">
                  {defText(d).en}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-auto flex flex-col gap-3 pt-6">
        {missed.length > 0 && (
          <button
            type="button"
            className={primaryButton}
            onClick={() => onReplayMissed(summary.missedKeys)}
          >
            Rejouer les ratées
          </button>
        )}
        <button
          type="button"
          className={missed.length ? secondaryButton : primaryButton}
          onClick={onHome}
        >
          Accueil
        </button>
      </div>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={`${card} py-3`}>
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
    </div>
  );
}
