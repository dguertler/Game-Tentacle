import { describe, expect, it } from 'vitest';
import { AI_PRESETS } from '../src/games/tendril/ai';
import { tuneAi } from '../src/games/tendril/difficulty';

describe('KI-Anpassung', () => {
  it('stärker = schneller und angriffslustiger, schwächer = umgekehrt', () => {
    const base = AI_PRESETS.medium;
    const up = tuneAi(base, { strength: 0.2, slowdown: 0, phase: 'normal' });
    const down = tuneAi(base, { strength: -0.2, slowdown: 0, phase: 'normal' });
    expect(up.thinkInterval).toBeLessThan(base.thinkInterval);
    expect(up.aggression).toBeGreaterThan(base.aggression);
    expect(down.thinkInterval).toBeGreaterThan(base.thinkInterval);
    expect(down.aggression).toBeLessThan(base.aggression);
  });

  it('Schutz nach Niederlagen verlängert die Bedenkzeit um 12 %', () => {
    const base = AI_PRESETS.hard;
    const slow = tuneAi(base, { strength: 0, slowdown: 0.12, phase: 'normal' });
    expect(slow.thinkInterval).toBeCloseTo(base.thinkInterval * 1.12);
    expect(slow.startDelay).toBeCloseTo(base.startDelay * 1.12);
  });

  it('ein schwerer Gegner bleibt auch maximal abgeschwächt schneller als ein mittlerer', () => {
    const hardWeak = tuneAi(AI_PRESETS.hard, { strength: -0.2, slowdown: 0.12, phase: 'relief' });
    expect(hardWeak.thinkInterval).toBeLessThan(AI_PRESETS.medium.thinkInterval);
  });
});
