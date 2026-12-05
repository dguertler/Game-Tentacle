import { computeViewport, type Viewport, type ViewportInsets } from './viewport';

/**
 * Hält Canvas-Größe, Pixeldichte und Welt-Transformation synchron mit dem Layout.
 * Reagiert auf ResizeObserver (inkl. Drehung, Adressleiste ein/aus) und DPR-Änderungen.
 */
export class CanvasSurface {
  readonly ctx: CanvasRenderingContext2D;
  viewport: Viewport;
  private readonly observer: ResizeObserver;

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly getInsets: () => ViewportInsets,
    private readonly onResize?: (vp: Viewport) => void,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) throw new Error('Canvas 2D wird nicht unterstützt.');
    this.ctx = ctx;
    this.viewport = this.measure();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    window.addEventListener('orientationchange', () => this.resize());
    this.resize();
  }

  resize(): void {
    this.viewport = this.measure();
    const { cssWidth, cssHeight, dpr } = this.viewport;
    const w = Math.round(cssWidth * dpr);
    const h = Math.round(cssHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.onResize?.(this.viewport);
  }

  /** Setzt die Transformation so, dass in Weltkoordinaten gezeichnet werden kann. */
  applyWorldTransform(): void {
    const { dpr, scale, offsetX, offsetY } = this.viewport;
    this.ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
  }

  dispose(): void {
    this.observer.disconnect();
  }

  private measure(): Viewport {
    const rect = this.canvas.getBoundingClientRect();
    return computeViewport(rect.width, rect.height, window.devicePixelRatio, this.getInsets());
  }
}
