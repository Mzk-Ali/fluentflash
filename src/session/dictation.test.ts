import { describe, expect, it } from 'vitest';
import { checkDictation, editDistance, normalizeAnswer } from './dictation';

describe('dictée', () => {
  it('ignore majuscules, ponctuation et apostrophes typographiques', () => {
    expect(normalizeAnswer('  I’d like a Coffee, please! ')).toBe("i'd like a coffee please");
    expect(checkDictation("i'd like a coffee please", "I'd like a coffee, please.")).toEqual({
      ok: true,
      exact: true,
    });
  });

  it('accepte une faute de frappe, pas deux', () => {
    expect(checkDictation('I wnat a coffee', 'I want a coffee')).toEqual({
      ok: false,
      exact: false,
    });
    expect(checkDictation('I wan a coffee', 'I want a coffee')).toEqual({ ok: true, exact: false });
    expect(checkDictation('tomorow', 'tomorrow').ok).toBe(true);
    expect(checkDictation('tomorw', 'tomorrow').ok).toBe(false);
  });

  it('une réponse vide est fausse', () => {
    expect(checkDictation('   ', 'yes').ok).toBe(false);
  });

  it('editDistance', () => {
    expect(editDistance('kitten', 'sitting', 5)).toBe(3);
    expect(editDistance('abc', 'abc')).toBe(0);
    expect(editDistance('a', 'abcdef', 2)).toBe(3);
  });
});
