import { describe, expect, it } from 'vitest';
import { checkContent, ipaSyllableCount } from './lib/checks.ts';
import { loadAllContent } from './lib/load.ts';
import { parseSyllables, parseWords, ParseError } from './lib/parse.ts';

const loc = { file: 't', line: 1 };

describe('parseSyllables', () => {
  it('découpe et repère la syllabe accentuée', () => {
    expect(parseSyllables('PHO-to-graph', 'photograph', loc)).toEqual({
      syllables: ['pho', 'to', 'graph'],
      stress: 0,
    });
    expect(parseSyllables('pho-TO-gra-phy', 'photography', loc).stress).toBe(1);
  });
  it('conserve la casse du mot', () => {
    expect(parseSyllables('MON-day', 'Monday', loc).syllables).toEqual(['Mon', 'day']);
  });
  it('monosyllabe implicite, groupe de mots sans découpage', () => {
    expect(parseSyllables('', 'rent', loc)).toEqual({ syllables: ['rent'], stress: 0 });
    expect(parseSyllables('', 'ice cream', loc)).toEqual({ syllables: null, stress: null });
  });
  it('refuse un découpage incohérent', () => {
    expect(() => parseSyllables('pho-to', 'photograph', loc)).toThrow(ParseError);
    expect(() => parseSyllables('PHO-TO', 'photo', loc)).toThrow(ParseError);
  });
});

describe('parseWords', () => {
  it('lit une ligne complète', () => {
    const [w] = parseWords(
      'right [≠ left]; correct | adj | droit | direction | | | /raɪt/ | ville | Turn right. | Tourne à droite. | | | ',
      't',
    );
    expect(w).toMatchObject({ en: ['right', 'correct'], enHint: '≠ left', frHint: 'direction' });
  });
});

describe('ipaSyllableCount', () => {
  it('compte les diphtongues comme un seul noyau', () => {
    expect(ipaSyllableCount('/ˈfoʊtəɡræf/')).toBe(3);
    expect(ipaSyllableCount('/haʊs/')).toBe(1);
    expect(ipaSyllableCount('/ʃiːp/')).toBe(1);
  });
});

describe('contenu embarqué', () => {
  it('passe la validation sans erreur', async () => {
    const report = checkContent(await loadAllContent());
    expect(report.errors).toEqual([]);
  });
});
