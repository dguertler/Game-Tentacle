import { describe, expect, it } from 'vitest';
import { curvePoint, intersectCurve, segmentIntersection, tentacleCurve } from '../src/games/tendril/geometry';

describe('Geometrie', () => {
  it('findet den Schnitt zweier Strecken', () => {
    expect(segmentIntersection(0, -1, 0, 1, -1, 0, 1, 0)).toBeCloseTo(0.5);
    expect(segmentIntersection(0, 1, 0, 2, -1, 0, 1, 0)).toBe(-1);
    expect(segmentIntersection(0, 0, 1, 0, 0, 1, 1, 1)).toBe(-1); // parallel
  });

  it('A→B und B→A liegen auf derselben Kurve', () => {
    const ab = tentacleCurve(0, 0, 0, 1, 400, 0, 0.12);
    const ba = tentacleCurve(1, 400, 0, 0, 0, 0, 0.12);
    expect(ab.cx).toBeCloseTo(ba.cx);
    expect(ab.cy).toBeCloseTo(ba.cy);
    const p = curvePoint(ab, 0.3);
    const q = curvePoint(ba, 0.7);
    expect(p.x).toBeCloseTo(q.x);
    expect(p.y).toBeCloseTo(q.y);
  });

  it('erkennt einen Schnitt quer zur Kurve nur im ausgefahrenen Teil', () => {
    const c = tentacleCurve(0, 0, 0, 1, 400, 0, 0.12);
    const mid = curvePoint(c, 0.5);
    const t = intersectCurve(c, 1, mid.x, mid.y - 100, mid.x, mid.y + 100);
    expect(t).toBeGreaterThan(0.45);
    expect(t).toBeLessThan(0.55);
    expect(intersectCurve(c, 0.3, mid.x, mid.y - 100, mid.x, mid.y + 100)).toBe(-1);
  });
});
