import { useEffect, useRef, useState } from 'react';
import { levelsFor } from '../content/load';
import { db, type Settings } from '../db/db';
import { allCards } from '../db/repo';
import { play, stopAudio, wait, type Clip } from '../lib/audio';
import { speak } from '../lib/speech';
import { defClip, defText, loadDefs, type CardDef } from '../session/catalog';
import { isMastered } from '../srs/mastery';
import { card, primaryButton, Screen, secondaryButton, Toggle, TopBar } from '../ui/common';

interface Item {
  key: string;
  clip: Clip;
  en: string;
  fr: string;
}

/** Nombre maximal de cartes rejouées en boucle. */
const MAX_ITEMS = 60;

/**
 * Cartes en cours d'apprentissage (vues, pas encore maîtrisées), les plus
 * récemment révisées d'abord.
 */
async function loadItems(settings: Settings): Promise<Item[]> {
  const levels = levelsFor(settings.level, settings.includeLowerLevels);
  const opts = { levels, direction: 'mixed' as const, themeFilter: [] };
  const defs = (
    await Promise.all(
      (['word', 'image', 'expression', 'builder'] as const).map((m) => loadDefs(m, opts)),
    )
  ).flat();
  const byKey = new Map<string, CardDef>(defs.map((d) => [d.key, d]));
  const seen = new Set<string>();
  return (await allCards(db))
    .filter((c) => !c.suspended && !isMastered(c) && byKey.has(c.key))
    .sort((a, b) => (b.fsrs.lastReviewAt ?? '').localeCompare(a.fsrs.lastReviewAt ?? ''))
    .flatMap((c) => {
      const def = byKey.get(c.key)!;
      // Une seule fois par entrée (FR→EN et EN→FR donnent le même son).
      const id = def.kind === 'drill' ? def.entryId : def.group;
      if (seen.has(id)) return [];
      seen.add(id);
      const t = defText(def);
      return [{ key: c.key, clip: defClip(def), en: t.en, fr: t.fr }];
    })
    .slice(0, MAX_ITEMS);
}

type WakeLockSentinelLike = { release: () => Promise<void> };

/**
 * Mode Baladeur (écoute passive) : anglais → pause 3 s → français → anglais.
 * Compté comme « exposition », sans note FSRS.
 */
export function Baladeur({ settings, onBack }: { settings: Settings; onBack: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [heard, setHeard] = useState(0);
  const [keepAwake, setKeepAwake] = useState(true);
  const run = useRef(0);
  const indexRef = useRef(0);

  useEffect(() => {
    void loadItems(settings).then(setItems);
    return () => {
      // Voulu : incrémenter le compteur au démontage arrête la boucle de lecture.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      run.current++;
      stopAudio();
    };
  }, [settings]);

  // Garder l'écran allumé pendant la lecture (iOS coupe souvent le son à l'écran verrouillé).
  useEffect(() => {
    if (!playing || !keepAwake) return;
    let lock: WakeLockSentinelLike | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> };
    };
    void nav.wakeLock
      ?.request('screen')
      .then((l) => (lock = l))
      .catch(() => {});
    return () => void lock?.release();
  }, [playing, keepAwake]);

  const loop = async (from: number) => {
    if (!items?.length) return;
    const mine = ++run.current;
    const alive = () => mine === run.current;
    let i = from;
    while (alive()) {
      const it = items[i % items.length]!;
      indexRef.current = i % items.length;
      setIndex(indexRef.current);
      if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: it.en,
          artist: it.fr,
          album: 'FluentFlash — Baladeur',
        });
      }
      await play(it.clip, settings.playbackRate);
      if (!alive()) break;
      await wait(3000);
      if (!alive()) break;
      await speak(it.fr, 1, 'fr-FR');
      if (!alive()) break;
      await wait(1000);
      if (!alive()) break;
      await play(it.clip, settings.playbackRate);
      if (!alive()) break;
      await db.exposures.add({ key: it.key, ts: new Date().toISOString() });
      setHeard((n) => n + 1);
      await wait(2000);
      i++;
    }
  };

  const start = (from = indexRef.current) => {
    setPlaying(true);
    void loop(from);
  };
  const pause = () => {
    run.current++;
    stopAudio();
    setPlaying(false);
  };
  const skip = () => {
    const next = (indexRef.current + 1) % Math.max(1, items?.length ?? 1);
    indexRef.current = next;
    setIndex(next);
    if (playing) start(next);
  };

  // Commandes de l'écran verrouillé / des écouteurs.
  const controls = useRef({ start, pause, skip });
  useEffect(() => {
    controls.current = { start, pause, skip };
  });
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => controls.current.start());
    ms.setActionHandler('pause', () => controls.current.pause());
    ms.setActionHandler('nexttrack', () => controls.current.skip());
    return () => {
      ms.setActionHandler('play', null);
      ms.setActionHandler('pause', null);
      ms.setActionHandler('nexttrack', null);
    };
  }, []);

  const current = items?.[index];

  return (
    <Screen>
      <TopBar
        title="Baladeur"
        onBack={() => {
          pause();
          onBack();
        }}
      />
      {items === null ? (
        <p className="m-auto text-slate-500">Préparation…</p>
      ) : items.length === 0 ? (
        <p className="m-auto text-center text-slate-500">
          Rien à écouter pour l'instant : le Baladeur rejoue les cartes en cours d'apprentissage.
          Fais d'abord quelques séances.
        </p>
      ) : (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Anglais → pause → français → anglais, en boucle sur {items.length} cartes en cours
            d'apprentissage. Écoute passive : pas de note, compté comme exposition.
          </p>
          <section
            className={`${card} mt-4 flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center`}
          >
            <span className="text-sm text-slate-400 tabular-nums">
              {index + 1} / {items.length}
            </span>
            <span lang="en" className="text-3xl font-bold">
              {current?.en}
            </span>
            <span lang="fr" className="text-lg text-slate-500 dark:text-slate-400">
              {current?.fr}
            </span>
            <span className="text-xs text-slate-400">{heard} écoute(s) dans cette session</span>
          </section>
          <Toggle
            label="Garder l'écran allumé"
            hint="Sur iPhone, le son d'une web app s'arrête souvent quand l'écran se verrouille."
            checked={keepAwake}
            onChange={setKeepAwake}
          />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button
              type="button"
              className={primaryButton}
              onClick={() => (playing ? pause() : start())}
            >
              {playing ? '⏸ Pause' : '▶ Lecture'}
            </button>
            <button type="button" className={secondaryButton} onClick={skip}>
              ⏭ Suivante
            </button>
          </div>
        </>
      )}
    </Screen>
  );
}
