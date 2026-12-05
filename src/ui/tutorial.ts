import { curvePoint, tentacleCurve, type Curve, type Vec } from '../game/geometry';
import { RULES } from '../game/rules';
import type { GameEvent, GameState } from '../game/types';
import { COLORS } from '../render/background';

/*
 * Interaktives Tutorial für Level 1: Eine animierte Hand zeigt erst das Verbinden, dann das
 * Schneiden. Jeder Schritt endet, sobald der Spieler die Geste selbst ausführt.
 */

export type TutorialStep = 'connect' | 'cut' | 'done';

const TEXT: Record<Exclude<TutorialStep, 'done'>, string> = {
  connect: 'Ziehe von deiner grünen Zelle zu einer grauen, um sie mit Energie zu erobern.',
  cut: 'Wische quer über deinen Tentakel: Der abgetrennte Teil schießt als Energieschub ins Ziel.',
};

/** Sekunden nach dem Andocken, bevor der Schnitt gezeigt wird. */
const CUT_DELAY = 2.5;
/** Nach so vielen Sekunden ohne Schnitt endet das Tutorial von selbst. */
const CUT_TIMEOUT = 20;

export class Tutorial {
  step: TutorialStep = 'connect';
  private attachedAt = -1;
  private stepStarted = 0;
  private readonly curve: Curve = { x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0 };
  private readonly p: Vec = { x: 0, y: 0 };

  constructor(
    private readonly hint: HTMLElement,
    private readonly onDone: () => void,
  ) {
    this.showText();
  }

  get active(): boolean {
    return this.step !== 'done';
  }

  /** Solange der Spieler das Verbinden noch lernt, wartet der Gegner. */
  get holdEnemy(): boolean {
    return this.step === 'connect';
  }

  handleEvents(state: GameState, events: readonly GameEvent[]): void {
    for (const e of events) {
      if (this.step === 'connect' && e.type === 'connect' && e.owner === 'player') {
        this.step = 'cut';
        this.stepStarted = state.time;
        this.attachedAt = -1;
        this.hint.hidden = true;
      } else if (this.step === 'cut' && e.type === 'attach' && this.attachedAt < 0) {
        const t = state.tentacles.find((x) => x.id === e.tentacleId);
        if (t?.owner === 'player') this.attachedAt = state.time;
      } else if (this.step === 'cut' && e.type === 'cut') {
        const t = state.tentacles.find((x) => x.id === e.tentacleId);
        if (!t || t.owner === 'player') this.finish();
      }
    }
  }

  update(state: GameState): void {
    if (this.step !== 'cut') return;
    if (this.attachedAt >= 0 && state.time - this.attachedAt >= CUT_DELAY && this.hint.hidden) this.showText();
    if (state.time - this.stepStarted > CUT_TIMEOUT + CUT_DELAY || state.status !== 'playing') this.finish();
  }

  finish(): void {
    if (this.step === 'done') return;
    this.step = 'done';
    this.hint.hidden = true;
    this.onDone();
  }

  /** Zeichnet die Hand in Weltkoordinaten. `time` in Sekunden (Echtzeit). */
  draw(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    if (this.step === 'connect') this.drawConnect(ctx, state, time);
    else if (this.step === 'cut' && this.attachedAt >= 0 && state.time - this.attachedAt >= CUT_DELAY) {
      this.drawCut(ctx, state, time);
    }
  }

  private showText(): void {
    if (this.step === 'done') return;
    this.hint.textContent = TEXT[this.step];
    this.hint.hidden = false;
  }

  private drawConnect(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    const from = state.cells.find((c) => c.owner === 'player');
    if (!from) return;
    let to = null;
    let best = Infinity;
    for (const c of state.cells) {
      if (c.owner !== 'neutral') continue;
      const d = Math.hypot(c.x - from.x, c.y - from.y) + c.energy * 6;
      if (d < best) {
        best = d;
        to = c;
      }
    }
    if (!to) return;

    const period = 2.6;
    const k = (time % period) / period;
    // 0–0.15 andrücken, 0.15–0.65 ziehen, 0.65–0.8 halten, danach ausblenden
    const drag = easeInOut(clamp01((k - 0.15) / 0.5));
    const x = from.x + (to.x - from.x) * drag;
    const y = from.y + (to.y - from.y) * drag;
    const alpha = k < 0.8 ? Math.min(1, k / 0.08) : 1 - (k - 0.8) / 0.2;
    const pressed = k > 0.1 && k < 0.7;

    if (drag > 0 && pressed) {
      ctx.save();
      ctx.globalAlpha = 0.45 * alpha;
      ctx.strokeStyle = COLORS.player;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.restore();
    }
    drawHand(ctx, x, y, pressed, alpha, time);
  }

  private drawCut(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    const t = state.tentacles.find((x) => x.owner === 'player' && x.state === 'attached');
    if (!t) return;
    const a = state.cells[t.from]!;
    const b = state.cells[t.to]!;
    const c = tentacleCurve(t.from, a.x, a.y, t.to, b.x, b.y, RULES.tentacleBend, this.curve);
    const mid = curvePoint(c, 0.35, this.p);
    // Senkrechte zum Tentakel
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const reach = 130;

    const period = 2;
    const k = (time % period) / period;
    const s = easeInOut(clamp01((k - 0.15) / 0.45));
    const x = mid.x + nx * reach * (s * 2 - 1);
    const y = mid.y + ny * reach * (s * 2 - 1);
    const alpha = k < 0.75 ? Math.min(1, k / 0.1) : 1 - (k - 0.75) / 0.25;
    const pressed = k > 0.12 && k < 0.65;

    if (pressed && s > 0) {
      ctx.save();
      ctx.globalAlpha = 0.5 * alpha;
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mid.x - nx * reach, mid.y - ny * reach);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.restore();
    }
    drawHand(ctx, x, y, pressed, alpha, time);
  }
}

/** Stilisierte Hand: Fingerkuppe mit Finger und Handrücken, beim Drücken mit Welle. */
function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, pressed: boolean, alpha: number, time: number): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (pressed) {
    const ripple = (time * 1.8) % 1;
    ctx.strokeStyle = COLORS.ink;
    ctx.globalAlpha = alpha * (1 - ripple) * 0.35;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, 22 + ripple * 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }
  const lift = pressed ? 0 : 10;
  ctx.translate(x + lift, y + lift);
  ctx.rotate(-0.45);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = COLORS.ink;
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  // Handrücken
  roundRect(ctx, -34, 54, 82, 92, 30);
  ctx.fill();
  ctx.stroke();
  // Zeigefinger
  roundRect(ctx, -17, -6, 34, 92, 17);
  ctx.fill();
  ctx.stroke();
  // Fingernagel-Andeutung
  ctx.globalAlpha = alpha * 0.25;
  ctx.fillStyle = COLORS.ink;
  roundRect(ctx, -9, 2, 18, 18, 8);
  ctx.fill();
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}
