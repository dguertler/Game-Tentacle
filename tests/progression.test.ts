import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core-framework/events/event-bus';
import { xpForLevel } from '../src/core-framework/progression/progression';
import { memoryStore } from '../src/core-framework/storage/key-value';
import { ABILITIES } from '../src/games/tendril/abilities';
import type { TendrilEvents } from '../src/games/tendril/events';
import { ProgressStore } from '../src/games/tendril/progress';
import { generateRunLevel, RUN_STAGES } from '../src/games/tendril/run-levels';
import { RunMode } from '../src/games/tendril/run-mode';
import {
  ACCOUNT_CURVE,
  abilityPool,
  cellKinds,
  RUN_CURVE,
  SKINS,
  skinUnlocked,
  UNLOCKS,
} from '../src/games/tendril/unlocks';
import { matchXp, total, XP_RULES } from '../src/games/tendril/xp';

function setup(accountLevel = 1) {
  const progress = new ProgressStore(memoryStore());
  progress.data.accountXp = xpForLevel(ACCOUNT_CURVE, accountLevel);
  const bus = new EventBus<TendrilEvents>();
  const seen: string[] = [];
  bus.onAny((type) => seen.push(String(type)));
  return { progress, bus, seen, mode: new RunMode(progress, bus) };
}

describe('XP-Quellen', () => {
  it('Sieg, Übernahmen, schneller Sieg und Erstabschluss', () => {
    const lines = matchXp({ won: true, captures: 5, seconds: 60, firstClear: true });
    expect(total(lines)).toBe(XP_RULES.win + 5 * XP_RULES.capture + XP_RULES.fastWin + XP_RULES.firstClear);
  });

  it('auch eine Niederlage bringt XP, aber keine Sieg-Boni', () => {
    const lines = matchXp({ won: false, captures: 2, seconds: 30, firstClear: true });
    expect(total(lines)).toBe(XP_RULES.loss + 2 * XP_RULES.capture);
  });

  it('Übernahmen sind gedeckelt', () => {
    const lines = matchXp({ won: true, captures: 100, seconds: 200, firstClear: false });
    expect(total(lines)).toBe(XP_RULES.win + XP_RULES.captureCap * XP_RULES.capture);
  });

  it('die Kurve passt zum Plan: Level 2 nach etwa 2 Matches, Level 10 nach etwa 30–40', () => {
    const typical = 60; // typischer Sieg mit ein paar Übernahmen
    expect(xpForLevel(ACCOUNT_CURVE, 2) / typical).toBeLessThanOrEqual(2);
    const toTen = xpForLevel(ACCOUNT_CURVE, 10) / typical;
    expect(toTen).toBeGreaterThan(25);
    expect(toTen).toBeLessThan(45);
  });
});

describe('Freischaltungen von Tendril', () => {
  it('jede Freischaltung verweist auf etwas, das es gibt', () => {
    for (const u of UNLOCKS) {
      if (u.kind === 'ability') expect(ABILITIES.some((a) => a.id === u.id)).toBe(true);
      if (u.kind === 'skin') expect(SKINS.some((s) => s.id === u.id)).toBe(true);
      if (u.kind === 'cell') expect(['nursery', 'bulwark']).toContain(u.id);
    }
  });

  it('der Fähigkeiten-Pool wächst mit dem Konto-Level', () => {
    expect(abilityPool(1)).toHaveLength(10);
    expect(abilityPool(1).map((a) => a.id)).not.toContain('chain');
    expect(abilityPool(7).map((a) => a.id)).toContain('chain');
    expect(abilityPool(10)).toHaveLength(ABILITIES.length);
  });

  it('Skins und Zelltypen', () => {
    expect(skinUnlocked('teal', 1)).toBe(true);
    expect(skinUnlocked('indigo', 1)).toBe(false);
    expect(skinUnlocked('indigo', 2)).toBe(true);
    expect(skinUnlocked('nope', 99)).toBe(false);
    expect(cellKinds(3)).toEqual([]);
    expect(cellKinds(4)).toEqual(['nursery']);
    expect(cellKinds(8)).toEqual(['nursery', 'bulwark']);
  });

  it('gesperrte Fähigkeiten werden nie angeboten', () => {
    const locked = new Set(ABILITIES.filter((a) => !abilityPool(1).includes(a)).map((a) => a.id));
    for (let seed = 1; seed <= 40; seed++) {
      const { mode } = setup(1);
      mode.start(seed);
      for (let i = 0; i < RUN_STAGES - 1; i++) {
        const offer = mode.stageWon();
        if (offer === 'finished') break;
        for (const a of offer) expect(locked.has(a.id)).toBe(false);
        mode.pick(offer[0]!.id);
      }
    }
  });
});

describe('Run-Level und Reroll-Marken', () => {
  it('jeder Run-Level-Aufstieg gibt eine Marke', () => {
    const { mode, seen } = setup();
    mode.start(1);
    const r = mode.addXp(xpForLevel(RUN_CURVE, 3));
    expect(r?.tokens).toBe(2);
    expect(mode.snapshot?.rerolls).toBe(2);
    expect(seen.filter((t) => t === 'level_up')).toHaveLength(2);
    expect(mode.addXp(1)?.tokens).toBe(0);
  });

  it('Neu würfeln verbraucht eine Marke und bleibt nach einem Neustart erhalten', () => {
    const store = memoryStore();
    const progress = new ProgressStore(store);
    const bus = new EventBus<TendrilEvents>();
    const seen: string[] = [];
    bus.onAny((t) => seen.push(String(t)));
    const mode = new RunMode(progress, bus);
    mode.start(3);
    expect(mode.reroll()).toBeNull(); // kein offenes Angebot
    mode.addXp(xpForLevel(RUN_CURVE, 2));
    const first = (mode.stageWon() as typeof ABILITIES[number][]).map((a) => a.id);
    const rerolled = mode.reroll()!.map((a) => a.id);
    expect(mode.snapshot?.rerolls).toBe(0);
    expect(mode.reroll()).toBeNull(); // keine Marke mehr
    expect(seen).toContain('reroll_used');
    expect(first).toHaveLength(3);
    // Neustart: dasselbe (neu gewürfelte) Angebot, keine Marke zurück.
    const again = new RunMode(new ProgressStore(store), new EventBus<TendrilEvents>());
    expect(again.offer().map((a) => a.id)).toEqual(rerolled);
    expect(again.snapshot?.rerolls).toBe(0);
  });

  it('das Run-Ende merkt sich das erreichte Run-Level', () => {
    const { mode } = setup();
    mode.start(1);
    mode.addXp(xpForLevel(RUN_CURVE, 2) + 5);
    mode.stageLost();
    expect(mode.lastEnd?.runLevel).toBe(2);
  });
});

describe('Zelltypen auf Run-Karten', () => {
  it('ohne Freischaltung gibt es keine besonderen Zellen', () => {
    expect(generateRunLevel(7, 1).cells.every((c) => (c.kind ?? 'normal') === 'normal')).toBe(true);
  });

  it('je Typ genau ein neutrales, gespiegeltes Paar – die Karte bleibt sonst gleich', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (let stage = 0; stage < RUN_STAGES; stage++) {
        const plain = generateRunLevel(seed, stage);
        const level = generateRunLevel(seed, stage, ['nursery', 'bulwark']);
        expect(level.cells.map(({ x, y, owner, energy }) => ({ x, y, owner, energy }))).toEqual(
          plain.cells.map(({ x, y, owner, energy }) => ({ x, y, owner, energy })),
        );
        for (const kind of ['nursery', 'bulwark'] as const) {
          const cells = level.cells.filter((c) => c.kind === kind);
          expect(cells).toHaveLength(2);
          expect(cells.every((c) => c.owner === 'neutral')).toBe(true);
          expect(cells[0]!.x + cells[1]!.x).toBe(1000);
          expect(cells[0]!.y + cells[1]!.y).toBe(1600);
        }
      }
    }
  });
});

describe('Belohnungen im Run', () => {
  it('Gratis-Reroll einmal pro Auswahl, zusätzlich zu Marken', () => {
    const { mode } = setup();
    mode.start(4);
    expect(mode.bonusRerollAvailable).toBe(false); // keine offene Auswahl
    mode.stageWon();
    expect(mode.bonusRerollAvailable).toBe(true);
    expect(mode.reroll(true)).not.toBeNull();
    expect(mode.bonusRerollAvailable).toBe(false);
    expect(mode.reroll(true)).toBeNull();
    mode.pick(mode.offer()[0]!.id);
    mode.stageWon();
    expect(mode.bonusRerollAvailable).toBe(true);
  });

  it('zweite Chance einmal pro Run; danach endet der Run bei einer Niederlage', () => {
    const { mode, seen } = setup();
    mode.start(4);
    expect(mode.secondChanceAvailable).toBe(true);
    expect(mode.useSecondChance()).toBe(true);
    expect(mode.active).toBe(true);
    expect(mode.snapshot?.stage).toBe(0);
    expect(mode.secondChanceAvailable).toBe(false);
    expect(mode.useSecondChance()).toBe(false);
    expect(seen).toContain('second_chance_used');
  });
});
