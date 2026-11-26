/**
 * Constantes du moteur de répétition (section 4 de SPEC.md).
 * Toutes les valeurs réglables sont ici.
 */
import type { Module } from './types';

// --- Note = choix + temps de réponse -------------------------------------
/** Au-delà de ce ratio (temps / chrono), une réussite vaut Hard. */
export const HARD_RATIO = 0.7;
/** En dessous de ce ratio (et sous EASY_MAX_MS), une réussite vaut Easy. */
export const EASY_RATIO = 0.35;
/** Temps absolu maximal pour un Easy. */
export const EASY_MAX_MS = 2500;

// --- FSRS (planification entre les jours) ---------------------------------
export const DESIRED_RETENTION = 0.9;
export const MAXIMUM_INTERVAL_DAYS = 180;

// --- File de session (à l'intérieur d'une séance) -------------------------
/** Raté → réinsérée entre 3 et 5 cartes plus loin. */
export const RELEARN_GAP: readonly [number, number] = [3, 5];
/** Après la 1re réussite d'une carte ratée → réinsérée 8 à 12 cartes plus loin. */
export const CONFIRM_GAP: readonly [number, number] = [8, 12];
/** Réussites consécutives nécessaires pour sortir du réapprentissage. */
export const STREAK_TO_EXIT = 2;
/** Hard sur une carte nouvelle → réinsérée 10 cartes plus loin, une fois. */
export const HARD_NEW_GAP = 10;
/** Plafond de cartes « en cours » (réservoir de réapprentissage). */
export const MAX_IN_FLIGHT = 12;
/** Au plus une nouvelle carte toutes les N cartes. */
export const NEW_SPACING = 4;
/** Probabilité de tirer une nouvelle carte quand des cartes dues attendent. */
export const NEW_PROBABILITY = 0.25;
/** Nouvelles suspendues tant que le nombre de cartes dues atteint ce seuil. */
export const BACKLOG_BRAKE = 150;
/** Les cartes dues sont mélangées par paquets de cette taille. */
export const DUE_SHUFFLE_CHUNK = 10;
/** Les nouvelles sont tirées au hasard parmi les N plus fréquentes non vues. */
export const NEW_POOL_SIZE = 30;

// --- Valeurs par défaut des réglages ---------------------------------------
export const DEFAULT_NEW_PER_SESSION = 10;
export const DEFAULT_DAILY_NEW_LIMIT = 25;
export const DEFAULT_SESSION_CARDS = 50;

// --- Maîtrise, fluidité, cartes difficiles ---------------------------------
/** Stabilité FSRS minimale (jours) pour qu'une carte soit maîtrisée. */
export const MASTERY_STABILITY_DAYS = 21;
/** Nombre de réussites récentes prises en compte pour la médiane de temps. */
export const MASTERY_LATENCY_SAMPLES = 3;
/** Temps médian maximal (ms) des dernières réussites, par module. */
export const MASTERY_LATENCY_MS: Record<Module, number> = {
  word: 2500,
  image: 2500,
  expression: 4000,
  builder: 4000,
  listening: 4000,
  grammar: 4000,
  pronunciation: 4000,
};
/** Nombre de temps de réussite conservés par carte. */
export const LATENCY_HISTORY = 5;
/** Mode Fluidité : chrono = max(FLUENCY_MIN_MS, base × FLUENCY_FACTOR ^ réussites rapides). */
export const FLUENCY_MIN_MS = 2000;
export const FLUENCY_FACTOR = 0.85;
/** Carte difficile (leech) à partir de ce nombre d'échecs. */
export const LEECH_LAPSES = 6;
/** Niveau suivant suggéré : part des cartes vues et part des cartes maîtrisées. */
export const NEXT_LEVEL_SEEN_RATIO = 0.8;
export const NEXT_LEVEL_MASTERED_RATIO = 0.6;
