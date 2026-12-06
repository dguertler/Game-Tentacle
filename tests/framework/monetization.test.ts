import { describe, expect, it } from 'vitest';
import {
  claimDaily,
  computeMonetizationStats,
  defaultWallet,
  sanitizeWallet,
  spend,
} from '../../src/core-framework/monetization/monetization';
import type { TelemetryRecord } from '../../src/core-framework/telemetry/telemetry';

describe('Geldbörse', () => {
  it('kauft nur mit genug Guthaben und nur einmal', () => {
    const w = { ...defaultWallet(), currency: 200 };
    expect(spend(w, 150, 'a')).toBe(true);
    expect(w).toMatchObject({ currency: 50, owned: ['a'] });
    expect(spend(w, 10, 'a')).toBe(false);
    expect(spend(w, 100, 'b')).toBe(false);
    expect(w.currency).toBe(50);
  });

  it('VIP-Tagesbonus einmal pro Tag und nur mit VIP', () => {
    const w = defaultWallet();
    expect(claimDaily(w, 50, '2026-12-06')).toBe(0);
    w.vip = true;
    expect(claimDaily(w, 50, '2026-12-06')).toBe(50);
    expect(claimDaily(w, 50, '2026-12-06')).toBe(0);
    expect(claimDaily(w, 50, '2026-12-07')).toBe(50);
    expect(w.currency).toBe(100);
  });

  it('prüft gelesene Daten', () => {
    expect(sanitizeWallet({ currency: -5, owned: ['a', 'a', 3], vip: 'ja', lastDaily: 'gestern' })).toEqual({
      currency: 0,
      owned: ['a'],
      vip: false,
      lastDaily: '',
    });
  });
});

describe('Monetarisierungs-Kennzahlen', () => {
  const rec = (type: string, p: object): TelemetryRecord => ({ t: 0, s: 's', v: 'v', type, p });
  it('Annahme- und Abschlussquote je Platzierung, Käufe, Währung', () => {
    const s = computeMonetizationStats([
      rec('ad_offered', { placement: 'xp' }),
      rec('ad_offered', { placement: 'xp' }),
      rec('ad_watched', { placement: 'xp', completed: true }),
      rec('ad_offered', { placement: 'xp' }),
      rec('ad_watched', { placement: 'xp', completed: false }),
      rec('purchase', { productId: 'vip', completed: false }),
      rec('purchase', { productId: 'vip', completed: true }),
      rec('currency_earned', { amount: 20 }),
      rec('currency_spent', { amount: 15 }),
    ]);
    expect(s.placements[0]).toMatchObject({ placement: 'xp', offered: 3, started: 2, completed: 1 });
    expect(s.placements[0]!.takeRate.value).toBeCloseTo(2 / 3);
    expect(s.placements[0]!.completionRate.value).toBe(0.5);
    expect(s.purchases).toEqual([{ productId: 'vip', started: 2, completed: 1 }]);
    expect(s.currencyEarned).toBe(20);
    expect(s.currencySpent).toBe(15);
  });
});
