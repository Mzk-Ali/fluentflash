import { useEffect, useState } from 'react';
import { db, type Settings } from './db/db';
import { loadSettings, saveSettings } from './db/repo';
import { useOverview } from './hooks/useOverview';
import { requestPersistentStorage } from './lib/storage';
import { applyTheme } from './lib/theme';
import { Home } from './screens/Home';
import { Modules } from './screens/Modules';
import { SessionScreen } from './screens/SessionScreen';
import { SessionSheet } from './screens/SessionSheet';
import { Summary } from './screens/Summary';
import type { SessionSummary } from './session/engine';
import { createFsrs, type Fsrs } from './srs/fsrs';

type Route =
  | { name: 'home' }
  | { name: 'modules' }
  | { name: 'session'; onlyKeys?: string[]; id: number }
  | { name: 'summary'; summary: SessionSummary };

export default function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [fsrs, setFsrs] = useState<Fsrs | null>(null);
  const [route, setRoute] = useState<Route>({ name: 'home' });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [version, setVersion] = useState(0);
  const overview = useOverview(settings, version);

  useEffect(() => {
    void requestPersistentStorage();
    void loadSettings(db).then(setSettings);
    void createFsrs().then(setFsrs);
  }, []);

  useEffect(() => applyTheme(settings?.theme ?? 'system'), [settings?.theme]);

  // Chaque écran s'ouvre en haut de page.
  useEffect(() => window.scrollTo(0, 0), [route]);

  const updateSettings = async (patch: Partial<Settings>) => {
    setSettings(await saveSettings(db, patch));
  };

  const startSession = (onlyKeys?: string[]) =>
    setRoute({ name: 'session', onlyKeys, id: Date.now() });

  const sessionDone = (summary: SessionSummary) => {
    setVersion((v) => v + 1);
    setRoute({ name: 'summary', summary });
  };

  if (!settings || !fsrs) {
    return (
      <main className="flex h-full items-center justify-center">
        <p className="text-slate-500">FluentFlash…</p>
      </main>
    );
  }

  switch (route.name) {
    case 'session':
      return (
        <SessionScreen
          key={route.id}
          settings={settings}
          fsrs={fsrs}
          onlyKeys={route.onlyKeys}
          onDone={sessionDone}
        />
      );
    case 'summary':
      return (
        <Summary
          summary={route.summary}
          onHome={() => setRoute({ name: 'home' })}
          onReplayMissed={(keys) => startSession(keys)}
        />
      );
    case 'modules':
      return (
        <>
          <Modules
            settings={settings}
            overview={overview}
            onBack={() => setRoute({ name: 'home' })}
            onPick={() => setSheetOpen(true)}
          />
          {sheetOpen && (
            <SessionSheet
              settings={settings}
              onClose={() => setSheetOpen(false)}
              onStart={async (patch) => {
                await updateSettings(patch);
                setSheetOpen(false);
                startSession();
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
          onDailySession={() => startSession()}
          onModules={() => setRoute({ name: 'modules' })}
        />
      );
  }
}
