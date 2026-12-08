import { describe, expect, it } from 'vitest';
import { computeTutorialFunnel } from '../src/core-framework/telemetry/metrics';
import type { TelemetryRecord } from '../src/core-framework/telemetry/telemetry';
import { clearEvents, connect, createGame, cutTentacle, step } from '../src/games/tendril/engine';
import { LEVELS } from '../src/games/tendril/levels';
import { lossTip, LOSS_TIPS, tipsAtStart, tipsFor } from '../src/games/tendril/tips';
import { generateRunLevel } from '../src/games/tendril/run-levels';
import type { HintBar } from '../src/games/tendril/ui/hint-bar';
import { Tutorial, type StepResult } from '../src/games/tendril/ui/tutorial';
import type { GameState } from '../src/games/tendril/types';

function stubHint() {
  const shown: { text: string; skip: boolean }[] = [];
  const bar = {
    visible: false,
    show(text: string, o: { onSkip?(): void } = {}) {
      shown.push({ text, skip: !!o.onSkip });
      bar.visible = true;
    },
    hide() {
      bar.visible = false;
    },
  };
  return { bar: bar as unknown as HintBar & { visible: boolean }, shown };
}

function setup() {
  const state = createGame(LEVELS[0]!);
  const hint = stubHint();
  const reports: [string, number, StepResult][] = [];
  let done = false;
  const tut = new Tutorial(hint.bar, () => (done = true), (s, i, r) => reports.push([s, i, r]));
  /** Simuliert `seconds` und gibt die Engine-Ereignisse ans Tutorial weiter. */
  const run = (seconds: number) => {
    for (let t = 0; t < seconds * 60 && tut.active; t++) {
      step(state, 1 / 60);
      tut.update(state);
      tut.handleEvents(state, state.events);
      clearEvents(state);
    }
  };
  const act = (fn: (s: GameState) => void) => {
    fn(state);
    tut.handleEvents(state, state.events);
    clearEvents(state);
  };
  return { state, tut, hint, reports, run, act, isDone: () => done };
}

const player = (s: GameState) => s.cells.findIndex((c) => c.owner === 'player');
const nearestNeutral = (s: GameState) => {
  const p = s.cells[player(s)]!;
  let best = -1;
  let d = Infinity;
  s.cells.forEach((c, i) => {
    const x = Math.hypot(c.x - p.x, c.y - p.y) + c.energy * 6;
    if (c.owner === 'neutral' && x < d) {
      d = x;
      best = i;
    }
  });
  return best;
};

describe('Tutorial in Mini-Schritten', () => {
  it('verbinden → erobern → schneiden → angreifen, Gegner wartet bis zum Angriff', () => {
    const { state, tut, hint, reports, run, act, isDone } = setup();
    expect(tut.step).toBe('connect');
    expect(tut.holdEnemy).toBe(true);
    expect(hint.shown[0]).toEqual({ text: expect.stringContaining('Ziehe'), skip: true });

    const target = nearestNeutral(state);
    act((s) => connect(s, player(s), target));
    expect(tut.step).toBe('capture');
    run(30);
    expect(state.cells[target]!.owner).toBe('player');
    expect(tut.step).toBe('cut');
    expect(tut.holdEnemy).toBe(true);

    act((s) => {
      const t = s.tentacles.find((x) => x.owner === 'player')!;
      cutTentacle(s, t.id, 0.5);
    });
    expect(tut.step).toBe('attack');
    expect(tut.holdEnemy).toBe(false);

    const enemy = state.cells.findIndex((c) => c.owner === 'enemy');
    const from = state.cells.reduce((b, c, i) => (c.owner === 'player' && c.energy > state.cells[b]!.energy ? i : b), player(state));
    act((s) => connect(s, from, enemy));
    expect(tut.active).toBe(false);
    expect(isDone()).toBe(true);
    expect(reports.filter((r) => r[2] === 'completed').map((r) => r[0])).toEqual(['connect', 'capture', 'cut', 'attack']);
    expect(reports.filter((r) => r[2] === 'started')).toHaveLength(4);
  });

  it('Spiel steht still, bis der Spieler verbindet, schneidet und angreift', () => {
    const { state, tut, act, run } = setup();
    expect(tut.frozen(state)).toBe(true);
    act((s) => connect(s, player(s), nearestNeutral(s)));
    // Erobern: Das Spiel läuft, damit die Energie fließt.
    expect(tut.frozen(state)).toBe(false);
    run(30);
    expect(tut.step).toBe('cut');
    expect(tut.frozen(state)).toBe(true);
    act((s) => cutTentacle(s, s.tentacles.find((x) => x.owner === 'player')!.id, 0.5));
    // Kurz weiterlaufen, damit der Energiestoß ankommt, dann wieder warten.
    expect(tut.frozen(state)).toBe(false);
    for (let i = 0; i < 90; i++) step(state, 1 / 60);
    expect(tut.frozen(state)).toBe(true);
  });

  it('Zeitgrenze: niemand hängt fest', () => {
    const { tut, reports, run, act, state } = setup();
    act((s) => connect(s, player(s), nearestNeutral(s)));
    // Verbindung sofort wieder einziehen lassen: keine Eroberung → Zeitgrenze
    state.tentacles.length = 0;
    run(31);
    expect(reports).toContainEqual(['capture', 1, 'timeout']);
    expect(tut.step).toBe('cut');
  });

  it('Überspringen beendet das Tutorial und meldet den Schritt', () => {
    const { tut, reports, isDone, hint } = setup();
    tut.skip();
    expect(isDone()).toBe(true);
    expect(tut.active).toBe(false);
    expect(hint.bar.visible).toBe(false);
    expect(reports.at(-1)).toEqual(['connect', 0, 'skipped']);
  });
});

describe('Erklärkarten für neue Objekte', () => {
  it('Titel und Text aus dem Tipp, Hervorhebung zeigt auf die Objekte', async () => {
    const { tipParts, tipTargets, OBJECT_TIPS } = await import('../src/games/tendril/tips');
    const { INTRO_TIP_LEVEL } = await import('../src/games/tendril/campaign');
    expect(tipParts('wall')).toEqual({ title: 'Zellwand', text: expect.stringContaining('Keine Verbindung') });
    const wallLevel = createGame(LEVELS.find((l) => l.id === INTRO_TIP_LEVEL.wall)!);
    expect(tipTargets(wallLevel, 'wall').length).toBe(wallLevel.walls.length);
    const mitoLevel = createGame(LEVELS.find((l) => l.id === INTRO_TIP_LEVEL['kind-mito'])!);
    expect(tipTargets(mitoLevel, 'kind-mito').length).toBeGreaterThan(0);
    // Jedes Einführungs-Level enthält sein Objekt, und jedes Kampagnen-Objekt hat ein Einführungs-Level.
    for (const [id, levelId] of Object.entries(INTRO_TIP_LEVEL)) {
      const st = createGame(LEVELS.find((l) => l.id === levelId)!);
      expect(tipsAtStart(st), `${id} in Level ${levelId}`).toContain(id);
    }
    expect(OBJECT_TIPS.filter((id) => id !== 'kind-nursery' && id !== 'kind-bulwark').every((id) => id in INTRO_TIP_LEVEL)).toBe(true);
  });
});

describe('Tipps', () => {
  it('Angriff auf eine eigene Zelle löst den Abwehr-Tipp aus', () => {
    const state = createGame(LEVELS[0]!);
    const enemy = state.cells.findIndex((c) => c.owner === 'enemy');
    const target = state.cells.findIndex((c) => c.owner === 'player');
    state.cells[enemy]!.energy = 100;
    connect(state, enemy, target);
    const seen = new Set<string>();
    for (let t = 0; t < 60 * 20; t++) {
      step(state, 1 / 60);
      for (const id of tipsFor(state, state.events)) seen.add(id);
      clearEvents(state);
    }
    expect(seen.has('attacked')).toBe(true);
  });

  it('Stufen-Tipp ab 40 Energie, Zelltyp-Tipps beim Start', () => {
    const state = createGame(LEVELS[0]!);
    state.cells.find((c) => c.owner === 'player')!.energy = 39;
    expect(tipsFor(state, [])).not.toContain('tiers');
    state.cells.find((c) => c.owner === 'player')!.energy = 40;
    expect(tipsFor(state, [])).toContain('tiers');
    expect(tipsAtStart(createGame(LEVELS[0]!))).toEqual([]);
    expect(tipsAtStart(createGame(generateRunLevel(1, 0, ['nursery', 'bulwark'])))).toEqual(
      expect.arrayContaining(['kind-nursery', 'kind-bulwark']),
    );
  });

  it('Strategie-Tipp erst ab 2 Niederlagen, dann der Reihe nach', () => {
    expect(lossTip(0)).toBeNull();
    expect(lossTip(1)).toBeNull();
    expect(lossTip(2)).toBe(LOSS_TIPS[0]);
    expect(lossTip(3)).toBe(LOSS_TIPS[1]);
    expect(lossTip(2 + LOSS_TIPS.length)).toBe(LOSS_TIPS[0]);
  });
});

describe('Abbruch-Messung', () => {
  it('zählt je Schritt, wie viele ihn erreichen', () => {
    let t = 0;
    const r = (step: string, index: number, result: string): TelemetryRecord => ({ t: ++t, s: 's', v: 'v', type: 'tutorial_step', p: { step, index, total: 3, result } });
    const records = [
      // Spieler A: alles geschafft
      r('a', 0, 'started'), r('a', 0, 'completed'), r('b', 1, 'started'), r('b', 1, 'completed'), r('c', 2, 'started'), r('c', 2, 'completed'),
      // Spieler B: Zeitgrenze bei b, dann übersprungen
      r('a', 0, 'started'), r('a', 0, 'completed'), r('b', 1, 'started'), r('b', 1, 'timeout'), r('c', 2, 'started'), r('c', 2, 'skipped'),
      // Spieler C: bricht nach dem Start ab
      r('a', 0, 'started'),
    ];
    const f = computeTutorialFunnel(records);
    expect(f.starts).toBe(3);
    expect(f.finished).toBe(1);
    expect(f.skipped).toBe(1);
    expect(f.steps.map((s) => s.reached.value)).toEqual([1, 2 / 3, 2 / 3]);
    expect(f.steps[1]!.timeout).toBe(1);
  });
});
