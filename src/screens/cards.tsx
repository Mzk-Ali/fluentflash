/**
 * Affichage des cartes : question, réponse et fiche découverte, pour chaque
 * type de carte (mot, image, expression, mini-phrase, écoute, prononciation).
 */
import type { Builder, Expression, Grammar, Word } from '../content/schemas';
import { play, type Clip } from '../lib/audio';
import { audioPath } from '../content/schemas';
import { defClip, exampleClip, type CardDef } from '../session/catalog';
import type { DictationResult } from '../session/dictation';
import type { CardView } from '../session/engine';
import { interactionOf } from '../session/interaction';
import { formatMs } from '../ui/format';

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

// ------------------------------------------------------------------ communs

export function Speaker({
  clip,
  rate = 1,
  label = 'Écouter',
  size = 'md',
}: {
  clip: Clip;
  rate?: number;
  label?: string;
  size?: 'md' | 'xl';
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        void play(clip, rate);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className={`flex shrink-0 items-center justify-center rounded-full bg-slate-100 active:bg-slate-200 dark:bg-slate-800 dark:active:bg-slate-700 ${
        size === 'xl' ? 'h-36 w-36 text-7xl' : 'h-12 w-12 text-2xl'
      }`}
    >
      🔊
    </button>
  );
}

const LABELS: Record<string, string> = {
  'fr-en': 'Français → anglais',
  'en-fr': 'Anglais → français',
  'img-en': 'Image → anglais',
  'audio-fr': 'Écoute → sens',
  'audio-write': 'Dictée',
};

function labelOf(def: CardDef): string {
  switch (def.kind) {
    case 'drill':
      return 'Sentence builder';
    case 'pair':
      return 'Paire minimale';
    case 'stress':
      return 'Syllabe accentuée';
    case 'spoken':
      return 'Forme orale';
    case 'grammar':
      return 'Grammaire';
    default:
      return LABELS[def.direction] ?? '';
  }
}

function Tag({ view }: { view: CardView }) {
  const { def } = view;
  return (
    <span className="flex flex-wrap items-center justify-center gap-2 px-3 pt-4 text-xs font-semibold tracking-wide text-slate-400 uppercase">
      {labelOf(def)}
      {def.kind === 'expression' && (
        <span className="normal-case">· {KIND_FR[def.expression.kind]}</span>
      )}
      {def.kind === 'pair' && <span className="normal-case">· {def.pair.contrast}</span>}
      {view.fluent && (
        <span
          className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800 normal-case dark:bg-emerald-500/20 dark:text-emerald-300"
          aria-label={`Mode Fluidité : chrono de ${formatMs(view.timerMs)}`}
        >
          ⚡ {formatMs(view.timerMs)}
        </span>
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

// ------------------------------------------------------------------ questions

function promptOf(def: CardDef): {
  text: string;
  hint: string | null;
  lang: 'fr' | 'en';
  sub: string | null;
} | null {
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
    default:
      return null;
  }
}

/** Corps de la question pour les cartes « Je l'ai » (sans les boutons de choix). */
export function Question({ view }: { view: CardView }) {
  const { def } = view;
  if (def.kind === 'image') {
    return (
      <span className="flex flex-1 flex-col">
        <Tag view={view} />
        <span className="flex flex-1 items-center justify-center px-5">
          <WordImage src={def.word.image} size="large" />
        </span>
      </span>
    );
  }
  if (def.kind === 'listen' || def.kind === 'spoken' || def.kind === 'pair') {
    return (
      <span className="flex flex-1 flex-col">
        <Tag view={view} />
        <span className="flex flex-1 flex-col items-center justify-center gap-3 px-5">
          <ListenIcon />
          <span className="text-sm text-slate-400">
            {def.kind === 'spoken'
              ? 'Forme rapide : retrouve la forme écrite complète'
              : def.kind === 'pair'
                ? 'Quel mot entends-tu ?'
                : 'Le son se répète — touche l’icône pour réécouter'}
          </span>
        </span>
      </span>
    );
  }
  if (def.kind === 'stress') {
    return (
      <span className="flex flex-1 flex-col">
        <Tag view={view} />
        <span className="flex flex-1 flex-col items-center justify-center gap-2 px-5">
          <span className="text-sm text-slate-400">Quelle syllabe est accentuée ?</span>
          <span className="text-sm text-slate-400">({def.word.fr})</span>
        </span>
      </span>
    );
  }
  if (def.kind === 'grammar') {
    const d = def.drill;
    const consigne =
      d.kind === 'translate'
        ? 'Traduis en appliquant la règle'
        : d.kind === 'choose'
          ? 'Choisis la bonne forme'
          : 'Trouve et corrige l’erreur';
    return (
      <span className="flex flex-1 flex-col">
        <Tag view={view} />
        <span className="flex flex-1 flex-col items-center justify-center gap-3 px-5">
          <span className="text-sm text-slate-400">{consigne}</span>
          <Big lang={d.kind === 'translate' ? 'fr' : 'en'}>
            {d.kind === 'translate' ? d.fr : d.prompt}
          </Big>
          <span className="text-sm text-slate-400 italic">{def.rule.title}</span>
        </span>
      </span>
    );
  }
  const p = promptOf(def)!;
  return (
    <span className="flex flex-1 flex-col">
      <Tag view={view} />
      <span className="flex flex-1 flex-col items-center justify-center px-5">
        <Big lang={p.lang}>{p.text}</Big>
        {p.hint && <span className="mt-2 text-lg text-slate-400">({p.hint})</span>}
        {p.sub && <span className="mt-3 text-sm text-slate-400 italic">{p.sub}</span>}
        {def.kind === 'drill' && (
          <span className="mt-4 rounded-full bg-violet-100 px-3 py-1 text-sm text-violet-800 dark:bg-violet-500/15 dark:text-violet-300">
            🗣️ Dis-le à voix haute avant de toucher
          </span>
        )}
      </span>
    </span>
  );
}

/** Grande icône d'écoute (décorative : le bouton réécouter est à part). */
function ListenIcon() {
  return (
    <span aria-hidden className="text-8xl">
      🎧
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
            {spokenForm.replace(/;/g, ' / ')}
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

function Example({ en, fr, clip }: { en: string; fr: string; clip: Clip | null }) {
  return (
    <div className="mt-1 flex items-center gap-2 text-sm">
      <div className="flex-1">
        <p lang="en" className="italic">
          {en}
        </p>
        <p lang="fr" className="text-slate-500 dark:text-slate-400">
          {fr}
        </p>
      </div>
      {clip && <Speaker clip={clip} label="Écouter l'exemple" />}
    </div>
  );
}

export function Syllables({ word, chosen }: { word: Word; chosen?: number | null }) {
  if (!word.syllables || word.syllables.length < 2 || word.stress === null) return null;
  return (
    <span className="text-slate-500 dark:text-slate-400">
      {word.syllables.map((s, i) => (
        <span key={i}>
          {i > 0 && '·'}
          {i === word.stress ? (
            <strong className="text-slate-900 dark:text-white">{s.toUpperCase()}</strong>
          ) : (
            <span className={i === chosen ? 'text-red-500 line-through' : undefined}>{s}</span>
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
  clip,
  children,
}: {
  en: string[];
  big: boolean;
  clip: Clip;
  children?: React.ReactNode;
}) {
  return (
    <div lang="en">
      <div className="flex items-center justify-center gap-2">
        <span className={big ? 'text-4xl font-bold' : 'text-2xl font-bold'}>{en[0]}</span>
        <Speaker clip={clip} />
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

function WordAnswer({ word, frToEn, def }: { word: Word; frToEn: boolean; def: CardDef }) {
  const english = (
    <EnglishBlock en={word.en} big clip={{ src: word.audio, text: word.en[0]! }}>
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
      <Example en={word.exampleEn} fr={word.exampleFr} clip={exampleClip(def)} />
    </>
  );
}

function ExpressionAnswer({ x, frToEn, def }: { x: Expression; frToEn: boolean; def: CardDef }) {
  const english = (
    <EnglishBlock en={x.en} big={frToEn} clip={{ src: x.audio, text: x.en[0]! }}>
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
      <Example en={x.exampleEn} fr={x.exampleFr} clip={exampleClip(def)} />
    </>
  );
}

function DrillAnswer({ builder, index, clip }: { builder: Builder; index: number; clip: Clip }) {
  const drill = builder.drills[index]!;
  return (
    <>
      <FrenchBlock fr={drill.fr} hint={null} big={false} />
      <EnglishBlock en={drill.en} big={false} clip={clip} />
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

function ReplayButtons({ clip, rate }: { clip: Clip; rate: number }) {
  const btn =
    'min-h-11 rounded-full bg-slate-100 px-4 text-sm font-medium active:bg-slate-200 dark:bg-slate-800 dark:active:bg-slate-700';
  return (
    <div className="flex gap-2">
      <button
        type="button"
        className={btn}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => void play(clip, rate)}
      >
        🔊 Réécouter
      </button>
      <button
        type="button"
        className={btn}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => void play(clip, 0.7)}
      >
        🐢 Lent 0,7×
      </button>
    </div>
  );
}

function Verdict({ ok, children }: { ok: boolean; children?: React.ReactNode }) {
  return (
    <div
      className={`rounded-xl px-3 py-2 text-sm font-semibold ${
        ok
          ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'bg-red-100 text-red-900 dark:bg-red-500/15 dark:text-red-300'
      }`}
    >
      {ok ? '✓ ' : '✗ '}
      {children}
    </div>
  );
}

export interface AnswerExtra {
  /** Dictée : texte tapé et correction. */
  typed?: { text: string; result: DictationResult };
  /** Paire minimale : mot entendu (a/b) et mot choisi (null : pas de réponse). */
  pair?: { heard: 'a' | 'b'; chosen: 'a' | 'b' | null };
  /** Syllabe accentuée ou option de grammaire : index choisi (-1 : pas de réponse). */
  choice?: number;
}

function GrammarAnswer({
  def,
  choice,
}: {
  def: Extract<CardDef, { kind: 'grammar' }>;
  choice?: number;
}) {
  const d = def.drill;
  const clip = defClip(def);
  if (d.kind === 'translate')
    return (
      <>
        <FrenchBlock fr={d.fr} hint={null} big={false} />
        <EnglishBlock en={d.en} big={false} clip={clip} />
      </>
    );
  if (d.kind === 'choose') {
    const picked = d.options[choice ?? -1];
    return (
      <>
        <Verdict ok={picked === d.answer}>
          {picked === undefined
            ? 'Pas de réponse'
            : picked === d.answer
              ? 'Bonne forme'
              : `Pas « ${picked} »`}
        </Verdict>
        <EnglishBlock en={[d.prompt.replace('___', d.answer)]} big={false} clip={clip} />
      </>
    );
  }
  return (
    <>
      <div lang="en" className="text-lg text-red-500 line-through">
        {d.prompt}
      </div>
      <EnglishBlock en={[d.answer]} big={false} clip={clip} />
    </>
  );
}

/** Bouton « Voir la règle » (grammaire, et builders liés à une règle). */
function RuleLinks({ rules, onShow }: { rules: Grammar[]; onShow: (r: Grammar) => void }) {
  if (!rules.length) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {rules.map((r) => (
        <button
          key={r.id}
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onShow(r);
          }}
          className="min-h-11 rounded-full bg-indigo-100 px-4 text-sm font-medium text-indigo-900 active:bg-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200"
        >
          📘 Voir la règle : {r.title}
        </button>
      ))}
    </div>
  );
}

export function Answer({
  view,
  latency,
  rate,
  extra,
  rules = [],
  onShowRule,
}: {
  view: CardView;
  latency: number | null;
  rate: number;
  extra: AnswerExtra;
  rules?: Grammar[];
  onShowRule?: (r: Grammar) => void;
}) {
  const { def } = view;
  const frToEn = def.direction === 'fr-en' || def.direction === 'img-en';
  return (
    <div className="flex h-full flex-col">
      <Tag view={view} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-5 py-3 text-center">
        {(view.leech || view.note) && (
          <div className="w-full rounded-xl bg-amber-50 px-3 py-2 text-left text-sm text-amber-950 dark:bg-amber-500/10 dark:text-amber-200">
            {view.leech && <span className="font-semibold">⚠ Carte difficile</span>}
            {view.note && (
              <span className="block">
                <span aria-hidden>💡 </span>
                {view.note}
              </span>
            )}
          </div>
        )}
        {def.kind === 'grammar' && <GrammarAnswer def={def} choice={extra.choice} />}
        {onShowRule && <RuleLinks rules={rules} onShow={onShowRule} />}
        {def.kind === 'word' && <WordAnswer word={def.word} frToEn={frToEn} def={def} />}
        {def.kind === 'image' && (
          <>
            <WordImage src={def.word.image} size="small" />
            <WordAnswer word={def.word} frToEn def={def} />
          </>
        )}
        {def.kind === 'expression' && (
          <ExpressionAnswer x={def.expression} frToEn={frToEn} def={def} />
        )}
        {def.kind === 'drill' && (
          <DrillAnswer builder={def.builder} index={def.index} clip={defClip(def)} />
        )}
        {def.kind === 'listen' && (
          <>
            {extra.typed && (
              <Verdict ok={extra.typed.result.ok}>
                {extra.typed.text || '(rien)'}
                {extra.typed.result.ok &&
                  !extra.typed.result.exact &&
                  ' — une faute de frappe tolérée'}
              </Verdict>
            )}
            <Big lang="en">{def.en}</Big>
            {def.word && (
              <div className="flex flex-wrap items-center justify-center gap-x-3 text-sm">
                <span className="text-slate-500 dark:text-slate-400">{def.word.ipa}</span>
                <Syllables word={def.word} />
              </div>
            )}
            <FrenchBlock fr={def.fr} hint={null} big={false} />
            <ReplayButtons clip={def.clip} rate={rate} />
          </>
        )}
        {def.kind === 'spoken' && (
          <>
            <div lang="en" className="text-lg text-slate-500 dark:text-slate-400">
              Entendu :{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-100">{def.spoken}</span>
            </div>
            <EnglishBlock en={[def.full]} big clip={def.fullClip} />
            <FrenchBlock fr={def.fr} hint={null} big={false} />
            <ReplayButtons clip={def.clip} rate={rate} />
          </>
        )}
        {def.kind === 'pair' && extra.pair && (
          <>
            <Verdict ok={extra.pair.heard === extra.pair.chosen}>
              {extra.pair.chosen === null
                ? 'Pas de réponse'
                : extra.pair.heard === extra.pair.chosen
                  ? 'Bien entendu'
                  : 'Ce n’était pas ce mot'}
            </Verdict>
            {(['a', 'b'] as const).map((side) => {
              const w = def.pair[side];
              return (
                <div
                  key={side}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-4 py-2 ${
                    extra.pair!.heard === side
                      ? 'bg-blue-50 ring-2 ring-blue-500 dark:bg-blue-500/10'
                      : 'bg-slate-100 dark:bg-slate-800'
                  }`}
                >
                  <span lang="en" className="text-2xl font-bold">
                    {w.word}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">{w.ipa}</span>
                  <Speaker clip={{ src: w.audio, text: w.word }} rate={rate} />
                </div>
              );
            })}
            <p className="text-sm text-slate-500 dark:text-slate-400">Entendu : le mot encadré.</p>
          </>
        )}
        {def.kind === 'stress' && (
          <>
            <Verdict ok={extra.choice === def.word.stress}>
              {extra.choice === def.word.stress
                ? 'Bonne syllabe'
                : extra.choice === -1
                  ? 'Pas de réponse'
                  : 'Accent ailleurs'}
            </Verdict>
            <div className="text-3xl">
              <Syllables word={def.word} chosen={extra.choice} />
            </div>
            <EnglishBlock
              en={[def.word.en[0]!]}
              big={false}
              clip={{ src: def.word.audio, text: def.word.en[0]! }}
            >
              <div className="mt-1 text-sm text-slate-500 dark:text-slate-400">{def.word.ipa}</div>
            </EnglishBlock>
            <FrenchBlock fr={def.word.fr} hint={def.word.frHint} big={false} />
          </>
        )}
      </div>
      <div className="pb-3 text-center text-xs text-slate-400 tabular-nums">
        {latency === null ? 'Temps écoulé' : `${(latency / 1000).toFixed(1).replace('.', ',')} s`}
        {interactionOf(def) === 'tap' || interactionOf(def) === 'dictation'
          ? ' · glisse ← raté, → trouvé'
          : ''}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- règles

/** Contenu d'une règle : explication, piège des francophones, exemples écoutables. */
export function RuleDetails({ rule }: { rule: Grammar }) {
  return (
    <div className="flex flex-col gap-3 text-left">
      <p className="text-base leading-relaxed">{rule.rule}</p>
      {rule.frTrap && (
        <div className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
          ⚠️ Piège des francophones : {rule.frTrap}
        </div>
      )}
      <ul className="space-y-2">
        {rule.examples.map((x, i) => (
          <li
            key={x.en}
            className="flex items-center gap-3 rounded-xl bg-slate-100 px-3 py-2 dark:bg-slate-800"
          >
            <span className="flex-1">
              <span lang="en" className="block font-medium">
                {x.en}
              </span>
              <span lang="fr" className="block text-sm text-slate-500 dark:text-slate-400">
                {x.fr}
              </span>
            </span>
            <Speaker clip={{ src: audioPath(`${rule.id}#ex${i}`), text: x.en }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Fiche de règle en surimpression (« Voir la règle »). */
export function RuleSheet({ rule, onClose }: { rule: Grammar; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-30 flex items-end bg-black/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={rule.title}
        className="anim-sheet-in safe-area mx-auto max-h-[88%] w-full max-w-md overflow-y-auto rounded-t-3xl bg-slate-50 px-5 pt-4 pb-6 dark:bg-slate-950"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-xs font-semibold tracking-wide text-indigo-500 uppercase">
          Grammaire · {rule.level}
        </span>
        <h2 className="mb-3 text-xl font-bold">{rule.title}</h2>
        <RuleDetails rule={rule} />
        <button
          type="button"
          onClick={onClose}
          className="mt-4 min-h-14 w-full rounded-2xl bg-slate-200 font-semibold dark:bg-slate-800"
        >
          Fermer
        </button>
      </div>
    </div>
  );
}

/** Première rencontre d'une règle : fiche découverte, sans chrono. */
export function RuleDiscovery({ rule, onContinue }: { rule: Grammar; onContinue: () => void }) {
  return (
    <div className="mt-3 flex flex-1 flex-col rounded-3xl bg-white shadow-sm ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
      <span className="pt-4 text-center text-xs font-semibold tracking-wide text-indigo-500 uppercase">
        Nouvelle règle
      </span>
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 py-3">
        <h2 className="text-center text-2xl font-bold">{rule.title}</h2>
        <RuleDetails rule={rule} />
      </div>
      <button
        type="button"
        onClick={onContinue}
        className="mx-4 mb-4 flex min-h-16 items-center justify-center rounded-2xl bg-indigo-600 text-xl font-bold text-white active:bg-indigo-700"
      >
        Compris, on s'entraîne
      </button>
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
          <Speaker clip={{ src: builder.audio, text: builder.en[0]! }} />
        </div>
        <p className="text-base">{builder.note}</p>
        {builder.spokenForm && (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            À l'oral : <span lang="en">{builder.spokenForm.replace(/;/g, ' / ')}</span>
          </p>
        )}
        <ul className="w-full space-y-2 text-left">
          {builder.drills.slice(0, 2).map((d, i) => (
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
              <Speaker clip={{ src: audioPath(`${builder.id}#${i}`), text: d.en[0]! }} />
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
