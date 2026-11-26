import { useEffect, useState } from 'react';
import { applyTheme } from './lib/theme';
import { requestPersistentStorage } from './lib/storage';
import { isStandalone } from './lib/pwa';

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function StatusRow({ label, ok, value }: { label: string; ok: boolean; value: string }) {
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <span className="text-slate-600 dark:text-slate-400">{label}</span>
      <span
        className={`rounded-full px-3 py-1 text-sm font-medium ${
          ok
            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
            : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
        }`}
      >
        {value}
      </span>
    </li>
  );
}

export default function App() {
  const online = useOnline();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const standalone = isStandalone();

  useEffect(() => applyTheme('system'), []);
  useEffect(() => {
    requestPersistentStorage().then(setPersisted);
  }, []);

  return (
    <main className="safe-area flex min-h-full flex-col">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
        <header className="flex items-center gap-3">
          <img
            src={`${import.meta.env.BASE_URL}icon-192.png`}
            alt=""
            className="h-12 w-12 rounded-xl"
          />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Hello FluentFlash</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">Phase 0 — socle PWA</p>
          </div>
        </header>

        <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
          <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            Vérifications
          </h2>
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            <StatusRow
              label="Mode d'affichage"
              ok={standalone}
              value={standalone ? 'Plein écran' : 'Navigateur'}
            />
            <StatusRow label="Réseau" ok={!online} value={online ? 'En ligne' : 'Hors ligne ✓'} />
            <StatusRow
              label="Stockage persistant"
              ok={persisted === true}
              value={persisted === null ? '…' : persisted ? 'Accordé' : 'Non accordé'}
            />
          </ul>
        </section>

        <p className="mt-6 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          Pour tester : installe l'app via Safari → Partager → « Sur l'écran d'accueil », ouvre-la
          une fois en ligne, puis active le mode avion et relance-la.
        </p>

        <div className="mt-auto pt-8">
          <button
            type="button"
            className="min-h-14 w-full rounded-2xl bg-blue-600 text-lg font-semibold text-white active:bg-blue-700"
            onClick={() => navigator.vibrate?.(30)}
          >
            Commencer (bientôt)
          </button>
        </div>
      </div>
    </main>
  );
}
