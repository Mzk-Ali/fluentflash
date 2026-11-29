/**
 * Lecture audio (section 1, « Audio »).
 *
 * - Un unique élément <audio> réutilisé. iOS n'autorise la lecture qu'après un
 *   geste : `unlockAudio()` est appelé au premier toucher.
 * - Les clips sont lus depuis le Cache Storage (`fluentflash-audio`) : un clip
 *   joué une fois, ou un pack de niveau téléchargé, reste disponible hors ligne.
 *   On passe par un Blob (URL objet) plutôt que par le service worker : Safari
 *   demande les fichiers audio par plages d'octets, mal gérées hors ligne.
 * - Vitesse réglable sans changer la hauteur de la voix.
 * - Secours : si le fichier manque, voix du système.
 */
import REVISIONS from '../data/audio/revisions.json';
import { speak, stopSpeaking } from './speech';

export const AUDIO_CACHE = 'fluentflash-audio';

export interface Clip {
  /** Chemin relatif (ex. audio/en_US/w_a1_0001.mp3), ou null s'il n'y a pas de fichier. */
  src: string | null;
  /** Texte anglais, lu par la voix du système si le fichier manque. */
  text: string;
}

let el: HTMLAudioElement | null = null;
let unlocked = false;
/** Incrémenté à chaque nouvelle lecture : une lecture plus ancienne s'arrête. */
let generation = 0;
const objectUrls = new Map<string, string>();

function element(): HTMLAudioElement {
  if (!el) {
    el = new Audio();
    el.preload = 'auto';
    const e = el as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean };
    e.preservesPitch = true;
    e.webkitPreservesPitch = true;
  }
  return el;
}

/** Une fraction de seconde de silence (WAV) pour débloquer l'audio sur iOS. */
const SILENCE =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

/** À appeler dans un gestionnaire de toucher : autorise les lectures suivantes. */
export function unlockAudio(): void {
  if (unlocked || typeof window === 'undefined') return;
  unlocked = true;
  const a = element();
  a.src = SILENCE;
  void a.play().catch(() => {
    unlocked = false;
  });
  // Débloque aussi la synthèse vocale (secours).
  if ('speechSynthesis' in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(''));
}

/**
 * URL du clip, avec son numéro de révision s'il a été refait : la clé de cache
 * change, l'ancienne version n'est plus rejouée (et `pruneAudioCache` la retire).
 */
export const absoluteUrl = (src: string): string => {
  const rev = (REVISIONS as Record<string, number>)[src];
  const url = new URL(`${import.meta.env.BASE_URL}${src}`, window.location.href);
  if (rev) url.searchParams.set('r', String(rev));
  return url.href;
};

/** Le clip depuis le cache, sinon le réseau (et on le garde en cache). */
async function objectUrlFor(src: string): Promise<string | null> {
  const known = objectUrls.get(src);
  if (known) return known;
  const url = absoluteUrl(src);
  try {
    const cache = 'caches' in window ? await caches.open(AUDIO_CACHE) : null;
    let res = await cache?.match(url);
    if (!res) {
      const fresh = await fetch(url);
      if (!fresh.ok) return null;
      await cache?.put(url, fresh.clone());
      res = fresh;
    }
    const objectUrl = URL.createObjectURL(await res.blob());
    if (objectUrls.size > 60) {
      const [oldKey, oldUrl] = objectUrls.entries().next().value!;
      URL.revokeObjectURL(oldUrl);
      objectUrls.delete(oldKey);
    }
    objectUrls.set(src, objectUrl);
    return objectUrl;
  } catch {
    return null;
  }
}

/** Joue un clip ; la promesse se résout à la fin (ou si une autre lecture le remplace). */
export async function play(clip: Clip, rate = 1): Promise<void> {
  const mine = ++generation;
  stopSpeaking();
  const url = clip.src ? await objectUrlFor(clip.src) : null;
  if (mine !== generation) return;
  if (!url) return speak(clip.text, rate);
  const a = element();
  a.pause();
  a.src = url;
  a.playbackRate = rate;
  return new Promise<void>((resolve) => {
    const done = () => {
      a.onended = null;
      a.onerror = null;
      resolve();
    };
    a.onended = done;
    a.onerror = () => {
      done();
      if (mine === generation) void speak(clip.text, rate);
    };
    a.play().catch(() => {
      // Lecture refusée (pas encore de geste) ou format non lu : voix du système.
      done();
      if (mine === generation) void speak(clip.text, rate);
    });
  });
}

/** Arrête toute lecture en cours. */
export function stopAudio(): void {
  generation++;
  el?.pause();
  stopSpeaking();
}

export const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));
