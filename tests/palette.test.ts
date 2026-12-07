import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLORS } from '../src/games/tendril/render/background';
import { COSMETICS } from '../src/games/tendril/shop';
import { SKINS } from '../src/games/tendril/unlocks';

/** Palette „Präparat“: Kontraste nach WCAG und Unterscheidbarkeit bei Farbsehschwäche. */

type RGB = [number, number, number];

function rgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const lin = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(lin) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Farbsehschwäche simulieren (Machado et al. 2009, Schweregrad 1) in linearem RGB. */
const CVD: Record<string, number[][]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
function lab(l: RGB): RGB {
  const [r, g, b] = l;
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
function deltaE(a: string, b: string, kind?: keyof typeof CVD): number {
  const sim = (hex: string): RGB => {
    const l = rgb(hex).map(lin) as RGB;
    if (!kind) return l;
    const m = CVD[kind]!;
    return m.map((row) => Math.min(1, Math.max(0, row[0]! * l[0] + row[1]! * l[1] + row[2]! * l[2]))) as RGB;
  };
  const [p, q] = [lab(sim(a)), lab(sim(b))];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

const css = readFileSync(new URL('../src/games/tendril/style.css', import.meta.url), 'utf8');
function token(name: string): string {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'));
  if (!m) throw new Error(`Token --${name} fehlt`);
  return m[1]!;
}

const skins = [...SKINS.map((s) => s.color), ...COSMETICS.filter((c) => c.kind === 'skin').map((c) => c.color!)];
const enemies = [COLORS.enemy, COLORS.enemy2, COLORS.enemy3];

describe('Palette „Präparat“', () => {
  it('Text ist auf Fläche und Karte gut lesbar (≥ 4,5:1)', () => {
    for (const bg of [token('bg'), token('surface'), token('surface-2')]) {
      for (const fg of [token('ink'), token('ink-2'), token('neutral'), token('gold-text'), token('currency')]) {
        expect(contrast(fg, bg), `${fg} auf ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('Weiße Schrift auf allen Spielerfarben und Gegnern ist lesbar (≥ 3:1, fette Zahlen/Knöpfe)', () => {
    for (const c of [...skins, ...enemies]) expect(contrast('#ffffff', c), c).toBeGreaterThanOrEqual(3);
    expect(contrast('#ffffff', token('player')), 'Standard-Spielerfarbe').toBeGreaterThanOrEqual(4.5);
  });

  it('Neutrale Zellen heben sich vom Nährboden ab, Zahlen darauf sind lesbar', () => {
    expect(luminance(COLORS.neutralFill)).toBeGreaterThan(luminance(COLORS.background));
    expect(contrast(COLORS.ink, COLORS.neutralFill)).toBeGreaterThanOrEqual(7);
    expect(contrast(COLORS.neutral, COLORS.background)).toBeGreaterThanOrEqual(3);
  });

  it('Spieler und Gegner bleiben auch bei Farbsehschwäche unterscheidbar', () => {
    for (const p of skins) {
      for (const e of enemies) {
        for (const kind of [undefined, 'protan', 'deutan', 'tritan'] as const) {
          expect(deltaE(p, e, kind), `${p} ↔ ${e} (${kind ?? 'normal'})`).toBeGreaterThan(18);
        }
      }
    }
  });

  it('Gegner untereinander sind unterscheidbar', () => {
    for (let i = 0; i < enemies.length; i++) {
      for (let j = i + 1; j < enemies.length; j++) expect(deltaE(enemies[i]!, enemies[j]!), `${enemies[i]} ↔ ${enemies[j]}`).toBeGreaterThan(20);
    }
  });
});
