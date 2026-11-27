import { useEffect, useState } from 'react';
import { WORD_LEVELS, loadWords } from '../content/load';
import type { Word } from '../content/schemas';
import { Screen, TopBar, primaryButton } from '../ui/common';
import { WordImage } from './cards';

const STORAGE_KEY = 'fluentflash.rejectedImages';

function readRejected(): string[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

/** Clé d'un mot dans content/images/openmoji.txt. */
const mappingKey = (w: Word) => `${w.en[0]}${w.enHint ? `[${w.enHint}]` : ''}/${w.pos}`;

/**
 * Écran développeur (ouvrir l'app avec ?dev=images) : passer en revue les images
 * et marquer celles qui sont ambiguës. « Copier la liste » donne les lignes à
 * retirer de content/images/openmoji.txt.
 */
export function ImageReview({ onBack }: { onBack: () => void }) {
  const [words, setWords] = useState<Word[]>([]);
  const [rejected, setRejected] = useState<string[]>(readRejected);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void Promise.all(WORD_LEVELS.map(loadWords)).then((all) =>
      setWords(all.flat().filter((w) => w.image)),
    );
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rejected));
    } catch {
      // stockage indisponible : la sélection reste en mémoire
    }
  }, [rejected]);

  const toggle = (key: string) =>
    setRejected((r) => (r.includes(key) ? r.filter((k) => k !== key) : [...r, key]));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(rejected.join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Screen>
      <TopBar title={`Revue des images (${words.length})`} onBack={onBack} />
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Touche une image ambiguë pour la marquer. {rejected.length} marquée(s).
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {words.map((w) => {
          const key = mappingKey(w);
          const off = rejected.includes(key);
          return (
            <button
              key={w.id}
              type="button"
              aria-pressed={off}
              onClick={() => toggle(key)}
              className={`flex flex-col items-center rounded-xl p-2 text-xs ring-1 ${
                off
                  ? 'bg-red-50 opacity-50 ring-red-500 dark:bg-red-500/10'
                  : 'bg-white ring-slate-200 dark:bg-slate-900 dark:ring-slate-800'
              }`}
            >
              <WordImage src={w.image!} size="small" />
              <span className="font-semibold">{w.en[0]}</span>
              <span className="text-slate-500">{w.fr}</span>
            </button>
          );
        })}
      </div>
      <div className="sticky bottom-0 bg-slate-50 pt-3 dark:bg-[#0b1120]">
        <button
          type="button"
          className={primaryButton}
          onClick={() => void copy()}
          disabled={!rejected.length}
        >
          {copied ? 'Liste copiée ✓' : 'Copier la liste des images à retirer'}
        </button>
      </div>
    </Screen>
  );
}
