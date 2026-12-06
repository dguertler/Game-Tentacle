import { intersectCurve, tentacleCurve, distance, type Curve } from './geometry';
import { RULES, maxTentaclesFor, regenFor, tentacleEnergy } from './rules';
import type {
  ActiveFaction,
  Cell,
  ConnectError,
  ConnectResult,
  Faction,
  GameState,
  LevelDef,
  RetractReason,
  Tentacle,
} from './types';

/*
 * Reine Spiellogik ohne DOM/Canvas. Alle Funktionen verändern den übergebenen Zustand.
 * step() wird mit festem dt (1/60 s) aufgerufen; Spieler-Eingaben und KI nutzen dieselben Befehle
 * (connect, retract, cutTentacle).
 */

const EPS = 1e-6;

// ---------------------------------------------------------------------------
// Aufbau & Abfragen
// ---------------------------------------------------------------------------

export function createGame(level: LevelDef): GameState {
  const cells: Cell[] = level.cells.map((def, id) => ({
    id,
    x: def.x,
    y: def.y,
    owner: def.owner,
    energy: Math.min(Math.max(def.energy, 0), RULES.maxEnergy),
    overflow: 0,
    relay: 0,
  }));
  return { cells, tentacles: [], bursts: [], events: [], time: 0, status: 'playing', nextId: 1 };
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
    if (t.from === cell.id && t.state !== 'retracting') e += tentacleEnergy(t.extent);
  }
  return e;
}

/** Wie viele weitere Tentakel die Zelle gerade ausfahren darf. */
export function freeSlots(state: GameState, cell: Cell): number {
  return Math.max(0, maxTentaclesFor(effectiveEnergy(state, cell)) - activeOutgoing(state, cell.id));
}

/** Energiekosten, um von `from` bis `to` zu wachsen. */
export function connectionCost(state: GameState, fromId: number, toId: number): number {
  const a = state.cells[fromId];
  const b = state.cells[toId];
  if (!a || !b) return Infinity;
  return tentacleEnergy(distance(a.x, a.y, b.x, b.y));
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
  if (state.status !== 'playing') return 'game-over';
  const from = state.cells[fromId];
  const to = state.cells[toId];
  if (!from || !to) return 'invalid-cell';
  if (fromId === toId) return 'same-cell';
  if (from.owner === 'neutral') return 'not-owner';
  const existing = findTentacle(state, fromId, toId, from.owner);
  // Ein gerade einziehender Tentakel darf wieder ausgefahren werden.
  if (existing && existing.state !== 'retracting') return 'exists';
  if (!existing && freeSlots(state, from) <= 0) return 'no-capacity';
  return null;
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

  const t: Tentacle = {
    id: state.nextId++,
    from: fromId,
    to: toId,
    owner,
    length: distance(from.x, from.y, to.x, to.y),
    extent: 0,
    state: 'growing',
    opponent: -1,
    packets: [],
    pending: 0,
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
export function cutTentacle(state: GameState, tentacleId: number, fraction: number): boolean {
  if (state.status !== 'playing') return false;
  const t = getTentacle(state, tentacleId);
  if (!t || t.state === 'retracting') return false;
  const cutPos = Math.min(Math.max(fraction, 0) * t.length, t.extent);

  let burstAmount = 0;
  if (t.state === 'attached') {
    // Äußerer Teil: Tentakel-Energie plus alle Punkte jenseits der Schnittstelle.
    burstAmount = tentacleEnergy(t.length - cutPos) + countPacketsBeyond(t, cutPos);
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
  if (t.state !== 'attached') dropPacketsBeyond(t, cutPos); // verpuffen mit dem äußeren Teil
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
    if (t.owner !== owner || t.state === 'retracting' || t.length <= 0) continue;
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
  state.time += dt;

  growTentacles(state, dt);
  distributeFlow(state, dt);
  movePackets(state, dt);
  moveBursts(state, dt);
  retractTentacles(state, dt);
  enforceCapacity(state);
  clampEnergy(state);
  removeDeadTentacles(state);
  checkGameOver(state);
}

/**
 * 1. Wachsende Tentakel: Startzelle bezahlt; Ankunft am Ziel oder Treffen in der Mitte.
 * Stehen sich zwei gegnerische Tentakel auf derselben Achse gegenüber, reicht jeder nur bis
 * zur Mitte. Ein längerer gegnerischer Tentakel zieht sich bis dorthin zurück.
 */
function growTentacles(state: GameState, dt: number): void {
  for (const t of state.tentacles) {
    if (t.state === 'clashing') {
      shrinkToMiddle(state, t, dt);
      continue;
    }
    if (t.state !== 'growing') continue;
    const src = state.cells[t.from] as Cell;
    const opp = findOpponent(state, t);
    if (opp) link(t, opp);
    const limit = opp ? t.length / 2 : t.length;
    const advance = Math.min(RULES.growSpeed * dt, Math.max(0, limit - t.extent));
    const cost = tentacleEnergy(advance);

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
}

/** Verknüpft zwei gegnerische Tentakel. Ein bereits angehängter Gegner wird zum Kämpfer. */
function link(t: Tentacle, opp: Tentacle): void {
  if (t.opponent === opp.id && opp.opponent === t.id) return;
  t.opponent = opp.id;
  opp.opponent = t.id;
  if (opp.state === 'attached') opp.state = 'clashing';
}

/** Ein kämpfender Tentakel, der über die Mitte hinausreicht, zieht sich bis dorthin zurück. */
function shrinkToMiddle(state: GameState, t: Tentacle, dt: number): void {
  const middle = t.length / 2;
  if (t.extent <= middle) return;
  const amount = Math.min(t.extent - middle, RULES.retractSpeed * dt);
  t.extent -= amount;
  const src = state.cells[t.from];
  if (src) src.energy += tentacleEnergy(amount);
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
    const rate = cell.owner === 'neutral' ? 0 : regenFor(cell.energy) * dt;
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
  const move = RULES.packetSpeed * dt;
  for (const t of state.tentacles) {
    const packets = t.packets;
    for (let i = 0; i < packets.length; i++) packets[i] = (packets[i] as number) + move;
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
  if (cell.owner === t.owner && cell.energy + 1 > RULES.maxEnergy) {
    const out = pickRelay(state, cell);
    if (out) {
      out.packets.push(0);
      state.events.push({ type: 'relay', cellId: cell.id, tentacleId: out.id });
    }
    cell.energy = RULES.maxEnergy;
    return;
  }
  deliver(state, cell, t.owner, 1);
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

function capture(state: GameState, cell: Cell, owner: ActiveFaction, energy: number): void {
  const previous = cell.owner;
  cell.owner = owner;
  cell.energy = Math.min(energy, RULES.maxEnergy);
  cell.overflow = 0;
  cell.relay = 0;
  for (const t of state.tentacles) {
    if (t.from === cell.id && t.state !== 'retracting') retract(state, t.id, 'captured');
  }
  state.events.push({ type: 'capture', cellId: cell.id, from: previous, to: owner });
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
      if (target) {
        deliver(state, target, b.owner, b.amount);
        state.events.push({ type: 'burst-hit', cellId: b.to, owner: b.owner, amount: b.amount });
      }
    } else {
      bursts[w++] = b;
    }
  }
  bursts.length = w;
}

/** 6. Einziehende Tentakel erstatten ihre Energie an die Startzelle (egal wem sie jetzt gehört). */
function retractTentacles(state: GameState, dt: number): void {
  for (const t of state.tentacles) {
    if (t.state !== 'retracting' || t.extent <= 0) continue;
    const amount = Math.min(t.extent, RULES.retractSpeed * dt);
    t.extent -= amount;
    const src = state.cells[t.from];
    if (src) src.energy += tentacleEnergy(amount);
  }
}

/** 7. Sinkt die Stufe einer Zelle, zieht sie ihre neuesten Tentakel ein. */
function enforceCapacity(state: GameState): void {
  for (const cell of state.cells) {
    let active = activeOutgoing(state, cell.id);
    if (active === 0) continue;
    const allowed = cell.owner === 'neutral' ? 0 : maxTentaclesFor(effectiveEnergy(state, cell));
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

function checkGameOver(state: GameState): void {
  let player = 0;
  let enemy = 0;
  for (const c of state.cells) {
    if (c.owner === 'player') player++;
    else if (c.owner === 'enemy') enemy++;
  }
  if (player === 0) {
    state.status = 'lost';
    state.events.push({ type: 'game-over', status: 'lost' });
  } else if (enemy === 0) {
    state.status = 'won';
    state.events.push({ type: 'game-over', status: 'won' });
  }
}
