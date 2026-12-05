/*
 * Vibration über die Vibration API (Android-Browser). iOS Safari unterstützt sie nicht;
 * in einer späteren Capacitor-App kann hier das Haptics-Plugin eingesetzt werden.
 */

export type HapticKind = 'tap' | 'cut' | 'capture' | 'loss' | 'win';

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  cut: 14,
  capture: 24,
  loss: [30, 40, 30],
  win: [20, 50, 20, 50, 40],
};

export class Haptics {
  constructor(public enabled = true) {}

  get supported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  pulse(kind: HapticKind): void {
    if (!this.enabled || !this.supported) return;
    try {
      navigator.vibrate(PATTERNS[kind]);
    } catch {
      // ignorieren
    }
  }
}
