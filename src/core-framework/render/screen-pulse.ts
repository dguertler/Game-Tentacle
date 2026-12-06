/**
 * Kurzes farbiges Aufleuchten des Bildschirmrands (z. B. bei einer Übernahme).
 * Bewusst dezent und ohne Bewegung der Kamera, damit es auf dem Handy nicht stört.
 */
export class ScreenPulse {
  private color = '#000';
  private strength = 0;
  private life = 0;
  private duration = 0.4;

  trigger(color: string, strength = 1, duration = 0.4): void {
    // Ein stärkerer Puls überschreibt einen schwächeren.
    if (this.life > 0 && strength < this.strength * (this.life / this.duration)) return;
    this.color = color;
    this.strength = Math.min(Math.max(strength, 0), 1);
    this.duration = duration;
    this.life = duration;
  }

  update(dt: number): void {
    this.life = Math.max(0, this.life - dt);
  }

  get active(): boolean {
    return this.life > 0;
  }

  /** Zeichnet in Bildschirmkoordinaten (CSS-Pixel); vorher die Transformation zurücksetzen. */
  draw(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    if (this.life <= 0) return;
    const k = this.life / this.duration;
    const alpha = this.strength * k * k * 0.5;
    const r = Math.hypot(width, height) / 2;
    const g = ctx.createRadialGradient(width / 2, height / 2, r * 0.45, width / 2, height / 2, r);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, this.color);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  reset(): void {
    this.life = 0;
  }
}
