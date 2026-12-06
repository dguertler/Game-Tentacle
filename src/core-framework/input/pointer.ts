import { screenToWorld, type Point, type Viewport } from '../render/viewport';
/** Alles, was Pointer-Gesten entgegennimmt (z. B. der InputController eines Spiels). */
export interface PointerSink {
  readonly gestures: { has(pointerId: number): boolean };
  down(id: number, x: number, y: number, time: number): void;
  move(id: number, x: number, y: number, time: number): void;
  up(id: number, x: number, y: number, time: number): void;
  cancel(id: number): void;
}

/**
 * Bindet Pointer Events (Touch, Maus, Stift) an den InputController.
 * Pointer-Capture sorgt dafür, dass ein Wisch auch über HUD/Rand hinaus weiterläuft.
 */
export function bindPointer(
  canvas: HTMLCanvasElement,
  controller: PointerSink,
  getViewport: () => Viewport,
  now: () => number,
): () => void {
  const p: Point = { x: 0, y: 0 };

  const toWorld = (e: PointerEvent): Point => {
    const rect = canvas.getBoundingClientRect();
    return screenToWorld(getViewport(), e.clientX - rect.left, e.clientY - rect.top, p);
  };

  const onDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const w = toWorld(e);
    controller.down(e.pointerId, w.x, w.y, now());
  };

  const onMove = (e: PointerEvent): void => {
    if (!controller.gestures.has(e.pointerId)) return;
    e.preventDefault();
    // Zwischenpunkte schneller Wischbewegungen mitnehmen (wo unterstützt).
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    if (events.length > 1) {
      for (const ce of events) {
        const w = toWorld(ce);
        controller.move(e.pointerId, w.x, w.y, now());
      }
    } else {
      const w = toWorld(e);
      controller.move(e.pointerId, w.x, w.y, now());
    }
  };

  const onUp = (e: PointerEvent): void => {
    if (!controller.gestures.has(e.pointerId)) return;
    const w = toWorld(e);
    controller.up(e.pointerId, w.x, w.y, now());
  };

  const onCancel = (e: PointerEvent): void => controller.cancel(e.pointerId);

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('lostpointercapture', onCancel);

  return () => {
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('pointercancel', onCancel);
    canvas.removeEventListener('lostpointercapture', onCancel);
  };
}
