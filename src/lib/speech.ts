/**
 * Synthèse vocale du système (secours quand un fichier audio manque, et
 * lecture du français dans le mode Baladeur).
 */

const cachedVoice: Record<string, SpeechSynthesisVoice | null | undefined> = {};

/** Meilleure voix disponible pour une langue ; « améliorée » si installée. */
function pickVoice(lang: 'en-US' | 'fr-FR'): SpeechSynthesisVoice | null {
  if (cachedVoice[lang] !== undefined) return cachedVoice[lang]!;
  const voices = window.speechSynthesis?.getVoices() ?? [];
  if (voices.length === 0) return null; // pas encore chargées : on réessaiera
  const prefix = lang.slice(0, 2);
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang === lang ? 4 : 0) +
    (/enhanced|premium|neural/i.test(v.name) ? 2 : 0) +
    (v.localService ? 1 : 0);
  cachedVoice[lang] =
    voices
      .filter((v) => v.lang.toLowerCase().startsWith(prefix))
      .sort((a, b) => score(b) - score(a))[0] ?? null;
  return cachedVoice[lang]!;
}

if (typeof window !== 'undefined' && window.speechSynthesis) {
  window.speechSynthesis.addEventListener?.('voiceschanged', () => {
    delete cachedVoice['en-US'];
    delete cachedVoice['fr-FR'];
  });
}

export const canSpeak = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Lit un texte ; la promesse se résout à la fin de la lecture. */
export function speak(text: string, rate = 1, lang: 'en-US' | 'fr-FR' = 'en-US'): Promise<void> {
  if (!canSpeak()) return Promise.resolve();
  const synth = window.speechSynthesis;
  synth.cancel();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = rate;
    const voice = pickVoice(lang);
    if (voice) u.voice = voice;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    synth.speak(u);
  });
}

export function stopSpeaking(): void {
  if (canSpeak()) window.speechSynthesis.cancel();
}
