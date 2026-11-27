/**
 * Affichage des cartes : question, réponse et fiche découverte, pour chaque
 * type de carte (mot, expression, mini-phrase de builder).
 */
import type { Builder, Expression, Word } from '../content/schemas';
import { speak } from '../lib/speech';
import type { CardDef } from '../session/catalog';
import type { CardView } from '../session/engine';

const POS_FR: Record<string, string> = {
  noun: 'nom',
  verb: 'verbe',
  adj: 'adjectif',
  adv: 'adverbe',
  prep: 'préposition',
  pron: 'pronom',
  det: 'déterminant',
  conj: 'conjonction',
  num: 'nombre',
  interj: 'interjection',
};

const KIND_FR: Record<Expression['kind'], string> = {
  expression: 'expression',
  phrasal: 'phrasal verb',
  collocation: 'collocation',
  idiom: 'expression idiomatique',
};

const REGISTER_FR: Record<Expression['register'], string> = {
  informal: 'familier',
  neutral: 'courant',
  formal: 'soutenu',
};

export function Speaker({ text, label = 'Écouter' }: { text: string; label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        speak(text);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-100 text-2xl active:bg-slate-200 dark:bg-slate-800 dark:active:bg-slate-700"
    >
      🔊
    </button>
  );
}

function Tag({ view }: { view: CardView }) {
  const { def } = view;
  const LABELS: Record<string, string> = {
    'fr-en': 'Français → anglais',
    'en-fr': 'Anglais → français',
    'img-en': 'Image → anglais',
  };
  const label = def.kind === 'drill' ? 'Sentence builder' : (LABELS[def.direction] ?? '');
  return (
    <span className="flex flex-wrap items-center justify-center gap-2 px-3 pt-4 text-xs font-semibold tracking-wide text-slate-400 uppercase">
      {label}
      {def.kind === 'expression' && (
        <span className="normal-case">· {KIND_FR[def.expression.kind]}</span>
      )}
      {view.isNew && (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800 normal-case dark:bg-amber-500/20 dark:text-amber-300">
          nouveau
        </span>
      )}
    </span>
  );
}

function Big({ children, lang }: { children: React.ReactNode; lang: 'fr' | 'en' }) {
  return (
    <span lang={lang} className="text-4xl leading-tight font-bold break-words">
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ questions

/** Image d'un mot (servie depuis public/images, pré-cachée hors ligne). */
export function WordImage({ src, size }: { src: string; size: 'large' | 'small' }) {
  return (
    // Fond clair : les contours OpenMoji sont noirs (illisibles sur le thème sombre).
    <span
      className={`inline-flex items-center justify-center rounded-3xl bg-slate-100 dark:bg-slate-200 ${
        size === 'large' ? 'p-4' : 'p-2'
      }`}
    >
      <img
        src={`${import.meta.env.BASE_URL}${src}`}
        alt=""
        draggable={false}
        className={size === 'large' ? 'h-48 w-48 select-none' : 'h-20 w-20 select-none'}
      />
    </span>
  );
}

function promptOf(def: Exclude<CardDef, { kind: 'image' }>): {
  text: string;
  hint: string | null;
  lang: 'fr' | 'en';
  sub: string | null;
} {
  const fr = def.direction === 'fr-en';
  switch (def.kind) {
    case 'word':
      return {
        text: fr ? def.word.fr : def.word.en[0]!,
        hint: fr ? def.word.frHint : def.word.enHint,
        lang: fr ? 'fr' : 'en',
        sub: POS_FR[def.word.pos] ?? null,
      };
    case 'expression':
      return {
        text: fr ? def.expression.fr : def.expression.en[0]!,
        hint: fr ? def.expression.frHint : null,
        lang: fr ? 'fr' : 'en',
        sub: null,
      };
    case 'drill':
      return {
        text: def.builder.drills[def.index]!.fr,
        hint: null,
        lang: 'fr',
        sub: `Structure : ${def.builder.fr}`,
      };
  }
}

export function Question({ view }: { view: CardView }) {
  if (view.def.kind === 'image') {
    return (
      <span className="flex flex-1 flex-col">
        <Tag view={view} />
        <span className="flex flex-1 items-center justify-center px-5">
          <WordImage src={view.def.word.image} size="large" />
        </span>
      </span>
    );
  }
  const p = promptOf(view.def);
  return (
    <span className="flex flex-1 flex-col">
      <Tag view={view} />
      <span className="flex flex-1 flex-col items-center justify-center px-5">
        <Big lang={p.lang}>{p.text}</Big>
        {p.hint && <span className="mt-2 text-lg text-slate-400">({p.hint})</span>}
        {p.sub && <span className="mt-3 text-sm text-slate-400 italic">{p.sub}</span>}
        {view.def.kind === 'drill' && (
          <span className="mt-4 rounded-full bg-violet-100 px-3 py-1 text-sm text-violet-800 dark:bg-violet-500/15 dark:text-violet-300">
            🗣️ Dis-le à voix haute avant de toucher
          </span>
        )}
      </span>
    </span>
  );
}

// ------------------------------------------------------------------- réponses

function Extras({
  spokenForm,
  falseFriend,
}: {
  spokenForm: string | null;
  falseFriend: string | null;
}) {
  return (
    <>
      {spokenForm && (
        <div className="text-sm text-slate-500 dark:text-slate-400">
          À l'oral :{' '}
          <span lang="en" className="font-medium text-slate-700 dark:text-slate-200">
            {spokenForm}
          </span>
        </div>
      )}
      {falseFriend && (
        <div className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
          ⚠️ Piège : {falseFriend}
        </div>
      )}
    </>
  );
}

function Example({ en, fr }: { en: string; fr: string }) {
  return (
    <div className="mt-1 text-sm">
      <p lang="en" className="italic">
        {en}
      </p>
      <p lang="fr" className="text-slate-500 dark:text-slate-400">
        {fr}
      </p>
    </div>
  );
}

function Syllables({ word }: { word: Word }) {
  if (!word.syllables || word.syllables.length < 2 || word.stress === null) return null;
  return (
    <span className="text-slate-500 dark:text-slate-400">
      {word.syllables.map((s, i) => (
        <span key={i}>
          {i > 0 && '·'}
          {i === word.stress ? (
            <strong className="text-slate-900 dark:text-white">{s.toUpperCase()}</strong>
          ) : (
            s
          )}
        </span>
      ))}
    </span>
  );
}

/** Formulations anglaises : la première en grand avec le haut-parleur, les autres dessous. */
function EnglishBlock({
  en,
  big,
  children,
}: {
  en: string[];
  big: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div lang="en">
      <div className="flex items-center justify-center gap-2">
        <span className={big ? 'text-4xl font-bold' : 'text-2xl font-bold'}>{en[0]}</span>
        <Speaker text={en[0]!} />
      </div>
      {en.length > 1 && (
        <div className="mt-1 space-y-0.5 text-lg">
          {en.slice(1).map((x) => (
            <div key={x}>{x}</div>
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

function FrenchBlock({ fr, hint, big }: { fr: string; hint: string | null; big: boolean }) {
  return (
    <div lang="fr">
      <span className={big ? 'text-4xl font-bold' : 'text-lg text-slate-500 dark:text-slate-400'}>
        {fr}
      </span>
      {hint && <span className="ml-2 text-slate-400">({hint})</span>}
    </div>
  );
}

function WordAnswer({ word, frToEn }: { word: Word; frToEn: boolean }) {
  const english = (
    <EnglishBlock en={word.en} big>
      {word.enAlt.length > 0 && (
        <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          aussi : {word.enAlt.join(', ')}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 text-sm">
        <span className="text-slate-500 dark:text-slate-400">{word.ipa}</span>
        <Syllables word={word} />
      </div>
    </EnglishBlock>
  );
  const french = <FrenchBlock fr={word.fr} hint={word.frHint} big={!frToEn} />;
  return (
    <>
      {frToEn ? french : english}
      {frToEn ? english : french}
      <Extras spokenForm={word.spokenForm} falseFriend={word.falseFriend} />
      <Example en={word.exampleEn} fr={word.exampleFr} />
    </>
  );
}

function ExpressionAnswer({ x, frToEn }: { x: Expression; frToEn: boolean }) {
  const english = (
    <EnglishBlock en={x.en} big={frToEn}>
      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        registre {REGISTER_FR[x.register]}
      </div>
    </EnglishBlock>
  );
  const french = <FrenchBlock fr={x.fr} hint={x.frHint} big={!frToEn} />;
  return (
    <>
      {frToEn ? french : english}
      {frToEn ? english : french}
      <Extras spokenForm={x.spokenForm} falseFriend={x.falseFriend} />
      <Example en={x.exampleEn} fr={x.exampleFr} />
    </>
  );
}

function DrillAnswer({ builder, index }: { builder: Builder; index: number }) {
  const drill = builder.drills[index]!;
  return (
    <>
      <FrenchBlock fr={drill.fr} hint={null} big={false} />
      <EnglishBlock en={drill.en} big={false} />
      <div className="rounded-xl bg-slate-100 px-3 py-2 text-sm dark:bg-slate-800">
        <span lang="en" className="font-semibold">
          {builder.en.join(' / ')}
        </span>
        <span className="text-slate-500 dark:text-slate-400"> — {builder.note}</span>
      </div>
      <Extras spokenForm={builder.spokenForm} falseFriend={null} />
    </>
  );
}

export function Answer({ view, latency }: { view: CardView; latency: number | null }) {
  const { def } = view;
  const frToEn = def.direction === 'fr-en';
  return (
    <div className="flex h-full flex-col">
      <Tag view={view} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-5 py-3 text-center">
        {def.kind === 'word' && <WordAnswer word={def.word} frToEn={frToEn} />}
        {def.kind === 'image' && (
          <>
            <WordImage src={def.word.image} size="small" />
            {/* Mot anglais en grand, traduction française en petit. */}
            <WordAnswer word={def.word} frToEn />
          </>
        )}
        {def.kind === 'expression' && <ExpressionAnswer x={def.expression} frToEn={frToEn} />}
        {def.kind === 'drill' && <DrillAnswer builder={def.builder} index={def.index} />}
      </div>
      <div className="pb-3 text-center text-xs text-slate-400 tabular-nums">
        {latency === null ? 'Temps écoulé' : `${(latency / 1000).toFixed(1).replace('.', ',')} s`}
        {' · glisse ← raté, → trouvé'}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ fiche découverte

/** Première rencontre d'un sentence builder : structure, note, 2 exemples, sans chrono. */
export function Discovery({ builder, onContinue }: { builder: Builder; onContinue: () => void }) {
  return (
    <div className="mt-3 flex flex-1 flex-col rounded-3xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
      <span className="pt-4 text-center text-xs font-semibold tracking-wide text-violet-500 uppercase">
        Nouvelle structure
      </span>
      <div className="flex flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-5 py-3 text-center">
        <span lang="fr" className="text-2xl text-slate-500 dark:text-slate-400">
          {builder.fr}
        </span>
        <div lang="en" className="flex items-center gap-2">
          <span className="text-3xl font-bold">{builder.en.join(' / ')}</span>
          <Speaker text={builder.en[0]!.replace('…', '')} />
        </div>
        <p className="text-base">{builder.note}</p>
        {builder.spokenForm && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            À l'oral : <span lang="en">{builder.spokenForm}</span>
          </p>
        )}
        <ul className="w-full space-y-2 text-left">
          {builder.drills.slice(0, 2).map((d) => (
            <li
              key={d.fr}
              className="flex items-center gap-3 rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-800"
            >
              <span className="flex-1">
                <span lang="en" className="block font-medium">
                  {d.en[0]}
                </span>
                <span lang="fr" className="block text-sm text-slate-500 dark:text-slate-400">
                  {d.fr}
                </span>
              </span>
              <Speaker text={d.en[0]!} />
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        onClick={onContinue}
        className="mx-4 mb-4 flex min-h-16 items-center justify-center rounded-2xl bg-violet-600 text-xl font-bold text-white active:bg-violet-700"
      >
        Compris, on s'entraîne
      </button>
    </div>
  );
}
