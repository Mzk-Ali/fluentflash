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
