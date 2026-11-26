/**
 * Lecture à voix haute avec la synthèse vocale du système (gratuite, hors ligne
 * sur iOS). Les fichiers audio pré-générés arriveront en phase 5.1.
 */

let cachedVoice: SpeechSynthesisVoice | null | undefined;

/** Meilleure voix anglaise disponible : américaine, « améliorée » si installée. */
function pickVoice(): SpeechSynthesisVoice | null {
  if (cachedVoice !== undefined) return cachedVoice;
  const voices = window.speechSynthesis?.getVoices() ?? [];
  if (voices.length === 0) return null; // pas encore chargées : on réessaiera
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang === 'en-US' ? 4 : 0) +
    (/enhanced|premium|neural/i.test(v.name) ? 2 : 0) +
    (v.localService ? 1 : 0);
  cachedVoice = english.sort((a, b) => score(b) - score(a))[0] ?? null;
  return cachedVoice;
}

if (typeof window !== 'undefined' && window.speechSynthesis) {
  window.speechSynthesis.addEventListener?.('voiceschanged', () => {
    cachedVoice = undefined;
  });
}

export const canSpeak = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Lit un texte anglais. rate : 0,7 / 1 / 1,2. */
export function speak(text: string, rate = 1): void {
  if (!canSpeak()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  u.rate = rate;
  const voice = pickVoice();
  if (voice) u.voice = voice;
  synth.speak(u);
}
