/**
 * Correction de la dictée (module Écoute, variante « Dictée ») : tolérance aux
 * majuscules, à la ponctuation, aux apostrophes et à une faute de frappe.
 */

/** Minuscules, sans ponctuation, apostrophes unifiées, espaces simples. */
export function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Distance d'édition (Levenshtein) bornée : renvoie max+1 dès qu'elle dépasse max. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        prev[j]! + 1,
        cur[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

export interface DictationResult {
  ok: boolean;
  /** Réponse exacte (sans même une faute de frappe). */
  exact: boolean;
}

/** Juste si identique à la réponse attendue, à une faute de frappe près. */
export function checkDictation(input: string, expected: string): DictationResult {
  const a = normalizeAnswer(input);
  const b = normalizeAnswer(expected);
  if (!a) return { ok: false, exact: false };
  if (a === b) return { ok: true, exact: true };
  return { ok: editDistance(a, b, 1) <= 1, exact: false };
}
