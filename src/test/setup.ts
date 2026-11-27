import '@testing-library/jest-dom/vitest';

// jsdom n'implémente pas scrollTo.
window.scrollTo = () => {};

// jsdom n'implémente pas la lecture audio : une lecture « réussit » et se termine aussitôt.
HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
  setTimeout(() => this.onended?.(new Event('ended')), 0);
  return Promise.resolve();
};
HTMLMediaElement.prototype.pause = () => {};
// Pas de réseau dans les tests : les fichiers audio sont introuvables (→ voix de secours).
globalThis.fetch = (async () => new Response(null, { status: 404 })) as typeof fetch;

// jsdom n'implémente pas matchMedia.
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
