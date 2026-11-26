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
  // Réglages de séance mémorisés (section 3, écran 3).
  level: Level;
  direction: DirectionSetting;
  sessionSize: SessionSize;
  themeFilter: string[];
}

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
  level: 'A1',
  direction: 'fr-en',
  sessionSize: { kind: 'cards', value: 50 },
  themeFilter: [],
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

export class FluentDB extends Dexie {
  cards!: Table<CardState, string>;
  reviews!: Table<ReviewLog, number>;
  sessions!: Table<SessionRecord, string>;
  settings!: Table<Settings, string>;
  discovered!: Table<Discovery, string>;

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
  }
}

export const db = new FluentDB();
