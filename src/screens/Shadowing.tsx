import { useEffect, useRef, useState } from 'react';
import { levelsFor, loadBuildersFor, loadWordsFor } from '../content/load';
import { audioPath } from '../content/schemas';
import type { Settings } from '../db/db';
import { play, stopAudio, wait, type Clip } from '../lib/audio';
import { card, primaryButton, Screen, secondaryButton, TopBar } from '../ui/common';

interface Sentence {
  en: string;
  fr: string;
  clip: Clip;
}

const POSITION_KEY = 'fluentflash.shadowing.position';

/** Mini-phrases des builders puis phrases d'exemple des mots, du niveau choisi. */
async function loadSentences(settings: Settings): Promise<Sentence[]> {
  const levels = levelsFor(settings.level, settings.includeLowerLevels);
  const [builders, words] = await Promise.all([loadBuildersFor(levels), loadWordsFor(levels)]);
  return [
    ...builders.flatMap((b) =>
      b.drills.map((d, i) => ({
        en: d.en[0]!,
        fr: d.fr,
        clip: { src: audioPath(`${b.id}#${i}`), text: d.en[0]! },
      })),
    ),
    ...[...words]
      .sort((a, b) => a.freqRank - b.freqRank)
      .map((w) => ({
        en: w.exampleEn,
        fr: w.exampleFr,
        clip: { src: audioPath(`${w.id}#ex`), text: w.exampleEn },
      })),
  ];
}

function readPosition(): number {
  try {
    return Number(localStorage.getItem(POSITION_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

/**
 * Shadowing : écouter une phrase, la répéter en même temps en s'enregistrant,
 * puis réécouter le modèle et sa propre voix. Pas de note automatique.
 */
export function Shadowing({ settings, onBack }: { settings: Settings; onBack: () => void }) {
  const [sentences, setSentences] = useState<Sentence[] | null>(null);
  const [index, setIndex] = useState(readPosition);
  const [recording, setRecording] = useState(false);
  const [take, setTake] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const takeAudio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    void loadSentences(settings).then(setSentences);
    return () => {
      stopAudio();
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(POSITION_KEY, String(index));
    } catch {
      // stockage indisponible : on recommencera au début
    }
  }, [index]);

  const s = sentences && sentences.length ? sentences[index % sentences.length]! : null;

  const record = async () => {
    setError(null);
    if (recording) {
      recorder.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        if (take) URL.revokeObjectURL(take);
        setTake(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })));
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
      // On lance le modèle en même temps : c'est le principe du shadowing.
      if (s) void play(s.clip, settings.playbackRate);
    } catch {
      setError("Micro indisponible : autorise l'accès au micro dans Safari.");
    }
  };

  const playTake = (url: string) =>
    new Promise<void>((resolve) => {
      const a = takeAudio.current ?? new Audio();
      takeAudio.current = a;
      a.src = url;
      a.onended = () => resolve();
      void a.play().catch(() => resolve());
    });

  const compare = async () => {
    if (!s || !take) return;
    await play(s.clip, settings.playbackRate);
    await wait(600);
    await playTake(take);
  };

  const go = (delta: number) => {
    if (!sentences) return;
    stopAudio();
    if (take) URL.revokeObjectURL(take);
    setTake(null);
    setIndex((i) => (i + delta + sentences.length) % sentences.length);
  };

  return (
    <Screen>
      <TopBar title="Shadowing" onBack={onBack} />
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Écoute, puis répète <strong>en même temps</strong> que la voix en t'enregistrant. Compare
        ensuite : le rythme et la mélodie comptent plus que chaque son. 5 minutes par jour
        suffisent.
      </p>
      {!s ? (
        <p className="m-auto text-slate-500">Préparation…</p>
      ) : (
        <>
          <section
            className={`${card} mt-4 flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center`}
          >
            <span className="text-sm text-slate-400 tabular-nums">
              {(index % sentences!.length) + 1} / {sentences!.length}
            </span>
            <span lang="en" className="text-3xl leading-tight font-bold">
              {s.en}
            </span>
            <span lang="fr" className="text-slate-500 dark:text-slate-400">
              {s.fr}
            </span>
            <button
              type="button"
              className="mt-2 min-h-11 rounded-full bg-slate-100 px-4 text-sm font-medium dark:bg-slate-800"
              onClick={() => void play(s.clip, settings.playbackRate)}
            >
              🔊 Écouter
            </button>
          </section>
          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
          <div className="mt-3 flex flex-col gap-3">
            <button
              type="button"
              className={`${primaryButton} ${recording ? 'bg-red-600 active:bg-red-700' : ''}`}
              onClick={() => void record()}
            >
              {recording ? '⏹ Arrêter' : '🎙 Répéter en m’enregistrant'}
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={!take}
              onClick={() => void compare()}
            >
              ▶ Comparer (modèle puis ma voix)
            </button>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" className={secondaryButton} onClick={() => go(-1)}>
                ‹ Précédente
              </button>
              <button type="button" className={secondaryButton} onClick={() => go(1)}>
                Suivante ›
              </button>
            </div>
          </div>
        </>
      )}
    </Screen>
  );
}
