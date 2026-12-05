/**
 * Partikel und Ring-Wellen aus einem festen Pool: Im laufenden Spiel wird nichts allokiert.
 * Ist der Pool voll, wird das älteste Partikel überschrieben.
 */

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Ring {
  active: boolean;
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  maxLife: number;
  color: string;
}

const MAX_PARTICLES = 384;
const MAX_RINGS = 24;
const DRAG = 3.2;

export class ParticleSystem {
  private readonly particles: Particle[] = [];
  private readonly rings: Ring[] = [];
  private nextParticle = 0;
  private nextRing = 0;

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 1, color: '#000' });
    }
    for (let i = 0; i < MAX_RINGS; i++) {
      this.rings.push({ active: false, x: 0, y: 0, r0: 0, r1: 0, life: 0, maxLife: 1, color: '#000' });
    }
  }

  /** Radialer Ausstoß von `count` Partikeln. */
  burst(x: number, y: number, color: string, count: number, speed: number, size: number, startRadius = 0): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.nextParticle]!;
      this.nextParticle = (this.nextParticle + 1) % MAX_PARTICLES;
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.45 + Math.random() * 0.75);
      p.active = true;
      p.x = x + Math.cos(angle) * startRadius;
      p.y = y + Math.sin(angle) * startRadius;
      p.vx = Math.cos(angle) * v;
      p.vy = Math.sin(angle) * v;
      p.maxLife = 0.45 + Math.random() * 0.45;
      p.life = p.maxLife;
      p.size = size * (0.6 + Math.random() * 0.7);
      p.color = color;
    }
  }

  ring(x: number, y: number, color: string, r0: number, r1: number, duration: number): void {
    const r = this.rings[this.nextRing]!;
    this.nextRing = (this.nextRing + 1) % MAX_RINGS;
    r.active = true;
    r.x = x;
    r.y = y;
    r.r0 = r0;
    r.r1 = r1;
    r.maxLife = duration;
    r.life = duration;
    r.color = color;
  }

  update(dt: number): void {
    const damping = Math.exp(-DRAG * dt);
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vx *= damping;
      p.vy *= damping;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) r.active = false;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const r of this.rings) {
      if (!r.active) continue;
      const k = 1 - r.life / r.maxLife;
      const eased = 1 - (1 - k) * (1 - k);
      ctx.globalAlpha = (1 - k) * 0.55;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 6 * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * eased, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const p of this.particles) {
      if (!p.active) continue;
      const k = p.life / p.maxLife;
      ctx.globalAlpha = k;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * k), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  clear(): void {
    for (const p of this.particles) p.active = false;
    for (const r of this.rings) r.active = false;
  }
}
