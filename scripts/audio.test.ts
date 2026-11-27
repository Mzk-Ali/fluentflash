import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { speakable } from '../src/content/schemas.ts';
import { collectClips } from './lib/audio-clips.ts';
import { loadAllContent, ROOT } from './lib/load.ts';

describe('clips audio', () => {
  it('speakable retire les notations', () => {
    expect(speakable("I'd like…")).toBe("I'd like");
    expect(speakable('I like + -ing')).toBe('I like');
    expect(speakable('…-er than')).toBe('-er than');
  });

  it('un clip par mot, exemple, mini-phrase, paire ; chaque fichier existe', async () => {
    const clips = collectClips(await loadAllContent());
    const ids = new Set(clips.map((c) => c.id));
    expect(ids.size).toBe(clips.length);
    expect(ids.has('w_a1_0001')).toBe(true);
    expect(ids.has('w_a1_0001#ex')).toBe(true);
    expect(ids.has('s_a1_0001#0')).toBe(true);
    expect(ids.has('p_a1_0001#a')).toBe(true);
    // « …-er than » n'est pas prononçable : pas de clip.
    expect(clips.every((c) => /[a-z]/i.test(c.text) && !c.text.startsWith('-'))).toBe(true);
    const missing = clips.filter((c) => !existsSync(path.join(ROOT, 'public', c.file)));
    expect(missing.map((c) => c.file)).toEqual([]);
  });
});
