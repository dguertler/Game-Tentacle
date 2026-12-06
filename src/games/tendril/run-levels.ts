/**
 * Erzeugt die Karten eines Runs. Jede Karte ist punktsymmetrisch um die Feldmitte: Was der
 * Spieler unten hat, hat der Gegner oben gespiegelt – dadurch sind die Startbedingungen fair.
 * Schwieriger wird es über die Stufen-Profile (KI-Stärke, zusätzliche Gegnerzellen, Energie).
 * Gleicher Seed → gleiche Karte.
 */
import { createRng, randInt, type Rng } from '../../core-framework/util/random';
import { pointSegmentDistance, segmentDistance } from './geometry';
import { PERSONALITY_IDS, type PersonalityId } from './personalities';
import type { AcidZone, CellDef, CellKind, Difficulty, FogZone, LevelDef, Membrane, Wall } from './types';

/** Kampagnen-Elemente, die schon eingeführt sind und deshalb auf Run-Karten erscheinen dürfen. */
export interface RunFeatures {
  walls?: boolean;
  acid?: boolean;
  membranes?: boolean;
  fog?: boolean;
}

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
export function generateRunLevel(
  seed: number,
  stage: number,
  kinds: readonly Exclude<CellKind, 'normal'>[] = [],
  features: RunFeatures = {},
): LevelDef {
  const profile = STAGE_PROFILES[Math.min(stage, STAGE_PROFILES.length - 1)]!;
  const rng = createRng((seed ^ Math.imul(stage + 1, 0x9e3779b1)) >>> 0);
  // Selten findet der Zufall keine zusammenhängende Karte: dann neu würfeln.
  let cells = layout(rng, profile);
  for (let attempt = 0; attempt < 60 && !connected(cells); attempt++) cells = layout(rng, profile);
  if (kinds.length > 0) assignKinds(cells, kinds, createRng((seed ^ Math.imul(stage + 1, 0x85ebca6b) ^ 0xc311) >>> 0));
  const walls = features.walls ? placeWalls(cells, createRng((seed ^ Math.imul(stage + 1, 0x27d4eb2f) ^ 0x5a11) >>> 0)) : [];
  const membranes = features.membranes
    ? placeMembranes(cells, walls, createRng((seed ^ Math.imul(stage + 1, 0x7feb352d) ^ 0x3e3b) >>> 0))
    : [];
  const acid = features.acid ? placeAcid(cells, [...walls, ...membranes], createRng((seed ^ Math.imul(stage + 1, 0x165667b1) ^ 0xac1d) >>> 0)) : [];
  // Gegner-Persönlichkeit: Stufe 1 ausgewogen, danach gemischt (eigener Zufall, die Karte bleibt gleich).
  const prng = createRng((seed ^ Math.imul(stage + 1, 0x51ed27) ^ 0xa1) >>> 0);
  // In Stufe 3 (Boss) wären Stürmer und Schlitzer laut Simulation deutlich zu stark – dort nicht.
  const pool = stage === 2 ? PERSONALITY_IDS.filter((p) => p !== 'striker' && p !== 'slicer') : PERSONALITY_IDS;
  const personality: PersonalityId = stage === 0 ? 'balanced' : pool[randInt(prng, 0, pool.length - 1)]!;
  return {
    id: 100 + stage,
    name: `Stufe ${stage + 1} · ${STAGE_LABEL[profile.kind]}`,
    hint: '',
    difficulty: profile.difficulty,
    cells,
    ...(walls.length > 0 ? { walls } : {}),
    ...(acid.length > 0 ? { acid } : {}),
    ...(membranes.length > 0 ? { membranes } : {}),
    ...(personality !== 'balanced' ? { ai: { enemy: personality } } : {}),
    ...(features.fog ? { fog: placeFog(createRng((seed ^ Math.imul(stage + 1, 0x2c1b3c6d) ^ 0xf06) >>> 0)) } : {}),
  };
}

/** Abstand einer Wand zu jeder Zelle (Mittelpunkt) – Platz für die Zelle selbst und ihren Rand. */
const WALL_CLEARANCE = 110;
/** Wie nah eine Verbindung einer Wand kommen darf (wie in der Engine). */
const WALL_PAD = 22;

/**
 * Ein gespiegeltes Wandpaar, das keine Zelle berührt und die Karte zusammenhängend lässt.
 * Findet der Zufall keins, bleibt die Karte ohne Wände (gleicher Seed → gleiches Ergebnis).
 */
function placeWalls(cells: readonly CellDef[], rng: Rng): Wall[] {
  for (let attempt = 0; attempt < 80; attempt++) {
    const len = randInt(rng, 200, 320);
    const angle = (randInt(rng, -35, 35) * Math.PI) / 180;
    const cx = randInt(rng, 160, W - 160);
    const cy = randInt(rng, 900, 1150);
    const dx = (Math.cos(angle) * len) / 2;
    const dy = (Math.sin(angle) * len) / 2;
    const wall: Wall = { x1: Math.round(cx - dx), y1: Math.round(cy - dy), x2: Math.round(cx + dx), y2: Math.round(cy + dy) };
    const twin: Wall = { x1: W - wall.x1, y1: H - wall.y1, x2: W - wall.x2, y2: H - wall.y2 };
    const walls = [wall, twin];
    const clear = cells.every((c) => walls.every((w) => pointSegmentDistance(c.x, c.y, w.x1, w.y1, w.x2, w.y2) >= WALL_CLEARANCE));
    if (clear && connected(cells, walls)) return walls;
  }
  return [];
}

/**
 * Ein gespiegeltes Membranpaar: Die untere lässt nach oben durch (der Spieler kann hinaus,
 * Angriffe von oben nicht hinein), die obere spiegelbildlich nach unten. Die Karte muss auch
 * dann zusammenhängen, wenn man Membranen wie Wände behandelt.
 */
function placeMembranes(cells: readonly CellDef[], walls: readonly Wall[], rng: Rng): Membrane[] {
  for (let attempt = 0; attempt < 80; attempt++) {
    const len = randInt(rng, 180, 300);
    const angle = (randInt(rng, -30, 30) * Math.PI) / 180;
    const cx = randInt(rng, 160, W - 160);
    const cy = randInt(rng, 950, 1180);
    const dx = (Math.cos(angle) * len) / 2;
    const dy = (Math.sin(angle) * len) / 2;
    // Normale senkrecht zur Membran, nach oben (zum Gegner) zeigend.
    let nx = -Math.sin(angle);
    let ny = Math.cos(angle);
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const m: Membrane = { x1: Math.round(cx - dx), y1: Math.round(cy - dy), x2: Math.round(cx + dx), y2: Math.round(cy + dy), nx, ny };
    const twin: Membrane = { x1: W - m.x1, y1: H - m.y1, x2: W - m.x2, y2: H - m.y2, nx: -nx, ny: -ny };
    const pair = [m, twin];
    const clear =
      cells.every((c) => pair.every((w) => pointSegmentDistance(c.x, c.y, w.x1, w.y1, w.x2, w.y2) >= WALL_CLEARANCE)) &&
      walls.every((w) => pair.every((q) => segmentDistance(w.x1, w.y1, w.x2, w.y2, q.x1, q.y1, q.x2, q.y2) >= 80));
    if (clear && connected(cells, [...walls, ...pair])) return pair;
  }
  return [];
}

/**
 * Gespiegeltes Nebelpaar über dem Mittelfeld. Nebel betrifft nur die Sicht des Spielers:
 * Der obere Fleck verbirgt Gegnerzellen, der untere hält das Bild symmetrisch.
 */
function placeFog(rng: Rng): FogZone[] {
  const r = randInt(rng, 170, 240);
  const zone: FogZone = { x: randInt(rng, 200, W - 200), y: randInt(rng, 380, 620), r };
  return [zone, { x: W - zone.x, y: H - zone.y, r }];
}

/** Abstand einer Säurezone (Rand) zu jeder Zelle und Wand. */
const ACID_CLEARANCE = 70;

/**
 * Ein gespiegeltes Paar Säureflecken im Mittelfeld, das keine Zelle und keine Wand berührt.
 * Findet der Zufall keins, bleibt die Karte ohne Säure.
 */
function placeAcid(cells: readonly CellDef[], walls: readonly Wall[], rng: Rng): AcidZone[] {
  // Auch Membranen zählen hier als Wände (Aufrufer übergibt beide).
  for (let attempt = 0; attempt < 80; attempt++) {
    const r = randInt(rng, 80, 120);
    const zone: AcidZone = { x: randInt(rng, 140, W - 140), y: randInt(rng, 820, 1060), r };
    const twin: AcidZone = { x: W - zone.x, y: H - zone.y, r };
    const zones = [zone, twin];
    const clear =
      cells.every((c) => zones.every((z) => dist(c, z) >= z.r + ACID_CLEARANCE)) &&
      walls.every((w) => zones.every((z) => pointSegmentDistance(z.x, z.y, w.x1, w.y1, w.x2, w.y2) >= z.r + 30));
    if (clear) return zones;
  }
  return [];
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

/** Sind alle Zellen über Strecken bis MAX_LINK miteinander verbunden (ohne durch Wände zu gehen)? */
function connected(cells: readonly CellDef[], walls: readonly Wall[] = []): boolean {
  const open = (a: CellDef, b: CellDef): boolean =>
    dist(a, b) <= MAX_LINK && walls.every((w) => segmentDistance(a.x, a.y, b.x, b.y, w.x1, w.y1, w.x2, w.y2) >= WALL_PAD);
  if (cells.length === 0) return false;
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length > 0) {
    const a = cells[queue.pop()!]!;
    cells.forEach((c, j) => {
      if (!seen.has(j) && open(a, c)) {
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
