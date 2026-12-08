import { curvePoint, tentacleCurve, type Curve, type Vec } from '../geometry';
import { RULES } from '../rules';
import { isEnemy, type Cell, type GameEvent, type GameState } from '../types';
import { COLORS } from '../render/background';
import type { HintBar } from './hint-bar';

/*
 * Geführtes Tutorial in Level 1 (bei jedem Start von Level 1), in Mini-Schritten. Jeder Schritt
 * endet, sobald der Spieler die Handlung selbst ausführt; eine animierte Hand und eine
 * gestrichelte Linie zeigen, was zu tun ist.
 *   1. verbinden  2. erobern  3. schneiden  4. angreifen
 * Bei Verbinden, Schneiden und Angreifen steht das Spiel still (`frozen`), bis der Spieler
 * handelt; beim Erobern läuft es, damit die Energie fließt. Solange die Grundlagen geübt werden
 * (1–3), wartet der Gegner. Über `report` wird jeder Schritt für die Abbruch-Messung gemeldet.
 */

export const TUTORIAL_STEPS = ['connect', 'capture', 'cut', 'attack'] as const;
export type TutorialStep = (typeof TUTORIAL_STEPS)[number] | 'done';
export type StepResult = 'started' | 'completed' | 'skipped' | 'timeout';

const TEXT: Record<Exclude<TutorialStep, 'done'>, string> = {
  connect: 'Das Spiel wartet auf dich: Ziehe entlang der gestrichelten Linie von deiner blauen Zelle zu einer grauen Zelle.',
  capture: 'Gut! Deine Energie fließt hinüber – warte, bis die Zelle dir gehört.',
  cut: 'Verbindung kappen: Wische entlang der gestrichelten Linie quer über deine Verbindung. Der vordere Teil schießt als Energiestoß ins Ziel.',
  attack: 'Jetzt angreifen: Verbinde dich mit der roten Zelle. Erobere alle roten Zellen, um zu gewinnen.',
};

/** Nach dem Schneiden läuft das Spiel so lange weiter, bis der Energiestoß angekommen ist. */
const BURST_GRACE = 1.2;

/** Zeitgrenze je Schritt in Sekunden (Spielzeit); danach geht es mit dem nächsten weiter. */
const TIMEOUT: Record<Exclude<TutorialStep, 'done'>, number> = { connect: 60, capture: 30, cut: 25, attack: 25 };

export type TutorialReport = (step: string, index: number, result: StepResult) => void;

export class Tutorial {
  step: TutorialStep = 'connect';
  private stepStarted = 0;
  private readonly curve: Curve = { x0: 0, y0: 0, cx: 0, cy: 0, x1: 0, y1: 0 };
  private readonly p: Vec = { x: 0, y: 0 };

  constructor(
    private readonly hint: HintBar,
    private readonly onDone: () => void,
    private readonly report: TutorialReport = () => {},
  ) {
    this.enter('connect', 0);
  }

  get active(): boolean {
    return this.step !== 'done';
  }

  get index(): number {
    return TUTORIAL_STEPS.indexOf(this.step as (typeof TUTORIAL_STEPS)[number]);
  }

  /** Das Spiel steht still, bis der Spieler die gezeigte Handlung ausführt. */
  frozen(state: GameState): boolean {
    if (this.step === 'connect' || this.step === 'cut') return true;
    return this.step === 'attack' && state.time - this.stepStarted >= BURST_GRACE;
  }

  /** Solange die Grundlagen geübt werden, wartet der Gegner. */
  get holdEnemy(): boolean {
    return this.step === 'connect' || this.step === 'capture' || this.step === 'cut';
  }

  handleEvents(state: GameState, events: readonly GameEvent[]): void {
    for (const e of events) {
      if (this.step === 'connect' && e.type === 'connect' && e.owner === 'player') this.advance(state, 'completed');
      else if (this.step === 'capture' && e.type === 'capture' && e.to === 'player') this.advance(state, 'completed');
      else if (this.step === 'cut' && e.type === 'cut') {
        const t = state.tentacles.find((x) => x.id === e.tentacleId);
        if (!t || t.owner === 'player') this.advance(state, 'completed');
      } else if (this.step === 'attack' && e.type === 'connect' && e.owner === 'player') {
        const t = state.tentacles.find((x) => x.id === e.tentacleId);
        const owner = t ? state.cells[t.to]?.owner : undefined;
        if (owner && isEnemy(owner)) this.advance(state, 'completed');
      }
    }
  }

  update(state: GameState): void {
    if (this.step === 'done') return;
    if (state.status !== 'playing') return this.finish();
    if (state.time - this.stepStarted > TIMEOUT[this.step]) this.advance(state, 'timeout');
  }

  /** Spieler überspringt den Rest. */
  skip(): void {
    if (this.step === 'done') return;
    this.report(this.step, this.index, 'skipped');
    this.finish();
  }

  finish(): void {
    if (this.step === 'done') return;
    this.step = 'done';
    this.hint.hide();
    this.onDone();
  }

  /** Text des aktuellen Schritts wieder einblenden (z. B. nach der Pause). */
  showHint(): void {
    if (this.step !== 'done') this.hint.show(TEXT[this.step], { onSkip: () => this.skip() });
  }

  /** Zeichnet die Hand in Weltkoordinaten. `time` in Sekunden (Echtzeit). */
  draw(ctx: CanvasRenderingContext2D, state: GameState, time: number): void {
    if (this.step === 'connect') this.drawConnect(ctx, state, time, 'neutral');
    else if (this.step === 'cut') this.drawCut(ctx, state, time);
    else if (this.step === 'attack') this.drawConnect(ctx, state, time, 'enemy');
  }

  private advance(state: GameState, result: 'completed' | 'timeout'): void {
    const i = this.index;
    this.report(this.step, i, result);
    const next = TUTORIAL_STEPS[i + 1];
    if (!next) return this.finish();
    this.stepStarted = state.time;
    this.enter(next, i + 1);
  }

  private enter(step: (typeof TUTORIAL_STEPS)[number], index: number): void {
    this.step = step;
    this.report(step, index, 'started');
    this.showHint();
  }

  private drawConnect(ctx: CanvasRenderingContext2D, state: GameState, time: number, target: 'neutral' | 'enemy'): void {
    // Startzelle: die stärkste eigene Zelle.
    let from: Cell | null = null;
    for (const c of state.cells) if (c.owner === 'player' && (!from || c.energy > from.energy)) from = c;
    if (!from) return;
    let to = null;
    let best = Infinity;
    for (const c of state.cells) {
      if (target === 'neutral' ? c.owner !== 'neutral' : !isEnemy(c.owner)) continue;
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

    // Gestrichelte Führungslinie: immer sichtbar, der gezogene Teil kräftiger.
    ctx.save();
    ctx.strokeStyle = target === 'enemy' ? COLORS.enemy : COLORS.player;
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.setLineDash([14, 14]);
    ctx.lineDashOffset = -time * 40;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    if (drag > 0 && pressed) {
      ctx.globalAlpha = 0.6 * alpha;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.restore();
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
    const reach = 150;

    const period = 2;
    const k = (time % period) / period;
    const s = easeInOut(clamp01((k - 0.15) / 0.45));
    const x = mid.x + nx * reach * (s * 2 - 1);
    const y = mid.y + ny * reach * (s * 2 - 1);
    const alpha = k < 0.75 ? Math.min(1, k / 0.1) : 1 - (k - 0.75) / 0.25;
    const pressed = k > 0.12 && k < 0.65;

    // Gestrichelte Schnittlinie quer über die Verbindung: immer sichtbar.
    ctx.save();
    ctx.strokeStyle = COLORS.ink;
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.setLineDash([12, 12]);
    ctx.lineDashOffset = -time * 40;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(mid.x - nx * reach, mid.y - ny * reach);
    ctx.lineTo(mid.x + nx * reach, mid.y + ny * reach);
    ctx.stroke();
    if (pressed && s > 0) {
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.55 * alpha;
      ctx.beginPath();
      ctx.moveTo(mid.x - nx * reach, mid.y - ny * reach);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.restore();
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
