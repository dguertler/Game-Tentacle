export interface Vec {
  x: number;
  y: number;
}

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * Quadratische Bezier-Kurve eines Tentakels zwischen zwei Zellen.
 * Der Kontrollpunkt hängt nur vom ungeordneten Zellpaar ab: A→B und B→A liegen auf
 * derselben Kurve, damit sich gegnerische Tentakel sichtbar in der Mitte treffen.
 */
export interface Curve {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
}

export function tentacleCurve(
  fromId: number,
  fx: number,
  fy: number,
  toId: number,
  tx: number,
  ty: number,
  bend: number,
  out: Curve = { x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0 },
): Curve {
  // Kanonische Richtung: von der Zelle mit kleinerer ID zur größeren.
  const flip = fromId > toId;
  const ax = flip ? tx : fx;
  const ay = flip ? ty : fy;
  const bx = flip ? fx : tx;
  const by = flip ? fy : ty;
  const dx = bx - ax;
  const dy = by - ay;
  // Senkrechte (−dy, dx) mal bend: konstanter seitlicher Versatz relativ zur Länge.
  const cx = (ax + bx) / 2 - dy * bend;
  const cy = (ay + by) / 2 + dx * bend;
  out.x0 = fx;
  out.y0 = fy;
  out.cx = cx;
  out.cy = cy;
  out.x1 = tx;
  out.y1 = ty;
  return out;
}

export function curvePoint(c: Curve, t: number, out: Vec = { x: 0, y: 0 }): Vec {
  const u = 1 - t;
  out.x = u * u * c.x0 + 2 * u * t * c.cx + t * t * c.x1;
  out.y = u * u * c.y0 + 2 * u * t * c.cy + t * t * c.y1;
  return out;
}

/**
 * Schnitt der Strecken p1→p2 und p3→p4.
 * Gibt den Parameter entlang p3→p4 (0..1) zurück, oder −1 ohne Schnitt.
 */
export function segmentIntersection(
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  p3x: number,
  p3y: number,
  p4x: number,
  p4y: number,
): number {
  const d1x = p2x - p1x;
  const d1y = p2y - p1y;
  const d2x = p4x - p3x;
  const d2y = p4y - p3y;
  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) < 1e-9) return -1; // parallel
  const ex = p3x - p1x;
  const ey = p3y - p1y;
  const s = (ex * d2y - ey * d2x) / denom; // entlang p1→p2
  const u = (ex * d1y - ey * d1x) / denom; // entlang p3→p4
  if (s < 0 || s > 1 || u < 0 || u > 1) return -1;
  return u;
}

const CUT_SAMPLES = 24;
const tmpA: Vec = { x: 0, y: 0 };
const tmpB: Vec = { x: 0, y: 0 };

/**
 * Wo schneidet die Wischstrecke a→b die Kurve zwischen t=0 und tMax?
 * Die Kurve wird als Polylinie angenähert. Rückgabe: Kurvenparameter t, oder −1.
 */
export function intersectCurve(
  c: Curve,
  tMax: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  if (tMax <= 0) return -1;
  curvePoint(c, 0, tmpA);
  for (let i = 1; i <= CUT_SAMPLES; i++) {
    const t1 = (i / CUT_SAMPLES) * tMax;
    curvePoint(c, t1, tmpB);
    const u = segmentIntersection(ax, ay, bx, by, tmpA.x, tmpA.y, tmpB.x, tmpB.y);
    if (u >= 0) {
      const t0 = ((i - 1) / CUT_SAMPLES) * tMax;
      return t0 + (t1 - t0) * u;
    }
    tmpA.x = tmpB.x;
    tmpA.y = tmpB.y;
  }
  return -1;
}

/** Kürzester Abstand zwischen den Strecken p1→p2 und p3→p4. */
export function segmentDistance(
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  p3x: number,
  p3y: number,
  p4x: number,
  p4y: number,
): number {
  if (segmentIntersection(p1x, p1y, p2x, p2y, p3x, p3y, p4x, p4y) >= 0) return 0;
  return Math.min(
    pointSegmentDistance(p1x, p1y, p3x, p3y, p4x, p4y),
    pointSegmentDistance(p2x, p2y, p3x, p3y, p4x, p4y),
    pointSegmentDistance(p3x, p3y, p1x, p1y, p2x, p2y),
    pointSegmentDistance(p4x, p4y, p1x, p1y, p2x, p2y),
  );
}

/** Abstand des Punkts p zur Strecke a→b. */
export function pointSegmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Kommt die Kurve der Strecke a→b näher als `pad`? (Polylinien-Näherung wie beim Schneiden.) */
export function curveNearSegment(c: Curve, ax: number, ay: number, bx: number, by: number, pad: number): boolean {
  curvePoint(c, 0, tmpA);
  for (let i = 1; i <= CUT_SAMPLES; i++) {
    curvePoint(c, i / CUT_SAMPLES, tmpB);
    if (segmentDistance(tmpA.x, tmpA.y, tmpB.x, tmpB.y, ax, ay, bx, by) < pad) return true;
    tmpA.x = tmpB.x;
    tmpA.y = tmpB.y;
  }
  return false;
}
