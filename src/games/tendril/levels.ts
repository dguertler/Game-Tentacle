import type { CellDef, LevelDef } from './types';

/** Kapitel der Kampagne: je 8 Level mit einem Thema, das letzte ist ein Boss-Level. */
export interface Chapter {
  id: number;
  name: string;
  theme: string;
  levels: readonly LevelDef[];
}

/** Sterne aus den übrigen Leveln eines Kapitels, die das Boss-Level öffnen. */
export const BOSS_STARS = 10;

/*
 * Handgebaute Levels in Weltkoordinaten (1000 × 1600, Hochformat).
 * Der Spieler startet unten, der Gegner oben. Neutrale Zellen sind so gesetzt, dass
 * die nahen leicht und die zentralen wertvoll, aber umkämpft sind.
 */

const p = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'player', energy });
const e = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'enemy', energy });
/** Zweiter Gegner (eigene Farbe und KI, bekämpft auch den ersten). */
const e2 = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'enemy2', energy });
const n = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'neutral', energy });

export const LEVELS: readonly LevelDef[] = [
  {
    id: 1,
    name: 'Erster Kontakt',
    hint: 'Ein Gegner, viel freier Raum – lerne Verbinden und Schneiden.',
    difficulty: 'easy',
    stars: { time: 90, maxLost: 0 },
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
    hint: 'Zwei Gegner, Rot und Orange – sie kämpfen auch gegeneinander. Sichere die Mitte.',
    difficulty: 'medium',
    stars: { time: 140, maxLost: 1 },
    cells: [
      p(500, 1340, 65),
      e(230, 260, 60),
      e2(770, 260, 60),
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
    stars: { time: 160, maxLost: 1 },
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
  {
    id: 4,
    name: 'Brückenkopf',
    hint: 'Neues Ziel: Nicht alles erobern, sondern einen Punkt verteidigen.',
    difficulty: 'easy',
    goal: { type: 'hold', cells: [2], seconds: 20 },
    stars: { time: 80, maxLost: 0 },
    cells: [
      p(500, 1350, 50),
      e(500, 250, 30),
      n(500, 800, 20),
      n(250, 1050, 10),
      n(750, 1050, 10),
      n(250, 550, 10),
      n(750, 550, 10),
    ],
  },
  {
    id: 5,
    name: 'Gabelung',
    hint: 'Zwei verfeindete Gegner an den Flanken. Lass sie sich schwächen, dann schlag zu.',
    difficulty: 'medium',
    stars: { time: 150, maxLost: 1 },
    cells: [
      p(380, 1380, 45),
      p(620, 1380, 45),
      e(150, 300, 77),
      e2(850, 300, 77),
      n(500, 1120, 14),
      n(200, 1000, 12),
      n(800, 1000, 12),
      n(500, 820, 28),
      n(300, 620, 16),
      n(700, 620, 16),
      n(500, 450, 20),
    ],
  },
  {
    id: 6,
    name: 'Belagerung',
    hint: 'Neues Ziel: Ein übermächtiger Gegner – jetzt zählt Verteidigung.',
    difficulty: 'medium',
    goal: { type: 'survive', seconds: 70 },
    stars: { endCells: 3, maxLost: 1 },
    cells: [
      p(500, 1300, 60),
      n(330, 1180, 12),
      n(670, 1180, 12),
      n(500, 1060, 16),
      e(250, 300, 52),
      e(750, 300, 52),
      e(500, 420, 38),
      n(250, 700, 15),
      n(750, 700, 15),
    ],
  },
  {
    id: 7,
    name: 'Zwei Gipfel',
    hint: 'Der Gegner will die beiden Gipfel auch. Sichere den Nachschub.',
    difficulty: 'hard',
    goal: { type: 'hold', cells: [4, 5], seconds: 25 },
    stars: { time: 130, maxLost: 1 },
    cells: [
      p(300, 1380, 55),
      p(700, 1380, 55),
      e(300, 220, 50),
      e(700, 220, 50),
      n(220, 800, 26),
      n(780, 800, 26),
      n(500, 1100, 18),
      n(500, 500, 18),
      n(500, 800, 12),
      n(150, 1100, 12),
      n(850, 1100, 12),
      n(150, 500, 12),
      n(850, 500, 12),
    ],
  },
  {
    id: 8,
    name: 'Mutterzelle',
    hint: 'Boss: Eine riesige Mutterzelle mit zwei Wächtern. Schwäche erst die Wächter.',
    difficulty: 'hard',
    boss: true,
    stars: { time: 200, maxLost: 2 },
    cells: [
      p(500, 1400, 60),
      p(300, 1300, 40),
      p(700, 1300, 40),
      e(500, 200, 80),
      e(280, 380, 30),
      e(720, 380, 30),
      n(500, 1050, 20),
      n(200, 1000, 14),
      n(800, 1000, 14),
      n(350, 780, 22),
      n(650, 780, 22),
      n(500, 600, 30),
      n(150, 650, 12),
      n(850, 650, 12),
    ],
  },
];

export const CHAPTERS: readonly Chapter[] = [
  {
    id: 1,
    name: 'Grundlagen',
    theme: 'Verbinden, erobern, schneiden – und die ersten Sonderziele.',
    levels: LEVELS,
  },
];

/** Kapitel eines Kampagnen-Levels. */
export function chapterOf(levelId: number): Chapter | undefined {
  return CHAPTERS.find((c) => c.levels.some((l) => l.id === levelId));
}
