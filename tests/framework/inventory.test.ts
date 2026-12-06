import { describe, expect, it } from 'vitest';
import {
  createOffer,
  Inventory,
  nextPity,
  type AbilityDef,
  type DraftConfig,
} from '../../src/core-framework/inventory/inventory';
import { createRng } from '../../src/core-framework/util/random';

type Tag = 'a' | 'b';
const catalog: AbilityDef<Tag>[] = [
  { id: 'c1', name: 'C1', description: '', rarity: 'common', tags: ['a'], maxStacks: 2 },
  { id: 'c2', name: 'C2', description: '', rarity: 'common', tags: ['b'] },
  { id: 'c3', name: 'C3', description: '', rarity: 'common', tags: ['a'] },
  { id: 'r1', name: 'R1', description: '', rarity: 'rare', tags: ['a', 'b'] },
  { id: 'e1', name: 'E1', description: '', rarity: 'epic', tags: ['b'] },
  { id: 'l1', name: 'L1', description: '', rarity: 'legendary', tags: ['a'] },
];
const onlyCommon: DraftConfig = { choices: 3, weights: { common: 1, rare: 0, epic: 0, legendary: 0 }, pityThreshold: 7 };

describe('Inventar', () => {
  it('stapelt bis maxStacks und zählt Tags samt Synergie-Stufe', () => {
    const inv = new Inventory(catalog);
    expect(inv.add('c1')).toBe(true);
    expect(inv.add('c1')).toBe(true);
    expect(inv.add('c1')).toBe(false);
    expect(inv.add('unbekannt')).toBe(false);
    expect(inv.tagCount('a')).toBe(2);
    expect(inv.synergyLevel('a')).toBe(1);
    inv.add('r1');
    expect(inv.synergyLevel('a')).toBe(2);
    expect(inv.synergyLevel('b')).toBe(0);
    expect(new Inventory(catalog, inv.toJSON()).stacks('c1')).toBe(2);
  });

  it('übernimmt gespeicherte Einträge nur gültig', () => {
    const inv = new Inventory(catalog, [{ id: 'c2', stacks: 5 }, { id: 'x', stacks: 1 }, { id: 'c3', stacks: 0 }]);
    expect(inv.toJSON()).toEqual([{ id: 'c2', stacks: 1 }]);
  });
});

describe('Drafting', () => {
  it('bietet 3 verschiedene, noch verfügbare Fähigkeiten an', () => {
    const inv = new Inventory(catalog);
    inv.add('c2');
    for (let seed = 0; seed < 50; seed++) {
      const offer = createOffer(catalog, inv, 0, createRng(seed));
      const ids = offer.options.map((a) => a.id);
      expect(ids).toHaveLength(3);
      expect(new Set(ids).size).toBe(3);
      expect(ids).not.toContain('c2');
    }
  });

  it('weicht aus, wenn eine Seltenheit leer ist', () => {
    const inv = new Inventory(catalog);
    inv.add('c1');
    inv.add('c1');
    inv.add('c2');
    inv.add('c3');
    const offer = createOffer(catalog, inv, 0, createRng(1), onlyCommon);
    expect(offer.options.map((a) => a.id).sort()).toEqual(['e1', 'l1', 'r1']);
  });

  it('Pity-Timer: spätestens nach 7 Auswahlen ohne Episch/Legendär ist eines garantiert', () => {
    const inv = new Inventory(catalog);
    let pity = 0;
    for (let i = 0; i < 6; i++) {
      const offer = createOffer(catalog, inv, pity, createRng(i), onlyCommon);
      expect(offer.pityTriggered).toBe(false);
      pity = nextPity(pity, offer);
    }
    expect(pity).toBe(6);
    const offer = createOffer(catalog, inv, pity, createRng(99), onlyCommon);
    expect(offer.pityTriggered).toBe(true);
    expect(offer.options.some((a) => a.rarity === 'epic' || a.rarity === 'legendary')).toBe(true);
    expect(nextPity(pity, offer)).toBe(0);
  });

  it('verteilt Seltenheiten ungefähr nach Gewicht', () => {
    const inv = new Inventory(catalog);
    let common = 0;
    let total = 0;
    for (let seed = 0; seed < 400; seed++) {
      const cfg: DraftConfig = { choices: 1, weights: { common: 60, rare: 27, epic: 10, legendary: 3 }, pityThreshold: 99 };
      const [a] = createOffer(catalog, inv, 0, createRng(seed), cfg).options;
      total++;
      if (a?.rarity === 'common') common++;
    }
    expect(common / total).toBeGreaterThan(0.5);
    expect(common / total).toBeLessThan(0.7);
  });
});
