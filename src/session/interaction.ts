import type { CardDef } from './catalog';

/** Interaction attendue pendant la question. */
export type Interaction = 'tap' | 'dictation' | 'pair' | 'stress';

export function interactionOf(def: CardDef): Interaction {
  if (def.kind === 'listen' && def.dictation) return 'dictation';
  if (def.kind === 'pair') return 'pair';
  if (def.kind === 'stress') return 'stress';
  return 'tap';
}
