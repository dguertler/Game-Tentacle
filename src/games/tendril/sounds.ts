/*
 * Klang-Rezepte von Tendril für den Framework-Synthesizer.
 */
import { Synth, type SoundRecipe } from '../../core-framework/feedback/synth';

export type SoundName =
  | 'connect'
  | 'attach'
  | 'reject'
  | 'cut'
  | 'burst'
  | 'capture-good'
  | 'capture-bad'
  | 'win'
  | 'lose'
  | 'click'
  | 'star'
  | 'coin';

const RECIPES: Record<SoundName, SoundRecipe> = {
  click: (v) => v.tone(0, 'sine', 880, 880, 0.04, 0.05),
  star: (v) => {
    v.tone(0, 'triangle', 988, 1319, 0.12, 0.12);
    v.tone(0.05, 'sine', 1976, 1976, 0.1, 0.04);
  },
  coin: (v) => v.tone(0, 'sine', 1568, 2093, 0.06, 0.06),
  connect: (v) => v.tone(0, 'sine', 480, 760, 0.1, 0.09),
  attach: (v) => v.tone(0, 'triangle', 700, 640, 0.06, 0.05),
  reject: (v) => v.tone(0, 'square', 150, 120, 0.08, 0.04),
  cut: (v) => {
    v.whoosh(0, 2600, 500, 0.13, 0.22);
    v.tone(0, 'triangle', 1200, 300, 0.07, 0.05);
  },
  burst: (v) => v.tone(0, 'sine', 190, 80, 0.16, 0.18),
  'capture-good': (v) => {
    v.tone(0, 'triangle', 523, 523, 0.12, 0.1);
    v.tone(0.07, 'triangle', 784, 784, 0.16, 0.1);
  },
  'capture-bad': (v) => v.tone(0, 'sawtooth', 330, 220, 0.22, 0.05, 900),
  win: (v) => [523, 659, 784, 1047].forEach((f, i) => v.tone(i * 0.11, 'triangle', f, f, 0.22, 0.11)),
  lose: (v) => [392, 330, 262].forEach((f, i) => v.tone(i * 0.16, 'sawtooth', f, f * 0.97, 0.26, 0.05, 1200)),
};

const GAPS: Partial<Record<SoundName, number>> = { coin: 0.05, attach: 0.06, burst: 0.05, cut: 0.04, 'capture-good': 0.08 };

export function createSounds(enabled: boolean): Synth<SoundName> {
  return new Synth(RECIPES, GAPS, { volume: 0.55 }, enabled);
}
