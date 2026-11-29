import { useRef, useState } from 'react';
import {
  backupFileName,
  BackupError,
  exportBackup,
  importBackup,
  parseBackup,
  resetProgress,
} from '../db/backup';
import { db, type Settings } from '../db/db';
import { loadSettings } from '../db/repo';
import { perfReport } from '../lib/perf';
import { card, Chip, primaryButton, Screen, secondaryButton, Toggle, TopBar } from '../ui/common';

const GOALS = [30, 50, 100, 150, 200];

interface Props {
  settings: Settings;
  onBack: () => void;
  onSettings: (patch: Partial<Settings>) => Promise<void>;
  /** Après un import ou une réinitialisation : recharger réglages et compteurs. */
  onReloaded: (settings: Settings) => void;
}

/** Partage le fichier via le menu Partager d'iOS, sinon le télécharge. */
async function shareOrDownload(file: File): Promise<boolean> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Sauvegarde FluentFlash' });
      return true;
    } catch (e) {
      // Partage annulé par l'utilisateur : ce n'est pas une sauvegarde.
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

export function SettingsScreen({ settings, onBack, onSettings, onReloaded }: Props) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const now = new Date();
      const backup = await exportBackup(db, now);
      const file = new File([JSON.stringify(backup)], backupFileName(now), {
        type: 'application/json',
      });
      if (await shareOrDownload(file)) {
        await onSettings({ lastBackupAt: now.toISOString() });
        setMessage({
          ok: true,
          text: `Sauvegarde prête : ${backup.cards.length} cartes, ${backup.reviews.length} révisions.`,
        });
      }
    } catch (e) {
      setMessage({ ok: false, text: `Export impossible : ${String(e)}` });
    } finally {
      setBusy(false);
    }
  };

  const doImport = async (file: File) => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await importBackup(db, parseBackup(await file.text()));
      onReloaded(await loadSettings(db));
      setMessage({
        ok: true,
        text: `Import terminé : ${r.cardsAdded} cartes ajoutées, ${r.cardsUpdated} mises à jour, ${r.reviewsAdded} révisions.`,
      });
    } catch (e) {
      setMessage({
        ok: false,
        text: e instanceof BackupError ? e.message : `Import impossible : ${String(e)}`,
      });
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const doReset = async () => {
    setConfirmReset(false);
    await resetProgress(db);
    onReloaded(await loadSettings(db));
    setMessage({ ok: true, text: 'Progression effacée.' });
  };

  const last = settings.lastBackupAt
    ? new Date(settings.lastBackupAt).toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : null;

  return (
    <Screen>
      <TopBar title="Réglages" onBack={onBack} />

      <section className={`${card} mt-2 p-4`} aria-label="Sauvegarde">
        <h2 className="font-semibold">Sauvegarde</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Ta progression reste sur ce téléphone. Supprimer l’app l’efface : exporte-la régulièrement
          (dans Fichiers ou iCloud Drive).
          {last ? ` Dernier export : ${last}.` : ' Aucun export pour l’instant.'}
        </p>
        <button
          type="button"
          className={`${primaryButton} mt-3`}
          disabled={busy}
          onClick={() => void doExport()}
        >
          Exporter la progression
        </button>
        <button
          type="button"
          className={`${secondaryButton} mt-2`}
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          Importer une sauvegarde
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Fichier de sauvegarde"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void doImport(f);
          }}
        />
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          L’import fusionne : pour chaque carte, la révision la plus récente gagne.
        </p>
        {message && (
          <p
            role="status"
            className={`mt-3 rounded-xl px-3 py-2 text-sm ${
              message.ok
                ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200'
                : 'bg-red-50 text-red-900 dark:bg-red-500/10 dark:text-red-200'
            }`}
          >
            {message.text}
          </p>
        )}
      </section>

      <section className={`${card} mt-4 p-4`} aria-label="Objectif quotidien">
        <h2 className="font-semibold">Objectif quotidien</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <Chip
              key={g}
              selected={settings.dailyGoalCards === g}
              onClick={() => void onSettings({ dailyGoalCards: g })}
            >
              {g} cartes
            </Chip>
          ))}
        </div>
      </section>

      <section className={`${card} mt-4 p-4`} aria-label="Préférences">
        <h2 className="mb-1 font-semibold">Préférences</h2>
        <Toggle
          label="Mode Fluidité"
          hint="Le chrono raccourcit pour une carte au fil de tes réponses rapides (jusqu’à 2 s) ; écoute à 1,2× une fois maîtrisée"
          checked={settings.fluencyMode}
          onChange={(fluencyMode) => void onSettings({ fluencyMode })}
        />
        <Toggle
          label="Vibrations"
          checked={settings.haptics}
          onChange={(haptics) => void onSettings({ haptics })}
        />
        <Toggle
          label="Lecture automatique"
          hint="Prononcer la réponse anglaise à chaque carte"
          checked={settings.autoSpeak}
          onChange={(autoSpeak) => void onSettings({ autoSpeak })}
        />
        <div className="mt-2">
          <span className="block font-medium">Thème</span>
          <div className="mt-2 flex gap-2">
            {(
              [
                ['system', 'Auto'],
                ['light', 'Clair'],
                ['dark', 'Sombre'],
              ] as const
            ).map(([t, label]) => (
              <Chip
                key={t}
                selected={settings.theme === t}
                onClick={() => void onSettings({ theme: t })}
              >
                {label}
              </Chip>
            ))}
          </div>
        </div>
      </section>

      <section className={`${card} mt-4 p-4`} aria-label="Taille du texte">
        <h2 className="font-semibold">Taille du texte</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          « Auto » suit le réglage de l’iPhone (Réglages › Luminosité et affichage › Taille du
          texte).
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(
            [
              ['auto', 'Auto'],
              ['normal', 'Normal'],
              ['large', 'Grand'],
              ['xlarge', 'Très grand'],
            ] as const
          ).map(([size, label]) => (
            <Chip
              key={size}
              selected={settings.textSize === size}
              onClick={() => void onSettings({ textSize: size })}
            >
              {label}
            </Chip>
          ))}
        </div>
      </section>

      <section className={`${card} mt-4 p-4`} aria-label="Réinitialisation">
        <h2 className="font-semibold">Réinitialisation</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Efface toutes les cartes, révisions, examens et réglages. Fais un export avant.
        </p>
        {confirmReset ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              className="min-h-12 rounded-xl bg-red-600 font-semibold text-white"
              onClick={() => void doReset()}
            >
              Tout effacer
            </button>
            <button
              type="button"
              className="min-h-12 rounded-xl bg-slate-100 font-medium dark:bg-slate-800"
              onClick={() => setConfirmReset(false)}
            >
              Annuler
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="mt-3 min-h-12 w-full rounded-xl bg-red-50 font-medium text-red-700 dark:bg-red-500/10 dark:text-red-300"
            onClick={() => setConfirmReset(true)}
          >
            Réinitialiser la progression
          </button>
        )}
      </section>

      <PerfLine />
    </Screen>
  );
}

/** Mesures de la session en cours (cibles : démarrage < 1 s, transition < 100 ms). */
function PerfLine() {
  const [r] = useState(perfReport);
  return (
    <p className="mt-4 text-center text-xs text-slate-400" aria-label="Performance">
      Démarrage : {r.startupMs === null ? '—' : `${r.startupMs} ms`}
      {r.transitions > 0 &&
        ` · transition entre cartes : ${r.medianTransitionMs} ms (médiane), ${r.maxTransitionMs} ms (max), ${r.transitions} cartes`}
    </p>
  );
}
