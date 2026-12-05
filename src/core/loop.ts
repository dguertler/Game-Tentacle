/** Feste Simulationsrate: 60 Updates pro Sekunde, unabhängig von der Bildwiederholrate. */
export const FIXED_DT = 1 / 60;
/** Obergrenze pro Frame, damit ein Ruckler keine "Spiral of Death" auslöst. */
export const MAX_FRAME_TIME = 0.25;

export interface StepResult {
  /** Wie viele feste Simulationsschritte in diesem Frame laufen. */
  steps: number;
  /** Übrig gebliebene Zeit für den nächsten Frame. */
  accumulator: number;
  /** Interpolationsfaktor 0..1 zwischen letztem und nächstem Simulationszustand. */
  alpha: number;
}

/** Reine Akkumulator-Logik (testbar, ohne Browser). */
export function consumeTime(
  accumulator: number,
  frameTime: number,
  step: number = FIXED_DT,
  maxFrame: number = MAX_FRAME_TIME,
): StepResult {
  const clamped = Math.min(Math.max(frameTime, 0), maxFrame);
  let acc = accumulator + clamped;
  let steps = 0;
  // Kleine Toleranz gegen Fließkomma-Drift (z. B. 3 × 1/60 ≠ exakt 0.05).
  while (acc >= step - 1e-9) {
    acc -= step;
    steps++;
  }
  if (acc < 0) acc = 0;
  return { steps, accumulator: acc, alpha: acc / step };
}

export interface LoopHandlers {
  /** Feste Simulation: dt ist immer FIXED_DT. */
  update(dt: number): void;
  /** Zeichnen mit variabler Bildrate. */
  render(alpha: number, frameTime: number): void;
}

/**
 * requestAnimationFrame-Loop mit festem Simulations-Takt.
 * Pausiert die Simulation, rendert aber weiter (für Pause-Overlay & Animationen).
 */
export class GameLoop {
  private rafId = 0;
  private last = 0;
  private accumulator = 0;
  private running = false;
  private paused = false;

  constructor(private readonly handlers: LoopHandlers) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  get isPaused(): boolean {
    return this.paused;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.accumulator = 0;
  }

  /** Nach Tab-Wechsel o. Ä.: keinen riesigen Zeitsprung nachholen. */
  resetClock(): void {
    this.last = performance.now();
    this.accumulator = 0;
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    const frameTime = (now - this.last) / 1000;
    this.last = now;

    let alpha = 0;
    if (!this.paused) {
      const result = consumeTime(this.accumulator, frameTime);
      for (let i = 0; i < result.steps; i++) this.handlers.update(FIXED_DT);
      this.accumulator = result.accumulator;
      alpha = result.alpha;
    }
    this.handlers.render(alpha, frameTime);
    this.rafId = requestAnimationFrame(this.frame);
  };
}
