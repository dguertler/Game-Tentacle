import { describe, expect, it } from 'vitest';
import { Inventory } from '../src/core-framework/inventory/inventory';
import { ABILITIES, resolveModifiers, type AbilityTag } from '../src/games/tendril/abilities';
import { capacityOf, connect, cutTentacle, defaultModifiers, effectiveEnergy, findCuts } from '../src/games/tendril/engine';
import { tentacleEnergy } from '../src/games/tendril/rules';
import type { Modifiers } from '../src/games/tendril/types';
import { cell, game, run, runUntil } from './helpers';

const mods = (patch: Partial<Modifiers>): Modifiers => ({ ...defaultModifiers(), ...patch });
const inv = (...ids: string[]) => {
  const i = new Inventory<AbilityTag>(ABILITIES);
  for (const id of ids) i.add(id);
  return i;
};

/** Spieler (100) greift eine Gegnerzelle an; liefert deren Energieverlust nach `seconds`. */
function attackLoss(defender: Partial<Modifiers>, seconds = 6, enemyEnergy = 60): number {
  const s = game([cell(0, 0, 'player', 100), cell(300, 0, 'enemy', enemyEnergy), cell(900, 1500, 'enemy', 10)], {
    enemy: mods(defender),
  });
  const t = s.tentacles;
  connect(s, 0, 1);
  runUntil(s, () => t[0]?.state === 'attached');
  const before = s.cells[1]!.energy;
  run(s, seconds);
  return before - s.cells[1]!.energy;
}

describe('Fähigkeiten → Regeln', () => {
  it('resolveModifiers setzt Wirkungen und Synergien', () => {
    expect(resolveModifiers(inv())).toEqual(defaultModifiers());
    const m = resolveModifiers(inv('blade', 'blade', 'splinter'));
    // Klinge ×2 (1,3²) und Cut-Synergie Stufe 2 (+15 %), dazu Lähmung
    expect(m.burst).toBeCloseTo(1.3 * 1.3 * 1.15);
    expect(m.cutStun).toBe(2);
    expect(m.splinter).toBe(0.3);
    const d = resolveModifiers(inv('membrane', 'fortress'));
    expect(d.damageTaken).toBeCloseTo(0.75 * 0.9);
    expect(d.fortress).toBe(0.5);
    expect(resolveModifiers(inv('arm')).extraArm).toBe(true);
  });
});

describe('Fähigkeiten in der Engine', () => {
  it('Start-Schild blockt Schaden in den ersten Sekunden', () => {
    const plain = attackLoss({}, 6, 20);
    const shielded = attackLoss({ shieldSeconds: 30 }, 6, 20);
    expect(plain).toBeGreaterThan(3);
    // Mit Schild regeneriert die Zelle nur (Verlust ≤ 0).
    expect(shielded).toBeLessThanOrEqual(0);
  });

  it('Membran und Festung verringern den Schaden', () => {
    const plain = attackLoss({}, 6, 20);
    const membrane = attackLoss({ damageTaken: 0.5 }, 6, 20);
    expect(plain).toBeGreaterThan(3);
    expect(membrane).toBeLessThan(plain * 0.8);
    const fortressHigh = attackLoss({ fortress: 0.5 }, 3, 95);
    const plainHigh = attackLoss({}, 3, 95);
    expect(fortressHigh).toBeLessThan(plainHigh);
  });

  it('Energie-Vampir gibt der angreifenden Zelle einen Teil zurück', () => {
    const setup = (vampire: number) => {
      const s = game([cell(0, 0, 'player', 50), cell(300, 0, 'enemy', 90), cell(900, 1500, 'enemy', 10)], {
        player: mods({ vampire }),
      });
      connect(s, 0, 1);
      runUntil(s, () => s.tentacles[0]?.state === 'attached');
      const start = s.cells[0]!.energy;
      run(s, 5);
      return s.cells[0]!.energy - start;
    };
    expect(setup(0)).toBeCloseTo(0, 5); // Quelle wächst mit Verbindung nicht
    expect(setup(0.25)).toBeGreaterThan(1);
  });

  it('günstigere Verbindungen: Kosten, Erstattung und effektive Energie passen zusammen', () => {
    const s = game([cell(0, 0, 'player', 50), cell(500, 0, 'neutral', 30), cell(900, 1500, 'enemy', 10)], {
      player: mods({ cost: 0.5 }),
    });
    connect(s, 0, 1);
    runUntil(s, () => s.tentacles[0]?.state === 'attached');
    // 500 Einheiten kosten normal 20, mit Rabatt 10 – so viel steckt in der Verbindung.
    expect(effectiveEnergy(s, s.cells[0]!) - s.cells[0]!.energy).toBeCloseTo(10, 5);
    cutTentacle(s, s.tentacles[0]!.id, 1); // am Ziel kappen: alles kommt zurück
    runUntil(s, () => s.tentacles.length === 0);
    expect(s.cells[0]!.energy).toBeGreaterThan(49);
    expect(tentacleEnergy(500) * 0.5).toBeCloseTo(10);
  });

  it('Cut-Stoß wird verstärkt, Splitter trifft die Nachbarzelle, Lähmung stoppt den Fluss', () => {
    const s = game(
      [cell(0, 0, 'player', 80), cell(500, 0, 'enemy', 95), cell(700, 300, 'enemy', 50), cell(900, 1500, 'enemy', 10)],
      { player: mods({ burst: 2, splinter: 0.3, cutStun: 2 }) },
    );
    connect(s, 0, 1);
    runUntil(s, () => s.tentacles[0]?.state === 'attached');
    const neighbour = s.cells[2]!.energy;
    cutTentacle(s, s.tentacles[0]!.id, 0);
    runUntil(s, () => s.events.some((e) => e.type === 'burst-hit'), 3);
    const hit = s.events.find((e) => e.type === 'burst-hit');
    expect(hit && 'amount' in hit ? hit.amount : 0).toBeCloseTo(2 * tentacleEnergy(500), 0);
    expect(s.events.some((e) => e.type === 'splinter')).toBe(true);
    expect(s.cells[2]!.energy).toBeLessThan(neighbour - 5);
    expect(s.cells[1]!.stunUntil).toBeGreaterThan(s.time);
  });

  it('Sabotage: gegnerische Verbindungen kappen, ihr äußerer Teil verfällt', () => {
    const s = game([cell(0, 0, 'player', 50), cell(400, 0, 'enemy', 80), cell(900, 1500, 'enemy', 10)]);
    connect(s, 1, 0);
    runUntil(s, () => s.tentacles[0]?.state === 'attached');
    const enemyT = s.tentacles[0]!;
    // Ohne Fähigkeit: kein Treffer, kein Kappen.
    expect(findCuts(s, 200, -50, 200, 50, 'player')).toHaveLength(0);
    expect(cutTentacle(s, enemyT.id, 0.5, 'player')).toBe(false);
    s.mods.player = mods({ sabotage: true });
    const hits = findCuts(s, 200, -50, 200, 50, 'player');
    expect(hits).toHaveLength(1);
    const playerBefore = s.cells[0]!.energy;
    expect(cutTentacle(s, enemyT.id, hits[0]!.fraction, 'player')).toBe(true);
    run(s, 2);
    expect(s.bursts).toHaveLength(0);
    // Kein Stoß traf den Spieler (er regeneriert nur).
    expect(s.cells[0]!.energy).toBeGreaterThanOrEqual(playerBefore);
  });

  it('Kettenblitz trifft nach einer Übernahme die nächste fremde Zelle', () => {
    const s = game(
      [cell(0, 0, 'player', 100), cell(300, 0, 'neutral', 2), cell(600, 0, 'neutral', 30), cell(900, 1500, 'enemy', 10)],
      { player: mods({ chainLightning: 10 }) },
    );
    connect(s, 0, 1);
    runUntil(s, () => s.cells[1]!.owner === 'player', 10);
    expect(s.events.some((e) => e.type === 'lightning')).toBe(true);
    expect(s.cells[2]!.energy).toBeCloseTo(20, 5);
  });

  it('Vierter Arm: volle Zellen halten 4 Verbindungen', () => {
    const s = game([cell(500, 500, 'player', 100), cell(900, 1500, 'enemy', 10)]);
    expect(capacityOf(s, s.cells[0]!)).toBe(3);
    s.mods.player = mods({ extraArm: true });
    expect(capacityOf(s, s.cells[0]!)).toBe(4);
  });
});
