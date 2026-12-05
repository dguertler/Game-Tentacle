/** Logische Weltgröße im Hochformat. Alle Level-Koordinaten beziehen sich darauf. */
export const WORLD_WIDTH = 1000;
export const WORLD_HEIGHT = 1600;
/** Höchstens 2× Pixeldichte: DPR 3 kostet 2,25× mehr Pixel bei kaum sichtbarem Gewinn. */
export const MAX_DPR = 2;

export interface Viewport {
  /** CSS-Pixel der Zeichenfläche. */
  cssWidth: number;
  cssHeight: number;
  /** Tatsächlich genutzte Pixeldichte (gedeckelt). */
  dpr: number;
  /** CSS-Pixel pro Welteinheit. */
  scale: number;
  /** Position der Welt-Ecke (0,0) in CSS-Pixeln. */
  offsetX: number;
  offsetY: number;
}

export interface ViewportInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const NO_INSETS: ViewportInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Letterbox: Die Welt wird vollständig sichtbar in den freien Bereich (abzüglich HUD/Safe-Area)
 * eingepasst und zentriert. Reine Funktion, damit sie testbar ist.
 */
export function computeViewport(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
  insets: ViewportInsets = NO_INSETS,
  padding = 8,
): Viewport {
  const availW = Math.max(1, cssWidth - insets.left - insets.right - padding * 2);
  const availH = Math.max(1, cssHeight - insets.top - insets.bottom - padding * 2);
  const scale = Math.min(availW / WORLD_WIDTH, availH / WORLD_HEIGHT);
  const offsetX = insets.left + padding + (availW - WORLD_WIDTH * scale) / 2;
  const offsetY = insets.top + padding + (availH - WORLD_HEIGHT * scale) / 2;
  const dpr = Math.min(Math.max(devicePixelRatio || 1, 1), MAX_DPR);
  return { cssWidth, cssHeight, dpr, scale, offsetX, offsetY };
}

export interface Point {
  x: number;
  y: number;
}

/** CSS-Pixel (z. B. aus PointerEvent.offsetX/Y) → Weltkoordinaten. */
export function screenToWorld(vp: Viewport, sx: number, sy: number, out: Point = { x: 0, y: 0 }): Point {
  out.x = (sx - vp.offsetX) / vp.scale;
  out.y = (sy - vp.offsetY) / vp.scale;
  return out;
}

/** Weltkoordinaten → CSS-Pixel. */
export function worldToScreen(vp: Viewport, wx: number, wy: number, out: Point = { x: 0, y: 0 }): Point {
  out.x = wx * vp.scale + vp.offsetX;
  out.y = wy * vp.scale + vp.offsetY;
  return out;
}
