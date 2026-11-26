/** Outils de test : générateur pseudo-aléatoire déterministe et horloge. */
import type { QueueItem } from './queue';

/** Générateur déterministe (mulberry32) pour des tests reproductibles. */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n cartes « w_0001|fr-en »… */
export function items(prefix: string, n: number, direction = 'fr-en'): QueueItem[] {
  return Array.from({ length: n }, (_, i) => {
    const entryId = `${prefix}_${String(i + 1).padStart(4, '0')}`;
    return { key: `${entryId}|${direction}`, entryId };
  });
}

export const at = (iso: string): Date => new Date(iso);
