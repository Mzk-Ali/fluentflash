import type { Module } from '../srs/types';

export const MODULE_LABELS: Record<Module, string> = {
  word: 'Mots',
  image: 'Images',
  expression: 'Expressions',
  builder: 'Builders',
  listening: 'Écoute',
  grammar: 'Grammaire',
  pronunciation: 'Prononciation',
};

/** 1840 → « 1,8 s ». */
export const formatMs = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
/** 0,875 → « 88 % ». */
export const formatPct = (v: number) => `${Math.round(v * 100)} %`;
