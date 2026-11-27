import type { CardDef } from './catalog';

/** Interaction attendue pendant la question. */
export type Interaction = 'tap' | 'dictation' | 'pair' | 'stress' | 'choose';

export function interactionOf(def: CardDef): Interaction {
  if (def.kind === 'listen' && def.dictation) return 'dictation';
  if (def.kind === 'pair') return 'pair';
  if (def.kind === 'stress') return 'stress';
  if (def.kind === 'grammar' && def.drill.kind === 'choose') return 'choose';
  return 'tap';
}

/** Interactions dont le résultat est déterminé automatiquement (bouton « Suivant »). */
export const isAutoGraded = (i: Interaction): boolean =>
  i === 'pair' || i === 'stress' || i === 'choose';

/** Mot joué pour une paire minimale : tiré à l'affichage, stable pendant la carte. */
export const heardSide = (key: string, seq: number): 'a' | 'b' => {
  let h = seq;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 2 ? 'b' : 'a';
};
