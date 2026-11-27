import {
  audioPath,
  speakable,
  type Builder,
  type Expression,
  type Grammar,
  type Level,
  type Pair,
  type Word,
} from '../../src/content/schemas.ts';
import type { ContentFile } from './load.ts';

export interface Clip {
  /** Identifiant du clip (voir audioPath). */
  id: string;
  level: Level;
  text: string;
  /** Chemin relatif à public/. */
  file: string;
}

/**
 * Tous les clips audio du contenu : mots, expressions, mini-phrases, structures,
 * phrases d'exemple, exemples de grammaire, formes orales, paires minimales.
 */
export function collectClips(files: ContentFile[]): Clip[] {
  const clips: Clip[] = [];
  const add = (id: string, level: Level, raw: string | null | undefined) => {
    const text = raw ? speakable(raw) : '';
    // Rien à lire (ex. « …-er than ») : pas de clip, la voix du téléphone prend le relais.
    if (!/[a-z]/i.test(text) || text.startsWith('-')) return;
    clips.push({ id, level, text, file: audioPath(id) });
  };

  for (const { kind, level, entries } of files) {
    for (const e of entries) {
      switch (kind) {
        case 'words': {
          const w = e as Word;
          add(w.id, level, w.en[0]);
          add(`${w.id}#ex`, level, w.exampleEn);
          add(`${w.id}#sf`, level, w.spokenForm);
          break;
        }
        case 'expressions': {
          const x = e as Expression;
          add(x.id, level, x.en[0]);
          add(`${x.id}#ex`, level, x.exampleEn);
          add(`${x.id}#sf`, level, x.spokenForm);
          break;
        }
        case 'builders': {
          const b = e as Builder;
          add(b.id, level, b.en[0]);
          add(`${b.id}#sf`, level, b.spokenForm);
          b.drills.forEach((d, i) => add(`${b.id}#${i}`, level, d.en[0]));
          break;
        }
        case 'grammar': {
          const g = e as Grammar;
          g.examples.forEach((x, i) => add(`${g.id}#ex${i}`, level, x.en));
          break;
        }
        case 'pairs': {
          const p = e as Pair;
          add(`${p.id}#a`, level, p.a.word);
          add(`${p.id}#b`, level, p.b.word);
          break;
        }
      }
    }
  }
  return clips;
}
