import { describe, expect, it } from 'vitest';
import { computeDraftStats } from '../../src/core-framework/telemetry/metrics';
import type { TelemetryRecord } from '../../src/core-framework/telemetry/telemetry';

const rec = (type: string, p: object): TelemetryRecord => ({ t: 0, s: 's', v: 'v1', type, p });

describe('Drafting-Auswertung', () => {
  it('Pick-Rate und Run-Siegquote je Fähigkeit', () => {
    const stats = computeDraftStats([
      rec('draft_offered', { options: ['a', 'b', 'c'] }),
      rec('ability_picked', { id: 'a' }),
      rec('draft_offered', { options: ['a', 'b', 'd'] }),
      rec('reroll_used', { stage: 1, left: 0 }),
      rec('ability_picked', { id: 'b' }),
      rec('run_ended', { result: 'won', stage: 4, picks: ['a', 'b'] }),
      rec('draft_offered', { options: ['a', 'c', 'd'] }),
      rec('ability_picked', { id: 'a' }),
      rec('run_ended', { result: 'lost', stage: 2, picks: ['a'] }),
      // Abgebrochene Runs zählen nicht.
      rec('run_ended', { result: 'aborted', stage: 1, picks: ['c'] }),
    ]);
    expect(stats.runs).toBe(2);
    expect(stats.runWinRate).toEqual({ value: 0.5, n: 2 });
    expect(stats.avgStage).toBe(3);
    expect(stats.rerolls).toBe(1);
    const a = stats.abilities.find((x) => x.id === 'a')!;
    expect(a).toMatchObject({ offered: 3, picked: 2 });
    expect(a.pickRate.value).toBeCloseTo(2 / 3);
    expect(a.runWinRate).toEqual({ value: 0.5, n: 2 });
    const c = stats.abilities.find((x) => x.id === 'c')!;
    expect(c).toMatchObject({ offered: 2, picked: 0 });
    expect(c.runWinRate.n).toBe(0);
    // Sortiert nach Anzahl Picks.
    expect(stats.abilities[0]!.id).toBe('a');
  });

  it('kommt mit leeren und kaputten Daten zurecht', () => {
    expect(computeDraftStats([]).avgStage).toBeNull();
    expect(computeDraftStats([rec('draft_offered', { options: 'x' }), rec('run_ended', { result: 'won' })]).runs).toBe(1);
  });
});
