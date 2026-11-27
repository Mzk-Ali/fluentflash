import { useEffect, useState } from 'react';
import { db, type Settings } from './db/db';
import { loadSettings, saveSettings } from './db/repo';
import { useOverview } from './hooks/useOverview';
import { unlockAudio } from './lib/audio';
import { requestPersistentStorage } from './lib/storage';
import { Baladeur } from './screens/Baladeur';
import { Shadowing } from './screens/Shadowing';
import { applyTheme } from './lib/theme';
import { Home } from './screens/Home';
import { ImageReview } from './screens/ImageReview';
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
  | { name: 'session'; module: SessionModule; onlyKeys?: string[]; id: number }
  | { name: 'summary'; module: SessionModule; summary: SessionSummary };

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
    void loadSettings(db).then(setSettings);
    void createFsrs().then(setFsrs);
    // iOS : l'audio n'est autorisé qu'après un geste ; on le débloque au premier toucher.
    const unlock = () => unlockAudio();
    document.addEventListener('pointerdown', unlock, { capture: true });
    return () => document.removeEventListener('pointerdown', unlock, { capture: true });
  }, []);

  useEffect(() => applyTheme(settings?.theme ?? 'system'), [settings?.theme]);

  // Chaque écran s'ouvre en haut de page.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);

  const updateSettings = async (patch: Partial<Settings>) => {
    setSettings(await saveSettings(db, patch));
  };

  const startSession = (module: SessionModule, onlyKeys?: string[]) =>
    setRoute({ name: 'session', module, onlyKeys, id: Date.now() });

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

  switch (route.name) {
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
        />
      );
  }
}
