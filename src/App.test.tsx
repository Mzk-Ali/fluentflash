import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';
import { db } from './db/db';

/** Attend la question suivante, en validant une éventuelle fiche découverte. */
async function nextQuestion() {
  const btn = await screen.findByRole('button', { name: /Je l'ai|Compris/ });
  if (/Compris/.test(btn.textContent ?? '')) {
    fireEvent.click(btn);
    return screen.findByRole('button', { name: /Je l'ai/ });
  }
  return btn;
}

describe('App — parcours', () => {
  it('accueil → séance → réponses → annuler → terminer → résumé', async () => {
    render(<App />);

    // Accueil
    const start = await screen.findByRole('button', { name: /Séance du jour/ });
    await waitFor(() => expect(start).toBeEnabled());
    expect(screen.getByRole('button', { name: /A1/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /C2/ })).toBeDisabled();
    fireEvent.click(start);

    // 1re carte, puis « Je l'ai »
    fireEvent.click(await nextQuestion());
    fireEvent.click(await screen.findByRole('button', { name: /Trouvé/ }));

    // 2e carte : ratée
    fireEvent.click(await nextQuestion());
    fireEvent.click(await screen.findByRole('button', { name: /Raté/ }));
    await nextQuestion();
    await waitFor(async () => expect(await db.reviews.count()).toBe(2));

    // Annuler la dernière note : retour à la réponse de la 2e carte
    fireEvent.click(screen.getByRole('button', { name: /Annuler/ }));
    await screen.findByRole('button', { name: /Trouvé/ });
    await waitFor(async () => expect(await db.reviews.count()).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: /Trouvé/ }));
    await nextQuestion();

    // Terminer : résumé
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Terminer/ }));
    });
    expect(await screen.findByText('Séance terminée')).toBeInTheDocument();
    expect(screen.getByText('100 %')).toBeInTheDocument();
    expect(await db.sessions.count()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Accueil' }));
    expect(await screen.findByText(/2 \/ 100 cartes/)).toBeInTheDocument();
  });

  it('ouvre les réglages de séance depuis le choix du module', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Choisir un module/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Mots/ }));
    expect(await screen.findByRole('dialog', { name: 'Réglages de séance' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'EN → FR' }));
    fireEvent.click(screen.getByRole('button', { name: 'Commencer' }));
    expect(await screen.findByText(/Anglais → français/)).toBeInTheDocument();
    expect((await db.settings.get('me'))!.direction).toBe('en-fr');
  });

  it('Images : une image, puis le mot anglais', async () => {
    const { container } = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Choisir un module/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Images/ }));
    expect(screen.queryByRole('button', { name: 'EN → FR' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Commencer' }));
    expect(await screen.findByText(/Image → anglais/)).toBeInTheDocument();
    const img = container.querySelector('img[src*="images/w_"]');
    expect(img).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Je l'ai/ }));
    expect(await screen.findByRole('button', { name: /Trouvé/ })).toBeInTheDocument();
  });

  it('Sentence builders : fiche découverte puis mini-phrase', async () => {
    await db.discovered.clear();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Choisir un module/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Sentence builders/ }));
    // Pas de choix de sens pour les builders.
    expect(screen.queryByRole('button', { name: 'EN → FR' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Commencer' }));
    expect(await screen.findByText('Nouvelle structure')).toBeInTheDocument();
    expect(screen.queryByTestId('timer')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Compris/ }));
    expect(await screen.findByText(/Dis-le à voix haute/)).toBeInTheDocument();
    expect(screen.getByTestId('timer')).toBeInTheDocument();
    expect(await db.discovered.count()).toBe(1);
  });
});
