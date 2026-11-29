import REVISIONS from '../data/audio/revisions.json';
import { db } from '../db/db';
import { pruneHistory } from '../db/repo';
import { pruneAudioCache } from './audioPacks';

const AUDIO_PRUNED_KEY = 'fluentflash-audio-pruned';

/**
 * Entretien du stockage, lancé après le démarrage quand l'app est au repos :
 * élague l'historique détaillé et, après une mise à jour de l'audio, retire du
 * cache les clips périmés. Silencieux en cas d'erreur (jamais bloquant).
 */
export async function maintainStorage(): Promise<void> {
  try {
    await pruneHistory(db);
  } catch {
    // Base indisponible (navigation privée…) : on réessaiera au prochain lancement.
  }
  try {
    const signature = JSON.stringify(REVISIONS);
    if (localStorage.getItem(AUDIO_PRUNED_KEY) === signature) return;
    await pruneAudioCache();
    localStorage.setItem(AUDIO_PRUNED_KEY, signature);
  } catch {
    // Cache Storage ou localStorage indisponible : rien à faire.
  }
}

/**
 * Demande au navigateur de ne pas effacer les données locales (progression IndexedDB).
 * Renvoie true si le stockage est persistant.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
