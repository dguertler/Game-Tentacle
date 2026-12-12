/**
 * Zellgrafik im Stil gefärbter Zellen unter dem Lichtmikroskop.
 *
 * Jede Kombination aus Zelltyp, Farbe und Besitz-Stil wird einmal in eine eigene Leinwand
 * gemalt (Referenz-Radius ART_R) und danach pro Bild nur noch skaliert und gedreht
 * gezeichnet. So bleiben viele Details (Körnchen, Bläschen, Poren) auch auf dem Handy billig.
 *
 * Besitz bleibt ohne Farbe erkennbar: Spieler glatte Doppelmembran, Gegner Mikrovilli mit
 * Köpfchen, neutral fast farblos. Der Typ zeigt sich an der Silhouette.
 */
import type { BossArt, CellKind } from '../types';

export type CellStyle = 'player' | 'enemy' | 'neutral';

/** Körper-Radius in Pixeln, auf den die Bilder gemalt werden. */
export const ART_R = 110;
/** Halbe Bildgröße relativ zu ART_R (Platz für Fortsätze und Mikrovilli). */
const SPAN = 1.95;
const TWO_PI = Math.PI * 2;

/** Wie weit ein Typ über den Spiel-Radius hinausragt (für Abstände darunter). */
export const KIND_REACH: Record<CellKind, number> = {
  normal: 1,
  mito: 1,
  synapse: 1.15,
  lysosome: 1,
  nucleus: 1.08,
  nursery: 1.1,
  bulwark: 1,
};

/** Wie weit eine Boss-Grafik über den (bereits vergrößerten) Radius hinausragt. */
export const BOSS_REACH: Record<BossArt, number> = {
  mother: 1.32,
  powerhouse: 1,
  nerve: 1.45,
  fortress: 1.12,
  primal: 1.18,
};

const cache = new Map<string, HTMLCanvasElement | null>();

export function cellSprite(kind: CellKind, color: string, style: CellStyle, boss?: BossArt): HTMLCanvasElement | null {
  const key = `${kind}|${color}|${style}|${boss ?? ''}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  if (cache.size > 64) cache.clear();
  let canvas: HTMLCanvasElement | null = null;
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    const size = Math.ceil(ART_R * SPAN * 2);
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext('2d');
    if (g) {
      g.translate(size / 2, size / 2);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      if (boss) paintBoss(g, boss, palette(bossTint(color, style, boss), style), style, hash(key));
      else paint(g, kind, palette(color, style), style, hash(key));
    } else {
      canvas = null;
    }
  }
  cache.set(key, canvas);
  return canvas;
}

let gloss: HTMLCanvasElement | null | undefined;

/** Weiches Glanzlicht (oben links), wird ungedreht über die Zelle gelegt. */
export function glossSprite(): HTMLCanvasElement | null {
  if (gloss !== undefined) return gloss;
  gloss = null;
  if (typeof document === 'undefined') return gloss;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (!g) return gloss;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  gloss = c;
  return gloss;
}

// ---------------------------------------------------------------------------
// Farben

type RGB = [number, number, number];

interface Palette {
  base: RGB;
  light: string;
  mid: string;
  rim: string;
  dark: RGB;
  speck: string;
  vacuole: string;
}

function rgbOf(hex: string): RGB {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mixRgb(a: RGB, b: RGB, k: number): RGB {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function css(c: RGB, alpha = 1): string {
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${alpha})`;
}

const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [20, 16, 14];

function palette(color: string, style: CellStyle): Palette {
  const neutral = style === 'neutral';
  const base = neutral ? rgbOf('#b5a58c') : rgbOf(color);
  const dark = mixRgb(base, BLACK, neutral ? 0.35 : 0.45);
  return {
    base,
    light: css(mixRgb(base, WHITE, neutral ? 0.9 : 0.5), 0.96),
    mid: css(mixRgb(base, WHITE, neutral ? 0.7 : 0.18), 0.97),
    rim: css(mixRgb(base, BLACK, neutral ? 0.1 : 0.12), neutral ? 0.75 : 0.95),
    dark,
    speck: css(dark, neutral ? 0.32 : 0.4),
    vacuole: css(mixRgb(base, WHITE, neutral ? 0.92 : 0.7), neutral ? 0.7 : 0.6),
  };
}

// ---------------------------------------------------------------------------
// Zufall (fest pro Bild, damit jedes Bild gleich aussieht)

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed: number): () => number {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Bausteine

type Ctx = CanvasRenderingContext2D;

/** Leicht unregelmäßiger Kreis als Pfad. */
function blobPath(g: Ctx, cx: number, cy: number, r: number, rand: () => number): void {
  const p1 = rand() * TWO_PI;
  const p2 = rand() * TWO_PI;
  g.beginPath();
  const n = 56;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TWO_PI;
    const w = 1 + 0.014 * Math.sin(3 * a + p1) + 0.009 * Math.sin(5 * a + p2);
    const x = cx + Math.cos(a) * r * w;
    const y = cy + Math.sin(a) * r * w;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}

/** Zytoplasma-Füllung: hell in der Mitte, zum Rand hin kräftiger gefärbt. */
function bodyFill(g: Ctx, cx: number, cy: number, r: number, pal: Palette, dense = false): void {
  const grad = g.createRadialGradient(cx - r * 0.15, cy - r * 0.18, r * 0.05, cx, cy, r);
  grad.addColorStop(0, pal.light);
  grad.addColorStop(dense ? 0.4 : 0.55, dense ? pal.mid : pal.light);
  grad.addColorStop(0.88, pal.mid);
  grad.addColorStop(1, css(pal.base, 0.9));
  g.fillStyle = grad;
  g.fill();
}

/** Körnchen und Bläschen; die Mitte bleibt ruhiger, damit die Zahl lesbar ist. */
function granules(g: Ctx, cx: number, cy: number, r: number, pal: Palette, rand: () => number, count: number, calm = 0.4): void {
  for (let i = 0; i < count; i++) {
    const a = rand() * TWO_PI;
    const d = Math.sqrt(rand()) * r * 0.86;
    if (d < r * calm && rand() < 0.75) continue;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    if (rand() < 0.62) {
      g.fillStyle = pal.speck;
      g.beginPath();
      g.arc(x, y, r * (0.012 + rand() * 0.02), 0, TWO_PI);
      g.fill();
    } else {
      const vr = r * (0.03 + rand() * 0.05);
      g.fillStyle = pal.vacuole;
      g.strokeStyle = css(pal.dark, 0.28);
      g.lineWidth = r * 0.009;
      g.beginPath();
      g.arc(x, y, vr, 0, TWO_PI);
      g.fill();
      g.stroke();
    }
  }
}

/** Membran: kräftiger Rand, innen eine feine helle Linie, außen ein zarter Saum. */
function membrane(g: Ctx, cx: number, cy: number, r: number, pal: Palette, rand: () => number, width = 0.045): void {
  blobPath(g, cx, cy, r * 1.02, rand);
  g.strokeStyle = css(pal.base, 0.2);
  g.lineWidth = r * 0.1;
  g.stroke();
  blobPath(g, cx, cy, r, rand);
  g.strokeStyle = pal.rim;
  g.lineWidth = r * width;
  g.stroke();
  g.beginPath();
  g.arc(cx, cy, r * 0.935, 0, TWO_PI);
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = r * 0.02;
  g.stroke();
}

/** Ganze runde Zelle: Füllung, Körnchen, Membran. */
function cellBody(g: Ctx, cx: number, cy: number, r: number, pal: Palette, rand: () => number, grains = 70, dense = false): void {
  blobPath(g, cx, cy, r, rand);
  bodyFill(g, cx, cy, r, pal, dense);
  granules(g, cx, cy, r, pal, rand, grains);
  membrane(g, cx, cy, r, pal, rand);
}

/** Dunklerer, weicher Kern in der Mitte (gibt der weißen Zahl Kontrast). */
function innerNucleus(g: Ctx, cx: number, cy: number, r: number, pal: Palette): void {
  const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, css(pal.dark, 0.42));
  grad.addColorStop(0.7, css(pal.dark, 0.3));
  grad.addColorStop(1, css(pal.dark, 0));
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, r, 0, TWO_PI);
  g.fill();
}

type Outline = (a: number) => [number, number, number, number];

function circleOutline(r: number): Outline {
  return (a) => [Math.cos(a) * r, Math.sin(a) * r, Math.cos(a), Math.sin(a)];
}

/** Mikrovilli der Gegner: Stiele mit Köpfchen rund um die Kontur. */
function microvilli(g: Ctx, outline: Outline, scale: number, pal: Palette, rand: () => number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TWO_PI + rand() * 0.12;
    const [x, y, nx, ny] = outline(a);
    const len = scale * (0.16 + rand() * 0.14);
    const ex = x + nx * len;
    const ey = y + ny * len;
    g.strokeStyle = pal.rim;
    g.lineWidth = scale * 0.04;
    g.beginPath();
    g.moveTo(x - nx * scale * 0.04, y - ny * scale * 0.04);
    g.lineTo(ex, ey);
    g.stroke();
    g.fillStyle = pal.mid;
    g.beginPath();
    g.arc(ex, ey, scale * (0.05 + rand() * 0.03), 0, TWO_PI);
    g.fill();
    g.lineWidth = scale * 0.02;
    g.stroke();
  }
}

// ---------------------------------------------------------------------------
// Zelltypen

function paint(g: Ctx, kind: CellKind, pal: Palette, style: CellStyle, seed: number): void {
  const rand = rng(seed);
  const R = ART_R;
  const enemy = style === 'enemy';
  switch (kind) {
    case 'mito':
      return paintMito(g, R, pal, rand, enemy);
    case 'synapse':
      return paintSynapse(g, R, pal, rand, enemy);
    case 'lysosome': {
      // Kleiner, prall gefülltes Bläschen mit bernsteinfarbenem Warnsaum.
      const r = R * 0.8;
      const halo = g.createRadialGradient(0, 0, r * 0.9, 0, 0, R * 1.32);
      halo.addColorStop(0, 'rgba(245,158,11,0.55)');
      halo.addColorStop(1, 'rgba(245,158,11,0)');
      g.fillStyle = halo;
      g.beginPath();
      g.arc(0, 0, R * 1.32, 0, TWO_PI);
      g.fill();
      if (enemy) microvilli(g, circleOutline(r), R * 0.85, pal, rand, 20);
      blobPath(g, 0, 0, r, rand);
      bodyFill(g, 0, 0, r, pal, true);
      granules(g, 0, 0, r, pal, rand, 150, 0.36);
      membrane(g, 0, 0, r, pal, rand, 0.06);
      g.strokeStyle = 'rgba(217,119,6,0.85)';
      g.lineWidth = R * 0.035;
      g.beginPath();
      g.arc(0, 0, r * 1.12, 0, TWO_PI);
      g.stroke();
      return;
    }
    case 'nucleus': {
      // Großer Zellkern: doppelte Hülle mit Porenkranz, Chromatin, Kernkörperchen.
      const r = R * 1.05;
      if (enemy) microvilli(g, circleOutline(r), R, pal, rand, 30);
      blobPath(g, 0, 0, r, rand);
      bodyFill(g, 0, 0, r, pal, true);
      g.strokeStyle = css(pal.dark, 0.3);
      g.lineWidth = R * 0.014;
      for (let i = 0; i < 9; i++) {
        let a = rand() * TWO_PI;
        let x = Math.cos(a) * r * 0.6 * rand();
        let y = Math.sin(a) * r * 0.6 * rand();
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          a += (rand() - 0.5) * 1.6;
          x += Math.cos(a) * r * 0.1;
          y += Math.sin(a) * r * 0.1;
          if (Math.hypot(x, y) > r * 0.78) break;
          g.lineTo(x, y);
        }
        g.stroke();
      }
      granules(g, 0, 0, r, pal, rand, 40);
      const nucleolus = g.createRadialGradient(r * 0.36, r * 0.3, 0, r * 0.36, r * 0.3, r * 0.2);
      nucleolus.addColorStop(0, css(pal.dark, 0.85));
      nucleolus.addColorStop(1, css(pal.dark, 0.35));
      g.fillStyle = nucleolus;
      g.beginPath();
      g.arc(r * 0.36, r * 0.3, r * 0.19, 0, TWO_PI);
      g.fill();
      membrane(g, 0, 0, r, pal, rand, 0.05);
      g.strokeStyle = pal.rim;
      g.lineWidth = R * 0.035;
      g.beginPath();
      g.arc(0, 0, r * 0.88, 0, TWO_PI);
      g.stroke();
      // Kernporen auf dem Spalt zwischen den Hüllen
      const pores = 22;
      for (let i = 0; i < pores; i++) {
        const a = (i / pores) * TWO_PI;
        const x = Math.cos(a) * r * 0.94;
        const y = Math.sin(a) * r * 0.94;
        g.fillStyle = pal.light;
        g.strokeStyle = pal.rim;
        g.lineWidth = R * 0.016;
        g.beginPath();
        g.arc(x, y, R * 0.04, 0, TWO_PI);
        g.fill();
        g.stroke();
      }
      return;
    }
    case 'nursery': {
      // Mutterzelle mit angeknospten Tochterzellen.
      const r = R * 0.88;
      if (enemy) microvilli(g, circleOutline(r), R * 0.9, pal, rand, 22);
      cellBody(g, 0, 0, r, pal, rand, 60);
      innerNucleus(g, 0, 0, r * 0.34, pal);
      const buds: [number, number][] = [
        [-0.95, 0.3],
        [-0.35, 0.36],
        [0.25, 0.27],
        [0.85, 0.32],
      ];
      for (const [a, s] of buds) {
        const br = R * s;
        const d = r + br * 0.55;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        cellBody(g, x, y, br, pal, rand, 10);
      }
      return;
    }
    case 'bulwark': {
      // Dicke, geschichtete Wand, dichtes dunkles Inneres.
      const r = R;
      if (enemy) microvilli(g, circleOutline(r), R, pal, rand, 28);
      blobPath(g, 0, 0, r, rand);
      g.fillStyle = pal.light;
      g.fill();
      for (const k of [0.97, 0.92, 0.87]) {
        g.strokeStyle = css(pal.base, 0.35);
        g.lineWidth = R * 0.012;
        g.beginPath();
        g.arc(0, 0, r * k, 0, TWO_PI);
        g.stroke();
      }
      const inner = r * 0.8;
      blobPath(g, 0, 0, inner, rand);
      bodyFill(g, 0, 0, inner, pal, true);
      granules(g, 0, 0, inner, pal, rand, 110, 0.38);
      innerNucleus(g, 0, 0, inner * 0.4, pal);
      g.strokeStyle = pal.rim;
      g.lineWidth = R * 0.05;
      blobPath(g, 0, 0, inner, rand);
      g.stroke();
      membrane(g, 0, 0, r, pal, rand, 0.06);
      return;
    }
    default: {
      if (enemy) microvilli(g, circleOutline(R), R, pal, rand, 28);
      cellBody(g, 0, 0, R, pal, rand, 80);
      innerNucleus(g, 0, 0, R * 0.36, pal);
    }
  }
}

function paintMito(g: Ctx, R: number, pal: Palette, rand: () => number, enemy: boolean, folds = 6): void {
  // Längliche Kapsel mit Doppelmembran und gefalteten Cristae.
  const rx = R * 1.32;
  const ry = R * 0.74;
  if (enemy) {
    microvilli(
      g,
      (a) => {
        const nx = Math.cos(a) / rx;
        const ny = Math.sin(a) / ry;
        const l = Math.hypot(nx, ny);
        return [Math.cos(a) * rx, Math.sin(a) * ry, nx / l, ny / l];
      },
      R,
      pal,
      rand,
      30,
    );
  }
  g.beginPath();
  g.ellipse(0, 0, rx, ry, 0, 0, TWO_PI);
  const grad = g.createRadialGradient(-R * 0.2, -R * 0.15, R * 0.05, 0, 0, rx);
  grad.addColorStop(0, pal.light);
  grad.addColorStop(0.7, pal.mid);
  grad.addColorStop(1, css(pal.base, 0.9));
  g.fillStyle = grad;
  g.fill();
  g.strokeStyle = css(pal.base, 0.2);
  g.lineWidth = R * 0.1;
  g.stroke();
  g.strokeStyle = pal.rim;
  g.lineWidth = R * 0.05;
  g.stroke();
  // Innere Membran
  g.beginPath();
  g.ellipse(0, 0, rx - R * 0.11, ry - R * 0.11, 0, 0, TWO_PI);
  g.strokeStyle = css(pal.dark, 0.5);
  g.lineWidth = R * 0.03;
  g.stroke();
  // Cristae: weiche Rechteckwelle (Finger von oben und unten)
  g.save();
  g.beginPath();
  g.ellipse(0, 0, rx - R * 0.14, ry - R * 0.14, 0, 0, TWO_PI);
  g.clip();
  const amp = ry * 0.72;
  const x0 = -rx;
  const x1 = rx;
  g.beginPath();
  for (let i = 0; i <= 240; i++) {
    const x = x0 + ((x1 - x0) * i) / 240;
    const s = Math.sin(((x - x0) / (x1 - x0)) * folds * TWO_PI);
    const y = (amp * Math.tanh(3 * s)) / Math.tanh(3);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.strokeStyle = css(pal.dark, 0.55);
  g.lineWidth = R * 0.075;
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = R * 0.022;
  g.stroke();
  g.restore();
  granules(g, 0, 0, ry, pal, rand, 18, 0.5);
  g.beginPath();
  g.ellipse(0, 0, rx * 0.95, ry * 0.9, 0, Math.PI * 1.1, Math.PI * 1.5);
  g.strokeStyle = 'rgba(255,255,255,0.5)';
  g.lineWidth = R * 0.025;
  g.stroke();
}

/** Verästelter Fortsatz (Dendrit), verjüngt sich in zwei Stufen; Endpunkte landen in `tips`. */
function dendrite(
  g: Ctx,
  x: number,
  y: number,
  ang: number,
  len: number,
  width: number,
  depth: number,
  pal: Palette,
  rand: () => number,
  tips: [number, number][],
): void {
  const bend = (rand() - 0.5) * 0.5;
  const ex = x + Math.cos(ang) * len;
  const ey = y + Math.sin(ang) * len;
  const cx = x + Math.cos(ang + bend) * len * 0.5;
  const cy = y + Math.sin(ang + bend) * len * 0.5;
  g.strokeStyle = pal.rim;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(cx, cy, (cx + ex) / 2, (cy + ey) / 2);
  g.stroke();
  g.lineWidth = width * 0.65;
  g.beginPath();
  g.moveTo((cx + ex) / 2, (cy + ey) / 2);
  g.lineTo(ex, ey);
  g.stroke();
  g.strokeStyle = css(mixRgb(pal.base, WHITE, 0.55), 0.8);
  g.lineWidth = width * 0.3;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(cx, cy, ex, ey);
  g.stroke();
  if (depth > 0) {
    dendrite(g, ex, ey, ang - 0.5 - rand() * 0.2, len * 0.58, width * 0.55, depth - 1, pal, rand, tips);
    dendrite(g, ex, ey, ang + 0.45 + rand() * 0.2, len * 0.5, width * 0.55, depth - 1, pal, rand, tips);
  } else {
    tips.push([ex, ey]);
  }
}

/** Köpfchen an den Dendritenenden (Gegner). */
function dendriteKnobs(g: Ctx, tips: [number, number][], pal: Palette): void {
  g.fillStyle = pal.mid;
  g.strokeStyle = pal.rim;
  g.lineWidth = ART_R * 0.014;
  for (const [x, y] of tips) {
    g.beginPath();
    g.arc(x, y, ART_R * 0.04, 0, TWO_PI);
    g.fill();
    g.stroke();
  }
}

function paintSynapse(g: Ctx, R: number, pal: Palette, rand: () => number, enemy: boolean): void {
  // Nervenzelle: verästelte Dendriten um einen runden Zellkörper.
  const body = R * 0.8;
  const tips: [number, number][] = [];
  const arms = 7;
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * TWO_PI + rand() * 0.35;
    dendrite(g, Math.cos(a) * body * 0.7, Math.sin(a) * body * 0.7, a, R * 0.62, R * 0.2, 2, pal, rand, tips);
  }
  if (enemy) dendriteKnobs(g, tips, pal);
  cellBody(g, 0, 0, body, pal, rand, 50);
  innerNucleus(g, 0, 0, body * 0.4, pal);
}

// ---------------------------------------------------------------------------
// Bosse (Bild 3): 1,7× so groß, 2–3 Membranschichten, kreisende Organellen, ruhige Mitte.

/** Gegnerische Bosse tragen je eine eigene Tönung; erobert zeigen sie die Spielerfarbe. */
function bossTint(color: string, style: CellStyle, boss: BossArt): string {
  if (style !== 'enemy') return color;
  const tint: Partial<Record<BossArt, [string, number]>> = {
    powerhouse: ['#e0782b', 0.45],
    fortress: ['#7c3aed', 0.3],
    primal: ['#7c4a1e', 0.35],
  };
  const t = tint[boss];
  if (!t) return color;
  const c = mixRgb(rgbOf(color), rgbOf(t[0]), t[1]);
  return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

/** Zarte äußere Membranschichten. */
function outerLayers(g: Ctx, r: number, pal: Palette, rand: () => number, layers: number): void {
  for (let i = 1; i <= layers; i++) {
    blobPath(g, 0, 0, r * (1 + i * 0.07), rand);
    g.strokeStyle = css(pal.base, 0.32 - i * 0.08);
    g.lineWidth = r * 0.025;
    g.stroke();
  }
}

/** Kleine Organellen, die eng um den Boss kreisen (das Bild dreht sich mit der Zelle). */
function orbiters(g: Ctx, d: number, pal: Palette, rand: () => number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TWO_PI + rand() * 0.4;
    const x = Math.cos(a) * d * (1 + rand() * 0.05);
    const y = Math.sin(a) * d * (1 + rand() * 0.05);
    const rr = ART_R * (0.035 + rand() * 0.03);
    g.fillStyle = pal.vacuole;
    g.strokeStyle = pal.rim;
    g.lineWidth = ART_R * 0.012;
    g.beginPath();
    g.ellipse(x, y, rr * 1.3, rr, a, 0, TWO_PI);
    g.fill();
    g.stroke();
  }
}

function paintBoss(g: Ctx, boss: BossArt, pal: Palette, style: CellStyle, seed: number): void {
  const rand = rng(seed);
  const R = ART_R;
  const enemy = style === 'enemy';
  switch (boss) {
    case 'mother': {
      // Sehr große Zelle, ringsum knospen viele Tochterzellen.
      const r = R * 0.9;
      outerLayers(g, r, pal, rand, 2);
      const buds = 8;
      for (let i = 0; i < buds; i++) {
        const a = (i / buds) * TWO_PI + rand() * 0.25;
        const br = R * (0.17 + rand() * 0.1);
        const d = r + br * 0.6;
        const x = Math.cos(a) * d;
        const y = Math.sin(a) * d;
        if (enemy) microvilli(g, (b) => [x + Math.cos(b) * br, y + Math.sin(b) * br, Math.cos(b), Math.sin(b)], br * 0.9, pal, rand, 7);
        cellBody(g, x, y, br, pal, rand, 8);
        innerNucleus(g, x, y, br * 0.4, pal);
      }
      cellBody(g, 0, 0, r, pal, rand, 110);
      g.strokeStyle = css(pal.base, 0.45);
      g.lineWidth = R * 0.02;
      g.beginPath();
      g.arc(0, 0, r * 0.84, 0, TWO_PI);
      g.stroke();
      innerNucleus(g, 0, 0, r * 0.42, pal);
      return;
    }
    case 'powerhouse': {
      // Riesiges Mitochondrium mit dichten Cristae und zusätzlicher Hülle.
      g.save();
      g.scale(1.12, 1.12);
      paintMito(g, R * 0.86, pal, rand, enemy, 9);
      g.restore();
      g.beginPath();
      g.ellipse(0, 0, R * 1.32, R * 0.8, 0, 0, TWO_PI);
      g.strokeStyle = css(pal.base, 0.28);
      g.lineWidth = R * 0.03;
      g.stroke();
      // Ruhige, dunklere Mitte für die Zahl
      innerNucleus(g, 0, 0, R * 0.42, pal);
      return;
    }
    case 'nerve': {
      // Großer Nervenknoten: viele lange, verzweigte Dendriten.
      const body = R * 0.8;
      const tips: [number, number][] = [];
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * TWO_PI + rand() * 0.3;
        dendrite(g, Math.cos(a) * body * 0.75, Math.sin(a) * body * 0.75, a, R * 0.5, R * 0.16, 3, pal, rand, tips);
      }
      if (enemy) dendriteKnobs(g, tips, pal);
      outerLayers(g, body, pal, rand, 2);
      cellBody(g, 0, 0, body, pal, rand, 70);
      innerNucleus(g, 0, 0, body * 0.45, pal);
      return;
    }
    case 'fortress': {
      // Vieleckige, vielschichtige Wand um ein dichtes Inneres.
      const r = R;
      const corners = 10;
      const poly = (k: number): void => {
        g.beginPath();
        for (let i = 0; i <= corners; i++) {
          const a = (i / corners) * TWO_PI + 0.15;
          const x = Math.cos(a) * r * k;
          const y = Math.sin(a) * r * k;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
      };
      if (enemy) microvilli(g, circleOutline(r), R, pal, rand, 26);
      poly(1);
      g.fillStyle = pal.light;
      g.fill();
      for (const k of [1, 0.92, 0.84, 0.76]) {
        poly(k);
        g.strokeStyle = k === 1 ? pal.rim : css(pal.base, 0.42);
        g.lineWidth = k === 1 ? R * 0.05 : R * 0.03;
        g.stroke();
      }
      const inner = r * 0.68;
      blobPath(g, 0, 0, inner, rand);
      bodyFill(g, 0, 0, inner, pal, true);
      granules(g, 0, 0, inner, pal, rand, 90, 0.4);
      membrane(g, 0, 0, inner, pal, rand, 0.06);
      innerNucleus(g, 0, 0, inner * 0.45, pal);
      return;
    }
    case 'primal': {
      // Gewaltiger Zellkern: dreifache Hülle, Porenkranz, Kernkörperchen.
      const r = R;
      if (enemy) microvilli(g, circleOutline(r * 1.04), R, pal, rand, 34);
      outerLayers(g, r, pal, rand, 1);
      blobPath(g, 0, 0, r, rand);
      bodyFill(g, 0, 0, r, pal, true);
      granules(g, 0, 0, r, pal, rand, 70);
      for (const k of [1, 0.86, 0.72]) {
        g.strokeStyle = k === 1 ? pal.rim : css(pal.dark, 0.45);
        g.lineWidth = R * (k === 1 ? 0.05 : 0.025);
        g.beginPath();
        g.arc(0, 0, r * k, 0, TWO_PI);
        g.stroke();
      }
      for (let i = 0; i < 30; i++) {
        const a = (i / 30) * TWO_PI;
        g.fillStyle = pal.light;
        g.strokeStyle = pal.rim;
        g.lineWidth = R * 0.014;
        g.beginPath();
        g.arc(Math.cos(a) * r * 0.93, Math.sin(a) * r * 0.93, R * 0.035, 0, TWO_PI);
        g.fill();
        g.stroke();
      }
      const nucleolus = g.createRadialGradient(-r * 0.25, -r * 0.2, 0, -r * 0.25, -r * 0.2, r * 0.24);
      nucleolus.addColorStop(0, css(pal.dark, 0.85));
      nucleolus.addColorStop(1, css(pal.dark, 0.3));
      g.fillStyle = nucleolus;
      g.beginPath();
      g.arc(-r * 0.25, -r * 0.2, r * 0.22, 0, TWO_PI);
      g.fill();
      innerNucleus(g, 0, 0, r * 0.4, pal);
      orbiters(g, r * 1.2, pal, rand, 7);
      return;
    }
  }
}
