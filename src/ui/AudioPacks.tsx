import { useEffect, useState } from 'react';
import type { Level } from '../content/schemas';
import { downloadPack, formatMb, packStatus, type PackStatus } from '../lib/audioPacks';
import { card } from './common';

/** Ligne « audio hors ligne » d'un niveau : état et téléchargement du pack. */
function PackRow({ level }: { level: Level }) {
  const [status, setStatus] = useState<PackStatus | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    void packStatus(level).then(setStatus);
  }, [level]);

  if (!status) return null;
  const complete = status.cached >= status.total;

  const download = async () => {
    setError(false);
    setProgress(0);
    try {
      await downloadPack(level, (done, total) => setProgress(done / total));
    } catch {
      setError(true);
    }
    setProgress(null);
    setStatus(await packStatus(level));
  };

  return (
    <div className="flex items-center gap-3 py-2">
      <span className="w-8 font-semibold">{level}</span>
      <span className="flex-1 text-sm text-slate-500 dark:text-slate-400">
        {progress !== null ? (
          <span className="block h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <span
              className="block h-full bg-blue-500 transition-[width]"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </span>
        ) : complete ? (
          '✓ disponible hors ligne'
        ) : (
          `${status.total} sons · ${formatMb(status.bytes)}${status.cached ? ` · ${status.cached} déjà en cache` : ''}`
        )}
        {error && <span className="block text-red-600">Échec : vérifie la connexion.</span>}
      </span>
      {!complete && progress === null && (
        <button
          type="button"
          onClick={() => void download()}
          className="min-h-11 rounded-full bg-blue-600 px-4 text-sm font-semibold text-white active:bg-blue-700"
        >
          Télécharger
        </button>
      )}
    </div>
  );
}

/** Packs audio des niveaux choisis (section 1 : téléchargés quand on choisit le niveau). */
export function AudioPacks({ levels }: { levels: Level[] }) {
  return (
    <section className={`${card} mt-4 px-4 py-2`} aria-label="Audio hors ligne">
      <h2 className="pt-1 text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
        🔊 Audio hors ligne
      </h2>
      {levels.map((l) => (
        <PackRow key={l} level={l} />
      ))}
    </section>
  );
}
