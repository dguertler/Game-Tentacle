import { canConnect, canReach, connect, cutTentacle, findCuts, type CutHit } from '../game/engine';
import { distance } from '../game/geometry';
import { cellRadius } from '../game/rules';
import type { ActiveFaction, ConnectError, GameState } from '../game/types';

/*
 * Übersetzt Zeiger-Gesten (in Weltkoordinaten) in Spielbefehle. Kennt kein DOM, damit sie
 * testbar ist; die Anbindung an PointerEvents steckt in pointer.ts.
 *
 * - Start auf eigener Zelle → Verbinden: Ziehen zu einer Zielzelle (magnetisches Einrasten).
 * - Start woanders → Schneiden: Jede gekreuzte eigene Tentakel wird an der Stelle durchtrennt.
 */

export interface ConnectGesture {
  kind: 'connect';
  pointerId: number;
  from: number;
  /** Aktuelle Zeigerposition. */
  x: number;
  y: number;
  /** Eingerastete Zielzelle oder −1. */
  target: number;
  /** Fehler, falls die Verbindung zum Ziel nicht erlaubt ist. */
  error: ConnectError | null;
  /** Reicht die Energie für die volle Länge? (Reichweiten-Vorschau) */
  reachable: boolean;
}

export const TRAIL_LENGTH = 24;
export const TRAIL_LIFETIME = 0.28;

export interface CutGesture {
  kind: 'cut';
  pointerId: number;
  /** Ringpuffer der letzten Punkte: x, y, Zeitstempel. */
  xs: Float32Array;
  ys: Float32Array;
  ts: Float32Array;
  head: number;
  count: number;
  lastX: number;
  lastY: number;
  ended: boolean;
}

export type Gesture = ConnectGesture | CutGesture;

export interface InputFeedback {
  onConnect?(from: number, to: number): void;
  onReject?(from: number, reason: ConnectError): void;
  onCut?(count: number): void;
}

export class InputController {
  readonly gestures = new Map<number, Gesture>();
  /** Abgeschlossene Schnitte, die noch ausblenden. */
  readonly fadingTrails: CutGesture[] = [];
  enabled = true;
  /** Toleranzen in Welteinheiten; werden bei Größenänderung aus Bildschirm-Pixeln berechnet. */
  touchSlop = 40;
  snapRadius = 80;
  private readonly hits: CutHit[] = [];

  constructor(
    private getState: () => GameState,
    private readonly faction: ActiveFaction = 'player',
    private readonly feedback: InputFeedback = {},
  ) {}

  setStateSource(getState: () => GameState): void {
    this.getState = getState;
    this.cancelAll();
  }

  /** Bildschirm-Toleranzen (CSS-Pixel) in Welteinheiten umrechnen. */
  setScale(cssPixelsPerWorldUnit: number): void {
    const s = Math.max(cssPixelsPerWorldUnit, 0.01);
    this.touchSlop = 18 / s;
    this.snapRadius = 34 / s;
  }

  down(pointerId: number, x: number, y: number, time: number): void {
    if (!this.enabled) return;
    const state = this.getState();
    if (state.status !== 'playing') return;
    const from = this.hitOwnCell(state, x, y);
    if (from >= 0) {
      const g: ConnectGesture = {
        kind: 'connect',
        pointerId,
        from,
        x,
        y,
        target: -1,
        error: null,
        reachable: true,
      };
      this.gestures.set(pointerId, g);
      return;
    }
    const g: CutGesture = {
      kind: 'cut',
      pointerId,
      xs: new Float32Array(TRAIL_LENGTH),
      ys: new Float32Array(TRAIL_LENGTH),
      ts: new Float32Array(TRAIL_LENGTH),
      head: 0,
      count: 0,
      lastX: x,
      lastY: y,
      ended: false,
    };
    pushTrail(g, x, y, time);
    this.gestures.set(pointerId, g);
  }

  move(pointerId: number, x: number, y: number, time: number): void {
    const g = this.gestures.get(pointerId);
    if (!g) return;
    const state = this.getState();
    if (g.kind === 'connect') {
      g.x = x;
      g.y = y;
      g.target = this.snapTarget(state, g.from, x, y);
      if (g.target >= 0) {
        g.error = canConnect(state, g.from, g.target);
        g.reachable = canReach(state, g.from, g.target);
      } else {
        g.error = null;
        g.reachable = true;
      }
      return;
    }
    if (state.status === 'playing' && this.enabled) {
      const hits = findCuts(state, g.lastX, g.lastY, x, y, this.faction, this.hits);
      let cuts = 0;
      for (const h of hits) if (cutTentacle(state, h.tentacleId, h.fraction)) cuts++;
      if (cuts > 0) this.feedback.onCut?.(cuts);
    }
    g.lastX = x;
    g.lastY = y;
    pushTrail(g, x, y, time);
  }

  up(pointerId: number, x: number, y: number, time: number): void {
    const g = this.gestures.get(pointerId);
    if (!g) return;
    this.move(pointerId, x, y, time);
    this.gestures.delete(pointerId);
    if (g.kind === 'cut') {
      g.ended = true;
      this.fadingTrails.push(g);
      return;
    }
    if (g.target < 0 || !this.enabled) return;
    const state = this.getState();
    const result = connect(state, g.from, g.target);
    if (result.ok) this.feedback.onConnect?.(g.from, g.target);
    else this.feedback.onReject?.(g.from, result.reason);
  }

  cancel(pointerId: number): void {
    const g = this.gestures.get(pointerId);
    this.gestures.delete(pointerId);
    if (g?.kind === 'cut') {
      g.ended = true;
      this.fadingTrails.push(g);
    }
  }

  cancelAll(): void {
    for (const id of [...this.gestures.keys()]) this.cancel(id);
  }

  /** Ausgeblendete Schnittspuren entfernen. */
  prune(time: number): void {
    let w = 0;
    for (const t of this.fadingTrails) {
      if (t.count > 0 && time - newestTime(t) < TRAIL_LIFETIME) this.fadingTrails[w++] = t;
    }
    this.fadingTrails.length = w;
  }

  /** Eigene Zelle unter dem Finger (mit Toleranz), sonst −1. */
  hitOwnCell(state: GameState, x: number, y: number): number {
    let best = -1;
    let bestD = Infinity;
    for (const c of state.cells) {
      if (c.owner !== this.faction) continue;
      const d = distance(x, y, c.x, c.y) - cellRadius(c.energy);
      if (d <= this.touchSlop && d < bestD) {
        best = c.id;
        bestD = d;
      }
    }
    return best;
  }

  /** Nächste Zielzelle im Einrast-Radius (nicht die Startzelle), sonst −1. */
  snapTarget(state: GameState, from: number, x: number, y: number): number {
    let best = -1;
    let bestD = Infinity;
    for (const c of state.cells) {
      if (c.id === from) continue;
      const d = distance(x, y, c.x, c.y) - cellRadius(c.energy);
      if (d <= this.snapRadius && d < bestD) {
        best = c.id;
        bestD = d;
      }
    }
    return best;
  }
}

function pushTrail(g: CutGesture, x: number, y: number, time: number): void {
  g.xs[g.head] = x;
  g.ys[g.head] = y;
  g.ts[g.head] = time;
  g.head = (g.head + 1) % TRAIL_LENGTH;
  g.count = Math.min(g.count + 1, TRAIL_LENGTH);
}

function newestTime(g: CutGesture): number {
  return g.ts[(g.head - 1 + TRAIL_LENGTH) % TRAIL_LENGTH] ?? 0;
}

/** Iteriert die Spurpunkte von alt nach neu. */
export function forEachTrailPoint(g: CutGesture, fn: (x: number, y: number, t: number, i: number) => void): void {
  const start = (g.head - g.count + TRAIL_LENGTH) % TRAIL_LENGTH;
  for (let i = 0; i < g.count; i++) {
    const k = (start + i) % TRAIL_LENGTH;
    fn(g.xs[k]!, g.ys[k]!, g.ts[k]!, i);
  }
}
