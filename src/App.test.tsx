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
  it('Séance du jour : démarre sur une carte', async () => {
    const { unmount } = render(<App />);
    const start = await screen.findByRole('button', { name: /Séance du jour/ });
    await waitFor(() => expect(start).toBeEnabled());
    expect(screen.getByRole('button', { name: /A1/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /C2/ })).toBeDisabled();
    expect(screen.getByRole('region', { name: 'Audio hors ligne' })).toBeInTheDocument();
    fireEvent.click(start);
    expect(await screen.findByRole('button', { name: /Terminer/ })).toBeInTheDocument();
    unmount();
  });

  it('Mots : séance → réponses → annuler → terminer → résumé', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Choisir un module/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Mots/ }));
    fireEvent.click(screen.getByRole('button', { name: 'FR → EN' }));
    fireEvent.click(screen.getByRole('button', { name: 'Commencer' }));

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

  it('Prononciation : paire minimale, choix, verdict, Suivant', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Choisir un module/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Prononciation/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Paires minimales' }));
    fireEvent.click(screen.getByRole('button', { name: 'Commencer' }));
    expect(await screen.findByText(/Quel mot entends-tu/)).toBeInTheDocument();
    const reviews = await db.reviews.count();
    // Les deux mots de la paire sont des boutons en anglais ; on choisit le premier.
    fireEvent.click(document.querySelector('button[lang="en"]')!);
    expect(await screen.findByText(/Bien entendu|Ce n’était pas ce mot/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    await waitFor(async () => expect(await db.reviews.count()).toBe(reviews + 1));
  });

  it('Écoute : dictée avec tolérance', async () => {
    await db.settings.update('me', {
      listeningOnly: true,
      dictation: true,
      listeningSource: 'word',
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Choisir un module/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Écoute/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Commencer' }));
    const input = await screen.findByRole('textbox', { name: 'Ce que tu entends' });
    fireEvent.change(input, { target: { value: 'zzz' } });
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }));
    expect(await screen.findByText(/zzz/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Réécouter/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Raté/ })).toBeInTheDocument();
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
