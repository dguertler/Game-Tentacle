import type { CellDef, LevelDef } from './types';

/*
 * Handgebaute Levels in Weltkoordinaten (1000 × 1600, Hochformat).
 * Der Spieler startet unten, der Gegner oben. Neutrale Zellen sind so gesetzt, dass
 * die nahen leicht und die zentralen wertvoll, aber umkämpft sind.
 */

const p = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'player', energy });
const e = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'enemy', energy });
const n = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'neutral', energy });

export const LEVELS: readonly LevelDef[] = [
  {
    id: 1,
    name: 'Erster Kontakt',
    hint: 'Ein Gegner, viel freier Raum – lerne Verbinden und Schneiden.',
    difficulty: 'easy',
    cells: [
      p(500, 1330, 40),
      e(500, 270, 30),
      n(250, 1000, 10),
      n(750, 1000, 14),
      n(500, 800, 24),
      n(250, 600, 14),
      n(750, 600, 10),
    ],
  },
  {
    id: 2,
    name: 'Zange',
    hint: 'Zwei Gegner greifen von beiden Seiten an. Sichere die Mitte.',
    difficulty: 'medium',
    cells: [
      p(500, 1340, 65),
      e(230, 260, 28),
      e(770, 260, 28),
      n(500, 1060, 16),
      n(190, 1160, 10),
      n(810, 1160, 10),
      n(300, 790, 18),
      n(700, 790, 18),
      n(500, 560, 32),
      n(140, 520, 12),
    ],
  },
  {
    id: 3,
    name: 'Netzwerk',
    hint: 'Ein schneller Gegner, der schneidet. Baue Versorgungsketten.',
    difficulty: 'hard',
    cells: [
      p(300, 1390, 55),
      p(700, 1390, 55),
      e(300, 210, 50),
      e(700, 210, 50),
      n(150, 1160, 14),
      n(500, 1170, 24),
      n(850, 1160, 14),
      n(320, 960, 20),
      n(680, 960, 20),
      n(500, 800, 40),
      n(320, 640, 20),
      n(680, 640, 20),
      n(150, 440, 14),
      n(500, 430, 24),
      n(850, 440, 14),
    ],
  },
];
