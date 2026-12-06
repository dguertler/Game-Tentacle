/** Kleiner deterministischer Zufallsgenerator (mulberry32): gleicher Seed → gleiche Folge. */
export type Rng = () => number;

export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Zufälliger Seed für einen neuen Run oder ein neues Match. */
export function randomSeed(): number {
  return (Math.random() * 2 ** 31) | 0;
}

/** Ganzzahl in [min, max]. */
export function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Zufälliges Element (undefined bei leerer Liste). */
export function pick<T>(rng: Rng, list: readonly T[]): T | undefined {
  return list.length > 0 ? list[Math.floor(rng() * list.length)] : undefined;
}

/** Wählt einen Schlüssel nach Gewichten (Gewicht ≤ 0 wird nie gewählt). */
export function weighted<K extends string>(rng: Rng, weights: Readonly<Record<K, number>>): K | undefined {
  const entries = (Object.entries(weights) as [K, number][]).filter(([, w]) => w > 0);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  if (total <= 0) return undefined;
  let r = rng() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r < 0) return k;
  }
  return entries[entries.length - 1]?.[0];
}
