import { describe, expect, it } from 'vitest';
import {
  adjustmentFor,
  DEFAULT_DDA,
  defaultDda,
  performance,
  recordMatch,
  sanitizeDda,
  type DdaState,
  type MatchSample,
} from '../../src/core-framework/difficulty/difficulty';

const win = (sec = 120, apm = 12): MatchSample => ({ won: true, durationSec: sec, expectedSec: 120, apm });
const loss = (sec = 120, apm = 12): MatchSample => ({ won: false, durationSec: sec, expectedSec: 120, apm });

function play(samples: MatchSample[], state = defaultDda(), wave = true): DdaState {
  return samples.reduce((s, m) => recordMatch(s, m, wave), state);
}

describe('Leistung eines Matches', () => {
  it('Sieg positiv, Niederlage negativ', () => {
    expect(performance(win())).toBeGreaterThan(0);
    expect(performance(loss())).toBeLessThan(0);
  });

  it('schneller Sieg und hohe APM zählen mehr', () => {
    expect(performance(win(60))).toBeGreaterThan(performance(win(180)));
    expect(performance(win(120, 30))).toBeGreaterThan(performance(win(120, 3)));
  });

  it('eine lange, knappe Niederlage ist weniger schlecht als eine schnelle', () => {
    expect(performance(loss(200))).toBeGreaterThan(performance(loss(40)));
  });
});

describe('Spielstärke-Schätzung', () => {
  it('steigt bei Siegen, sinkt bei Niederlagen und bleibt in −1 … 1', () => {
    const strong = play(Array.from({ length: 30 }, () => win(50, 40)));
    expect(strong.skill).toBeGreaterThan(0.6);
    expect(strong.skill).toBeLessThanOrEqual(1);
    const weak = play(Array.from({ length: 30 }, () => loss(40, 2)));
    expect(weak.skill).toBeLessThan(-0.6);
    expect(weak.skill).toBeGreaterThanOrEqual(-1);
  });
});

describe('Anpassung', () => {
  it('bleibt in ±20 %', () => {
    expect(adjustmentFor({ ...defaultDda(), skill: 1 }).strength).toBeCloseTo(DEFAULT_DDA.maxAdjust);
    expect(adjustmentFor({ ...defaultDda(), skill: -1, phase: 'relief' }).strength).toBeCloseTo(-DEFAULT_DDA.maxAdjust);
  });

  it('nach 2 Niederlagen in Folge reagieren Gegner 12 % langsamer, bis zum nächsten Sieg', () => {
    let s = play([loss()]);
    expect(adjustmentFor(s).slowdown).toBe(0);
    s = play([loss()], s);
    expect(adjustmentFor(s).slowdown).toBeCloseTo(0.12);
    s = play([loss()], s);
    expect(adjustmentFor(s).slowdown).toBeCloseTo(0.12);
    s = play([win()], s);
    expect(adjustmentFor(s).slowdown).toBe(0);
  });

  it('Welle: nach 3 Siegen ein härteres Match, danach ein leichteres', () => {
    let s = play([win(), win()]);
    expect(adjustmentFor(s).phase).toBe('normal');
    s = play([win()], s);
    expect(adjustmentFor(s).phase).toBe('peak');
    const base = adjustmentFor({ ...s, phase: 'normal' }).strength;
    expect(adjustmentFor(s).strength).toBeGreaterThan(base);
    s = play([win()], s);
    expect(adjustmentFor(s).phase).toBe('relief');
    expect(adjustmentFor(s).strength).toBeLessThan(adjustmentFor({ ...s, phase: 'normal' }).strength);
    s = play([win()], s);
    expect(adjustmentFor(s).phase).toBe('normal');
  });

  it('ohne Wellen (z. B. im Run) gibt es keine Phasen', () => {
    const s = play([win(), win(), win(), win()], defaultDda(), false);
    expect(s.phase).toBe('normal');
    expect(adjustmentFor({ ...s, phase: 'peak' }, false).phase).toBe('normal');
  });
});

describe('Speichern', () => {
  it('prüft gelesene Daten', () => {
    expect(sanitizeDda(null)).toEqual(defaultDda());
    expect(sanitizeDda({ skill: 5, winStreak: -1, lossStreak: 2, phase: 'x', matches: 3 })).toEqual({
      skill: 1,
      winStreak: 0,
      lossStreak: 2,
      phase: 'normal',
      matches: 3,
    });
  });
});
