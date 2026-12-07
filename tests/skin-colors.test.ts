import { describe, expect, it } from 'vitest';
import { COLORS } from '../src/games/tendril/render/background';
import { COSMETICS } from '../src/games/tendril/shop';
import { SKINS } from '../src/games/tendril/unlocks';

/** Farbton (0–360°) einer Hex-Farbe. */
function hue(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe('Spielerfarben (Skins)', () => {
  const skins = [...SKINS.map((s) => s.color), ...COSMETICS.filter((c) => c.kind === 'skin').map((c) => c.color!)];

  it('liegen alle im kühlen Band (Grün bis Blau), weit weg von den Gegnerfarben', () => {
    for (const c of skins) {
      const h = hue(c);
      expect(h, c).toBeGreaterThanOrEqual(80);
      expect(h, c).toBeLessThanOrEqual(230);
    }
    for (const enemy of [COLORS.enemy, COLORS.enemy2, COLORS.enemy3]) {
      const h = hue(enemy);
      expect(h < 80 || h > 260, enemy).toBe(true);
    }
  });
});
