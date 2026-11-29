/**
 * Repères de performance (phase 8) : démarrage jusqu'à l'accueil, et transition
 * entre deux cartes. Lisibles dans la console : `fluentflashPerf()`.
 * Cibles : démarrage < 1 s, transition < 100 ms.
 */
const supported = typeof performance !== 'undefined' && typeof performance.mark === 'function';

/** Accueil affiché pour la première fois (depuis le début de la navigation). */
export function markHomeReady(): void {
  if (!supported || performance.getEntriesByName('ff-home').length) return;
  performance.mark('ff-home');
}

/** Note donnée : début de la transition vers la carte suivante. */
export function markGrade(): void {
  if (supported) performance.mark('ff-grade');
}

/** Nouvelle carte affichée : fin de la transition. */
export function markCardShown(): void {
  if (!supported || !performance.getEntriesByName('ff-grade').length) return;
  performance.measure('ff-transition', 'ff-grade');
  performance.clearMarks('ff-grade');
}

export interface PerfReport {
  startupMs: number | null;
  transitions: number;
  medianTransitionMs: number | null;
  maxTransitionMs: number | null;
}

export function perfReport(): PerfReport {
  if (!supported)
    return { startupMs: null, transitions: 0, medianTransitionMs: null, maxTransitionMs: null };
  const home = performance.getEntriesByName('ff-home')[0];
  const t = performance
    .getEntriesByName('ff-transition')
    .map((e) => e.duration)
    .sort((a, b) => a - b);
  return {
    startupMs: home ? Math.round(home.startTime) : null,
    transitions: t.length,
    medianTransitionMs: t.length ? Math.round(t[Math.floor(t.length / 2)]!) : null,
    maxTransitionMs: t.length ? Math.round(t[t.length - 1]!) : null,
  };
}

if (typeof window !== 'undefined')
  (window as unknown as { fluentflashPerf: typeof perfReport }).fluentflashPerf = perfReport;
