/**
 * Erzeugt die Karten eines Runs. Jede Karte ist punktsymmetrisch um die Feldmitte: Was der
 * Spieler unten hat, hat der Gegner oben gespiegelt – dadurch sind die Startbedingungen fair.
 * Schwieriger wird es über die Stufen-Profile (KI-Stärke, zusätzliche Gegnerzellen, Energie).
 * Gleicher Seed → gleiche Karte.
 */
import { createRng, randInt, type Rng } from '../../core-framework/util/random';
import type { CellDef, CellKind, Difficulty, LevelDef } from './types';

export type StageKind = 'normal' | 'boss' | 'power';

export interface StageProfile {
  kind: StageKind;
  difficulty: Difficulty;
  /** Startenergie der Spielerzellen (die erste ist die Hauptzelle). */
  player: number[];
  /** Startenergie der Gegnerzellen; die ersten spiegeln die Spielerzellen. */
  enemy: number[];
  /** Paare neutraler Zellen (je eine unten und gespiegelt oben). */
  neutralPairs: number;
  /** Neutrale Zelle in der Mitte. */
  center: boolean;
  /** Spanne der Energie neutraler Zellen. */
  neutralEnergy: [number, number];
}

export const RUN_STAGES = 4;

/** Sägezahn: Normal → Normal → Mini-Boss → Power-Fantasy. */
export const STAGE_PROFILES: readonly StageProfile[] = [
  { kind: 'normal', difficulty: 'easy', player: [45], enemy: [35], neutralPairs: 3, center: false, neutralEnergy: [5, 18] },
  { kind: 'normal', difficulty: 'medium', player: [50], enemy: [40], neutralPairs: 3, center: true, neutralEnergy: [6, 20] },
  { kind: 'boss', difficulty: 'hard', player: [55], enemy: [62], neutralPairs: 4, center: true, neutralEnergy: [8, 24] },
  { kind: 'power', difficulty: 'easy', player: [60, 45], enemy: [30, 25], neutralPairs: 4, center: false, neutralEnergy: [5, 15] },
];

export const STAGE_LABEL: Record<StageKind, string> = {
  normal: 'Gefecht',
  boss: 'Mini-Boss',
  power: 'Machtprobe',
};

const W = 1000;
const H = 1600;
const MARGIN = 90;
/** Mindestabstand zwischen Zellmittelpunkten. */
const MIN_GAP = 200;
/** Neue Zellen liegen höchstens so weit von einer vorhandenen entfernt (alles erreichbar). */
const MAX_LINK = 430;

interface Point {
  x: number;
  y: number;
}

const mirror = (p: Point): Point => ({ x: W - p.x, y: H - p.y });
const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Karte für Stufe `stage` (0-basiert) eines Runs mit `seed`. `kinds`: freigeschaltete
 * besondere Zelltypen; je Typ wird ein neutrales Paar (Zelle + Spiegelbild) umgewandelt.
 */
export function generateRunLevel(seed: number, stage: number, kinds: readonly Exclude<CellKind, 'normal'>[] = []): LevelDef {
  const profile = STAGE_PROFILES[Math.min(stage, STAGE_PROFILES.length - 1)]!;
  const rng = createRng((seed ^ Math.imul(stage + 1, 0x9e3779b1)) >>> 0);
  // Selten findet der Zufall keine zusammenhängende Karte: dann neu würfeln.
  let cells = layout(rng, profile);
  for (let attempt = 0; attempt < 60 && !connected(cells); attempt++) cells = layout(rng, profile);
  if (kinds.length > 0) assignKinds(cells, kinds, createRng((seed ^ Math.imul(stage + 1, 0x85ebca6b) ^ 0xc311) >>> 0));
  return {
    id: 100 + stage,
    name: `Stufe ${stage + 1} · ${STAGE_LABEL[profile.kind]}`,
    hint: '',
    difficulty: profile.difficulty,
    cells,
  };
}

function layout(rng: Rng, profile: StageProfile): CellDef[] {
  const placed: Point[] = [];
  const free = (p: Point): boolean =>
    p.x >= MARGIN &&
    p.x <= W - MARGIN &&
    p.y >= MARGIN &&
    p.y <= H - MARGIN &&
    placed.every((q) => dist(p, q) >= MIN_GAP && dist(mirror(p), q) >= MIN_GAP) &&
    dist(p, mirror(p)) >= MIN_GAP;
  const place = (p: Point): void => {
    placed.push(p, mirror(p));
  };

  const center: Point = { x: W / 2, y: H / 2 };
  if (profile.center) placed.push(center);

  // Spieler-Hauptzelle unten, leicht versetzt.
  const players: Point[] = [{ x: W / 2 + randInt(rng, -140, 140), y: randInt(rng, 1330, 1420) }];
  place(players[0]!);
  // Weitere Spielerzellen in der Nähe der Hauptzelle.
  for (let i = 1; i < profile.player.length; i++) {
    const p = sample(rng, free, (q) => dist(q, players[0]!) <= MAX_LINK && q.y > 1100);
    if (p) {
      players.push(p);
      place(p);
    }
  }

  // Neutrale Zellen in der unteren Hälfte, jeweils erreichbar von einer vorhandenen.
  const neutrals: Point[] = [];
  // Brücke zur oberen Hälfte: Ohne Mittelzelle muss ein Paar nah genug an seinem Spiegelbild liegen.
  const bridges = (q: Point): boolean =>
    profile.center ? dist(q, center) <= MAX_LINK : dist(q, mirror(q)) <= MAX_LINK;
  let bridged = profile.center && placed.some((o) => o !== center && dist(o, center) <= MAX_LINK);
  for (let i = 0; i < profile.neutralPairs; i++) {
    const last = i === profile.neutralPairs - 1;
    const p = sample(
      rng,
      free,
      (q) =>
        q.y >= 860 &&
        placed.some((o) => o.y > H / 2 - 10 && o !== center && dist(q, o) <= MAX_LINK) &&
        (bridged || !last || bridges(q)),
    );
    if (p && bridges(p)) bridged = true;
    if (!p) break;
    neutrals.push(p);
    place(p);
  }

  const cells: CellDef[] = [];
  players.forEach((p, i) => cells.push({ ...p, owner: 'player', energy: profile.player[i] ?? 40 }));
  // Gegner: Spiegelbilder der Spielerzellen …
  players.forEach((p, i) => cells.push({ ...mirror(p), owner: 'enemy', energy: profile.enemy[i] ?? 30 }));
  // … plus zusätzliche Gegnerzellen auf den gespiegelten neutralen Plätzen nahe der Hauptzelle.
  const extra = profile.enemy.slice(players.length);
  const enemyHome = mirror(players[0]!);
  const byDistance = [...neutrals].sort((a, b) => dist(mirror(a), enemyHome) - dist(mirror(b), enemyHome));
  const converted = new Set(byDistance.slice(0, extra.length));
  extra.forEach((energy, i) => {
    const n = byDistance[i];
    if (n) cells.push({ ...mirror(n), owner: 'enemy', energy });
  });

  for (const n of neutrals) {
    const energy = randInt(rng, profile.neutralEnergy[0], profile.neutralEnergy[1]);
    cells.push({ ...n, owner: 'neutral', energy });
    if (!converted.has(n)) cells.push({ ...mirror(n), owner: 'neutral', energy });
  }
  if (profile.center) cells.push({ ...center, owner: 'neutral', energy: randInt(rng, 15, 25) });
  return cells.map((c) => ({ ...c, x: Math.round(c.x), y: Math.round(c.y) }));
}

/** Wandelt je Zelltyp ein neutrales, gespiegeltes Paar um (eigener Zufall: die Karte bleibt gleich). */
function assignKinds(cells: CellDef[], kinds: readonly Exclude<CellKind, 'normal'>[], rng: Rng): void {
  const pairs: [CellDef, CellDef][] = [];
  for (const c of cells) {
    if (c.owner !== 'neutral' || c.y <= H / 2) continue;
    const twin = cells.find((o) => o.owner === 'neutral' && o.x === W - c.x && o.y === H - c.y);
    if (twin) pairs.push([c, twin]);
  }
  for (const kind of kinds) {
    if (pairs.length === 0) return;
    const [a, b] = pairs.splice(randInt(rng, 0, pairs.length - 1), 1)[0]!;
    a.kind = kind;
    b.kind = kind;
  }
}

/** Sind alle Zellen über Strecken bis MAX_LINK miteinander verbunden? */
function connected(cells: readonly CellDef[]): boolean {
  if (cells.length === 0) return false;
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length > 0) {
    const a = cells[queue.pop()!]!;
    cells.forEach((c, j) => {
      if (!seen.has(j) && dist(a, c) <= MAX_LINK) {
        seen.add(j);
        queue.push(j);
      }
    });
  }
  return seen.size === cells.length;
}

/** Zufälliger freier Punkt in der unteren Hälfte, der `accept` erfüllt. */
function sample(rng: Rng, free: (p: Point) => boolean, accept: (p: Point) => boolean): Point | undefined {
  for (let attempt = 0; attempt < 400; attempt++) {
    const p = { x: randInt(rng, MARGIN, W - MARGIN), y: randInt(rng, H / 2, H - MARGIN) };
    if (free(p) && accept(p)) return p;
  }
  return undefined;
}
