/**
 * Progression locale (IndexedDB via Dexie), section 5 de SPEC.md.
 * Le contenu n'est jamais copié ici : seuls les identifiants sont référencés.
 */
import Dexie, { type Table } from 'dexie';
import type { Level } from '../content/schemas';
import type { CardState, ReviewLog } from '../srs/types';

export type DirectionSetting = 'fr-en' | 'en-fr' | 'mixed';

export interface SessionSize {
  kind: 'cards' | 'minutes';
  value: number;
}

export interface Settings {
  id: 'me';
  timerMs: number;
  fluencyMode: boolean;
  newPerSession: number;
  dailyNewLimit: number;
  dailyGoalCards: number;
  includeLowerLevels: boolean;
  autoSpeak: boolean;
  haptics: boolean;
  theme: 'system' | 'light' | 'dark';
  /** Taille du texte : « auto » suit le réglage d'iOS (Dynamic Type). */
  textSize: TextSize;
  // Réglages de séance mémorisés (section 3, écran 3).
  level: Level;
  direction: DirectionSetting;
  sessionSize: SessionSize;
  themeFilter: string[];
  // Module Écoute (section 3).
  listeningSource: ListeningSource;
  dictation: boolean;
  /** Intervalle de répétition du son, 1 500 à 5 000 ms. */
  repeatMs: number;
  /** Vitesse de lecture : 0,7 / 1 / 1,2. */
  playbackRate: number;
  /** « Écoute seule » : ne pas attendre d'avoir vu la carte à l'écrit. */
  listeningOnly: boolean;
  listeningTimerMs: number;
  // Module Prononciation.
  pronunciationExercise: PronunciationExercise;
  /** Test de placement fait (ou passé) : ne plus le proposer au lancement. */
  placementDone: boolean;
  /** Date ISO du dernier export (rappel tous les 7 jours). */
  lastBackupAt: string | null;
  /** Lundi (AAAA-MM-JJ) de la semaine dont le bilan a été fermé. */
  weeklyReportSeen: string | null;
}

export type TextSize = 'auto' | 'normal' | 'large' | 'xlarge';
export type ListeningSource = 'word' | 'expression' | 'builder' | 'example' | 'mix';
export type PronunciationExercise = 'pairs' | 'stress' | 'spoken' | 'mix';

export const DEFAULT_SETTINGS: Settings = {
  id: 'me',
  timerMs: 5000,
  fluencyMode: false,
  newPerSession: 10,
  dailyNewLimit: 25,
  dailyGoalCards: 100,
  includeLowerLevels: false,
  autoSpeak: false,
  haptics: true,
  theme: 'system',
  textSize: 'auto',
  level: 'A1',
  direction: 'fr-en',
  sessionSize: { kind: 'cards', value: 50 },
  themeFilter: [],
  listeningSource: 'mix',
  dictation: false,
  repeatMs: 2500,
  playbackRate: 1,
  listeningOnly: false,
  listeningTimerMs: 8000,
  pronunciationExercise: 'mix',
  placementDone: false,
  lastBackupAt: null,
  weeklyReportSeen: null,
};

export interface SessionRecord {
  id: string;
  start: string;
  end?: string;
  level: string;
  module: string;
  direction: string;
  cards: number;
  correct: number;
  newCards: number;
  avgLatencyMs: number;
}

/** Fiche « découverte » déjà vue (sentence builder, puis règle de grammaire). */
export interface Discovery {
  id: string;
  ts: string;
}

/** Examen de passage (section 3) : résultat et points faibles. */
export interface ExamRecord {
  id?: number;
  level: Level;
  ts: string;
  total: number;
  correct: number;
  medianMs: number;
  passed: boolean;
  /** Cartes ratées (pour la séance ciblée). */
  weakKeys: string[];
}

/** Écoute passive (Baladeur) : une carte entendue, sans note FSRS. */
export interface Exposure {
  id?: number;
  key: string;
  ts: string;
}

/** Nombre de révisions d'un jour local : série et calendrier sans relire le journal. */
export interface DayCount {
  day: string;
  n: number;
}

/** Date locale AAAA-MM-JJ. */
export const localDay = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export class FluentDB extends Dexie {
  cards!: Table<CardState, string>;
  reviews!: Table<ReviewLog, number>;
  sessions!: Table<SessionRecord, string>;
  settings!: Table<Settings, string>;
  discovered!: Table<Discovery, string>;
  exposures!: Table<Exposure, number>;
  exams!: Table<ExamRecord, number>;
  days!: Table<DayCount, string>;

  constructor(name = 'fluentflash') {
    super(name);
    this.version(1).stores({
      cards: 'key, level, module, fsrs.dueAt, [level+module]',
      reviews: '++id, key, ts, sessionId',
      sessions: 'id, start',
      settings: 'id',
    });
    // v2 (phase 4) : fiches découverte des builders. Les tables existantes sont conservées.
    this.version(2).stores({ discovered: 'id' });
    // v3 (phase 5.1) : expositions du mode Baladeur (comptées à part des révisions).
    this.version(3).stores({ exposures: '++id, key, ts' });
    // v4 (phase 5.2) : historique des examens de passage.
    this.version(4).stores({ exams: '++id, level, ts' });
    // v5 : compteur de révisions par jour, calculé une fois depuis le journal.
    // Le journal détaillé peut ensuite être élagué sans perdre série ni calendrier.
    this.version(5)
      .stores({ days: 'day' })
      .upgrade(async (tx) => {
        const counts = new Map<string, number>();
        await tx.table<ReviewLog>('reviews').each((r) => {
          const day = localDay(new Date(r.ts));
          counts.set(day, (counts.get(day) ?? 0) + 1);
        });
        await tx.table<DayCount>('days').bulkPut([...counts].map(([day, n]) => ({ day, n })));
      });
  }
}

export const db = new FluentDB();
