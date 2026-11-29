/**
 * Packs audio par niveau : téléchargés à la demande et rangés dans le cache
 * local pour fonctionner hors ligne (section 1, « Audio »).
 */
import type { Level } from '../content/schemas';
import { absoluteUrl, AUDIO_CACHE } from './audio';

interface Pack {
  level: Level;
  bytes: number;
  files: string[];
}

const PACKS = import.meta.glob<{ default: Pack }>('../data/audio/[ABC][12].json');

export async function loadPack(level: Level): Promise<Pack | null> {
  const path = Object.keys(PACKS).find((p) => p.endsWith(`/${level}.json`));
  return path ? (await PACKS[path]!()).default : null;
}

export interface PackStatus {
  total: number;
  cached: number;
  bytes: number;
}

export async function packStatus(level: Level): Promise<PackStatus | null> {
  const pack = await loadPack(level);
  if (!pack) return null;
  if (!('caches' in window)) return { total: pack.files.length, cached: 0, bytes: pack.bytes };
  const cache = await caches.open(AUDIO_CACHE);
  const keys = new Set((await cache.keys()).map((r) => r.url));
  const cached = pack.files.filter((f) => keys.has(absoluteUrl(f))).length;
  return { total: pack.files.length, cached, bytes: pack.bytes };
}

/** Télécharge les fichiers manquants du pack, 8 à la fois. */
export async function downloadPack(
  level: Level,
  onProgress: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const pack = await loadPack(level);
  if (!pack || !('caches' in window)) return;
  const cache = await caches.open(AUDIO_CACHE);
  const keys = new Set((await cache.keys()).map((r) => r.url));
  const urls = pack.files.map(absoluteUrl);
  let done = urls.filter((u) => keys.has(u)).length;
  const todo = urls.filter((u) => !keys.has(u));
  onProgress(done, urls.length);
  for (let i = 0; i < todo.length; i += 8) {
    if (signal?.aborted) return;
    await Promise.all(
      todo.slice(i, i + 8).map(async (u) => {
        const res = await fetch(u);
        if (res.ok) await cache.put(u, res);
      }),
    );
    done += Math.min(8, todo.length - i);
    onProgress(done, urls.length);
  }
}

/**
 * Retire du cache les clips qui ne servent plus (ancienne révision, entrée
 * supprimée) : le cache audio ne dépasse jamais la taille des packs (≈ 66 Mo
 * si les 6 niveaux sont téléchargés). Appelé une fois par mise à jour de
 * l'audio (voir `maintainStorage`).
 */
export async function pruneAudioCache(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  const cache = await caches.open(AUDIO_CACHE);
  const keys = await cache.keys();
  if (!keys.length) return 0;
  const packs = await Promise.all(Object.values(PACKS).map((load) => load()));
  const valid = new Set(packs.flatMap((p) => p.default.files.map(absoluteUrl)));
  const stale = keys.filter((r) => !valid.has(r.url));
  await Promise.all(stale.map((r) => cache.delete(r)));
  return stale.length;
}

export const formatMb =(bytes: number): string =>
  `${(bytes / 1e6).toFixed(1).replace('.', ',')} Mo`;
