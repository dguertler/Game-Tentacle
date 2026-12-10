import type { Viewport } from '../../../core-framework/render/viewport';

export const COLORS: {
  readonly background: string;
  /** Farbe des Spielers – per Skin änderbar (setPlayerColor). */
  player: string;
  readonly enemy: string;
  /** Zweiter und dritter Gegner (eigene KIs, die auch einander bekämpfen). */
  readonly enemy2: string;
  readonly enemy3: string;
  readonly neutral: string;
  /** Füllung neutraler Zellen: hell („ungefärbt“), damit sie sich nicht nur über den Farbton abheben. */
  readonly neutralFill: string;
  readonly ink: string;
  readonly shield: string;
} = {
  // Palette „Präparat“ (Agar-Nährboden): Spieler Methylenblau, Gegner Fuchsin, Safranin,
  // Bismarckbraun; neutrale Zellen „ungefärbt“ und heller als der Nährboden.
  background: '#f7f4ee',
  player: '#2563a8',
  enemy: '#b8235a',
  enemy2: '#d9622b',
  enemy3: '#7c4a1e',
  neutral: '#857966',
  neutralFill: '#fbf8f1',
  ink: '#2b2622',
  /** Schild-Farbe (Abwehr-Fähigkeiten). */
  shield: '#0ea5e9',
};

/** Setzt die Spielerfarbe (Skin) für Spielfeld und Oberfläche. */
export function setPlayerColor(color: string): void {
  COLORS.player = color;
  if (typeof document !== 'undefined') document.documentElement.style.setProperty('--player', color);
}

/**
 * Hintergrund: eine ruhige, helle Fläche ohne Raster oder Muster, damit nichts von den
 * Zellen ablenkt (wie das gleichmäßig ausgeleuchtete Feld eines Mikroskops).
 */
export class Background {
  draw(ctx: CanvasRenderingContext2D, _vp: Viewport): void {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }
}
