import { afterEach, describe, expect, it, vi } from 'vitest';
import { absoluteUrl } from './audio';
import { pruneAudioCache } from './audioPacks';

describe('cache audio', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('un clip refait change d’URL (révision), les autres non', () => {
    expect(absoluteUrl('audio/en_US/x_b1_0131_ex.mp3')).toMatch(/x_b1_0131_ex\.mp3\?r=2$/);
    expect(absoluteUrl('audio/en_US/w_a1_0001.mp3')).toMatch(/w_a1_0001\.mp3$/);
  });

  it('retire les clips périmés et garde les clips actuels', async () => {
    const urls = [
      absoluteUrl('audio/en_US/w_a1_0001.mp3'), // actuel
      absoluteUrl('audio/en_US/x_b1_0131_ex.mp3').replace('?r=2', ''), // ancienne version
      absoluteUrl('audio/en_US/w_b2_0454.mp3'), // entrée supprimée (peas)
    ];
    const store = new Map(urls.map((u) => [u, new Request(u)]));
    const cache = {
      keys: async () => [...store.values()],
      delete: async (r: Request) => store.delete(r.url),
    };
    vi.stubGlobal('caches', { open: async () => cache });
    expect(await pruneAudioCache()).toBe(2);
    expect([...store.keys()]).toEqual([urls[0]]);
  });
});
