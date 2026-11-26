/**
 * Parseurs des fichiers de saisie compacts (content/**.txt).
 * Format décrit dans content/README.md. Les ids, niveaux, rangs de fréquence et
 * chemins audio sont ajoutés par build-content.ts.
 */

export class ParseError extends Error {}

type Loc = { file: string; line: number };
const where = (loc: Loc) => `${loc.file}:${loc.line}`;

function fail(loc: Loc, msg: string): never {
  throw new ParseError(`${where(loc)} — ${msg}`);
}

/** Lignes utiles (sans commentaires `#` ni lignes vides), avec leur numéro. */
function lines(text: string): { text: string; line: number }[] {
  return text
    .split(/\r?\n/)
    .map((t, i) => ({ text: t.trim(), line: i + 1 }))
    .filter((l) => l.text !== '' && !(l.text.startsWith('#') && !l.text.startsWith('##')));
}

const fields = (s: string) => s.split('|').map((f) => f.trim());
const list = (s: string | undefined) =>
  (s ?? '')
    .split(';')
    .map((x) => x.trim())
    .filter(Boolean);
const orNull = (s: string | undefined) => (s && s.trim() ? s.trim() : null);

function req(f: string[], i: number, name: string, loc: Loc): string {
  const v = f[i];
  if (!v) fail(loc, `champ « ${name} » manquant`);
  return v;
}

/** « PHO-to-graph » → syllabes de `word` + index accentué (syllabe en majuscules). */
export function parseSyllables(
  syl: string,
  word: string,
  loc: Loc,
): { syllables: string[] | null; stress: number | null } {
  if (!syl) {
    // Mot d'une syllabe implicite ; forme de plusieurs mots : pas de découpage.
    if (/[\s-]/.test(word)) return { syllables: null, stress: null };
    return { syllables: [word], stress: 0 };
  }
  const parts = syl.split('-');
  const upper = parts
    .map((p, i) => (p === p.toUpperCase() && p !== p.toLowerCase() ? i : -1))
    .filter((i) => i >= 0);
  if (upper.length !== 1)
    fail(loc, `syllabes « ${syl} » : une seule syllabe en MAJUSCULES attendue`);
  if (parts.join('').toLowerCase() !== word.toLowerCase())
    fail(loc, `syllabes « ${syl} » ne correspondent pas au mot « ${word} »`);
  // On découpe le mot réel pour garder sa casse d'origine.
  const syllables: string[] = [];
  let pos = 0;
  for (const p of parts) {
    syllables.push(word.slice(pos, pos + p.length));
    pos += p.length;
  }
  return { syllables, stress: upper[0]! };
}

/** « right [≠ left] » → { value: "right", hint: "≠ left" } */
function splitHint(s: string): { value: string; hint: string | null } {
  const m = /^(.*?)\s*\[(.+)\]$/.exec(s);
  return m ? { value: m[1]!.trim(), hint: m[2]!.trim() } : { value: s, hint: null };
}

// ---------------------------------------------------------------- mots

export type RawWord = {
  pos: string;
  fr: string;
  frHint: string | null;
  en: string[];
  enHint: string | null;
  enAlt: string[];
  exampleEn: string;
  exampleFr: string;
  themes: string[];
  imageable: boolean;
  ipa: string;
  syllables: string[] | null;
  stress: number | null;
  falseFriend: string | null;
  spokenForm: string | null;
};

/** en | pos | fr | frHint | enAlt | syl | ipa | themes | exEn | exFr | img | fauxAmi | formeOrale */
export function parseWords(text: string, file: string): RawWord[] {
  return lines(text).map(({ text: t, line }) => {
    const loc = { file, line };
    const f = fields(t);
    if (f.length < 10 || f.length > 13) fail(loc, `10 à 13 champs attendus, ${f.length} trouvés`);
    const enList = list(req(f, 0, 'en', loc));
    const first = splitHint(enList[0]!);
    enList[0] = first.value;
    const img = f[10] ?? '';
    if (img !== '' && img !== 'i') fail(loc, `champ image « ${img} » : « i » ou vide attendu`);
    return {
      pos: req(f, 1, 'pos', loc),
      fr: req(f, 2, 'fr', loc),
      frHint: orNull(f[3]),
      en: enList,
      enHint: first.hint,
      enAlt: list(f[4]),
      ...parseSyllables(f[5] ?? '', first.value, loc),
      ipa: req(f, 6, 'ipa', loc),
      themes: list(req(f, 7, 'themes', loc).replace(/,/g, ';')),
      exampleEn: req(f, 8, 'exampleEn', loc),
      exampleFr: req(f, 9, 'exampleFr', loc),
      imageable: img === 'i',
      falseFriend: orNull(f[11]),
      spokenForm: orNull(f[12]),
    };
  });
}

// ---------------------------------------------------------- expressions

const KIND: Record<string, string> = {
  expr: 'expression',
  phrasal: 'phrasal',
  colloc: 'collocation',
  idiom: 'idiom',
};
const REGISTER: Record<string, string> = { inf: 'informal', neu: 'neutral', for: 'formal' };

export type RawExpression = {
  kind: string;
  fr: string;
  frHint: string | null;
  en: string[];
  register: string;
  exampleEn: string;
  exampleFr: string;
  themes: string[];
  spokenForm: string | null;
  falseFriend: string | null;
};

/** fr | en1;en2 | kind | register | exEn | exFr | themes | frHint | formeOrale | fauxAmi */
export function parseExpressions(text: string, file: string): RawExpression[] {
  return lines(text).map(({ text: t, line }) => {
    const loc = { file, line };
    const f = fields(t);
    if (f.length < 7 || f.length > 10) fail(loc, `7 à 10 champs attendus, ${f.length} trouvés`);
    const kind = KIND[req(f, 2, 'kind', loc)];
    if (!kind) fail(loc, `kind « ${f[2]} » inconnu (${Object.keys(KIND).join(', ')})`);
    const register = REGISTER[req(f, 3, 'register', loc)];
    if (!register) fail(loc, `register « ${f[3]} » inconnu (inf, neu, for)`);
    return {
      fr: req(f, 0, 'fr', loc),
      en: list(req(f, 1, 'en', loc)),
      kind,
      register,
      exampleEn: req(f, 4, 'exampleEn', loc),
      exampleFr: req(f, 5, 'exampleFr', loc),
      themes: list(req(f, 6, 'themes', loc).replace(/,/g, ';')),
      frHint: orNull(f[7]),
      spokenForm: orNull(f[8]),
      falseFriend: orNull(f[9]),
    };
  });
}

// ------------------------------------------------------------- builders

export type RawBuilder = {
  fr: string;
  en: string[];
  note: string;
  spokenForm: string | null;
  drills: { fr: string; en: string[] }[];
};

/**
 * = fr | en1;en2 | note | formeOrale
 * - fr | en1;en2
 */
export function parseBuilders(text: string, file: string): RawBuilder[] {
  const out: RawBuilder[] = [];
  for (const { text: t, line } of lines(text)) {
    const loc = { file, line };
    if (t.startsWith('=')) {
      const f = fields(t.slice(1));
      out.push({
        fr: req(f, 0, 'fr', loc),
        en: list(req(f, 1, 'en', loc)),
        note: req(f, 2, 'note', loc),
        spokenForm: orNull(f[3]),
        drills: [],
      });
    } else if (t.startsWith('-')) {
      const cur = out.at(-1) ?? fail(loc, 'mini-phrase avant toute structure « = »');
      const f = fields(t.slice(1));
      if (f.length !== 2) fail(loc, `mini-phrase : 2 champs attendus, ${f.length} trouvés`);
      cur.drills.push({ fr: req(f, 0, 'fr', loc), en: list(req(f, 1, 'en', loc)) });
    } else {
      fail(loc, 'ligne inattendue (« = » ou « - » attendu)');
    }
  }
  return out;
}

// ------------------------------------------------------------ grammaire

export type RawGrammar = {
  title: string;
  rule: string;
  frTrap: string | null;
  examples: { en: string; fr: string }[];
  drills: (
    | { kind: 'translate'; fr: string; en: string[] }
    | { kind: 'choose'; prompt: string; options: string[]; answer: string }
    | { kind: 'fix'; prompt: string; answer: string }
  )[];
  /** Références aux builders : id ou en[0] du builder, résolues au build. */
  rel: string[];
};

/**
 * ## Titre
 * rule: … / trap: … / ex: en | fr
 * t: fr | en1;en2      (translate)
 * c: prompt | opt1;opt2 | answer   (choose)
 * f: prompt | answer   (fix)
 * rel: I can… ; s_a1_0003
 */
export function parseGrammar(text: string, file: string): RawGrammar[] {
  const out: RawGrammar[] = [];
  for (const { text: t, line } of lines(text)) {
    const loc = { file, line };
    if (t.startsWith('##')) {
      out.push({
        title: t.slice(2).trim(),
        rule: '',
        frTrap: null,
        examples: [],
        drills: [],
        rel: [],
      });
      continue;
    }
    const cur = out.at(-1) ?? fail(loc, 'contenu avant tout titre « ## »');
    const m = /^(rule|trap|ex|t|c|f|rel):\s*(.*)$/.exec(t);
    if (!m) fail(loc, 'préfixe attendu : rule:, trap:, ex:, t:, c:, f:, rel:');
    const [, key, rest] = m as unknown as [string, string, string];
    const f = fields(rest);
    switch (key) {
      case 'rule':
        cur.rule = cur.rule ? `${cur.rule} ${rest}` : rest;
        break;
      case 'trap':
        cur.frTrap = cur.frTrap ? `${cur.frTrap} ${rest}` : rest;
        break;
      case 'ex':
        cur.examples.push({ en: req(f, 0, 'en', loc), fr: req(f, 1, 'fr', loc) });
        break;
      case 't':
        cur.drills.push({
          kind: 'translate',
          fr: req(f, 0, 'fr', loc),
          en: list(req(f, 1, 'en', loc)),
        });
        break;
      case 'c':
        cur.drills.push({
          kind: 'choose',
          prompt: req(f, 0, 'prompt', loc),
          options: list(req(f, 1, 'options', loc)),
          answer: req(f, 2, 'answer', loc),
        });
        break;
      case 'f':
        cur.drills.push({
          kind: 'fix',
          prompt: req(f, 0, 'prompt', loc),
          answer: req(f, 1, 'answer', loc),
        });
        break;
      case 'rel':
        cur.rel.push(...list(rest));
        break;
    }
  }
  return out;
}

// --------------------------------------------------------------- paires

export type RawPair = {
  contrast: string;
  a: { word: string; ipa: string };
  b: { word: string; ipa: string };
};

/** motA | ipaA | motB | ipaB | contraste */
export function parsePairs(text: string, file: string): RawPair[] {
  return lines(text).map(({ text: t, line }) => {
    const loc = { file, line };
    const f = fields(t);
    if (f.length !== 5) fail(loc, `5 champs attendus, ${f.length} trouvés`);
    return {
      a: { word: req(f, 0, 'motA', loc), ipa: req(f, 1, 'ipaA', loc) },
      b: { word: req(f, 2, 'motB', loc), ipa: req(f, 3, 'ipaB', loc) },
      contrast: req(f, 4, 'contraste', loc),
    };
  });
}
