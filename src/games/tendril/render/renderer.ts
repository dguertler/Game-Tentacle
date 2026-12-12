import { DISPLAY_STACK } from '../ui/fonts';
import { curvePoint, tentacleCurve, type Curve, type Vec } from '../geometry';
import { RULES, displayRadius } from '../rules';
import type { Cell, Faction, GameEvent, GameState, Tentacle } from '../types';
import { FINALE_CHARGE, FINALE_FLIGHT, capacityOf, getTentacle, isHidden } from '../engine';
import { forEachTrailPoint, TRAIL_LIFETIME, type CutGesture, type InputController } from '../input/controller';
import { COLORS } from './background';
import { ART_R, BOSS_REACH, KIND_REACH, cellSprite, glossSprite, type CellStyle } from './cell-art';
import { ParticleSystem } from '../../../core-framework/render/particles';

/** Liest die Farben jedes Mal frisch, damit ein Skin-Wechsel sofort wirkt. */
const FACTION_COLOR: Record<Faction, string> = {
  get player() {
    return COLORS.player;
  },
  get enemy() {
    return COLORS.enemy;
  },
  get enemy2() {
    return COLORS.enemy2;
  },
  get enemy3() {
    return COLORS.enemy3;
  },
  get neutral() {
    return COLORS.neutral;
  },
};

/**
 * Zuckt eine Zelle, wenn ein Punkt ankommt? Eine volle eigene Zelle (100) bleibt ruhig –
 * der Punkt fließt nur weiter und ändert nichts an ihr.
 */
export function bumpsOnPacket(cell: Pick<Cell, 'owner' | 'energy'>, packetOwner: Faction): boolean {
  return !(cell.owner === packetOwner && cell.energy >= RULES.maxEnergy);
}

const TENTACLE_WIDTH = 11;
const TWO_PI = Math.PI * 2;

/**
 * Zeichnet den Spielzustand in Weltkoordinaten. Hält nur Darstellungs-Zustand
 * (Partikel, geglättete Radien); die Spiellogik bleibt unberührt.
 */
interface Bolt {
  active: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
  life: number;
  seed: number;
}

const BOLT_LIFE = 0.35;

export class Renderer {
  readonly particles = new ParticleSystem();
  /** Muster der Spieler-Verbindungen (Kosmetik aus dem Shop). */
  playerTrail: 'plain' | 'glow' | 'flow' = 'plain';
  private readonly curve: Curve = { x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0 };
  private readonly p: Vec = { x: 0, y: 0 };
  private readonly q: Vec = { x: 0, y: 0 };
  private readonly p2: Vec = { x: 0, y: 0 };
  /** Geglättete Radien, damit Zellen weich wachsen und schrumpfen. */
  private readonly radii: number[] = [];
  /** Kurzes Aufleuchten nach Übernahme / Treffer. */
  private readonly flash: number[] = [];
  /** Kurzes Zucken einer Zelle, wenn ein Energiepunkt ankommt. */
  private readonly bump: number[] = [];
  /** Geglättete Ausdehnung (die Clash-Front springt in der Logik punktweise). */
  private readonly shownExtent = new Map<number, number>();
  /** Aufleuchten des Schilds, wenn ein Angriff abprallt. */
  private readonly shieldHit: number[] = [];
  /** Blitze (Kettenblitz) und Splitter als kurze Zickzack-Linien, fester Pool. */
  private readonly bolts: Bolt[] = Array.from({ length: 8 }, () => ({
    active: false,
    x0: 0,
    y0: 0,
    x1: 0,
    y1: 0,
    color: '#000',
    life: 0,
    seed: 0,
  }));
  private nextBolt = 0;

  reset(): void {
    this.radii.length = 0;
    this.flash.length = 0;
    this.bump.length = 0;
    this.shownExtent.clear();
    this.shieldHit.length = 0;
    for (const b of this.bolts) b.active = false;
    this.particles.clear();
  }

  private addBolt(a: Cell, b: Cell, color: string): void {
    const bolt = this.bolts[this.nextBolt]!;
    this.nextBolt = (this.nextBolt + 1) % this.bolts.length;
    bolt.active = true;
    bolt.x0 = a.x;
    bolt.y0 = a.y;
    bolt.x1 = b.x;
    bolt.y1 = b.y;
    bolt.color = color;
    bolt.life = BOLT_LIFE;
    bolt.seed = Math.random() * 1000;
  }

  /** Spiel-Ereignisse in Effekte übersetzen (vor clearEvents aufrufen). */
  consumeEvents(state: GameState, events: readonly GameEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        case 'capture': {
          const c = state.cells[e.cellId];
          if (!c) break;
          const r = this.radiusOf(c);
          this.particles.burst(c.x, c.y, FACTION_COLOR[e.to], 26, 420, 7, r);
          this.particles.ring(c.x, c.y, FACTION_COLOR[e.to], r, r * 2.6, 0.6);
          this.flash[c.id] = 1;
          break;
        }
        case 'burst-hit': {
          const c = state.cells[e.cellId];
          if (!c) break;
          this.particles.burst(c.x, c.y, FACTION_COLOR[e.owner], 16, 320, 6, this.radiusOf(c));
          this.particles.ring(c.x, c.y, FACTION_COLOR[e.owner], this.radiusOf(c), this.radiusOf(c) * 1.8, 0.35);
          this.flash[c.id] = 0.7;
          break;
        }
        case 'cut': {
          const t = getTentacle(state, e.tentacleId);
          if (!t) break;
          this.setCurve(state, t);
          curvePoint(this.curve, e.fraction, this.p);
          this.particles.burst(this.p.x, this.p.y, FACTION_COLOR[t.owner], 12, 300, 5);
          this.particles.burst(this.p.x, this.p.y, COLORS.ink, 4, 200, 3);
          break;
        }
        case 'packet-hit': {
          const c = state.cells[e.cellId];
          if (c && bumpsOnPacket(c, e.owner)) this.bump[e.cellId] = 1;
          break;
        }
        case 'attach': {
          const t = getTentacle(state, e.tentacleId);
          const c = t && state.cells[t.to];
          if (!t || !c) break;
          this.particles.burst(c.x, c.y, FACTION_COLOR[t.owner], 8, 160, 4, this.radiusOf(c));
          break;
        }
        case 'lysis': {
          const c = state.cells[e.cellId];
          if (!c) break;
          this.particles.burst(c.x, c.y, '#f59e0b', 26, 520, 6);
          this.particles.burst(c.x, c.y, '#ffffff', 10, 300, 4);
          for (const id of e.hit) {
            const o = state.cells[id];
            if (o) this.flash[id] = 0.9;
          }
          break;
        }
        case 'dissolve': {
          const t = getTentacle(state, e.tentacleId);
          if (!t) break;
          this.setCurve(state, t);
          curvePoint(this.curve, e.position / t.length, this.p);
          this.particles.burst(this.p.x, this.p.y, '#a3c21a', 5, 120, 4);
          break;
        }
        case 'annihilate': {
          const t = getTentacle(state, e.tentacleId);
          if (!t) break;
          this.setCurve(state, t);
          curvePoint(this.curve, e.position / t.length, this.p);
          this.particles.burst(this.p.x, this.p.y, '#ffffff', 5, 170, 4);
          this.particles.burst(this.p.x, this.p.y, FACTION_COLOR[t.owner], 3, 140, 3);
          const opp = getTentacle(state, t.opponent);
          if (opp) this.particles.burst(this.p.x, this.p.y, FACTION_COLOR[opp.owner], 3, 140, 3);
          break;
        }
        case 'lightning':
        case 'splinter': {
          const a = state.cells[e.from];
          const b = state.cells[e.to];
          if (!a || !b) break;
          this.addBolt(a, b, FACTION_COLOR[e.owner]);
          this.particles.burst(b.x, b.y, FACTION_COLOR[e.owner], 10, 260, 4, this.radiusOf(b));
          this.flash[b.id] = 0.8;
          break;
        }
        case 'shielded':
          this.shieldHit[e.cellId] = 1;
          break;
        case 'detonate':
          for (const id of e.cells) {
            const c = state.cells[id];
            if (!c) continue;
            const r = this.radiusOf(c);
            this.particles.burst(c.x, c.y, FACTION_COLOR[e.owner], 40, 620, 8, r);
            this.particles.burst(c.x, c.y, '#ffffff', 18, 420, 5, r * 0.5);
            this.particles.ring(c.x, c.y, FACTION_COLOR[e.owner], r, r * 4, 0.7);
            this.particles.ring(c.x, c.y, '#ffffff', r * 0.8, r * 2.6, 0.45);
            this.flash[id] = 1;
          }
          break;
        case 'erase': {
          const c = state.cells[e.cellId];
          if (!c) break;
          const r = this.radiusOf(c);
          this.particles.burst(c.x, c.y, FACTION_COLOR[e.owner], 30, 520, 7, r);
          this.particles.burst(c.x, c.y, COLORS.ink, 8, 260, 4, r * 0.5);
          this.particles.ring(c.x, c.y, FACTION_COLOR[e.owner], r, r * 3, 0.55);
          this.flash[e.cellId] = 1;
          break;
        }
        default:
          break;
      }
    }
  }

  update(state: GameState, dt: number): void {
    this.particles.update(dt);
    const k = 1 - Math.exp(-10 * dt);
    for (const c of state.cells) {
      const target = displayRadius(c);
      const r = this.radii[c.id];
      this.radii[c.id] = r === undefined ? target : r + (target - r) * k;
      const f = this.flash[c.id];
      if (f) this.flash[c.id] = Math.max(0, f - dt * 2.5);
      const b = this.bump[c.id];
      if (b) this.bump[c.id] = Math.max(0, b - dt * 7);
      const sh = this.shieldHit[c.id];
      if (sh) this.shieldHit[c.id] = Math.max(0, sh - dt * 4);
    }
    for (const bolt of this.bolts) {
      if (!bolt.active) continue;
      bolt.life -= dt;
      if (bolt.life <= 0) bolt.active = false;
    }
    const ke = 1 - Math.exp(-12 * dt);
    for (const t of state.tentacles) {
      const target = Math.min(Math.max(t.extent, 0), t.length);
      const shown = this.shownExtent.get(t.id);
      // Nur die springende Kampffront in der Mitte glätten; wird ein Tentakel von der
      // Gegenverbindung zurückgeschoben, folgt er ihr ohne Verzögerung.
      const pushed = t.state === 'clashing' && target > t.length / 2 + 1;
      this.shownExtent.set(t.id, shown === undefined || t.state !== 'clashing' || pushed ? target : shown + (target - shown) * ke);
    }
    if (this.shownExtent.size > state.tentacles.length * 2 + 16) {
      for (const id of [...this.shownExtent.keys()]) {
        if (!state.tentacles.some((t) => t.id === id)) this.shownExtent.delete(id);
      }
    }
  }

  private extentOf(t: Tentacle): number {
    return this.shownExtent.get(t.id) ?? Math.min(Math.max(t.extent, 0), t.length);
  }

  /**
   * @param time Simulationszeit (Animationen stehen in der Pause still)
   * @param realTime Echtzeit in Sekunden (gleiche Uhr wie die Eingabe, für Schnittspuren)
   */
  draw(ctx: CanvasRenderingContext2D, state: GameState, input: InputController, time: number, realTime: number): void {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Einziehende zuerst (blass), dann aktive Tentakel, darüber Bursts und Zellen.
    this.drawAcid(ctx, state, time);
    this.drawWalls(ctx, state);
    this.drawMembranes(ctx, state, time);
    for (const t of state.tentacles) if (t.state === 'retracting') this.drawTentacle(ctx, state, t, time);
    for (const t of state.tentacles) if (t.state !== 'retracting') this.drawTentacle(ctx, state, t, time);
    this.drawClashFronts(ctx, state, time);
    this.drawBursts(ctx, state);
    this.drawFog(ctx, state, time);
    this.drawPreview(ctx, state, input, time);
    for (const c of state.cells) {
      if (isHidden(state, c)) this.drawHiddenCell(ctx, c, time);
      else this.drawCell(ctx, state, c, time, input);
    }
    this.drawFinale(ctx, state);
    this.drawBolts(ctx);
    this.particles.draw(ctx);
    this.drawTrails(ctx, input, realTime);
  }

  // -------------------------------------------------------------------------

  /**
   * Haltezeit erreicht: Die Zielzellen schwellen leuchtend an, dann fliegt je Zelle der
   * Gegenseite ein Energiegeschoss im Bogen auf sie zu.
   */
  private drawFinale(ctx: CanvasRenderingContext2D, state: GameState): void {
    const f = state.finale;
    if (!f) return;
    const color = FACTION_COLOR[f.owner];
    const charge = Math.min(1, f.t / FINALE_CHARGE);
    for (const id of f.sources) {
      const c = state.cells[id];
      if (!c) continue;
      const r = this.radiusOf(c);
      const R = r * (1.2 + charge * 0.9);
      const g = ctx.createRadialGradient(c.x, c.y, r * 0.4, c.x, c.y, R);
      g.addColorStop(0, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.5, color);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = f.t < FINALE_CHARGE ? 0.35 + charge * 0.5 : Math.max(0, 0.85 - (f.t - FINALE_CHARGE) * 2);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.x, c.y, R, 0, TWO_PI);
      ctx.fill();
      // Strahlenkranz beim Aufladen (Bild 5)
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TWO_PI + f.t * 1.5;
        const len = R * (0.25 + 0.2 * Math.sin(i * 2.7 + f.t * 20));
        ctx.moveTo(c.x + Math.cos(a) * r * 1.05, c.y + Math.sin(a) * r * 1.05);
        ctx.lineTo(c.x + Math.cos(a) * (r * 1.05 + len), c.y + Math.sin(a) * (r * 1.05 + len));
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (f.t < FINALE_CHARGE || f.sources.length === 0) return;
    const k = Math.min(1, (f.t - FINALE_CHARGE) / FINALE_FLIGHT);
    for (let i = 0; i < f.targets.length; i++) {
      const src = state.cells[f.sources[i % f.sources.length]!];
      const dst = state.cells[f.targets[i]!];
      if (!src || !dst) continue;
      const dx = dst.x - src.x;
      const dy = dst.y - src.y;
      const len = Math.hypot(dx, dy) || 1;
      const side = i % 2 === 0 ? 1 : -1;
      const cx = (src.x + dst.x) / 2 - (dy / len) * len * 0.28 * side;
      const cy = (src.y + dst.y) / 2 + (dx / len) * len * 0.28 * side;
      // Leuchtspur auf dem Bogen hinter dem Geschoss
      const e = k * k * (3 - 2 * k);
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.6 * (1 - k * 0.5);
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let s = 0; s <= 20; s++) {
        const p = Math.max(0, e - 0.35) + (Math.min(e, 1) - Math.max(0, e - 0.35)) * (s / 20);
        const u = 1 - p;
        const x = u * u * src.x + 2 * u * p * cx + p * p * dst.x;
        const y = u * u * src.y + 2 * u * p * cy + p * p * dst.y;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      for (let j = 4; j >= 0; j--) {
        const p = Math.max(0, k * k * (3 - 2 * k) - j * 0.045);
        const u = 1 - p;
        const x = u * u * src.x + 2 * u * p * cx + p * p * dst.x;
        const y = u * u * src.y + 2 * u * p * cy + p * p * dst.y;
        const rr = 20 * (1 - j * 0.16);
        ctx.globalAlpha = j === 0 ? 1 : 0.5 - j * 0.08;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, TWO_PI);
        ctx.fill();
        if (j === 0) {
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.arc(x, y, rr * 0.55, 0, TWO_PI);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
  }


  /** Kettenblitz (Bild 5): hell leuchtende, verzweigte Entladung zwischen zwei Zellen. */
  private drawBolts(ctx: CanvasRenderingContext2D): void {
    for (const b of this.bolts) {
      if (!b.active) continue;
      const k = b.life / BOLT_LIFE;
      const dx = b.x1 - b.x0;
      const dy = b.y1 - b.y0;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const segments = 9;
      const pts: Vec[] = [{ x: b.x0, y: b.y0 }];
      for (let i = 1; i < segments; i++) {
        const f = i / segments;
        const jitter = Math.sin(b.seed + i * 12.9898) * 24 * Math.sin(f * Math.PI);
        pts.push({ x: b.x0 + dx * f + nx * jitter, y: b.y0 + dy * f + ny * jitter });
      }
      pts.push({ x: b.x1, y: b.y1 });
      // Ein Seitenast zweigt im mittleren Drittel ab.
      const forkAt = pts[3 + (Math.floor(b.seed) % 3)]!;
      const side = Math.sin(b.seed * 3.1) > 0 ? 1 : -1;
      const forkLen = len * 0.28;
      const fx = forkAt.x + (dx / len) * forkLen * 0.5 + nx * forkLen * side;
      const fy = forkAt.y + (dy / len) * forkLen * 0.5 + ny * forkLen * side;
      const path = (): void => {
        ctx.beginPath();
        ctx.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
        ctx.moveTo(forkAt.x, forkAt.y);
        ctx.lineTo((forkAt.x + fx) / 2 + nx * 8 * side, (forkAt.y + fy) / 2 + ny * 8 * side);
        ctx.lineTo(fx, fy);
      };
      path();
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = k * 0.25;
      ctx.lineWidth = 20;
      ctx.stroke();
      ctx.globalAlpha = k * 0.8;
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = k;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Leuchtpunkte an den Enden
      for (const pt of [pts[0]!, pts[pts.length - 1]!]) {
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, 22);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 22, 0, TWO_PI);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  private radiusOf(c: Cell): number {
    return this.radii[c.id] ?? displayRadius(c);
  }

  private setCurve(state: GameState, t: Tentacle): Curve {
    const a = state.cells[t.from]!;
    const b = state.cells[t.to]!;
    return tentacleCurve(t.from, a.x, a.y, t.to, b.x, b.y, RULES.tentacleBend, this.curve);
  }

  private drawTentacle(ctx: CanvasRenderingContext2D, state: GameState, t: Tentacle, time: number): void {
    // Nebel: Fremde Tentakel aus verborgenen Zellen bleiben unsichtbar.
    if (t.owner !== 'player' && state.fog.length > 0) {
      const src = state.cells[t.from];
      if (src && isHidden(state, src)) return;
    }
    const extent = this.extentOf(t);
    if (extent <= 0 || t.length <= 0) return;
    const c = this.setCurve(state, t);
    const tEnd = Math.min(extent / t.length, 1);
    const color = FACTION_COLOR[t.owner];
    const retracting = t.state === 'retracting';
    const tip = curvePoint(c, tEnd, this.p);

    const trail = t.owner === 'player' && !retracting ? this.playerTrail : 'plain';
    ctx.beginPath();
    ctx.moveTo(c.x0, c.y0);
    ctx.lineTo(tip.x, tip.y);
    ctx.strokeStyle = color;
    if (trail === 'glow') {
      // Leuchtranken: breiter, weicher Schein (ohne teures shadowBlur).
      ctx.globalAlpha = 0.08 + 0.04 * Math.sin(time * 3 + t.id);
      ctx.lineWidth = TENTACLE_WIDTH * 4.6;
      ctx.stroke();
      ctx.globalAlpha = 0.16 + 0.05 * Math.sin(time * 3 + t.id);
      ctx.lineWidth = TENTACLE_WIDTH * 2.8;
      ctx.stroke();
    }
    // Zellstrang: zarter Saum, gefärbter Strang, heller Kern (wie Plasma unter dem Mikroskop).
    ctx.globalAlpha = retracting ? 0.08 : 0.16;
    ctx.lineWidth = TENTACLE_WIDTH * 1.9;
    ctx.stroke();
    ctx.globalAlpha = retracting ? 0.4 : 0.92;
    ctx.lineWidth = TENTACLE_WIDTH * 0.72;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = retracting ? 0.2 : 0.5;
    ctx.lineWidth = TENTACLE_WIDTH * 0.24;
    ctx.stroke();
    ctx.strokeStyle = color;
    if (trail === 'flow') {
      // Strömung (Bild 5): feine Lichtwellen schlängeln sich am Strang entlang zum Ziel.
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      const steps = Math.max(8, Math.ceil(extent / 10));
      for (const [amp, freq, alpha] of [
        [TENTACLE_WIDTH * 0.9, 0.05, 0.6],
        [TENTACLE_WIDTH * 1.4, 0.035, 0.35],
      ] as const) {
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const u = (i / steps) * tEnd;
          const pt = curvePoint(c, u, this.q);
          const nxt = curvePoint(c, Math.min(1, u + 0.01), this.p2);
          const dl = Math.hypot(nxt.x - pt.x, nxt.y - pt.y) || 1;
          const o = Math.sin(u * t.length * freq - time * 6) * amp;
          const x = pt.x - ((nxt.y - pt.y) / dl) * o;
          const y = pt.y + ((nxt.x - pt.x) / dl) * o;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    // Gespeicherte Energie: Der Aufbau kostet die Startzelle 1 Energie pro Abschnitt
    // (1 / costPerUnit Welteinheiten). Jeder Abschnitt trägt eine Perle; so ist sichtbar,
    // wie viel Energie in der Verbindung steckt und beim Kappen ins Ziel schießt.
    const spacing = 1 / (RULES.costPerUnit * t.costFactor);
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = retracting ? 0.4 : 0.85;
    ctx.beginPath();
    for (let pos = spacing / 2; pos < extent; pos += spacing) {
      const pt = curvePoint(c, pos / t.length, this.q);
      ctx.moveTo(pt.x + 3.6, pt.y);
      ctx.arc(pt.x, pt.y, 3.6, 0, TWO_PI);
    }
    ctx.fill();
    ctx.globalAlpha = 1;

    // Spitze eines wachsenden Tentakels
    // Spitze eines wachsenden Tentakels: abgerundetes Ende mit hellem Bläschen (Bild 5)
    if (t.state === 'growing') {
      const glow = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, TENTACLE_WIDTH * 2.2);
      glow.addColorStop(0, 'rgba(255,255,255,0.7)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, TENTACLE_WIDTH * 2.2, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, TENTACLE_WIDTH * 0.95, 0, TWO_PI);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, TENTACLE_WIDTH * 0.5, 0, TWO_PI);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Energiepunkte: jeder Punkt = 1 Energie. Der Tentakel wölbt sich pulsierend um jeden Punkt.
    if (t.packets.length > 0) {
      for (let i = 0; i < t.packets.length; i++) {
        // Im Kampf laufen Punkte über die Mitte hinaus auf der gegnerischen Hälfte weiter.
        const pos = Math.min(t.packets[i] as number, t.length);
        const pt = curvePoint(c, pos / t.length, this.q);
        const pulse = 0.5 + 0.5 * Math.sin(time * 11 - pos * 0.045);
        // Weicher Schein um jedes Bläschen
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.18;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, TENTACLE_WIDTH * 1.7, 0, TWO_PI);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, TENTACLE_WIDTH * (0.85 + 0.35 * pulse), 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha = 0.75 + 0.25 * pulse;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.2 + 2.2 * pulse, 0, TWO_PI);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawClashFronts(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    for (const t of state.tentacles) {
      if (t.state !== 'clashing' || t.opponent < 0 || t.id > t.opponent) continue;
      const opp = getTentacle(state, t.opponent);
      // Treffpunkt erst markieren, wenn beide Seiten die Mitte erreicht haben.
      if (!opp || opp.state !== 'clashing') continue;
      const middle = t.length / 2;
      if (this.extentOf(t) < middle - 2 || this.extentOf(opp) < middle - 2) continue;
      const c = this.setCurve(state, t);
      const pt = curvePoint(c, 0.5, this.p);
      const wobble = 0.8 + Math.sin(time * 14 + t.id) * 0.12;
      // Heller Kontaktpunkt mit weichem Schein
      const R = 26 * wobble;
      const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, R);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, R, 0, TWO_PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(140,200,255,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 9 * wobble, 0, TWO_PI);
      ctx.stroke();
      // Funken (Bild 5): kurze Strahlen, die um den Kontaktpunkt flackern.
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047 + time * 2.3 + t.id;
        const r0 = 10 + 3 * Math.sin(time * 17 + i);
        const r1 = r0 + 7 + 6 * (0.5 + 0.5 * Math.sin(time * 23 + i * 2.1));
        ctx.moveTo(pt.x + Math.cos(a) * r0, pt.y + Math.sin(a) * r0);
        ctx.lineTo(pt.x + Math.cos(a) * r1, pt.y + Math.sin(a) * r1);
      }
      ctx.stroke();
    }
  }

  private drawBursts(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const b of state.bursts) {
      const a = state.cells[b.from];
      const z = state.cells[b.to];
      if (!a || !z) continue;
      const c = tentacleCurve(b.from, a.x, a.y, b.to, z.x, z.y, RULES.tentacleBend, this.curve);
      const k = Math.min(b.position / b.length, 1);
      const r = 16 + Math.min(b.amount, 40) * 0.45;
      const color = FACTION_COLOR[b.owner];
      // kurzer Schweif
      for (let i = 3; i >= 0; i--) {
        const pt = curvePoint(c, Math.max(0, k - i * 0.035), this.p);
        ctx.globalAlpha = 0.18 + (3 - i) * 0.2;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r * (1 - i * 0.18), 0, TWO_PI);
        ctx.fill();
      }
      // Feine Tröpfchen hinter dem Stoß (Bild 5)
      ctx.fillStyle = color;
      for (let i = 0; i < 8; i++) {
        const pt = curvePoint(c, Math.max(0, k - 0.03 - i * 0.022), this.p);
        const off = Math.sin(b.from * 7 + i * 2.7) * r * 0.6;
        ctx.globalAlpha = 0.5 - i * 0.05;
        ctx.beginPath();
        ctx.arc(pt.x + off, pt.y - off * 0.5, 2.5 + (i % 3), 0, TWO_PI);
        ctx.fill();
      }
      const head = curvePoint(c, k, this.p);
      const glow = ctx.createRadialGradient(head.x, head.y, r * 0.6, head.x, head.y, r * 1.7);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(head.x, head.y, r * 1.7, 0, TWO_PI);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(head.x, head.y, r, 0, TWO_PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Bläschen-Glanz
      const shine = ctx.createRadialGradient(head.x - r * 0.35, head.y - r * 0.4, 0, head.x - r * 0.35, head.y - r * 0.4, r * 0.9);
      shine.addColorStop(0, 'rgba(255,255,255,0.55)');
      shine.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine;
      ctx.fill();
      // Wie viel Energie der Stoß ins Ziel trägt
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(Math.max(16, r * 1.05))}px ${DISPLAY_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(b.amount)), head.x, head.y + 1);
    }
  }


  /** Halten-Ziel (Bild 4): gestrichelter Ring; Halte-Fortschritt als leuchtender Bogen des Halters. */
  private drawGoalMarker(ctx: CanvasRenderingContext2D, state: GameState, c: Cell, r: number, time: number): void {
    if (state.goal.type !== 'hold') return;
    const R = r + 18;
    ctx.save();
    ctx.strokeStyle = 'rgba(140, 128, 114, 0.75)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.setLineDash([12, 12]);
    ctx.lineDashOffset = -time * 18;
    ctx.beginPath();
    ctx.arc(c.x, c.y, R, 0, TWO_PI);
    ctx.stroke();
    const k = Math.min(1, state.holdTime / state.goal.seconds);
    if (k > 0 && state.holdOwner) {
      // Der Bogen zeigt, wer gerade hält: in der Farbe des Halters, beim Gegner als Warnung.
      const color = FACTION_COLOR[state.holdOwner];
      ctx.setLineDash([]);
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(c.x, c.y, R, -Math.PI / 2, -Math.PI / 2 + k * TWO_PI);
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Nebelfelder (Bild 4): weiche, wolkige Schwaden in warmem Grau, treiben langsam. */
  private drawFog(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    if (state.fog.length === 0) return;
    ctx.save();
    for (let i = 0; i < state.fog.length; i++) {
      const z = state.fog[i]!;
      for (let k = 0; k < 9; k++) {
        const a = k * 0.7 + i;
        const drift = time * 0.12 + k * 0.9;
        const spread = k === 0 ? 0 : z.r * (0.3 + (k % 3) * 0.12);
        const x = z.x + Math.cos(a + Math.sin(drift) * 0.25) * spread;
        const y = z.y + Math.sin(a + Math.cos(drift) * 0.25) * spread * 0.8;
        const rr = z.r * (k === 0 ? 0.85 : 0.45 + (k % 2) * 0.12);
        const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
        g.addColorStop(0, 'rgba(184, 174, 162, 0.36)');
        g.addColorStop(0.6, 'rgba(184, 174, 162, 0.22)');
        g.addColorStop(1, 'rgba(184, 174, 162, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, TWO_PI);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Verborgene Zelle im Nebel: nur ein gestrichelter Umriss mit Fragezeichen. */
  private drawHiddenCell(ctx: CanvasRenderingContext2D, c: Cell, time: number): void {
    const r = 34;
    ctx.save();
    ctx.strokeStyle = 'rgba(111, 101, 90, 0.7)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 7]);
    ctx.lineDashOffset = -time * 6;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, TWO_PI);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(111, 101, 90, 0.85)';
    ctx.font = `700 30px ${DISPLAY_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', c.x, c.y + 1);
    ctx.restore();
  }


  /** Säurezonen (Bild 4): gelbgrüner, leicht welliger Fleck, gestrichelter Saum, Bläschen. */
  private drawAcid(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    if (state.acid.length === 0) return;
    ctx.save();
    for (let i = 0; i < state.acid.length; i++) {
      const z = state.acid[i]!;
      const blob = (scale: number): void => {
        ctx.beginPath();
        for (let k = 0; k <= 48; k++) {
          const a = (k / 48) * TWO_PI;
          const w = 1 + 0.05 * Math.sin(3 * a + i * 1.7 + time * 0.6) + 0.03 * Math.sin(5 * a + i);
          const x = z.x + Math.cos(a) * z.r * w * scale;
          const y = z.y + Math.sin(a) * z.r * w * scale;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      };
      const g = ctx.createRadialGradient(z.x - z.r * 0.2, z.y - z.r * 0.2, z.r * 0.1, z.x, z.y, z.r * 1.05);
      g.addColorStop(0, 'rgba(232, 240, 90, 0.42)');
      g.addColorStop(0.65, 'rgba(196, 220, 40, 0.38)');
      g.addColorStop(1, 'rgba(160, 196, 20, 0.22)');
      blob(1);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(214, 232, 80, 0.55)';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(132, 160, 20, 0.6)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -time * 8;
      ctx.stroke();
      ctx.setLineDash([]);
      // Bläschen mit Glanz: steigen auf und verblassen; einige perlen über den Rand hinaus.
      for (let k = 0; k < 10; k++) {
        const phase = (time * 0.3 + k / 10 + i * 0.13) % 1;
        const ang = k * 2.39 + i;
        const rad = z.r * (k < 7 ? 0.2 + ((k * 37) % 55) / 100 : 1.02 + (k % 3) * 0.06);
        const bx = z.x + Math.cos(ang) * rad;
        const by = z.y + Math.sin(ang) * rad * (k < 7 ? 0.65 : 1) - (k < 7 ? phase * z.r * 0.3 : 0);
        const br = k < 7 ? 3.5 + (k % 3) * 2.5 : 2.5 + (k % 2) * 1.5;
        ctx.globalAlpha = k < 7 ? 1 - phase : 0.5 + 0.4 * Math.sin(time * 2 + k);
        ctx.fillStyle = 'rgba(214, 232, 80, 0.55)';
        ctx.strokeStyle = 'rgba(132, 160, 20, 0.7)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, TWO_PI);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(bx - br * 0.35, by - br * 0.35, br * 0.3, 0, TWO_PI);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }


  /** Membranen (Bild 4): violettes Lipid-Band mit Zellstruktur und hellen, wandernden Winkeln. */
  private drawMembranes(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    if (state.membranes.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const m of state.membranes) {
      const len = Math.hypot(m.x2 - m.x1, m.y2 - m.y1) || 1;
      const ux = (m.x2 - m.x1) / len;
      const uy = (m.y2 - m.y1) / len;
      const half = 17;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.strokeStyle = 'rgba(124, 58, 237, 0.32)';
      ctx.lineWidth = half * 2 + 4;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(196, 170, 250, 0.7)';
      ctx.lineWidth = half * 2 - 2;
      ctx.stroke();
      // Lipid-Körnchen (fest pro Membran, damit nichts flimmert)
      ctx.fillStyle = 'rgba(124, 58, 237, 0.28)';
      ctx.beginPath();
      for (let d = 6, k = 0; d < len - 6; d += 7, k++) {
        const o = (((k * 73) % 100) / 100 - 0.5) * half * 1.5;
        const x = m.x1 + ux * d + m.nx * o;
        const y = m.y1 + uy * d + m.ny * o;
        const rr = 2 + (k % 3);
        ctx.moveTo(x + rr, y);
        ctx.arc(x, y, rr, 0, TWO_PI);
      }
      ctx.fill();
      // Kanten
      ctx.strokeStyle = 'rgba(124, 58, 237, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const k of [-1, 1]) {
        ctx.moveTo(m.x1 + m.nx * half * k, m.y1 + m.ny * half * k);
        ctx.lineTo(m.x2 + m.nx * half * k, m.y2 + m.ny * half * k);
      }
      ctx.stroke();
      // Winkel in Durchlassrichtung, wandern langsam mit.
      const shift = ((time * 10) % 12) - 6;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let d = 22; d < len - 14; d += 34) {
        const cx = m.x1 + ux * d + m.nx * shift;
        const cy = m.y1 + uy * d + m.ny * shift;
        ctx.moveTo(cx - ux * 8 - m.nx * 5, cy - uy * 8 - m.ny * 5);
        ctx.lineTo(cx + m.nx * 6, cy + m.ny * 6);
        ctx.lineTo(cx + ux * 8 - m.nx * 5, cy + uy * 8 - m.ny * 5);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Zellwände (Bild 4): Band aus Zellulose mit zwei verdrillten Faserbündeln und hellen Kanten. */
  private drawWalls(ctx: CanvasRenderingContext2D, state: GameState): void {
    if (state.walls.length === 0) return;
    ctx.save();
    for (const w of state.walls) {
      const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
      const ux = (w.x2 - w.x1) / len;
      const uy = (w.y2 - w.y1) / len;
      const nx = -uy;
      const ny = ux;
      const half = 16;
      // Körper: abgerundetes Band
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.strokeStyle = 'rgba(176, 134, 82, 0.55)';
      ctx.lineWidth = half * 2 + 3;
      ctx.stroke();
      ctx.strokeStyle = '#efdcba';
      ctx.lineWidth = half * 2 - 2;
      ctx.stroke();
      // Zwei verdrillte Faserbündel
      for (const phase of [0, Math.PI]) {
        ctx.beginPath();
        for (let d = 4; d <= len - 4; d += 4) {
          const o = Math.sin(d * 0.06 + phase) * half * 0.62;
          const x = w.x1 + ux * d + nx * o;
          const y = w.y1 + uy * d + ny * o;
          if (d === 4) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = 'rgba(184, 141, 90, 0.75)';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 246, 228, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      // Feine Längsfasern an den Kanten
      ctx.strokeStyle = 'rgba(160, 118, 70, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const k of [-0.82, 0.82]) {
        ctx.moveTo(w.x1 + nx * half * k, w.y1 + ny * half * k);
        ctx.lineTo(w.x2 + nx * half * k, w.y2 + ny * half * k);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCell(ctx: CanvasRenderingContext2D, state: GameState, c: Cell, time: number, input: InputController): void {
    const color = FACTION_COLOR[c.owner];
    const base = this.radiusOf(c);
    const breathe = 1 + Math.sin(time * 2.3 + c.id * 1.7) * 0.03;
    const bump = this.bump[c.id] ?? 0;
    // Ankommender Punkt: kurzes Aufblähen (Sinus-Puls über die Abklingzeit).
    const r = base * breathe * (1 + 0.07 * Math.sin(bump * Math.PI));
    const flash = this.flash[c.id] ?? 0;

    const neutral = c.owner === 'neutral';
    // Besitz auch ohne Farbe erkennbar: Gegner tragen Mikrovilli mit Köpfchen, der Spieler eine
    // glatte Doppelmembran, neutrale Zellen sind fast farblos.
    const style: CellStyle = neutral ? 'neutral' : c.owner === 'player' ? 'player' : 'enemy';

    // Aufleuchten nach Übernahme oder Treffer
    if (flash > 0) {
      ctx.fillStyle = color;
      ctx.globalAlpha = flash * 0.3;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * (1.25 + flash * 0.35), 0, TWO_PI);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    const sprite = cellSprite(c.kind, color, style, c.boss);
    if (sprite) {
      // Gegner drehen sich langsam, Brutzellen lassen ihre Knospen kreisen; sonst feste,
      // je Zelle verschiedene Lage, damit gleiche Typen nicht wie gestempelt wirken.
      const angle =
        style === 'enemy' ? time * 0.12 + c.id : c.kind === 'nursery' ? time * 0.25 + c.id : c.id * 2.399;
      const k = r / ART_R;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(angle);
      ctx.scale(k, k);
      ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
      ctx.restore();
      const g = glossSprite();
      if (g) ctx.drawImage(g, c.x - r * 0.62, c.y - r * 0.66, r * 0.62, r * 0.62);
    } else {
      ctx.fillStyle = neutral ? COLORS.neutralFill : color;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, TWO_PI);
      ctx.fill();
    }
    if (c.kind === 'synapse') {
      // Laufender Impuls im Zellkörper
      const k = (time * 1.4) % 1;
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.55 * (1 - k);
      ctx.lineWidth = Math.max(3, r * 0.06);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * (0.25 + k * 0.5), 0, TWO_PI);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (state.goal.type === 'hold' && state.goal.cells.includes(c.id)) this.drawGoalMarker(ctx, state, c, r, time);

    // Energie-Anzeige: groß genug fürs Handy, mit Kontur, damit Symbole darunter nicht stören.
    const label = String(Math.floor(c.energy));
    ctx.font = `800 ${Math.round(Math.max(32, r * 0.7))}px ${DISPLAY_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 7;
    ctx.strokeStyle = neutral ? COLORS.neutralFill : 'rgba(30, 26, 24, 0.55)';
    ctx.strokeText(label, c.x, c.y + 1);
    ctx.fillStyle = neutral ? '#3a322b' : '#ffffff';
    ctx.fillText(label, c.x, c.y + 1);

    // Schild (Start-Schild aktiv oder Angriff prallt ab) und Lähmung
    if (c.owner !== 'neutral') {
      const shieldActive = time < state.mods[c.owner].shieldSeconds;
      const hit = this.shieldHit[c.id] ?? 0;
      if (shieldActive || hit > 0) {
        // Schild (Bild 4): klare himmelblaue Blase mit Bläschen auf dem Ring.
        const R = r + 10 + hit * 4;
        ctx.globalAlpha = Math.min(1, (shieldActive ? 0.55 : 0) + hit * 0.5);
        ctx.strokeStyle = COLORS.shield;
        ctx.globalAlpha *= 0.3;
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.arc(c.x, c.y, R, 0, TWO_PI);
        ctx.stroke();
        ctx.globalAlpha = Math.min(1, (shieldActive ? 0.8 : 0) + hit * 0.6);
        ctx.lineWidth = 3 + hit * 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(224, 244, 255, 0.9)';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TWO_PI + time * 0.4;
          const off = (i % 2 === 0 ? 1 : -1) * 4;
          const x = c.x + Math.cos(a) * (R + off);
          const y = c.y + Math.sin(a) * (R + off);
          ctx.beginPath();
          ctx.arc(x, y, 2.5 + (i % 3), 0, TWO_PI);
          ctx.fill();
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      if (c.stunUntil > time) {
        // Gelähmt (Bild 4): dunkler gestrichelter Ring mit kleinen gelben Funken.
        const R = r + 9;
        ctx.save();
        ctx.setLineDash([10, 8]);
        ctx.lineDashOffset = -time * 40;
        ctx.strokeStyle = 'rgba(77, 68, 59, 0.8)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(c.x, c.y, R, 0, TWO_PI);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2.5;
        ctx.lineJoin = 'miter';
        for (let i = 0; i < 6; i++) {
          if (Math.sin(time * 19 + i * 2.3) < -0.2) continue; // Flackern
          const a = (i / 6) * TWO_PI + Math.floor(time * 6) * 0.6;
          const x = c.x + Math.cos(a) * (R + 12);
          const y = c.y + Math.sin(a) * (R + 12);
          ctx.beginPath();
          ctx.moveTo(x - 4, y - 7);
          ctx.lineTo(x + 2, y - 1);
          ctx.lineTo(x - 2, y + 1);
          ctx.lineTo(x + 4, y + 7);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Verbindungs-Anzeige unter der Zelle: belegt (gefüllt), noch frei (Ring), gesperrt (blass)
    if (c.owner !== 'neutral') {
      const slots = capacityOf(state, c);
      const shown = Math.max(3, slots);
      let used = 0;
      for (const t of state.tentacles) if (t.from === c.id && t.state !== 'retracting') used++;
      const free = Math.max(0, slots - used);
      const y = c.y + r * (c.boss ? BOSS_REACH[c.boss] : KIND_REACH[c.kind]) + 26;
      const pulse = 0.5 + 0.5 * Math.sin(time * 4);
      // Heller Untergrund, damit die Punkte auch über Tentakeln lesbar bleiben
      ctx.fillStyle = 'rgba(255, 253, 247, 0.92)';
      ctx.beginPath();
      ctx.roundRect(c.x - 18 - (shown - 1) * 16, y - 16, 36 + (shown - 1) * 32, 32, 16);
      ctx.fill();
      for (let i = 0; i < shown; i++) {
        const x = c.x + (i - (shown - 1) / 2) * 32;
        ctx.beginPath();
        if (i < used) {
          ctx.fillStyle = color;
          ctx.arc(x, y, 11, 0, TWO_PI);
          ctx.fill();
        } else if (i < used + free) {
          ctx.arc(x, y, 9 + pulse * 1.5, 0, TWO_PI);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.lineWidth = 4.5;
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(43, 38, 34, 0.18)';
          ctx.arc(x, y, 6, 0, TWO_PI);
          ctx.fill();
        }
      }
    }

    // Markierung der Start- und Zielzelle beim Ziehen
    for (const g of input.gestures.values()) {
      if (g.kind !== 'connect') continue;
      if (g.from === c.id) this.ring(ctx, c.x, c.y, r + 10, color, 0.55, 4);
      if (g.target === c.id) {
        const ok = g.error === null;
        const pulse = 0.55 + Math.sin(time * 10) * 0.25;
        this.ring(ctx, c.x, c.y, r + 14, ok ? COLORS.player : COLORS.ink, ok ? pulse : 0.3, 5);
      }
    }
  }

  private ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number, width: number): void {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TWO_PI);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** Verbindungs-Vorschau: durchgezogen = erreichbar, gestrichelt = Energie reicht nicht, grau = nicht erlaubt. */
  private drawPreview(ctx: CanvasRenderingContext2D, state: GameState, input: InputController, time: number): void {
    for (const g of input.gestures.values()) {
      if (g.kind !== 'connect') continue;
      const from = state.cells[g.from];
      if (!from) continue;
      const target = g.target >= 0 ? state.cells[g.target] : undefined;
      const blocked = g.error !== null;
      const color = blocked ? COLORS.neutral : FACTION_COLOR[from.owner];

      ctx.beginPath();
      if (target) {
        const c = tentacleCurve(from.id, from.x, from.y, target.id, target.x, target.y, RULES.tentacleBend, this.curve);
        ctx.moveTo(c.x0, c.y0);
        ctx.quadraticCurveTo(c.cx, c.cy, c.x1, c.y1);
      } else {
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(g.x, g.y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = TENTACLE_WIDTH * 0.8;
      ctx.globalAlpha = blocked ? 0.35 : 0.6;
      if (blocked || !g.reachable || !target) {
        ctx.setLineDash([18, 14]);
        ctx.lineDashOffset = -time * 60;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      if (!target) {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(g.x, g.y, 12, 0, TWO_PI);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawTrails(ctx: CanvasRenderingContext2D, input: InputController, time: number): void {
    for (const g of input.gestures.values()) if (g.kind === 'cut') this.drawTrail(ctx, g, time);
    for (const g of input.fadingTrails) this.drawTrail(ctx, g, time);
  }

  private drawTrail(ctx: CanvasRenderingContext2D, g: CutGesture, time: number): void {
    let px = 0;
    let py = 0;
    ctx.strokeStyle = COLORS.ink;
    forEachTrailPoint(g, (x, y, t, i) => {
      if (i > 0) {
        const age = (time - t) / TRAIL_LIFETIME;
        if (age < 1) {
          const k = 1 - age;
          ctx.globalAlpha = 0.5 * k;
          ctx.lineWidth = 2 + 7 * k;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
      }
      px = x;
      py = y;
    });
    ctx.globalAlpha = 1;
  }
}
