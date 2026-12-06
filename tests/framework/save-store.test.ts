import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../src/core-framework/storage/key-value';
import { SaveStore, type CloudSaveAdapter, type SaveEnvelope, type SaveSchema } from '../../src/core-framework/storage/save-store';

interface V3 {
  coins: number;
  name: string;
}

const schema: SaveSchema<V3> = {
  key: 'test:save',
  version: 3,
  defaults: () => ({ coins: 0, name: 'neu' }),
  sanitize: (raw) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    return {
      coins: typeof r.coins === 'number' && r.coins >= 0 ? r.coins : 0,
      name: typeof r.name === 'string' ? r.name : 'neu',
    };
  },
  migrations: {
    // v1 → v2: „gold“ heißt jetzt „coins“
    1: (d) => ({ coins: (d as { gold: number }).gold }),
    // v2 → v3: Name ergänzt
    2: (d) => ({ ...(d as object), name: 'migriert' }),
  },
  legacy: [{ key: 'test:old', version: 1 }],
};

describe('SaveStore', () => {
  it('startet mit Standardwerten und speichert mit Umschlag', () => {
    const kv = memoryStore();
    const s = new SaveStore(schema, kv, () => 1000);
    expect(s.data).toEqual({ coins: 0, name: 'neu' });
    s.data.coins = 5;
    s.save();
    expect(JSON.parse(kv.data['test:save']!)).toEqual({ schemaVersion: 3, savedAt: 1000, data: { coins: 5, name: 'neu' } });
    expect(new SaveStore(schema, kv).data.coins).toBe(5);
  });

  it('migriert ältere Versionen Schritt für Schritt', () => {
    const kv = memoryStore({ 'test:save': JSON.stringify({ schemaVersion: 1, savedAt: 1, data: { gold: 7 } }) });
    expect(new SaveStore(schema, kv).data).toEqual({ coins: 7, name: 'migriert' });
  });

  it('übernimmt rohe Daten von einem alten Schlüssel und sichert sie neu', () => {
    const kv = memoryStore({ 'test:old': JSON.stringify({ gold: 3 }) });
    const s = new SaveStore(schema, kv, () => 50);
    expect(s.data).toEqual({ coins: 3, name: 'migriert' });
    expect(JSON.parse(kv.data['test:save']!).schemaVersion).toBe(3);
  });

  it('ignoriert Stände aus einer neueren Version und kaputte Daten', () => {
    const newer = memoryStore({ 'test:save': JSON.stringify({ schemaVersion: 9, savedAt: 1, data: { coins: 99 } }) });
    expect(new SaveStore(schema, newer).data.coins).toBe(0);
    const broken = memoryStore({ 'test:save': '{kaputt' });
    expect(new SaveStore(schema, broken).data.coins).toBe(0);
    const evil = memoryStore({ 'test:save': JSON.stringify({ schemaVersion: 3, savedAt: 1, data: { coins: -5 } }) });
    expect(new SaveStore(schema, evil).data.coins).toBe(0);
  });

  it('gleicht mit der Cloud ab: der neuere Stand gewinnt', async () => {
    let remote: SaveEnvelope | null = { schemaVersion: 2, savedAt: 500, data: { coins: 40 } };
    const cloud: CloudSaveAdapter = {
      pull: async () => remote,
      push: async (_k, env) => {
        remote = env;
      },
    };
    const s = new SaveStore(schema, memoryStore(), () => 100);
    expect(await s.sync(cloud)).toBe('pulled');
    expect(s.data).toEqual({ coins: 40, name: 'migriert' });

    const later = new SaveStore(schema, memoryStore(), () => 900);
    later.data.coins = 1;
    later.save();
    expect(await later.sync(cloud)).toBe('pushed');
    expect(remote?.savedAt).toBe(900);
  });
});
