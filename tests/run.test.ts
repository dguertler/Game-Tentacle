import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core-framework/events/event-bus';
import { memoryStore } from '../src/core-framework/storage/key-value';
import { ABILITIES } from '../src/games/tendril/abilities';
import type { TendrilEvents } from '../src/games/tendril/events';
import { ProgressStore } from '../src/games/tendril/progress';
import { generateRunLevel, RUN_STAGES, STAGE_PROFILES } from '../src/games/tendril/run-levels';
import { RunMode } from '../src/games/tendril/run-mode';

describe('Karten-Generator', () => {
  it('erzeugt faire, erreichbare Karten für alle Stufen und viele Seeds', () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (let stage = 0; stage < RUN_STAGES; stage++) {
        const level = generateRunLevel(seed, stage);
        const profile = STAGE_PROFILES[stage]!;
        const cells = level.cells;
        expect(cells.filter((c) => c.owner === 'player').length).toBeGreaterThanOrEqual(1);
        expect(cells.filter((c) => c.owner === 'player').length).toBe(profile.player.length);
        expect(cells.filter((c) => c.owner === 'enemy').length).toBe(profile.enemy.length);
        expect(cells.filter((c) => c.owner === 'neutral').length).toBeGreaterThanOrEqual(2);
        for (const c of cells) {
          expect(c.x).toBeGreaterThanOrEqual(90);
          expect(c.x).toBeLessThanOrEqual(910);
          expect(c.y).toBeGreaterThanOrEqual(90);
          expect(c.y).toBeLessThanOrEqual(1510);
        }
        // Mindestabstand
        for (let i = 0; i < cells.length; i++) {
          for (let j = i + 1; j < cells.length; j++) {
            expect(Math.hypot(cells[i]!.x - cells[j]!.x, cells[i]!.y - cells[j]!.y)).toBeGreaterThanOrEqual(198);
          }
        }
        // Alles erreichbar: Graph mit Kanten ≤ 430 ist zusammenhängend.
        const seen = new Set([0]);
        const queue = [0];
        while (queue.length > 0) {
          const i = queue.pop()!;
          cells.forEach((c, j) => {
            if (!seen.has(j) && Math.hypot(c.x - cells[i]!.x, c.y - cells[i]!.y) <= 430) {
              seen.add(j);
              queue.push(j);
            }
          });
        }
        expect(seen.size).toBe(cells.length);
      }
    }
  });

  it('ist deterministisch und spiegelt die Hauptzellen', () => {
    const a = generateRunLevel(42, 1);
    expect(generateRunLevel(42, 1)).toEqual(a);
    expect(generateRunLevel(43, 1)).not.toEqual(a);
    const p = a.cells.find((c) => c.owner === 'player')!;
    const e = a.cells.find((c) => c.owner === 'enemy')!;
    expect(e.x).toBe(1000 - p.x);
    expect(e.y).toBe(1600 - p.y);
  });
});

function setup() {
  const progress = new ProgressStore(memoryStore());
  const bus = new EventBus<TendrilEvents>();
  const seen: string[] = [];
  bus.onAny((t) => seen.push(t));
  return { progress, bus, seen, mode: new RunMode(progress, bus) };
}

describe('Run-Ablauf', () => {
  it('Sieg → Angebot → Auswahl → nächste Stufe; Fähigkeiten wirken auf die Stufe', () => {
    const { mode, seen, progress } = setup();
    mode.start(7);
    expect(mode.currentStage()!.stage).toBe(0);
    const offer = mode.stageWon();
    expect(offer).not.toBe('finished');
    const options = offer as typeof ABILITIES[number][];
    expect(options).toHaveLength(3);
    expect(mode.snapshot!.awaitingPick).toBe(true);
    // Neuladen würfelt kein neues Angebot.
    expect(mode.offer().map((a) => a.id)).toEqual(options.map((a) => a.id));
    expect(mode.pick('nicht-im-angebot')).toBe(false);
    expect(mode.pick(options[0]!.id)).toBe(true);
    expect(mode.snapshot!.stage).toBe(1);
    expect(mode.inventory().has(options[0]!.id)).toBe(true);
    expect(seen).toEqual(expect.arrayContaining(['run_started', 'run_stage_cleared', 'draft_offered', 'ability_picked']));
    expect(progress.data.run?.picks).toEqual([options[0]!.id]);
  });

  it('Startkapital erhöht die Startenergie der Spielerzellen', () => {
    const { mode, progress } = setup();
    mode.start(3);
    const before = mode.currentStage()!.level.cells.filter((c) => c.owner === 'player').map((c) => c.energy);
    progress.data.run!.inventory = [{ id: 'capital', stacks: 2 }];
    const after = mode.currentStage()!.level.cells.filter((c) => c.owner === 'player').map((c) => c.energy);
    expect(after).toEqual(before.map((e) => Math.min(100, e + 20)));
  });

  it('alle Stufen gewonnen → Run geschafft; Niederlage → Run vorbei', () => {
    const { mode, progress, seen } = setup();
    mode.start(1);
    for (let i = 0; i < RUN_STAGES - 1; i++) {
      const offer = mode.stageWon() as typeof ABILITIES[number][];
      mode.pick(offer[0]!.id);
    }
    expect(mode.stageWon()).toBe('finished');
    expect(mode.active).toBe(false);
    expect(progress.data.runStats).toMatchObject({ started: 1, won: 1, bestStage: 4 });

    mode.start(2);
    mode.stageLost();
    expect(mode.active).toBe(false);
    expect(seen.filter((t) => t === 'run_ended')).toHaveLength(2);
  });

  it('der Run übersteht einen Neustart der App', () => {
    const store = memoryStore();
    const a = new RunMode(new ProgressStore(store), new EventBus<TendrilEvents>());
    a.start(5);
    const offer = a.stageWon() as typeof ABILITIES[number][];
    const b = new RunMode(new ProgressStore(store), new EventBus<TendrilEvents>());
    expect(b.snapshot?.awaitingPick).toBe(true);
    expect(b.offer().map((x) => x.id)).toEqual(offer.map((x) => x.id));
  });
});

describe('Run-Rekord', () => {
  it('meldet einen neuen Rekord nur, wenn mehr Stufen geschafft wurden', () => {
    const { mode } = setup();
    mode.start(1);
    mode.stageWon();
    mode.pick(mode.offer()[0]!.id);
    mode.stageLost();
    expect(mode.lastEnd).toEqual({ result: 'lost', cleared: 1, newRecord: true, runLevel: 1 });
    mode.start(2);
    mode.stageWon();
    mode.pick(mode.offer()[0]!.id);
    mode.stageLost();
    expect(mode.lastEnd?.newRecord).toBe(false);
  });
});
