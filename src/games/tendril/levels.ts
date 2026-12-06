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
/** Mitochondrien: neutral, des Spielers bzw. des Gegners. */
const m = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'neutral', energy, kind: 'mito' });
const pm = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'player', energy, kind: 'mito' });
const em = (x: number, y: number, energy: number): CellDef => ({ x, y, owner: 'enemy', energy, kind: 'mito' });
/** Zellwand von (x1, y1) nach (x2, y2). */
const wall = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2 });

const CHAPTER_1: readonly LevelDef[] = [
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

/*
 * Kapitel 2: Zellwände & Mitochondrien. Erst jedes Element gefahrlos einführen (9, 10),
 * dann vertiefen (11, 12), mit Bekanntem kombinieren (13–15) und im Boss (16) alles zusammen.
 */
const CHAPTER_2: readonly LevelDef[] = [
  {
    id: 9,
    name: 'Die Wand',
    hint: 'Neu: Zellwände. Keine Verbindung kommt hindurch – geh außen herum.',
    difficulty: 'easy',
    stars: { time: 110, maxLost: 0 },
    walls: [wall(300, 800, 700, 800)],
    cells: [
      p(500, 1350, 45),
      e(500, 250, 25),
      n(500, 1080, 10),
      n(220, 1000, 12),
      n(780, 1000, 12),
      n(150, 760, 14),
      n(850, 760, 14),
      n(220, 540, 10),
      n(780, 540, 10),
      n(500, 560, 16),
    ],
  },
  {
    id: 10,
    name: 'Kraftwerk',
    hint: 'Neu: Mitochondrien. Erobere eins – es lädt sich rasend schnell auf und versorgt deine Zellen.',
    difficulty: 'easy',
    stars: { time: 110, maxLost: 0 },
    cells: [
      p(500, 1350, 40),
      e(500, 250, 30),
      m(500, 1050, 12),
      m(500, 550, 12),
      n(250, 1150, 10),
      n(750, 1150, 10),
      n(220, 800, 14),
      n(780, 800, 14),
      n(250, 450, 10),
      n(750, 450, 10),
    ],
  },
  {
    id: 11,
    name: 'Labyrinth',
    hint: 'Zwei Wände, ein Zickzack-Weg. Wer die Mitte zuerst erreicht, hat den kürzeren Weg.',
    difficulty: 'medium',
    stars: { time: 150, maxLost: 1 },
    walls: [wall(80, 1020, 620, 1020), wall(380, 580, 920, 580)],
    cells: [
      p(820, 1360, 50),
      e(180, 240, 40),
      n(400, 1250, 12),
      n(860, 1120, 14),
      n(820, 820, 16),
      n(500, 800, 22),
      n(180, 800, 16),
      n(150, 450, 14),
      n(600, 400, 12),
    ],
  },
  {
    id: 12,
    name: 'Zwei Kammern',
    hint: 'Eine Wand teilt das Feld. Jedes Mitochondrium versorgt nur seine Kammer.',
    difficulty: 'medium',
    stars: { time: 160, maxLost: 1 },
    walls: [wall(500, 450, 500, 1150)],
    cells: [
      p(250, 1380, 50),
      e(750, 220, 33),
      m(220, 900, 12),
      m(780, 700, 18),
      n(500, 1350, 14),
      n(500, 260, 14),
      n(250, 620, 14),
      n(750, 1000, 14),
      n(800, 1350, 12),
      n(200, 250, 12),
    ],
  },
  {
    id: 13,
    name: 'Festung',
    hint: 'Der Gegner verschanzt sich hinter Mauern. Hol dir die Mitochondrien an den Flanken, dann stürme das Tor.',
    difficulty: 'medium',
    stars: { time: 170, maxLost: 1 },
    walls: [wall(300, 180, 300, 520), wall(700, 180, 700, 520), wall(300, 520, 390, 520), wall(610, 520, 700, 520)],
    cells: [
      p(500, 1380, 55),
      e(500, 400, 35),
      e(500, 200, 15),
      n(500, 1100, 16),
      n(250, 1000, 14),
      n(750, 1000, 14),
      n(500, 780, 24),
      m(150, 650, 14),
      m(850, 650, 14),
      n(150, 300, 12),
      n(850, 300, 12),
    ],
  },
  {
    id: 14,
    name: 'Brückenwache',
    hint: 'Halte die beiden Zellen vor den Lücken in der Wand – der Gegner drängt hindurch.',
    difficulty: 'medium',
    goal: { type: 'hold', cells: [1, 2], seconds: 40 },
    stars: { time: 120, maxLost: 1 },
    walls: [wall(80, 800, 300, 800), wall(420, 800, 580, 800), wall(700, 800, 920, 800)],
    cells: [
      p(500, 1380, 57),
      n(360, 1020, 20),
      n(640, 1020, 20),
      n(500, 1170, 14),
      n(200, 1150, 12),
      n(800, 1150, 12),
      e(500, 420, 74),
      n(360, 580, 16),
      n(640, 580, 16),
      n(200, 400, 12),
      n(800, 400, 12),
    ],
  },
  {
    id: 15,
    name: 'Engpass',
    hint: 'Zwei Gegner, ein Trichter. Überlebe – dein Mitochondrium liefert den Nachschub.',
    difficulty: 'hard',
    goal: { type: 'survive', seconds: 100 },
    stars: { endCells: 3, maxLost: 1 },
    walls: [wall(100, 900, 400, 820), wall(600, 820, 900, 900)],
    cells: [
      p(500, 1350, 25),
      pm(280, 1260, 5),
      n(720, 1220, 14),
      n(500, 1060, 18),
      n(220, 1080, 12),
      n(820, 1040, 12),
      e(250, 450, 100),
      e2(750, 450, 100),
      n(500, 600, 20),
      n(200, 650, 14),
      n(800, 650, 14),
    ],
  },
  {
    id: 16,
    name: 'Kraftwerk-Kern',
    hint: 'Boss: Zwei Mitochondrien speisen die Mutterzelle hinter ihrer Wand. Kappe zuerst den Nachschub.',
    difficulty: 'hard',
    boss: true,
    stars: { time: 220, maxLost: 2 },
    walls: [wall(330, 560, 670, 560)],
    cells: [
      p(500, 1400, 80),
      p(280, 1300, 55),
      p(720, 1300, 55),
      e(500, 250, 60),
      em(250, 330, 15),
      em(750, 330, 15),
      m(500, 1120, 14),
      n(250, 1000, 14),
      n(750, 1000, 14),
      n(500, 850, 24),
      n(150, 650, 14),
      n(850, 650, 14),
    ],
  },
];

export const LEVELS: readonly LevelDef[] = [...CHAPTER_1, ...CHAPTER_2];

export const CHAPTERS: readonly Chapter[] = [
  {
    id: 1,
    name: 'Grundlagen',
    theme: 'Verbinden, erobern, schneiden – und die ersten Sonderziele.',
    levels: CHAPTER_1,
  },
  {
    id: 2,
    name: 'Zellwände & Mitochondrien',
    theme: 'Wände erzwingen Umwege, Mitochondrien liefern schnellen Nachschub.',
    levels: CHAPTER_2,
  },
];

/** Kapitel eines Kampagnen-Levels. */
export function chapterOf(levelId: number): Chapter | undefined {
  return CHAPTERS.find((c) => c.levels.some((l) => l.id === levelId));
}
