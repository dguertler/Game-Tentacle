import { describe, expect, it, vi } from 'vitest';
import { ConfigStore, merge, type FrameworkConfig } from '../../src/core-framework/config/config-store';
import { memoryStore } from '../../src/core-framework/storage/key-value';

interface Game {
  speed: number;
  tiers: [number, number];
}

const base: FrameworkConfig<Game> = { configVersion: 'v1', features: { pulse: true }, game: { speed: 10, tiers: [1, 2] } };

describe('ConfigStore', () => {
  it('liefert die Basis, solange es keine Overrides gibt', () => {
    const c = new ConfigStore(base, 'cfg', memoryStore());
    expect(c.value).toEqual(base);
    expect(c.version).toBe('v1');
    expect(c.isEnabled('pulse')).toBe(true);
    expect(c.isEnabled('unbekannt')).toBe(false);
    expect(c.hasOverrides).toBe(false);
  });

  it('legt Overrides darüber, speichert sie und meldet Änderungen', () => {
    const kv = memoryStore();
    const c = new ConfigStore(base, 'cfg', kv);
    const fn = vi.fn();
    c.onChange(fn);
    c.applyOverride({ configVersion: 'v1-b', game: { speed: 12 } });
    expect(c.value.game).toEqual({ speed: 12, tiers: [1, 2] });
    expect(c.version).toBe('v1-b');
    expect(fn).toHaveBeenCalledTimes(1);
    expect(new ConfigStore(base, 'cfg', kv).value.game.speed).toBe(12);
    c.resetOverrides();
    expect(c.value).toEqual(base);
    expect(base.game.speed).toBe(10); // Basis bleibt unverändert
  });

  it('ignoriert Overrides mit falschem Typ oder falscher Form', () => {
    const kv = memoryStore({ cfg: JSON.stringify({ game: { speed: 'schnell', tiers: [1, 2, 3] }, features: { neu: true } }) });
    const c = new ConfigStore(base, 'cfg', kv);
    expect(c.value.game).toEqual({ speed: 10, tiers: [1, 2] });
    expect(c.isEnabled('neu')).toBe(true);
    expect(merge(5, Number.NaN)).toBe(5);
  });
});
