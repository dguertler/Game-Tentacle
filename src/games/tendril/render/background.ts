import type { Viewport } from '../../../core-framework/render/viewport';

export const COLORS: {
  readonly background: string;
  readonly dot: string;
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
  background: '#efe8da',
  dot: 'rgba(120, 100, 70, 0.16)',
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
 * Hintergrund mit Punkt-Raster. Das Raster wird einmal pro Größenänderung als Pattern
 * vorgerendert, damit pro Frame nur ein einziger fillRect nötig ist.
 */
export class Background {
  private pattern: CanvasPattern | null = null;
  private cacheKey = '';

  draw(ctx: CanvasRenderingContext2D, vp: Viewport): void {
    const key = `${vp.scale.toFixed(4)}|${vp.dpr}|${vp.offsetX.toFixed(1)}|${vp.offsetY.toFixed(1)}`;
    if (key !== this.cacheKey) {
      this.pattern = this.buildPattern(ctx, vp);
      this.cacheKey = key;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (this.pattern) {
      ctx.fillStyle = this.pattern;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    }
    ctx.restore();
  }

  private buildPattern(ctx: CanvasRenderingContext2D, vp: Viewport): CanvasPattern | null {
    // Rasterabstand 40 Welteinheiten, in Gerätepixeln (mind. 12px, damit es nicht flimmert).
    const spacing = Math.max(12, Math.round(40 * vp.scale * vp.dpr));
    const tile = document.createElement('canvas');
    tile.width = spacing;
    tile.height = spacing;
    const tctx = tile.getContext('2d');
    if (!tctx) return null;
    tctx.fillStyle = COLORS.dot;
    tctx.beginPath();
    tctx.arc(spacing / 2, spacing / 2, Math.max(1, 1.6 * vp.dpr), 0, Math.PI * 2);
    tctx.fill();
    const pattern = ctx.createPattern(tile, 'repeat');
    // Raster an der Welt ausrichten, damit es beim Resize nicht "springt".
    if (pattern && typeof DOMMatrix !== 'undefined') {
      const ox = ((vp.offsetX * vp.dpr) % spacing) - spacing / 2;
      const oy = ((vp.offsetY * vp.dpr) % spacing) - spacing / 2;
      pattern.setTransform(new DOMMatrix().translateSelf(ox, oy));
    }
    return pattern;
  }
}
