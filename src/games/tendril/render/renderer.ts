import { curvePoint, tentacleCurve, type Curve, type Vec } from '../geometry';
import { RULES, cellRadius } from '../rules';
import type { Cell, Faction, GameEvent, GameState, Tentacle } from '../types';
import { capacityOf, getTentacle, isHidden } from '../engine';
import { forEachTrailPoint, TRAIL_LIFETIME, type CutGesture, type InputController } from '../input/controller';
import { COLORS } from './background';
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
const MEMBRANE_POINTS = 28;
/** Gegner-Membran: abwechselnd Spitze und Tal. */
const SPIKE_POINTS = 36;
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
        default:
          break;
      }
    }
  }

  update(state: GameState, dt: number): void {
    this.particles.update(dt);
    const k = 1 - Math.exp(-10 * dt);
    for (const c of state.cells) {
      const target = cellRadius(c.energy);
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
      this.shownExtent.set(t.id, shown === undefined || t.state !== 'clashing' ? target : shown + (target - shown) * ke);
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
    this.drawBolts(ctx);
    this.particles.draw(ctx);
    this.drawTrails(ctx, input, realTime);
  }

  // -------------------------------------------------------------------------

  private drawBolts(ctx: CanvasRenderingContext2D): void {
    for (const b of this.bolts) {
      if (!b.active) continue;
      const k = b.life / BOLT_LIFE;
      const dx = b.x1 - b.x0;
      const dy = b.y1 - b.y0;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      ctx.beginPath();
      ctx.moveTo(b.x0, b.y0);
      const segments = 7;
      for (let i = 1; i < segments; i++) {
        const f = i / segments;
        const jitter = Math.sin(b.seed + i * 12.9898) * 26;
        ctx.lineTo(b.x0 + dx * f + nx * jitter, b.y0 + dy * f + ny * jitter);
      }
      ctx.lineTo(b.x1, b.y1);
      ctx.globalAlpha = k;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private radiusOf(c: Cell): number {
    return this.radii[c.id] ?? cellRadius(c.energy);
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
      ctx.globalAlpha = 0.1 + 0.04 * Math.sin(time * 3 + t.id);
      ctx.lineWidth = TENTACLE_WIDTH * 3.6;
      ctx.stroke();
    }
    ctx.globalAlpha = retracting ? 0.12 : 0.18;
    ctx.lineWidth = TENTACLE_WIDTH * 2;
    ctx.stroke();
    ctx.globalAlpha = retracting ? 0.45 : 1;
    ctx.lineWidth = TENTACLE_WIDTH;
    ctx.stroke();
    if (trail === 'flow') {
      // Strömung: Lichtwellen laufen von der Startzelle zum Ziel.
      ctx.save();
      ctx.setLineDash([14, 22]);
      ctx.lineDashOffset = -time * 90;
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = TENTACLE_WIDTH * 0.5;
      ctx.lineCap = 'round';
      ctx.stroke();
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
      ctx.moveTo(pt.x + 3.2, pt.y);
      ctx.arc(pt.x, pt.y, 3.2, 0, TWO_PI);
    }
    ctx.fill();
    ctx.globalAlpha = 1;

    // Spitze eines wachsenden Tentakels
    if (t.state === 'growing') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, TENTACLE_WIDTH * 0.9, 0, TWO_PI);
      ctx.fill();
    }

    // Energiepunkte: jeder Punkt = 1 Energie. Der Tentakel wölbt sich pulsierend um jeden Punkt.
    if (t.packets.length > 0) {
      for (let i = 0; i < t.packets.length; i++) {
        // Im Kampf laufen Punkte über die Mitte hinaus auf der gegnerischen Hälfte weiter.
        const pos = Math.min(t.packets[i] as number, t.length);
        const pt = curvePoint(c, pos / t.length, this.q);
        const pulse = 0.5 + 0.5 * Math.sin(time * 11 - pos * 0.045);
        ctx.fillStyle = color;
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
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = COLORS.ink;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 11 * wobble, 0, TWO_PI);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.stroke();
      ctx.globalAlpha = 1;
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
      const head = curvePoint(c, k, this.p);
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(head.x, head.y, r, 0, TWO_PI);
      ctx.fill();
      // Wie viel Energie der Stoß ins Ziel trägt
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(Math.max(16, r * 1.05))}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.round(b.amount)), head.x, head.y + 1);
    }
  }

  /**
   * Zelltyp-Kennzeichen: Brutzelle = kreisende Keime im Inneren, Bollwerk = doppelte,
   * eckige Panzerung um die Zelle.
   */
  /** Halten-Ziel: kreisender gestrichelter Ring; voller Halte-Fortschritt als Bogen. */
  private drawGoalMarker(ctx: CanvasRenderingContext2D, state: GameState, c: Cell, r: number, time: number): void {
    if (state.goal.type !== 'hold') return;
    const R = r + 16;
    ctx.save();
    ctx.strokeStyle = COLORS.ink;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -time * 18;
    ctx.beginPath();
    ctx.arc(c.x, c.y, R, 0, TWO_PI);
    ctx.stroke();
    const k = Math.min(1, state.holdTime / state.goal.seconds);
    if (k > 0) {
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = COLORS.player;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(c.x, c.y, R, -Math.PI / 2, -Math.PI / 2 + k * TWO_PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Zellwände: dicker, abgerundeter Balken mit Faser-Strichen (Zellulose). */
  /** Nebelfelder: weiche, langsam treibende graue Schwaden über Tentakeln, unter den Zellen. */
  private drawFog(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    if (state.fog.length === 0) return;
    ctx.save();
    for (let i = 0; i < state.fog.length; i++) {
      const z = state.fog[i]!;
      for (let k = 0; k < 5; k++) {
        const a = k * 1.26 + i;
        const drift = time * 0.15 + k;
        const x = z.x + Math.cos(a + Math.sin(drift) * 0.3) * z.r * 0.35;
        const y = z.y + Math.sin(a + Math.cos(drift) * 0.3) * z.r * 0.35;
        const rr = z.r * (0.7 + (k % 2) * 0.12);
        const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
        g.addColorStop(0, 'rgba(148, 163, 184, 0.42)');
        g.addColorStop(0.7, 'rgba(148, 163, 184, 0.26)');
        g.addColorStop(1, 'rgba(148, 163, 184, 0)');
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
    ctx.strokeStyle = 'rgba(71, 85, 105, 0.7)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 7]);
    ctx.lineDashOffset = -time * 6;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, TWO_PI);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(71, 85, 105, 0.85)';
    ctx.font = '700 30px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', c.x, c.y + 1);
    ctx.restore();
  }

  /** Säurezonen: gelbgrüne, leicht pulsierende Flecken mit aufsteigenden Bläschen. */
  private drawAcid(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    if (state.acid.length === 0) return;
    ctx.save();
    for (let i = 0; i < state.acid.length; i++) {
      const z = state.acid[i]!;
      const pulse = 1 + Math.sin(time * 1.6 + i) * 0.02;
      const g = ctx.createRadialGradient(z.x, z.y, z.r * 0.2, z.x, z.y, z.r * pulse);
      g.addColorStop(0, 'rgba(190, 220, 40, 0.34)');
      g.addColorStop(0.8, 'rgba(170, 205, 30, 0.26)');
      g.addColorStop(1, 'rgba(150, 190, 20, 0.08)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.r * pulse, 0, TWO_PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(132, 160, 20, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 9]);
      ctx.lineDashOffset = -time * 8;
      ctx.stroke();
      ctx.setLineDash([]);
      // Bläschen: steigen in einer Schleife auf und verblassen.
      ctx.fillStyle = 'rgba(132, 160, 20, 0.45)';
      for (let k = 0; k < 7; k++) {
        const phase = (time * 0.35 + k / 7 + i * 0.13) % 1;
        const ang = k * 2.39 + i;
        const rad = z.r * (0.25 + ((k * 37) % 50) / 100);
        const bx = z.x + Math.cos(ang) * rad;
        const by = z.y + Math.sin(ang) * rad * 0.6 - phase * z.r * 0.35;
        ctx.globalAlpha = 1 - phase;
        ctx.beginPath();
        ctx.arc(bx, by, 3 + (k % 3) * 2, 0, TWO_PI);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /** Membranen: halbdurchsichtiges Band mit wandernden Pfeilen in Durchlassrichtung. */
  private drawMembranes(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    if (state.membranes.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const m of state.membranes) {
      ctx.strokeStyle = 'rgba(124, 58, 237, 0.22)';
      ctx.lineWidth = 30;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(124, 58, 237, 0.7)';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
      // Pfeile (Winkel) in Durchlassrichtung, leicht wandernd.
      const len = Math.hypot(m.x2 - m.x1, m.y2 - m.y1);
      const ux = (m.x2 - m.x1) / len;
      const uy = (m.y2 - m.y1) / len;
      const shift = Math.sin(time * 3) * 3;
      ctx.strokeStyle = 'rgba(91, 33, 182, 0.85)';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let d = 28; d < len - 14; d += 48) {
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

  private drawWalls(ctx: CanvasRenderingContext2D, state: GameState): void {
    if (state.walls.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (const w of state.walls) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 30;
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 20;
      ctx.stroke();
      // Fasern: kurze schräge Striche entlang der Wand.
      const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
      const ux = (w.x2 - w.x1) / len;
      const uy = (w.y2 - w.y1) / len;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let d = 14; d < len - 8; d += 22) {
        const x = w.x1 + ux * d;
        const y = w.y1 + uy * d;
        ctx.moveTo(x - ux * 5 - uy * 7, y - uy * 5 + ux * 7);
        ctx.lineTo(x + ux * 5 + uy * 7, y + uy * 5 - ux * 7);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawKind(ctx: CanvasRenderingContext2D, c: Cell, r: number, time: number): void {
    // Auf der hellen neutralen Zelle wären weiße Details unsichtbar.
    const detail = c.owner === 'neutral' ? COLORS.neutral : '#ffffff';
    if (c.kind === 'nucleus') {
      // Zellkern: doppelte Hülle mit Poren, innen ein Kernkörperchen.
      ctx.save();
      ctx.strokeStyle = COLORS.ink;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 3;
      for (const k of [1.14, 1.27]) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, r * k, 0, TWO_PI);
        ctx.stroke();
      }
      ctx.fillStyle = COLORS.ink;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TWO_PI + time * 0.2;
        ctx.beginPath();
        ctx.arc(c.x + Math.cos(a) * r * 1.205, c.y + Math.sin(a) * r * 1.205, 3, 0, TWO_PI);
        ctx.fill();
      }
      ctx.fillStyle = detail;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(c.x + r * 0.32, c.y + r * 0.3, r * 0.22, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    } else if (c.kind === 'lysosome') {
      // Lysosom: gestrichelter Warnring außen, innen drei Bläschen.
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -time * 10;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * 1.22, 0, TWO_PI);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = detail;
      ctx.globalAlpha = 0.6;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TWO_PI + time * 0.6;
        ctx.beginPath();
        ctx.arc(c.x + Math.cos(a) * r * 0.42, c.y + Math.sin(a) * r * 0.42, Math.max(4, r * 0.16), 0, TWO_PI);
        ctx.fill();
      }
      ctx.restore();
    } else if (c.kind === 'synapse') {
      // Synapse: Stern aus Fortsätzen außen, innen ein laufender Impulsring.
      ctx.save();
      ctx.strokeStyle = COLORS.ink;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TWO_PI + Math.PI / 6;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(c.x + ca * r * 1.08, c.y + sa * r * 1.08);
        ctx.lineTo(c.x + ca * r * 1.34, c.y + sa * r * 1.34);
        ctx.moveTo(c.x + ca * r * 1.34, c.y + sa * r * 1.34);
        ctx.lineTo(c.x + Math.cos(a - 0.25) * r * 1.46, c.y + Math.sin(a - 0.25) * r * 1.46);
        ctx.moveTo(c.x + ca * r * 1.34, c.y + sa * r * 1.34);
        ctx.lineTo(c.x + Math.cos(a + 0.25) * r * 1.46, c.y + Math.sin(a + 0.25) * r * 1.46);
      }
      ctx.stroke();
      ctx.strokeStyle = detail;
      ctx.lineWidth = Math.max(3, r * 0.08);
      const k = (time * 1.4) % 1;
      ctx.globalAlpha = 0.7 * (1 - k);
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * (0.3 + k * 0.55), 0, TWO_PI);
      ctx.stroke();
      ctx.restore();
    } else if (c.kind === 'mito') {
      // Mitochondrium: ovale Innenhülle mit gefalteter Innenlinie (Cristae).
      ctx.save();
      ctx.strokeStyle = detail;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = Math.max(3, r * 0.08);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, r * 0.8, r * 0.52, 0, 0, TWO_PI);
      ctx.stroke();
      ctx.beginPath();
      const folds = 5;
      for (let i = 0; i <= folds * 8; i++) {
        const k = i / (folds * 8);
        const x = c.x - r * 0.64 + k * r * 1.28;
        const y = c.y + Math.sin(k * folds * TWO_PI + time * 1.5) * r * 0.3 * Math.sin(k * Math.PI);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    } else if (c.kind === 'nursery') {
      ctx.fillStyle = detail;
      ctx.globalAlpha = 0.8;
      for (let i = 0; i < 6; i++) {
        const a = time * 0.9 + (i / 6) * TWO_PI;
        ctx.beginPath();
        ctx.arc(c.x + Math.cos(a) * r * 0.76, c.y + Math.sin(a) * r * 0.76, Math.max(4, r * 0.1), 0, TWO_PI);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (c.kind === 'bulwark') {
      ctx.strokeStyle = COLORS.ink;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      for (const k of [1.16, 1.3]) {
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * TWO_PI + Math.PI / 6;
          const x = c.x + Math.cos(a) * r * k;
          const y = c.y + Math.sin(a) * r * k;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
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
    // Gegner tragen eine gezackte Membran, Spieler eine glatte, neutrale Zellen sind hell und
    // gestrichelt: Besitz ist so auch ohne Farbunterscheidung (Farbsehschwäche) erkennbar.
    const spiky = !neutral && c.owner !== 'player';

    // Hof
    if (!neutral) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.12 + flash * 0.25;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r * (1.3 + flash * 0.3), 0, TWO_PI);
      ctx.fill();
    }

    // Membran: leicht wellige Kontur für einen organischen Look
    ctx.globalAlpha = 1;
    ctx.beginPath();
    const points = spiky ? SPIKE_POINTS : MEMBRANE_POINTS;
    for (let i = 0; i <= points; i++) {
      const a = (i / points) * TWO_PI + (spiky ? time * 0.15 : 0);
      let wave = 1 + 0.028 * Math.sin(a * 5 + time * 2.1 + c.id) + 0.018 * Math.sin(a * 3 - time * 1.4);
      if (spiky) wave += i % 2 === 0 ? 0.11 : -0.02;
      const x = c.x + Math.cos(a) * r * wave;
      const y = c.y + Math.sin(a) * r * wave;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    if (neutral) {
      ctx.fillStyle = COLORS.neutralFill;
      ctx.fill();
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      ctx.globalAlpha = 0.9;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fill();
    }

    // Glanzlicht
    if (!neutral) {
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.arc(c.x - r * 0.28, c.y - r * 0.3, r * 0.42, 0, TWO_PI);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (c.kind !== 'normal') this.drawKind(ctx, c, r, time);
    if (state.goal.type === 'hold' && state.goal.cells.includes(c.id)) this.drawGoalMarker(ctx, state, c, r, time);

    // Energie-Anzeige: groß genug fürs Handy, mit Kontur, damit Symbole darunter nicht stören.
    const label = String(Math.floor(c.energy));
    ctx.font = `800 ${Math.round(Math.max(32, r * 0.7))}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = neutral ? COLORS.neutralFill : 'rgba(15, 23, 42, 0.35)';
    ctx.strokeText(label, c.x, c.y + 1);
    ctx.fillStyle = neutral ? '#334155' : '#ffffff';
    ctx.fillText(label, c.x, c.y + 1);

    // Schild (Start-Schild aktiv oder Angriff prallt ab) und Lähmung
    if (c.owner !== 'neutral') {
      const shieldActive = time < state.mods[c.owner].shieldSeconds;
      const hit = this.shieldHit[c.id] ?? 0;
      if (shieldActive || hit > 0) {
        ctx.globalAlpha = Math.min(1, (shieldActive ? 0.45 : 0) + hit * 0.5);
        ctx.strokeStyle = COLORS.shield;
        ctx.lineWidth = 4 + hit * 3;
        ctx.beginPath();
        ctx.arc(c.x, c.y, r + 9 + hit * 4, 0, TWO_PI);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (c.stunUntil > time) {
        ctx.save();
        ctx.setLineDash([6, 8]);
        ctx.lineDashOffset = -time * 40;
        ctx.strokeStyle = COLORS.ink;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(c.x, c.y, r + 7, 0, TWO_PI);
        ctx.stroke();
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
      const y = c.y + r + 26;
      const pulse = 0.5 + 0.5 * Math.sin(time * 4);
      // Heller Untergrund, damit die Punkte auch über Tentakeln und dem Raster lesbar bleiben
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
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
          ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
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
