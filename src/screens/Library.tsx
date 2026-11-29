import { useEffect, useMemo, useState } from 'react';
import { LEVELS, type Level } from '../content/schemas';
import { db } from '../db/db';
import { loadContent } from '../session/catalog';
import { isLeech } from '../srs/mastery';
import type { CardState } from '../srs/types';
import { cardStatus, type CardStatus } from '../stats/stats';
import { card, Chip, primaryButton, Screen, secondaryButton, TopBar } from '../ui/common';

import { buildEntries, matches, type LibraryEntry } from '../library/entries';

type Filter = 'all' | 'seen' | 'mastered' | 'leech' | 'starred' | 'suspended';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'seen', label: 'Vues' },
  { id: 'mastered', label: 'Maîtrisées' },
  { id: 'leech', label: 'Difficiles' },
  { id: 'starred', label: '★ Étoilées' },
  { id: 'suspended', label: 'Suspendues' },
];

const STATUS_LABEL: Record<CardStatus, string> = {
  new: 'pas encore révisée',
  learning: 'en apprentissage',
  review: 'en révision',
  mastered: 'maîtrisée',
};

const PAGE = 40;

const directionLabel = (c: CardState): string => {
  const sub = c.entryId.includes('#') ? ` · phrase ${Number(c.entryId.split('#')[1]) + 1}` : '';
  const dir: Record<CardState['direction'], string> = {
    'fr-en': 'FR → EN',
    'en-fr': 'EN → FR',
    'img-en': 'Image',
    'audio-fr': 'Écoute',
    'audio-write': 'Dictée',
    single: c.module === 'pronunciation' ? 'Prononciation' : 'Exercice',
  };
  return dir[c.direction] + sub;
};

interface Props {
  onBack: () => void;
  onReview: (keys: string[]) => void;
}

export function Library({ onBack, onReview }: Props) {
  const [entries, setEntries] = useState<LibraryEntry[] | null>(null);
  const [cards, setCards] = useState<CardState[]>([]);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<Level | 'all'>('all');
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [content, all] = await Promise.all([loadContent(LEVELS), db.cards.toArray()]);
      if (cancelled) return;
      setEntries(buildEntries(content));
      setCards(all);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const byEntry = useMemo(() => {
    const m = new Map<string, CardState[]>();
    for (const c of cards) {
      const id = c.entryId.split('#')[0]!;
      m.set(id, [...(m.get(id) ?? []), c]);
    }
    return m;
  }, [cards]);

  const results = useMemo(() => {
    if (!entries) return [];
    return entries.filter((e) => {
      if (level !== 'all' && e.level !== level) return false;
      const mine = byEntry.get(e.id) ?? [];
      switch (filter) {
        case 'seen':
          if (!mine.some((c) => c.fsrs.reps > 0)) return false;
          break;
        case 'mastered':
          if (!mine.some((c) => cardStatus(c) === 'mastered')) return false;
          break;
        case 'leech':
          if (!mine.some(isLeech)) return false;
          break;
        case 'starred':
          if (!mine.some((c) => c.starred)) return false;
          break;
        case 'suspended':
          if (!mine.some((c) => c.suspended)) return false;
          break;
      }
      return matches(e, query);
    });
  }, [entries, query, level, filter, byEntry]);

  const starredKeys = cards.filter((c) => c.starred && !c.suspended).map((c) => c.key);

  /** Applique une modification à toutes les cartes d'une entrée. */
  const update = async (id: string, patch: (c: CardState) => CardState | null) => {
    const mine = byEntry.get(id) ?? [];
    const next = mine.map(patch);
    await db.transaction('rw', db.cards, async () => {
      for (let i = 0; i < mine.length; i++) {
        const n = next[i];
        if (n) await db.cards.put(n);
        else await db.cards.delete(mine[i]!.key);
      }
    });
    setCards(await db.cards.toArray());
  };

  return (
    <Screen>
      <TopBar title="Bibliothèque" onBack={onBack} />
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(PAGE);
        }}
        placeholder="Rechercher en français ou en anglais"
        aria-label="Rechercher"
        className="mt-2 min-h-12 w-full rounded-2xl bg-white px-4 text-base ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-blue-500 dark:bg-slate-900 dark:ring-slate-700"
      />
      <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Niveau">
        <Chip selected={level === 'all'} onClick={() => setLevel('all')}>
          Tous
        </Chip>
        {LEVELS.map((l) => (
          <Chip key={l} selected={level === l} onClick={() => setLevel(l)}>
            {l}
          </Chip>
        ))}
      </div>
      <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Filtre">
        {FILTERS.map((f) => (
          <Chip key={f.id} selected={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </Chip>
        ))}
      </div>

      {starredKeys.length > 0 && (
        <button
          type="button"
          className={`${secondaryButton} mt-3`}
          onClick={() => onReview(starredKeys)}
        >
          Réviser les étoilées ({starredKeys.length})
        </button>
      )}

      {!entries ? (
        <p className="mt-10 text-center text-slate-500">Chargement…</p>
      ) : (
        <>
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400" aria-live="polite">
            {results.length} résultat{results.length > 1 ? 's' : ''}
          </p>
          <ul className="mt-2 space-y-2">
            {results.slice(0, limit).map((e) => (
              <EntryRow
                key={e.id}
                entry={e}
                cards={byEntry.get(e.id) ?? []}
                open={open === e.id}
                onToggle={() => setOpen(open === e.id ? null : e.id)}
                onUpdate={(patch) => update(e.id, patch)}
              />
            ))}
          </ul>
          {results.length > limit && (
            <button
              type="button"
              className={`${secondaryButton} mt-3`}
              onClick={() => setLimit(limit + PAGE)}
            >
              Afficher plus
            </button>
          )}
        </>
      )}
    </Screen>
  );
}

function EntryRow({
  entry,
  cards,
  open,
  onToggle,
  onUpdate,
}: {
  entry: LibraryEntry;
  cards: CardState[];
  open: boolean;
  onToggle: () => void;
  onUpdate: (patch: (c: CardState) => CardState | null) => Promise<void>;
}) {
  const [note, setNote] = useState(cards.find((c) => c.note)?.note ?? '');
  const [confirmReset, setConfirmReset] = useState(false);
  const starred = cards.some((c) => c.starred);
  const suspended = cards.length > 0 && cards.every((c) => c.suspended);
  const best = cards.map(cardStatus);
  const status: CardStatus | null = best.includes('mastered')
    ? 'mastered'
    : best.includes('review')
      ? 'review'
      : best.includes('learning')
        ? 'learning'
        : cards.length
          ? 'new'
          : null;
  const leech = cards.some(isLeech);

  return (
    <li className={`${card} overflow-hidden`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">
            {starred && <span aria-label="étoilée">★ </span>}
            {entry.fr}
          </span>
          <span lang="en" className="block truncate text-sm text-slate-500 dark:text-slate-400">
            {entry.en}
          </span>
        </span>
        <span className="shrink-0 text-right text-xs text-slate-500 dark:text-slate-400">
          <span className="block">
            {entry.level} · {entry.kind}
          </span>
          <span
            className={`block ${status === 'mastered' ? 'text-emerald-600' : leech ? 'text-amber-600' : ''}`}
          >
            {suspended
              ? 'suspendue'
              : leech
                ? 'difficile'
                : status
                  ? STATUS_LABEL[status]
                  : 'pas encore vue'}
          </span>
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-100 px-4 py-3 dark:border-slate-800">
          {cards.length === 0 ? (
            <p className="text-sm text-slate-500">
              Pas encore vue : elle arrivera en séance quand tu travailleras ce niveau.
            </p>
          ) : (
            <>
              <ul className="space-y-1 text-sm">
                {cards.map((c) => (
                  <li key={c.key} className="flex justify-between gap-2">
                    <span>{directionLabel(c)}</span>
                    <span className="text-right text-slate-500 dark:text-slate-400">
                      {c.suspended ? 'suspendue' : STATUS_LABEL[cardStatus(c)]}
                      {!c.suspended && c.fsrs.reps > 0 && (
                        <> · {new Date(c.fsrs.dueAt).toLocaleDateString('fr-FR')}</>
                      )}
                      {c.lapses > 0 && (
                        <>
                          {' '}
                          · {c.lapses} échec{c.lapses > 1 ? 's' : ''}
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={starred}
                  className="min-h-12 rounded-xl bg-slate-100 font-medium dark:bg-slate-800"
                  onClick={() => void onUpdate((c) => ({ ...c, starred: !starred }))}
                >
                  {starred ? '★ Étoilée' : '☆ Étoile'}
                </button>
                <button
                  type="button"
                  aria-pressed={suspended}
                  className="min-h-12 rounded-xl bg-slate-100 font-medium dark:bg-slate-800"
                  onClick={() => void onUpdate((c) => ({ ...c, suspended: !suspended }))}
                >
                  {suspended ? 'Reprendre' : 'Suspendre'}
                </button>
              </div>

              <label className="mt-3 block text-sm font-medium" htmlFor={`note-${entry.id}`}>
                Astuce mémo
              </label>
              <textarea
                id={`note-${entry.id}`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="Ex. « borrow » : je BORROW (j'emprunte), I lend (je prête)"
                className="mt-1 w-full rounded-xl bg-slate-50 px-3 py-2 text-base ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-blue-500 dark:bg-slate-800 dark:ring-slate-700"
              />
              <button
                type="button"
                className={`${primaryButton} mt-2 min-h-12 text-base`}
                onClick={() => void onUpdate((c) => ({ ...c, note: note.trim() || undefined }))}
              >
                Enregistrer l’astuce
              </button>

              {confirmReset ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className="min-h-12 rounded-xl bg-red-600 font-semibold text-white"
                    onClick={() => {
                      setConfirmReset(false);
                      void onUpdate(() => null);
                    }}
                  >
                    Oui, réinitialiser
                  </button>
                  <button
                    type="button"
                    className="min-h-12 rounded-xl bg-slate-100 font-medium dark:bg-slate-800"
                    onClick={() => setConfirmReset(false)}
                  >
                    Annuler
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="mt-3 min-h-12 w-full rounded-xl text-sm font-medium text-red-600"
                  onClick={() => setConfirmReset(true)}
                >
                  Réinitialiser (repartir de zéro)
                </button>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}
