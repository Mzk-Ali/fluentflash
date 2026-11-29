import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { db, type Settings } from './db/db';
import { loadSettings, saveSettings } from './db/repo';
import { useOverview } from './hooks/useOverview';
import { unlockAudio } from './lib/audio';
import { maintainStorage, requestPersistentStorage } from './lib/storage';
import type { Level } from './content/schemas';
// Écrans secondaires chargés à la demande : l'accueil démarre plus vite.
const ExamFlow = lazy(() => import('./screens/Assessment').then((m) => ({ default: m.ExamFlow })));
const PlacementFlow = lazy(() =>
  import('./screens/Assessment').then((m) => ({ default: m.PlacementFlow })),
);
const Baladeur = lazy(() => import('./screens/Baladeur').then((m) => ({ default: m.Baladeur })));
const Program = lazy(() => import('./screens/Program').then((m) => ({ default: m.Program })));
const Shadowing = lazy(() => import('./screens/Shadowing').then((m) => ({ default: m.Shadowing })));
const Library = lazy(() => import('./screens/Library').then((m) => ({ default: m.Library })));
const SettingsScreen = lazy(() =>
  import('./screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen })),
);
const Stats = lazy(() => import('./screens/Stats').then((m) => ({ default: m.Stats })));
const ImageReview = lazy(() =>
  import('./screens/ImageReview').then((m) => ({ default: m.ImageReview })),
);
import { applyTextSize, applyTheme } from './lib/theme';
import { Home } from './screens/Home';
import { Modules } from './screens/Modules';
import { SessionScreen } from './screens/SessionScreen';
import { SessionSheet } from './screens/SessionSheet';
import { Summary } from './screens/Summary';
import type { SessionModule } from './session/catalog';
import type { SessionSummary } from './session/engine';
import { createFsrs, type Fsrs } from './srs/fsrs';

type Route =
  | { name: 'home' }
  | { name: 'image-review' }
  | { name: 'modules' }
  | { name: 'baladeur' }
  | { name: 'shadowing' }
  | { name: 'program' }
  | { name: 'stats' }
  | { name: 'library' }
  | { name: 'settings' }
  | { name: 'exam'; level: Level }
  | { name: 'placement' }
  | { name: 'session'; module: SessionModule; onlyKeys?: string[]; id: number }
  | { name: 'summary'; module: SessionModule; summary: SessionSummary };

/** Clé de la séance en cours : une nouvelle séance remonte l'écran à zéro. */
let sessionSeq = 0;

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [fsrs, setFsrs] = useState<Fsrs | null>(null);
  // Écran développeur : ?dev=images
  const [route, setRoute] = useState<Route>(() =>
    new URLSearchParams(window.location.search).get('dev') === 'images'
      ? { name: 'image-review' }
      : { name: 'home' },
  );
  const [sheet, setSheet] = useState<SessionModule | null>(null);
  const [version, setVersion] = useState(0);
  const overview = useOverview(settings, version);

  useEffect(() => {
    void requestPersistentStorage();
    // Entretien du stockage hors du chemin de démarrage.
    const maintenance = window.setTimeout(() => void maintainStorage(), 5000);
    void (async () => {
      const s = await loadSettings(db);
      setSettings(s);
      // Premier lancement (aucune carte) : proposer le test de placement.
      if (!s.placementDone && (await db.cards.count()) === 0)
        setRoute((r) => (r.name === 'home' ? { name: 'placement' } : r));
    })();
    void createFsrs().then(setFsrs);
    // iOS : l'audio n'est autorisé qu'après un geste ; on le débloque au premier toucher.
    const unlock = () => unlockAudio();
    document.addEventListener('pointerdown', unlock, { capture: true });
    return () => {
      window.clearTimeout(maintenance);
      document.removeEventListener('pointerdown', unlock, { capture: true });
    };
  }, []);

  useEffect(() => applyTheme(settings?.theme ?? 'system'), [settings?.theme]);
  useEffect(() => applyTextSize(settings?.textSize ?? 'auto'), [settings?.textSize]);

  // Chaque écran s'ouvre en haut de page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);

  const updateSettings = async (patch: Partial<Settings>) => {
    setSettings(await saveSettings(db, patch));
  };

  const startSession = (module: SessionModule, onlyKeys?: string[]) =>
    setRoute({ name: 'session', module, onlyKeys, id: ++sessionSeq });

  const sessionDone = (module: SessionModule) => (summary: SessionSummary) => {
    setVersion((v) => v + 1);
    setRoute({ name: 'summary', module, summary });
  };

  if (!settings || !fsrs) {
    return (
      <main className="flex h-full items-center justify-center">
        <p className="text-slate-500">FluentFlash…</p>
      </main>
    );
  }

  const home = () => setRoute({ name: 'home' });

  const screen = (): ReactNode => {
    switch (route.name) {
      case 'stats':
        return (
          <Stats
            settings={settings}
            onBack={home}
            onTargeted={(keys) => startSession('mix', keys)}
          />
        );
      case 'library':
        return (
          <Library
            onBack={() => {
              setVersion((v) => v + 1);
              home();
            }}
            onReview={(keys) => startSession('mix', keys)}
          />
        );
      case 'settings':
        return (
          <SettingsScreen
            settings={settings}
            onBack={home}
            onSettings={updateSettings}
            onReloaded={(s) => {
              setSettings(s);
              setVersion((v) => v + 1);
            }}
          />
        );
      case 'placement':
        return (
          <PlacementFlow
            settings={settings}
            onChooseLevel={async (level) => {
              await updateSettings({ level, placementDone: true });
              setVersion((v) => v + 1);
              home();
            }}
            onSkip={async () => {
              await updateSettings({ placementDone: true });
              home();
            }}
          />
        );
      case 'program':
        return (
          <Program
            settings={settings}
            onBack={home}
            onExam={(level) => setRoute({ name: 'exam', level })}
            onPlacement={() => setRoute({ name: 'placement' })}
          />
        );
      case 'exam':
        return (
          <ExamFlow
            settings={settings}
            level={route.level}
            onBack={() => {
              setVersion((v) => v + 1);
              setRoute({ name: 'program' });
            }}
            onTargeted={(keys) => startSession('mix', keys)}
          />
        );
      case 'image-review':
        return <ImageReview onBack={() => setRoute({ name: 'home' })} />;
      case 'baladeur':
        return <Baladeur settings={settings} onBack={() => setRoute({ name: 'modules' })} />;
      case 'shadowing':
        return <Shadowing settings={settings} onBack={() => setRoute({ name: 'modules' })} />;
      case 'session':
        return (
          <SessionScreen
            key={route.id}
            settings={settings}
            fsrs={fsrs}
            module={route.module}
            onlyKeys={route.onlyKeys}
            onDone={sessionDone(route.module)}
          />
        );
      case 'summary':
        return (
          <Summary
            summary={route.summary}
            onHome={() => setRoute({ name: 'home' })}
            onReplayMissed={(keys) => startSession(route.module, keys)}
          />
        );
      case 'modules':
        return (
          <>
            <Modules
              settings={settings}
              overview={overview}
              onBack={() => setRoute({ name: 'home' })}
              onPick={(module) => setSheet(module)}
              onOpen={(screen) =>
                setRoute(screen === 'baladeur' ? { name: 'baladeur' } : { name: 'shadowing' })
              }
            />
            {sheet && (
              <SessionSheet
                settings={settings}
                module={sheet}
                onClose={() => setSheet(null)}
                onStart={async (patch) => {
                  await updateSettings(patch);
                  setSheet(null);
                  startSession(sheet);
                }}
              />
            )}
          </>
        );
      default:
        return (
          <Home
            settings={settings}
            overview={overview}
            onSettings={(patch) => void updateSettings(patch)}
            onDailySession={() => startSession('mix')}
            onModules={() => setRoute({ name: 'modules' })}
            onProgram={() => setRoute({ name: 'program' })}
            onStats={() => setRoute({ name: 'stats' })}
            onLibrary={() => setRoute({ name: 'library' })}
            onSettingsScreen={() => setRoute({ name: 'settings' })}
            onDismissWeekly={(week) => void updateSettings({ weeklyReportSeen: week })}
          />
        );
    }
  };

  return <Suspense fallback={<Loading />}>{screen()}</Suspense>;
}

function Loading() {
  return (
    <main className="flex h-full items-center justify-center">
      <p className="text-slate-500">FluentFlash…</p>
    </main>
  );
}
