/** Phase 8 : taille du texte, thème, mode Fluidité, niveau suivant, performance. */
import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from './App';
import a1Words from './data/words/A1.json';
import { db } from './db/db';
import { saveSettings } from './db/repo';
import { applyTextSize, applyTheme } from './lib/theme';
import { markCardShown, markGrade, markHomeReady, perfReport } from './lib/perf';
import type { CardState } from './srs/types';

const mastered = (id: string): CardState => ({
  key: `${id}|fr-en`,
  entryId: id,
  direction: 'fr-en',
  level: 'A1',
  module: 'word',
  fsrs: {
    cardId: id,
    stability: 40,
    stabilityFast: 0,
    difficulty: 4,
    state: 2,
    scheduleStatus: '',
    dueAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    lastReviewAt: new Date().toISOString(),
    reps: 6,
    lapses: 0,
    scheduledDays: 30,
    learningStep: 0,
  },
  lastLatencies: [900, 1000, 1100],
  lapses: 0,
  starred: false,
  suspended: false,
  firstSeen: new Date(Date.now() - 60 * 86_400_000).toISOString(),
});

beforeEach(async () => {
  await Promise.all([db.cards.clear(), db.reviews.clear(), db.settings.clear()]);
  await saveSettings(db, { placementDone: true, lastBackupAt: new Date().toISOString() });
});

describe('taille du texte et thème', () => {
  it('Auto suit iOS ; les autres tailles fixent la base en %', () => {
    applyTextSize('auto');
    expect(document.documentElement.classList.contains('dynamic-type')).toBe(true);
    expect(document.documentElement.style.fontSize).toBe('');
    applyTextSize('xlarge');
    expect(document.documentElement.classList.contains('dynamic-type')).toBe(false);
    expect(document.documentElement.style.fontSize).toBe('125%');
    applyTextSize('normal');
    expect(document.documentElement.style.fontSize).toBe('100%');
  });

  it('thème sombre : classe, contrôles natifs et barre système', () => {
    applyTheme('dark');
    const root = document.documentElement;
    expect(root.classList.contains('dark')).toBe(true);
    expect(root.style.colorScheme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')!.getAttribute('content')).toBe(
      '#0b1120',
    );
    applyTheme('light');
    expect(root.classList.contains('dark')).toBe(false);
    expect(document.querySelector('meta[name="theme-color"]')!.getAttribute('content')).toBe(
      '#f8fafc',
    );
  });

  it('réglages : taille du texte et mode Fluidité', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Réglages' }));
    const sizes = await screen.findByRole('region', { name: 'Taille du texte' });
    fireEvent.click(within(sizes).getByRole('button', { name: 'Grand' }));
    await waitFor(() => expect(document.documentElement.style.fontSize).toBe('112.5%'));
    expect((await db.settings.get('me'))!.textSize).toBe('large');
    fireEvent.click(screen.getByRole('checkbox', { name: /Mode Fluidité/ }));
    await waitFor(async () => expect((await db.settings.get('me'))!.fluencyMode).toBe(true));
  });
});

describe('mode Fluidité en séance', () => {
  it('chrono raccourci affiché sur une carte révisée vite', async () => {
    await saveSettings(db, { fluencyMode: true });
    // Carte due maintenant, 3 réussites rapides : 5 s × 0,85³ ≈ 3,1 s.
    await db.cards.put({ ...mastered('w_a1_0002'), starred: true });
    render(<App />);
    // Séance limitée à cette carte : Bibliothèque › Réviser les étoilées.
    fireEvent.click(await screen.findByRole('button', { name: 'Bibliothèque' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Réviser les étoilées (1)' }));
    expect(await screen.findByLabelText(/Mode Fluidité : chrono de 3,1 s/)).toBeInTheDocument();
  });
});

describe('niveau suivant', () => {
  it('proposé quand 80 % des mots sont vus et 60 % maîtrisés', async () => {
    const ids = (a1Words as { id: string }[]).map((w) => w.id);
    await db.cards.bulkPut(ids.slice(0, Math.ceil(ids.length * 0.8)).map(mastered));
    render(<App />);
    const banner = await screen.findByRole('region', { name: 'Niveau suivant' });
    expect(within(banner).getByText(/Prêt pour le niveau A2/)).toBeInTheDocument();
    fireEvent.click(within(banner).getByRole('button', { name: 'Passer en A2' }));
    await waitFor(async () => {
      const s = (await db.settings.get('me'))!;
      expect(s.level).toBe('A2');
      expect(s.includeLowerLevels).toBe(true);
    });
  });

  it('pas proposé en début de niveau', async () => {
    await db.cards.bulkPut([mastered('w_a1_0001')]);
    render(<App />);
    await screen.findByRole('button', { name: /Séance du jour/ });
    expect(screen.queryByRole('region', { name: 'Niveau suivant' })).not.toBeInTheDocument();
  });
});

describe('repères de performance', () => {
  it('mesure le démarrage et les transitions', () => {
    markHomeReady();
    markGrade();
    markCardShown();
    markGrade();
    markCardShown();
    const r = perfReport();
    expect(r.startupMs).not.toBeNull();
    expect(r.transitions).toBeGreaterThanOrEqual(2);
    expect(r.medianTransitionMs).not.toBeNull();
  });
});
