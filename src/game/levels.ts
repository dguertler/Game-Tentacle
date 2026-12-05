import type { LevelDef } from './types';

/*
 * Handgebaute Levels in Weltkoordinaten (1000 × 1600, Hochformat).
 * Spieler startet unten, Gegner oben. Feinschliff und Levels 2–3 folgen in Etappe 4.
 */
export const LEVELS: readonly LevelDef[] = [
  {
    id: 1,
    name: 'Erster Kontakt',
    cells: [
      { x: 500, y: 1330, owner: 'player', energy: 40 },
      { x: 500, y: 270, owner: 'enemy', energy: 30 },
      { x: 250, y: 1000, owner: 'neutral', energy: 10 },
      { x: 750, y: 1000, owner: 'neutral', energy: 14 },
      { x: 500, y: 800, owner: 'neutral', energy: 24 },
      { x: 250, y: 600, owner: 'neutral', energy: 14 },
      { x: 750, y: 600, owner: 'neutral', energy: 10 },
    ],
  },
];
