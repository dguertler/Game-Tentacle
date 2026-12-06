import { describe, expect, it } from 'vitest';
import { MAX_DPR, WORLD_HEIGHT, WORLD_WIDTH, computeViewport, screenToWorld, worldToScreen } from '../src/core-framework/render/viewport';

describe('computeViewport', () => {
  it('passt die Welt auf einem schmalen Handy in die Breite ein', () => {
    const vp = computeViewport(390, 844, 3, { top: 56, right: 0, bottom: 34, left: 0 });
    expect(vp.scale * WORLD_WIDTH).toBeLessThanOrEqual(390);
    expect(vp.scale * WORLD_HEIGHT).toBeLessThanOrEqual(844 - 56 - 34);
    expect(vp.offsetY).toBeGreaterThanOrEqual(56);
  });

  it('zentriert auf dem Desktop (Querformat) horizontal', () => {
    const vp = computeViewport(1440, 900, 1);
    const worldW = WORLD_WIDTH * vp.scale;
    expect(vp.offsetX).toBeCloseTo((1440 - worldW) / 2, 5);
  });

  it('deckelt die Pixeldichte', () => {
    expect(computeViewport(400, 800, 3).dpr).toBe(MAX_DPR);
    expect(computeViewport(400, 800, 0.5).dpr).toBe(1);
  });

  it('screenToWorld ist die Umkehrung von worldToScreen', () => {
    const vp = computeViewport(390, 844, 2, { top: 56, right: 0, bottom: 0, left: 0 });
    const s = worldToScreen(vp, 123, 987);
    const w = screenToWorld(vp, s.x, s.y);
    expect(w.x).toBeCloseTo(123, 6);
    expect(w.y).toBeCloseTo(987, 6);
  });
});
