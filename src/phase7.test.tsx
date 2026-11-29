/** Phase 7 : Statistiques, Bibliothèque, Réglages (sauvegarde), bilan et rappel. */
import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { db } from './db/db';
import { saveSettings } from './db/repo';
import type { CardState, ReviewLog } from './srs/types';

const KEY = 'w_a1_0002|fr-en'; // « tu / vous » → you

const seedCard = (p: Partial<CardState> = {}): CardState => ({
  key: KEY,
  entryId: 'w_a1_0002',
  direction: 'fr-en',
  level: 'A1',
  module: 'word',
  fsrs: {
    cardId: KEY,
    stability: 2,
    stabilityFast: 0,
    difficulty: 6,
    state: 3,
    scheduleStatus: '',
    dueAt: new Date(Date.now() + 86_400_000).toISOString(),
    lastReviewAt: new Date().toISOString(),
    reps: 3,
    lapses: 2,
    scheduledDays: 1,
    learningStep: 0,
  },
  lastLatencies: [1500],
  lapses: 2,
  starred: false,
  suspended: false,
  firstSeen: new Date(Date.now() - 10 * 86_400_000).toISOString(),
  ...p,
});

const log = (daysAgo: number, grade: ReviewLog['grade']): ReviewLog => ({
  key: KEY,
  ts: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  grade,
  latencyMs: grade === 'again' ? 900 : 1500,
  timerMs: 5000,
  sessionId: 's',
});

beforeEach(async () => {
  await Promise.all([db.cards.clear(), db.reviews.clear(), db.settings.clear()]);
  await saveSettings(db, { placementDone: true });
  await db.cards.put(seedCard());
  await db.reviews.bulkAdd([log(9, 'again'), log(8, 'again'), log(1, 'good')]);
});

describe('Statistiques', () => {
  it('vocabulaire actif, points faibles, séance ciblée', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Statistiques' }));
    const vocab = await screen.findByRole('region', { name: 'Vocabulaire actif' });
    expect(within(vocab).getByText('0')).toBeInTheDocument();
    const weak = await screen.findByRole('region', { name: 'Points faibles' });
    expect(within(weak).getByText('tu / vous')).toBeInTheDocument();
    // 2 échecs sur 3 révisions → 67 %.
    expect(within(weak).getByText('67 % ratées')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Prévisions (14 jours)' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Compétences du niveau A1/ })).toBeInTheDocument();
    fireEvent.click(within(weak).getByRole('button', { name: 'Séance ciblée (1)' }));
    expect(await screen.findByRole('button', { name: /Terminer/ })).toBeInTheDocument();
  });
});

describe('Bibliothèque', () => {
  it('recherche sans accents, étoile, astuce mémo, révision des étoilées', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bibliothèque' }));
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Rechercher' }), {
      target: { value: 'TU / VOUS' },
    });
    const row = await screen.findByRole('button', { name: /tu \/ vous/ });
    expect(row).toHaveTextContent('en apprentissage');
    fireEvent.click(row);
    fireEvent.click(screen.getByRole('button', { name: '☆ Étoile' }));
    await waitFor(async () => expect((await db.cards.get(KEY))!.starred).toBe(true));
    fireEvent.change(screen.getByLabelText('Astuce mémo'), {
      target: { value: 'you = tu ET vous' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer l’astuce' }));
    await waitFor(async () => expect((await db.cards.get(KEY))!.note).toBe('you = tu ET vous'));
    fireEvent.click(screen.getByRole('button', { name: 'Suspendre' }));
    await waitFor(async () => expect((await db.cards.get(KEY))!.suspended).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Reprendre' }));
    await waitFor(async () => expect((await db.cards.get(KEY))!.suspended).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Réviser les étoilées (1)' }));
    // L'astuce s'affiche sur la réponse.
    fireEvent.click(await screen.findByRole('button', { name: /Je l'ai/ }));
    expect(await screen.findByText('you = tu ET vous')).toBeInTheDocument();
  });

  it('réinitialiser une carte (avec confirmation)', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bibliothèque' }));
    fireEvent.change(await screen.findByRole('searchbox', { name: 'Rechercher' }), {
      target: { value: 'tu / vous' },
    });
    fireEvent.click(await screen.findByRole('button', { name: /tu \/ vous/ }));
    fireEvent.click(screen.getByRole('button', { name: /Réinitialiser/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Oui, réinitialiser' }));
    await waitFor(async () => expect(await db.cards.get(KEY)).toBeUndefined());
  });
});

describe('Réglages et sauvegarde', () => {
  it('rappel sur l’accueil, export, import', async () => {
    const createObjectURL = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    render(<App />);
    // Aucun export encore : rappel.
    fireEvent.click(await screen.findByRole('button', { name: /Pense à sauvegarder/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Exporter la progression' }));
    expect(await screen.findByRole('status')).toHaveTextContent('1 cartes, 3 révisions');
    expect(createObjectURL).toHaveBeenCalled();
    expect((await db.settings.get('me'))!.lastBackupAt).not.toBeNull();

    const backup = {
      app: 'fluentflash',
      version: 1,
      exportedAt: new Date().toISOString(),
      cards: [seedCard({ key: 'w_a1_0001|fr-en', entryId: 'w_a1_0001' })],
      reviews: [{ ...log(2, 'good'), key: 'w_a1_0001|fr-en' }],
      sessions: [],
      settings: {},
      discovered: [],
      exposures: [],
      exams: [],
    };
    const file = new File([JSON.stringify(backup)], 'b.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('Fichier de sauvegarde'), { target: { files: [file] } });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Import terminé : 1 cartes ajoutées, 0 mises à jour, 1 révisions.',
      ),
    );
    expect(await db.cards.count()).toBe(2);

    // Retour à l'accueil : plus de rappel.
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    await screen.findByRole('button', { name: /Séance du jour/ });
    expect(screen.queryByRole('button', { name: /Pense à sauvegarder/ })).not.toBeInTheDocument();
  });

  it('refuse un fichier qui n’est pas une sauvegarde', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Réglages' }));
    const file = new File(['{"hello":1}'], 'x.json', { type: 'application/json' });
    fireEvent.change(await screen.findByLabelText('Fichier de sauvegarde'), {
      target: { files: [file] },
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      "Ce fichier n'est pas une sauvegarde FluentFlash.",
    );
  });
});

describe('Bilan hebdo', () => {
  it('affiché sur l’accueil, puis fermé', async () => {
    // Révisions il y a 1, 8 et 9 jours : quel que soit le jour de la semaine,
    // au moins l'une tombe dans la semaine écoulée (lundi → dimanche précédents).
    render(<App />);
    const report = await screen.findByRole('region', { name: 'Bilan de la semaine' });
    expect(within(report).getByText(/révisions/)).toBeInTheDocument();
    fireEvent.click(within(report).getByRole('button', { name: 'Fermer le bilan' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Bilan de la semaine' })).not.toBeInTheDocument(),
    );
    expect((await db.settings.get('me'))!.weeklyReportSeen).not.toBeNull();
  });
});
