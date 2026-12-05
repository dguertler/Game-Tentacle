import { COLORS } from './background';
import { WORLD_HEIGHT, WORLD_WIDTH } from './viewport';

/**
 * Platzhalter-Szene für Etappe 1: zeigt, dass Loop, Skalierung und Rendering laufen.
 * Wird in Etappe 3 durch den echten Renderer ersetzt.
 */
interface DemoCell {
  x: number;
  y: number;
  r: number;
  color: string;
  phase: number;
}

const CELLS: readonly DemoCell[] = [
  { x: 260, y: 1250, r: 70, color: COLORS.player, phase: 0 },
  { x: 740, y: 350, r: 70, color: COLORS.enemy, phase: 1.3 },
  { x: 500, y: 800, r: 50, color: COLORS.neutral, phase: 2.1 },
  { x: 220, y: 520, r: 40, color: COLORS.neutral, phase: 0.7 },
  { x: 780, y: 1080, r: 40, color: COLORS.neutral, phase: 2.9 },
];

export function drawDemo(ctx: CanvasRenderingContext2D, time: number): void {
  // Weltrahmen (dezent), um die Letterbox-Skalierung sichtbar zu machen.
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  for (const c of CELLS) {
    const pulse = 1 + Math.sin(time * 2.2 + c.phase) * 0.04;
    const r = c.r * pulse;
    ctx.fillStyle = c.color;
    ctx.globalAlpha = 0.14;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * 1.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = COLORS.ink;
  ctx.globalAlpha = 0.55;
  ctx.font = '600 44px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Tendril', WORLD_WIDTH / 2, WORLD_HEIGHT / 2 + 130);
  ctx.font = '400 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('Gerüst läuft – Spiel folgt in Etappe 2–5', WORLD_WIDTH / 2, WORLD_HEIGHT / 2 + 175);
  ctx.globalAlpha = 1;
}
