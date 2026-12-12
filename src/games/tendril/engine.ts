import { curveNearSegment, intersectCurve, curvePoint, tentacleCurve, distance, type Curve } from './geometry';
import { RULES, maxTentaclesFor, regenFor, tentacleEnergy } from './rules';
import { ACTIVE_FACTIONS, isEnemy } from './types';
import type {
  ActiveFaction,
  Cell,
  CellKind,
  ConnectError,
  ConnectResult,
  Faction,
  GameState,
  LevelDef,
  Modifiers,
  RetractReason,
  Burst,
  Tentacle,
} from './types';

/*
 * Reine Spiellogik ohne DOM/Canvas. Alle Funktionen verändern den übergebenen Zustand.
 * step() wird mit festem dt (1/60 s) aufgerufen; Spieler-Eingaben und KI nutzen dieselben Befehle
 * (connect, retract, cutTentacle).
 */

const EPS = 1e-6;

/** Fluss-Faktor je Zelltyp (Brutzelle: doppelt). */
const KIND_FLOW: Record<CellKind, number> = { normal: 1, nursery: 2, bulwark: 1, mito: 2.5, synapse: 0.5, lysosome: 1, nucleus: 1 };
/** Schadens-Faktor je Zelltyp (Bollwerk: halb) – gilt auch für neutrale Zellen. */
const KIND_DAMAGE: Record<CellKind, number> = { normal: 1, nursery: 1, bulwark: 0.5, mito: 1, synapse: 1, lysosome: 1, nucleus: 0.7 };
/** Synapse: Punkte auf ihren Tentakeln laufen so viel schneller. */
export const SYNAPSE_SPEED = 2;
/** Säure: Verlust je Welteinheit, die ein Tentakel in einer Zone verläuft, und Obergrenze. */
export const ACID_RATE = 0.0022;
export const ACID_MAX = 0.8;
/** Lysosom: Reichweite und Schaden beim Platzen. Getroffene Zellen behalten mindestens 1 Energie. */
export const LYSIS_RANGE = 280;
export const LYSIS_DAMAGE = 15;
/** Zellkern: hält höchstens so viele Tentakel. */
export const NUCLEUS_ARMS = 2;
/** Nebel: Eine eigene Zelle in diesem Abstand deckt eine Zelle im Nebel auf. */
export const FOG_REVEAL = 320;

/** Halbe Dicke einer Zellwand plus halbe Tentakelbreite (Weltkoordinaten). */
export const WALL_PAD = 22;

// ---------------------------------------------------------------------------
// Aufbau & Abfragen
// ---------------------------------------------------------------------------

/** Grundregeln ohne Veränderungen. */
export function defaultModifiers(): Modifiers {
  return {
    growSpeed: 1,
    packetSpeed: 1,
    flow: 1,
    cost: 1,
    burst: 1,
    damageTaken: 1,
    damageDealt: 1,
    fortress: 1,
    shieldSeconds: 0,
    vampire: 0,
    splinter: 0,
    sabotage: false,
    chainLightning: 0,
    extraArm: false,
    cutStun: 0,
  };
}

export function createGame(level: LevelDef, mods: Partial<Record<ActiveFaction, Modifiers>> = {}): GameState {
  const cells: Cell[] = level.cells.map((def, id) => ({
    id,
    kind: def.kind ?? 'normal',
    x: def.x,
    y: def.y,
    owner: def.owner,
    energy: Math.min(Math.max(def.energy, 0), RULES.maxEnergy),
    overflow: 0,
    relay: 0,
    stunUntil: 0,
    ...(def.boss ? { boss: def.boss } : {}),
  }));
  return {
    cells,
    tentacles: [],
    bursts: [],
    events: [],
    time: 0,
    status: 'playing',
    nextId: 1,
    mods: Object.fromEntries(ACTIVE_FACTIONS.map((f) => [f, mods[f] ?? defaultModifiers()])) as Record<ActiveFaction, Modifiers>,
    goal: level.goal ?? { type: 'conquer' },
    holdTime: 0,
    holdOwner: null,
    finale: null,
    lost: 0,
    walls: (level.walls ?? []).map((w) => ({ ...w })),
    acid: (level.acid ?? []).map((z) => ({ ...z })),
    membranes: (level.membranes ?? []).map((m) => ({ ...m })),
    fog: (level.fog ?? []).map((z) => ({ ...z })),
  };
}

function modsOf(state: GameState, faction: Faction): Modifiers | undefined {
  return faction === 'neutral' ? undefined : state.mods[faction];
}

/** Energie, die in `length` Einheiten dieses Tentakels steckt. */
function segmentEnergy(t: Tentacle, length: number): number {
  return tentacleEnergy(length) * t.costFactor;
}

/** Wie viele Tentakel eine Zelle mit dieser (effektiven) Energie halten darf. */
export function capacityOf(state: GameState, cell: Cell, energy = effectiveEnergy(state, cell)): number {
  if (cell.owner === 'neutral') return 0;
  const arms = maxTentaclesFor(energy, state.mods[cell.owner].extraArm);
  return cell.kind === 'nucleus' ? Math.min(arms, NUCLEUS_ARMS) : arms;
}

export function getCell(state: GameState, id: number): Cell | undefined {
  return state.cells[id];
}

export function getTentacle(state: GameState, id: number): Tentacle | undefined {
  for (const t of state.tentacles) if (t.id === id) return t;
  return undefined;
}

/** Tentakel, die (noch) zur Zelle gehören, also nicht gerade eingezogen werden. */
export function activeOutgoing(state: GameState, cellId: number): number {
  let n = 0;
  for (const t of state.tentacles) if (t.from === cellId && t.state !== 'retracting') n++;
  return n;
}

/** Energie der Zelle plus Energie, die in ihren aktiven Tentakeln steckt. Bestimmt die Stufe. */
export function effectiveEnergy(state: GameState, cell: Cell): number {
  let e = cell.energy;
  for (const t of state.tentacles) {
    if (t.from === cell.id && t.state !== 'retracting') e += segmentEnergy(t, t.extent);
  }
  return e;
}

/**
 * Punkte je aktiver Partei für die Übermacht-Anzeige: Energie in ihren Zellen, in ihren
 * Tentakeln und in den Punkten, die gerade darin unterwegs sind. Neutrale zählen nicht.
 */
export function factionPower(state: GameState): Record<ActiveFaction, number> {
  const out = Object.fromEntries(ACTIVE_FACTIONS.map((f) => [f, 0])) as Record<ActiveFaction, number>;
  for (const c of state.cells) if (c.owner !== 'neutral') out[c.owner] += c.energy;
  for (const t of state.tentacles) out[t.owner] += segmentEnergy(t, t.extent) + t.packets.length;
  return out;
}

/** Wie viele weitere Tentakel die Zelle gerade ausfahren darf. */
export function freeSlots(state: GameState, cell: Cell): number {
  return Math.max(0, capacityOf(state, cell) - activeOutgoing(state, cell.id));
}

/** Energiekosten, um von `from` bis `to` zu wachsen. */
export function connectionCost(state: GameState, fromId: number, toId: number): number {
  const a = state.cells[fromId];
  const b = state.cells[toId];
  if (!a || !b) return Infinity;
  return tentacleEnergy(distance(a.x, a.y, b.x, b.y)) * (modsOf(state, a.owner)?.cost ?? 1);
}

/** Für die Reichweiten-Vorschau: Reicht die Energie für den kompletten Tentakel? */
export function canReach(state: GameState, fromId: number, toId: number): boolean {
  const a = state.cells[fromId];
  return !!a && a.energy >= connectionCost(state, fromId, toId);
}

function findTentacle(state: GameState, from: number, to: number, owner?: Faction): Tentacle | undefined {
  for (const t of state.tentacles) {
    if (t.from === from && t.to === to && (owner === undefined || t.owner === owner)) return t;
  }
  return undefined;
}

/** Gegnerischer, aktiver Tentakel auf derselben Achse (to → from). */
function findOpponent(state: GameState, t: Tentacle): Tentacle | undefined {
  for (const o of state.tentacles) {
    if (o.from === t.to && o.to === t.from && o.owner !== t.owner && o.state !== 'retracting') return o;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Befehle
// ---------------------------------------------------------------------------

export function canConnect(state: GameState, fromId: number, toId: number): ConnectError | null {
  if (state.status !== 'playing' || state.finale) return 'game-over';
  const from = state.cells[fromId];
  const to = state.cells[toId];
  if (!from || !to) return 'invalid-cell';
  if (fromId === toId) return 'same-cell';
  if (from.owner === 'neutral') return 'not-owner';
  const existing = findTentacle(state, fromId, toId, from.owner);
  // Ein gerade einziehender Tentakel darf wieder ausgefahren werden.
  if (existing && existing.state !== 'retracting') return 'exists';
  if (from.kind === 'mito' && to.owner !== from.owner) return 'supply-only';
  if (wallBetween(state, fromId, toId)) return 'blocked';
  if (membraneBetween(state, fromId, toId)) return 'membrane';
  if (!existing && freeSlots(state, from) <= 0) return 'no-capacity';
  return null;
}

const wallCurve: Curve = { x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0 };

/** Liegt eine Zellwand auf dem Weg einer Verbindung zwischen den beiden Zellen? */
export function wallBetween(state: GameState, fromId: number, toId: number): boolean {
  if (state.walls.length === 0) return false;
  const a = state.cells[fromId];
  const b = state.cells[toId];
  if (!a || !b) return false;
  const c = tentacleCurve(fromId, a.x, a.y, toId, b.x, b.y, RULES.tentacleBend, wallCurve);
  return state.walls.some((w) => curveNearSegment(c, w.x1, w.y1, w.x2, w.y2, WALL_PAD));
}

const acidCurve: Curve = { x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0 };
const acidPoint = { x: 0, y: 0 };
const ACID_SAMPLES = 40;

/**
 * Säure auf dem Weg from → to: Anteil der Punkte, der zersetzt wird, und die Stelle (ab der
 * Startzelle), an der das geschieht (Mitte der Abschnitte in Säure).
 */
export function acidBetween(state: GameState, fromId: number, toId: number): { loss: number; at: number } {
  const a = state.cells[fromId];
  const b = state.cells[toId];
  if (state.acid.length === 0 || !a || !b) return { loss: 0, at: 0 };
  const c = tentacleCurve(fromId, a.x, a.y, toId, b.x, b.y, RULES.tentacleBend, acidCurve);
  const len = distance(a.x, a.y, b.x, b.y);
  const seg = len / ACID_SAMPLES;
  let inside = 0;
  let sum = 0;
  for (let i = 0; i < ACID_SAMPLES; i++) {
    const u = (i + 0.5) / ACID_SAMPLES;
    curvePoint(c, u, acidPoint);
    if (state.acid.some((z) => distance(z.x, z.y, acidPoint.x, acidPoint.y) < z.r)) {
      inside += seg;
      sum += u * len;
    }
  }
  if (inside === 0) return { loss: 0, at: 0 };
  return { loss: Math.min(ACID_MAX, inside * ACID_RATE), at: sum / (inside / seg) };
}

/**
 * Nebel: Ist die Zelle für `viewer` verborgen? Das gilt für fremde Zellen in einem Nebelfeld,
 * solange keine eigene Zelle näher als FOG_REVEAL ist.
 */
export function isHidden(state: GameState, cell: Cell, viewer: ActiveFaction = 'player'): boolean {
  if (state.fog.length === 0 || cell.owner === viewer) return false;
  // Ziel-Zellen (Halten) bleiben immer sichtbar.
  if (state.goal.type === 'hold' && state.goal.cells.includes(cell.id)) return false;
  if (!state.fog.some((z) => distance(z.x, z.y, cell.x, cell.y) < z.r)) return false;
  for (const o of state.cells) {
    if (o.owner === viewer && distance(o.x, o.y, cell.x, cell.y) <= FOG_REVEAL) return false;
  }
  return true;
}

/** Liegt eine Membran gegen ihre Durchlassrichtung auf dem Weg from → to? */
export function membraneBetween(state: GameState, fromId: number, toId: number): boolean {
  if (state.membranes.length === 0) return false;
  const a = state.cells[fromId];
  const b = state.cells[toId];
  if (!a || !b) return false;
  const c = tentacleCurve(fromId, a.x, a.y, toId, b.x, b.y, RULES.tentacleBend, wallCurve);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return state.membranes.some(
    (m) => dx * m.nx + dy * m.ny <= 0 && curveNearSegment(c, m.x1, m.y1, m.x2, m.y2, WALL_PAD),
  );
}

/** Startet einen Tentakel. Der Besitzer ist der aktuelle Besitzer der Startzelle. */
export function connect(state: GameState, fromId: number, toId: number): ConnectResult {
  const error = canConnect(state, fromId, toId);
  if (error) return { ok: false, reason: error };
  const from = state.cells[fromId] as Cell;
  const to = state.cells[toId] as Cell;
  const owner = from.owner as ActiveFaction;

  // Richtungswechsel: Besteht schon eine eigene Verbindung to → from, zieht sie sich zurück
  // und die neue Verbindung from → to baut sich auf.
  const reverse = findTentacle(state, toId, fromId, owner);
  if (reverse && reverse.state !== 'retracting') retract(state, reverse.id, 'reversed');

  const existing = findTentacle(state, fromId, toId, owner);
  if (existing) {
    existing.state = 'growing';
    state.events.push({ type: 'connect', tentacleId: existing.id, owner });
    return { ok: true, tentacleId: existing.id };
  }

  const acid = acidBetween(state, fromId, toId);
  const t: Tentacle = {
    id: state.nextId++,
    from: fromId,
    to: toId,
    owner,
    length: distance(from.x, from.y, to.x, to.y),
    extent: 0,
    state: 'growing',
    opponent: -1,
    costFactor: state.mods[owner].cost,
    packets: [],
    pending: 0,
    acidLoss: acid.loss,
    acidAt: acid.at,
    acidCarry: 0,
  };
  state.tentacles.push(t);
  state.events.push({ type: 'connect', tentacleId: t.id, owner });
  return { ok: true, tentacleId: t.id };
}

/** Zieht einen Tentakel ein; seine Energie fließt nach und nach in die Startzelle zurück. */
export function retract(state: GameState, tentacleId: number, reason: RetractReason = 'manual'): boolean {
  const t = getTentacle(state, tentacleId);
  if (!t || t.state === 'retracting') return false;
  releaseOpponent(state, t);
  refundPackets(state, t, 0);
  t.state = 'retracting';
  state.events.push({ type: 'retract', tentacleId, reason });
  return true;
}

/**
 * Durchtrennt einen Tentakel bei `fraction` (0 = Startzelle, 1 = Ziel).
 * Hängt er am Ziel, schießt der äußere Teil als Burst ins Ziel; sonst verpufft er.
 * Der innere Teil zieht sich zurück.
 */
export function cutTentacle(state: GameState, tentacleId: number, fraction: number, by?: ActiveFaction): boolean {
  if (state.status !== 'playing' || state.finale) return false;
  const t = getTentacle(state, tentacleId);
  if (!t || t.state === 'retracting') return false;
  const cutter = by ?? t.owner;
  // Fremde Tentakel kappen darf nur, wer Sabotage beherrscht; deren äußerer Teil verfällt.
  const sabotage = cutter !== t.owner;
  if (sabotage && !state.mods[cutter].sabotage) return false;
  const cutPos = Math.min(Math.max(fraction, 0) * t.length, t.extent);

  let burstAmount = 0;
  if (t.state === 'attached' && !sabotage) {
    // Äußerer Teil: Tentakel-Energie plus alle Punkte jenseits der Schnittstelle.
    burstAmount = (segmentEnergy(t, t.length - cutPos) + countPacketsBeyond(t, cutPos)) * state.mods[t.owner].burst;
    dropPacketsBeyond(t, cutPos);
    if (burstAmount > EPS) {
      state.bursts.push({
        id: state.nextId++,
        from: t.from,
        to: t.to,
        owner: t.owner,
        amount: burstAmount,
        length: t.length,
        position: cutPos,
      });
    }
  }
  if (t.state !== 'attached' || sabotage) dropPacketsBeyond(t, cutPos); // verpuffen mit dem äußeren Teil
  t.extent = cutPos;
  state.events.push({ type: 'cut', tentacleId, fraction: t.length > 0 ? cutPos / t.length : 0, burst: burstAmount });
  retract(state, tentacleId, 'cut');
  return true;
}

function countPacketsBeyond(t: Tentacle, pos: number): number {
  let n = 0;
  for (const p of t.packets) if (p > pos) n++;
  return n;
}

function dropPacketsBeyond(t: Tentacle, pos: number): void {
  let w = 0;
  for (const p of t.packets) if (p <= pos) t.packets[w++] = p;
  t.packets.length = w;
}

/** Punkte bis `fromPos` (und angesammelte Bruchteile) gehen an die Startzelle zurück. */
function refundPackets(state: GameState, t: Tentacle, fromPos: number): void {
  const src = state.cells[t.from];
  let n = 0;
  for (const p of t.packets) if (p >= fromPos) n++;
  if (src) src.energy += n + t.pending;
  t.packets.length = 0;
  t.pending = 0;
}

export interface CutHit {
  tentacleId: number;
  fraction: number;
}

const cutCurve: Curve = { x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0 };

/** Welche Tentakel von `owner` schneidet die Wischstrecke a→b, und wo? */
export function findCuts(
  state: GameState,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  owner: ActiveFaction,
  out: CutHit[] = [],
): CutHit[] {
  out.length = 0;
  for (const t of state.tentacles) {
    if (t.state === 'retracting' || t.length <= 0) continue;
    if (t.owner !== owner && !state.mods[owner].sabotage) continue;
    const from = state.cells[t.from];
    const to = state.cells[t.to];
    if (!from || !to) continue;
    tentacleCurve(t.from, from.x, from.y, t.to, to.x, to.y, RULES.tentacleBend, cutCurve);
    const tParam = intersectCurve(cutCurve, t.extent / t.length, ax, ay, bx, by);
    if (tParam >= 0) out.push({ tentacleId: t.id, fraction: tParam });
  }
  return out;
}

export function clearEvents(state: GameState): void {
  state.events.length = 0;
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------

// Wiederverwendete Puffer: keine Allokationen pro Tick.
const shareByCell: number[] = [];
const outputsByCell: number[] = [];

export function step(state: GameState, dt: number): void {
  if (state.status !== 'playing') return;
  // Während der Explosion steht das Spiel; nur die Geschosse fliegen (Zeit läuft nicht für Sterne).
  if (state.finale) {
    stepFinale(state, dt);
    return;
  }
  state.time += dt;

  growTentacles(state, dt);
  distributeFlow(state, dt);
  movePackets(state, dt);
  moveBursts(state, dt);
  retractTentacles(state, dt);
  enforceCapacity(state);
  enforceSupplyOnly(state);
  clampEnergy(state);
  removeDeadTentacles(state);
  // Ein Zellkern kann das Match schon während des Schritts entschieden haben.
  if (state.status === 'playing') checkGameOver(state);
  if (state.status === 'playing') checkGoal(state, dt);
}

/**
 * Mitochondrien versorgen nur: Gehört das Ziel nicht mehr dem Besitzer (erobert), zieht sich
 * die Verbindung zurück, statt zum Angriff zu werden.
 */
function enforceSupplyOnly(state: GameState): void {
  for (const t of state.tentacles) {
    if (t.state === 'retracting') continue;
    const from = state.cells[t.from];
    if (from?.kind === 'mito' && state.cells[t.to]?.owner !== t.owner) retract(state, t.id, 'captured');
  }
}

/**
 * 1. Wachsende Tentakel: Startzelle bezahlt; Ankunft am Ziel oder Treffen in der Mitte.
 * Stehen sich zwei gegnerische Tentakel auf derselben Achse gegenüber, reicht jeder nur bis
 * zur Mitte. Ein längerer gegnerischer Tentakel zieht sich bis dorthin zurück.
 */
function growTentacles(state: GameState, dt: number): void {
  for (const t of state.tentacles) {
    if (t.state !== 'growing') continue;
    const src = state.cells[t.from] as Cell;
    const opp = findOpponent(state, t);
    if (opp) link(t, opp);
    const limit = opp ? t.length / 2 : t.length;
    const advance = Math.min(RULES.growSpeed * state.mods[t.owner].growSpeed * dt, Math.max(0, limit - t.extent));
    const cost = segmentEnergy(t, advance);

    if (cost > src.energy + EPS) {
      retract(state, t.id, 'no-energy');
      continue;
    }
    src.energy = Math.max(0, src.energy - cost);
    t.extent += advance;

    if (opp && t.extent >= limit - EPS) {
      t.state = 'clashing';
      state.events.push({ type: 'clash', a: t.id, b: opp.id });
    } else if (!opp && t.extent >= t.length - EPS) {
      t.extent = t.length;
      t.state = 'attached';
      state.events.push({ type: 'attach', tentacleId: t.id });
    }
  }
  // Erst nach dem Wachsen zurückschieben, damit beide Spitzen im selben Schritt zusammenpassen.
  for (const t of state.tentacles) if (t.state === 'clashing') shrinkToMiddle(state, t);
}

/** Verknüpft zwei gegnerische Tentakel. Ein bereits angehängter Gegner wird zum Kämpfer. */
function link(t: Tentacle, opp: Tentacle): void {
  if (t.opponent === opp.id && opp.opponent === t.id) return;
  t.opponent = opp.id;
  opp.opponent = t.id;
  if (opp.state === 'attached') opp.state = 'clashing';
}

/**
 * Ein kämpfender Tentakel, der über die Mitte hinausreicht, wird von der wachsenden Gegen-
 * verbindung bis zur Mitte zurückgeschoben: Seine Spitze bleibt immer an der Spitze des
 * Gegners, weicht also genau so schnell zurück, wie der Gegner wächst.
 */
function shrinkToMiddle(state: GameState, t: Tentacle): void {
  const middle = t.length / 2;
  if (t.extent <= middle) return;
  const opp = t.opponent >= 0 ? getTentacle(state, t.opponent) : undefined;
  const front = opp && opp.state !== 'retracting' ? Math.max(middle, t.length - opp.extent) : middle;
  if (t.extent <= front) return;
  const amount = t.extent - front;
  t.extent -= amount;
  const src = state.cells[t.from];
  if (src) src.energy += segmentEnergy(t, amount);
}

function releaseOpponent(state: GameState, t: Tentacle): void {
  if (t.opponent < 0) return;
  const opp = getTentacle(state, t.opponent);
  if (opp && opp.opponent === t.id && opp.state === 'clashing') {
    opp.opponent = -1;
    opp.state = 'growing'; // wächst bis zur Zielzelle durch
  }
  t.opponent = -1;
}

/**
 * 2. Energiefluss: Jeder angehängte oder kämpfende Tentakel sendet mit der Rate seiner Startzelle
 * (steigt mit deren Energie); Überlauf wird aufgeteilt. Sobald sich auf einem Tentakel 1 Energie
 * angesammelt hat, startet ein Energiepunkt. Ohne solche Tentakel wächst die Zelle selbst.
 */
function distributeFlow(state: GameState, dt: number): void {
  const cells = state.cells;
  for (let i = 0; i < cells.length; i++) outputsByCell[i] = 0;
  for (const t of state.tentacles) {
    if (isFlowing(t)) outputsByCell[t.from] = (outputsByCell[t.from] ?? 0) + 1;
  }

  for (const cell of cells) {
    const mods = modsOf(state, cell.owner);
    // Gelähmte Zellen (nach einem Cut-Stoß mit Lähmung) senden und regenerieren nicht.
    const rate =
      !mods || cell.stunUntil > state.time ? 0 : regenFor(cell.energy) * mods.flow * KIND_FLOW[cell.kind] * dt;
    const outputs = outputsByCell[cell.id] ?? 0;
    if (outputs === 0) {
      cell.energy += rate;
      shareByCell[cell.id] = 0;
    } else {
      // Jede Verbindung sendet mit voller Rate; nur weitergeleitete Punkte werden aufgeteilt.
      shareByCell[cell.id] = rate + cell.overflow / outputs;
    }
    cell.overflow = 0;
  }

  for (const t of state.tentacles) {
    if (!isFlowing(t)) continue;
    t.pending += shareByCell[t.from] ?? 0;
    while (t.pending >= 1) {
      t.pending -= 1;
      t.packets.push(0);
    }
  }
}

function isFlowing(t: Tentacle): boolean {
  return t.state === 'attached' || t.state === 'clashing';
}

/**
 * 3. Energiepunkte wandern über die ganze Achse bis zur Zielzelle; jeder Punkt wirkt dort als
 * 1 Energie. Kämpfen zwei Tentakel gegeneinander, laufen ihre Punkte aufeinander zu: Treffen
 * sich zwei, löschen sie sich gegenseitig aus. Bei gleicher Stärke geschieht das in der Mitte;
 * die stärkere Seite schickt mehr Punkte, und die überzähligen erreichen die gegnerische Zelle.
 */
function movePackets(state: GameState, dt: number): void {
  for (const t of state.tentacles) {
    const synapse = state.cells[t.from]?.kind === 'synapse' ? SYNAPSE_SPEED : 1;
    const move = RULES.packetSpeed * state.mods[t.owner].packetSpeed * synapse * dt;
    const packets = t.packets;
    if (t.acidLoss > 0 && t.state !== 'retracting') {
      // Säure: Punkte, die die Zone durchqueren, werden anteilig zersetzt.
      let w = 0;
      for (let i = 0; i < packets.length; i++) {
        const before = packets[i] as number;
        const after = before + move;
        if (before < t.acidAt && after >= t.acidAt) {
          t.acidCarry += t.acidLoss;
          if (t.acidCarry >= 1) {
            t.acidCarry -= 1;
            state.events.push({ type: 'dissolve', tentacleId: t.id, position: t.acidAt });
            continue;
          }
        }
        packets[w++] = after;
      }
      packets.length = w;
    } else {
      for (let i = 0; i < packets.length; i++) packets[i] = (packets[i] as number) + move;
    }
  }

  // Zusammenstöße: Position p auf t entspricht length − p auf dem Gegner.
  for (const t of state.tentacles) {
    if (t.opponent < 0 || t.packets.length === 0) continue;
    const opp = getTentacle(state, t.opponent);
    if (!opp || opp.opponent !== t.id || t.id > opp.id) continue;
    while (
      t.packets.length > 0 &&
      opp.packets.length > 0 &&
      (t.packets[0] as number) + (opp.packets[0] as number) >= t.length
    ) {
      const at = Math.min(t.packets[0] as number, t.length);
      t.packets.shift();
      opp.packets.shift();
      state.events.push({ type: 'annihilate', tentacleId: t.id, position: at });
    }
  }

  // Ankunft an der Zielzelle
  for (const t of state.tentacles) {
    if (t.state === 'retracting') continue;
    const packets = t.packets;
    while (packets.length > 0 && (packets[0] as number) >= t.length) {
      packets.shift();
      const target = state.cells[t.to];
      if (target) deliverPacket(state, target, t);
      if (state.status !== 'playing' || isRetracting(t)) break;
    }
  }
}

/** Eigene Funktion, weil sich der Zustand während einer Lieferung ändern kann (Übernahme). */
function isRetracting(t: Tentacle): boolean {
  return t.state === 'retracting';
}

/**
 * Ein Punkt erreicht seine Zielzelle. Ist sie eine eigene, volle Zelle, wandert er auf eine
 * ihrer ausgehenden Verbindungen weiter (reihum); ohne solche verfällt er.
 */
function deliverPacket(state: GameState, cell: Cell, t: Tentacle): void {
  state.events.push({ type: 'packet-hit', cellId: cell.id, owner: t.owner, tentacleId: t.id });
  // Synapse: leitet eigene Punkte sofort weiter, wenn sie Ausgänge hat (Relais).
  const relay = cell.kind === 'synapse' || cell.energy + 1 > RULES.maxEnergy;
  if (cell.owner === t.owner && relay) {
    const out = pickRelay(state, cell);
    if (out) {
      out.packets.push(0);
      state.events.push({ type: 'relay', cellId: cell.id, tentacleId: out.id });
      if (cell.energy + 1 > RULES.maxEnergy) cell.energy = RULES.maxEnergy;
      return;
    }
    if (cell.energy + 1 > RULES.maxEnergy) {
      cell.energy = RULES.maxEnergy;
      return;
    }
  }
  if (cell.owner === t.owner) deliver(state, cell, t.owner, 1);
  else damage(state, cell, t.owner, 1, t.from);
}

function pickRelay(state: GameState, cell: Cell): Tentacle | undefined {
  let count = 0;
  for (const t of state.tentacles) if (t.from === cell.id && isFlowing(t)) count++;
  if (count === 0) return undefined;
  const k = cell.relay++ % count;
  let i = 0;
  for (const t of state.tentacles) {
    if (t.from === cell.id && isFlowing(t)) {
      if (i === k) return t;
      i++;
    }
  }
  return undefined;
}

function deliver(state: GameState, cell: Cell, owner: ActiveFaction, amount: number): void {
  if (cell.owner === owner) {
    cell.energy += amount; // Überlauf wird in clampEnergy() abgeschöpft
    return;
  }
  cell.energy -= amount;
  if (cell.energy <= 0) capture(state, cell, owner, -cell.energy);
}

/** Schadens-Faktor einer angegriffenen Zelle (Zelltyp, Schild, Membran, Festung). */
function damageFactor(state: GameState, cell: Cell): number {
  const kind = KIND_DAMAGE[cell.kind];
  const mods = modsOf(state, cell.owner);
  if (!mods) return kind;
  if (state.time < mods.shieldSeconds) return 0;
  return kind * mods.damageTaken * (cell.energy >= 80 ? mods.fortress : 1);
}

/**
 * Angriff auf eine fremde Zelle. Berücksichtigt Abwehr-Fähigkeiten des Verteidigers und den
 * Energie-Vampir des Angreifers (Rückfluss an die angreifende Zelle `sourceId`).
 */
function damage(state: GameState, cell: Cell, attacker: ActiveFaction, amount: number, sourceId: number): void {
  const factor = damageFactor(state, cell);
  if (factor <= 0) {
    state.events.push({ type: 'shielded', cellId: cell.id });
    return;
  }
  const dealt = amount * factor * state.mods[attacker].damageDealt;
  const vampire = state.mods[attacker].vampire;
  if (vampire > 0) {
    const src = state.cells[sourceId];
    if (src && src.owner === attacker) src.energy += Math.min(dealt, Math.max(cell.energy, 0)) * vampire;
  }
  deliver(state, cell, attacker, dealt);
}

/** Nächste Zelle, die nicht `owner` gehört (ohne `exclude`), höchstens `maxDist` entfernt. */
function nearestForeign(state: GameState, from: Cell, owner: ActiveFaction, exclude: number, maxDist: number): Cell | undefined {
  let best: Cell | undefined;
  let bestD = maxDist;
  for (const c of state.cells) {
    if (c.owner === owner || c.id === exclude || c.id === from.id) continue;
    const d = distance(from.x, from.y, c.x, c.y);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/** Reichweite von Kettenblitz und Splitter. */
const EFFECT_RANGE = 650;

function capture(state: GameState, cell: Cell, owner: ActiveFaction, energy: number, chainDepth = 0): void {
  const previous = cell.owner;
  cell.owner = owner;
  cell.energy = Math.min(energy, RULES.maxEnergy);
  cell.overflow = 0;
  cell.relay = 0;
  for (const t of state.tentacles) {
    if (t.from === cell.id && t.state !== 'retracting') retract(state, t.id, 'captured');
  }
  state.events.push({ type: 'capture', cellId: cell.id, from: previous, to: owner });
  if (previous === 'player') state.lost++;
  if (cell.kind === 'lysosome') lyse(state, cell);
  // Zellkern: Fällt der des Spielers, ist das Match verloren; erobert er einen gegnerischen, gewonnen.
  if (cell.kind === 'nucleus' && state.status === 'playing') {
    const status = previous === 'player' ? 'lost' : isEnemy(previous) && owner === 'player' ? 'won' : null;
    if (status) {
      state.status = status;
      state.events.push({ type: 'game-over', status });
    }
  }

  // Kettenblitz: springt zur nächsten fremden Zelle (höchstens zwei Sprünge hintereinander).
  const bolt = state.mods[owner].chainLightning;
  if (bolt > 0 && chainDepth < 2) {
    const next = nearestForeign(state, cell, owner, cell.id, EFFECT_RANGE);
    if (next) {
      state.events.push({ type: 'lightning', from: cell.id, to: next.id, owner, amount: bolt });
      const factor = damageFactor(state, next);
      if (factor > 0) {
        next.energy -= bolt * factor;
        if (next.energy <= 0) capture(state, next, owner, -next.energy, chainDepth + 1);
      }
    }
  }
}

/**
 * Lysosom platzt: Alle Zellen im Umkreis verlieren Energie (auch eigene und neutrale),
 * behalten aber mindestens 1. Danach ist es eine gewöhnliche Zelle.
 */
function lyse(state: GameState, cell: Cell): void {
  cell.kind = 'normal';
  const hit: number[] = [];
  for (const o of state.cells) {
    if (o.id === cell.id || distance(o.x, o.y, cell.x, cell.y) > LYSIS_RANGE) continue;
    o.energy = Math.max(1, o.energy - LYSIS_DAMAGE);
    hit.push(o.id);
  }
  state.events.push({ type: 'lysis', cellId: cell.id, hit });
}

/** 5. Bursts fliegen schnell ins Ziel und wirken dort wie eine Lieferung. */
function moveBursts(state: GameState, dt: number): void {
  const bursts = state.bursts;
  let w = 0;
  for (let i = 0; i < bursts.length; i++) {
    const b = bursts[i]!;
    b.position += RULES.burstSpeed * dt;
    if (b.position >= b.length) {
      const target = state.cells[b.to];
      if (target) burstHit(state, target, b);
    } else {
      bursts[w++] = b;
    }
  }
  bursts.length = w;
}

function burstHit(state: GameState, target: Cell, b: Burst): void {
  const mods = state.mods[b.owner];
  const hostile = target.owner !== b.owner;
  if (hostile) {
    damage(state, target, b.owner, b.amount, b.from);
    // Lähmung trifft nur, wenn die Zelle dabei nicht übernommen wurde.
    if (mods.cutStun > 0 && target.owner !== b.owner) target.stunUntil = state.time + mods.cutStun;
  } else {
    deliver(state, target, b.owner, b.amount);
  }
  state.events.push({ type: 'burst-hit', cellId: b.to, owner: b.owner, amount: b.amount });
  // Splitter: ein Teil des Stoßes springt zur nächsten fremden Zelle.
  if (hostile && mods.splinter > 0 && state.status === 'playing') {
    const next = nearestForeign(state, target, b.owner, target.id, EFFECT_RANGE);
    if (next) {
      const amount = b.amount * mods.splinter;
      state.events.push({ type: 'splinter', from: target.id, to: next.id, owner: b.owner, amount });
      damage(state, next, b.owner, amount, b.from);
    }
  }
}

/** 6. Einziehende Tentakel erstatten ihre Energie an die Startzelle (egal wem sie jetzt gehört). */
function retractTentacles(state: GameState, dt: number): void {
  for (const t of state.tentacles) {
    if (t.state !== 'retracting' || t.extent <= 0) continue;
    const amount = Math.min(t.extent, RULES.retractSpeed * dt);
    t.extent -= amount;
    const src = state.cells[t.from];
    if (src) src.energy += segmentEnergy(t, amount);
  }
}

/** 7. Sinkt die Stufe einer Zelle, zieht sie ihre neuesten Tentakel ein. */
function enforceCapacity(state: GameState): void {
  for (const cell of state.cells) {
    let active = activeOutgoing(state, cell.id);
    if (active === 0) continue;
    const allowed = capacityOf(state, cell);
    while (active > allowed) {
      let newest: Tentacle | undefined;
      for (const t of state.tentacles) {
        if (t.from === cell.id && t.state !== 'retracting' && (!newest || t.id > newest.id)) newest = t;
      }
      if (!newest) break;
      retract(state, newest.id, 'capacity');
      active--;
    }
  }
}

/** 8. Energie begrenzen; Überschuss wird im nächsten Tick weitergeleitet (oder verfällt). */
function clampEnergy(state: GameState): void {
  for (const cell of state.cells) {
    if (cell.energy > RULES.maxEnergy) {
      cell.overflow += cell.energy - RULES.maxEnergy;
      cell.energy = RULES.maxEnergy;
    } else if (cell.energy < 0) {
      cell.energy = 0;
    }
  }
}

function removeDeadTentacles(state: GameState): void {
  const list = state.tentacles;
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const t = list[i]!;
    if (t.state === 'retracting' && t.extent <= EPS) continue;
    list[w++] = t;
  }
  list.length = w;
}

/** Explosion: kurzes Anschwellen, dann fliegen die Geschosse (Sekunden). */
export const FINALE_CHARGE = 0.55;
export const FINALE_FLIGHT = 1.0;
export const FINALE_DURATION = FINALE_CHARGE + FINALE_FLIGHT;

/**
 * Halten und Überleben: Sieg auch ohne vollständige Eroberung. Die Haltezeit zählt für jede
 * Partei, der alle markierten Zellen gehören; ein Besitzwechsel setzt sie zurück.
 */
function checkGoal(state: GameState, dt: number): void {
  const g = state.goal;
  if (g.type === 'hold') {
    const first = state.cells[g.cells[0]!]?.owner;
    const holder: ActiveFaction | null =
      first && first !== 'neutral' && g.cells.every((id) => state.cells[id]?.owner === first) ? first : null;
    if (holder !== state.holdOwner) {
      state.holdOwner = holder;
      state.holdTime = 0;
    }
    if (holder) state.holdTime += dt;
    if (holder && state.holdTime >= g.seconds) startFinale(state, holder, g.cells);
  } else if (g.type === 'survive' && state.time >= g.seconds) {
    state.status = 'won';
    state.events.push({ type: 'game-over', status: 'won' });
  }
}

/** Gegenseite von `owner`: für den Spieler alle Gegner, für einen Gegner der Spieler. */
function isOpponent(owner: ActiveFaction, other: Faction): boolean {
  if (other === 'neutral' || other === owner) return false;
  return owner === 'player' ? true : other === 'player';
}

function startFinale(state: GameState, owner: ActiveFaction, sources: number[]): void {
  const targets = state.cells.filter((c) => isOpponent(owner, c.owner)).map((c) => c.id);
  state.finale = { owner, sources: [...sources], targets, t: 0 };
  state.events.push({ type: 'detonate', owner, cells: [...sources] });
  // Alle Verbindungen lösen sich, die Bühne gehört der Explosion.
  for (const t of state.tentacles) if (t.state !== 'retracting') retract(state, t.id, 'manual');
  state.bursts.length = 0;
}

function stepFinale(state: GameState, dt: number): void {
  const f = state.finale!;
  f.t += dt;
  retractTentacles(state, dt);
  removeDeadTentacles(state);
  if (f.t < FINALE_DURATION) return;
  for (const id of f.targets) {
    const c = state.cells[id];
    if (!c || !isOpponent(f.owner, c.owner)) continue;
    c.owner = 'neutral';
    c.energy = 0;
    state.events.push({ type: 'erase', cellId: id, owner: f.owner });
  }
  const status = f.owner === 'player' ? 'won' : 'lost';
  state.finale = null;
  state.status = status;
  state.events.push({ type: 'game-over', status });
}

function checkGameOver(state: GameState): void {
  let player = 0;
  let enemy = 0;
  for (const c of state.cells) {
    if (c.owner === 'player') player++;
    else if (isEnemy(c.owner)) enemy++;
  }
  if (player === 0) {
    state.status = 'lost';
    state.events.push({ type: 'game-over', status: 'lost' });
  } else if (enemy === 0) {
    state.status = 'won';
    state.events.push({ type: 'game-over', status: 'won' });
  }
}
