import { describe, expect, it } from 'vitest';
import { memoryStore } from '../src/core-framework/storage/key-value';
import { chapterEntries, chapterStars, levelLock } from '../src/games/tendril/campaign';
import { clearEvents, connect, createGame, step } from '../src/games/tendril/engine';
import { BOSS_STARS, CHAPTERS, LEVELS } from '../src/games/tendril/levels';
import { goalStatus, goalText, starsFor } from '../src/games/tendril/objectives';
import { ProgressStore } from '../src/games/tendril/progress';
import type { GameState, LevelDef } from '../src/games/tendril/types';
import { matchXp, XP_RULES } from '../src/games/tendril/xp';

const level = (id: number) => LEVELS.find((l) => l.id === id)!;
const run = (state: GameState, seconds: number) => {
  for (let i = 0; i < seconds * 60 && state.status === 'playing'; i++) {
    step(state, 1 / 60);
    clearEvents(state);
  }
};

describe('Kapitel 1', () => {
  it('hat 8 Level mit eindeutigen IDs, das letzte ist der Boss', () => {
    const c = CHAPTERS[0]!;
    expect(c.levels).toHaveLength(8);
    expect(new Set(c.levels.map((l) => l.id)).size).toBe(8);
    expect(c.levels.at(-1)!.boss).toBe(true);
    expect(c.levels.filter((l) => l.boss)).toHaveLength(1);
    for (const l of c.levels) expect(l.stars, `Level ${l.id}`).toBeDefined();
  });

  it('Halten-Ziele zeigen auf neutrale Zellen', () => {
    for (const l of LEVELS) {
      if (l.goal?.type !== 'hold') continue;
      for (const id of l.goal.cells) expect(l.cells[id]?.owner, `Level ${l.id}`).toBe('neutral');
    }
  });
});

describe('Level-Ziele in der Engine', () => {
  it('Halten: Sieg nach der Haltezeit, Unterbrechung setzt zurück', () => {
    const def: LevelDef = { ...level(4) };
    const state = createGame(def);
    const goal = def.goal!;
    if (goal.type !== 'hold') throw new Error('Level 4 sollte ein Halten-Level sein');
    const target = state.cells[goal.cells[0]!]!;
    target.owner = 'player';
    run(state, goal.seconds / 2);
    expect(state.holdTime).toBeGreaterThan(goal.seconds / 2 - 1);
    target.owner = 'neutral';
    step(state, 1 / 60);
    expect(state.holdTime).toBe(0);
    target.owner = 'player';
    // Gegner würde sonst angreifen – hier ohne KI
    run(state, goal.seconds + 1);
    expect(state.status).toBe('won');
  });

  it('Überleben: Sieg nach Ablauf der Zeit, solange eine eigene Zelle steht', () => {
    const state = createGame(level(6));
    run(state, 71);
    expect(state.status).toBe('won');
    expect(state.time).toBeLessThan(71);
  });

  it('zählt verlorene eigene Zellen', () => {
    const state = createGame({
      id: 99,
      name: 't',
      hint: '',
      difficulty: 'easy',
      cells: [
        { x: 300, y: 800, owner: 'enemy', energy: 100 },
        { x: 600, y: 800, owner: 'player', energy: 2 },
        { x: 800, y: 1200, owner: 'player', energy: 50 },
      ],
    });
    connect(state, 0, 1);
    run(state, 20);
    expect(state.cells[1]!.owner).toBe('enemy');
    expect(state.lost).toBe(1);
  });

  it('HUD-Text für Halten und Überleben, nichts für Erobern', () => {
    expect(goalStatus(createGame(level(1)))).toBeNull();
    expect(goalStatus(createGame(level(4)))!.text).toContain('Halten: 0/1');
    expect(goalStatus(createGame(level(6)))!.text).toContain('1:10');
    expect(goalText(level(7).goal)).toContain('alle 2 markierten Zellen');
  });
});

describe('Sterne', () => {
  const finished = (def: LevelDef, o: { won: boolean; time: number; lost: number; playerCells?: number }): GameState => {
    const s = createGame(def);
    s.status = o.won ? 'won' : 'lost';
    s.time = o.time;
    s.lost = o.lost;
    if (o.playerCells !== undefined) s.cells.forEach((c, i) => (c.owner = i < o.playerCells! ? 'player' : 'enemy'));
    return s;
  };

  it('1 Sieg · 2 Zielzeit · 3 zusätzlich wenige Verluste', () => {
    const d = level(2); // Zielzeit 140 s, höchstens 1 verloren
    expect(starsFor(d, finished(d, { won: false, time: 50, lost: 0 })).count).toBe(0);
    expect(starsFor(d, finished(d, { won: true, time: 200, lost: 0 })).count).toBe(1);
    expect(starsFor(d, finished(d, { won: true, time: 100, lost: 3 })).count).toBe(2);
    expect(starsFor(d, finished(d, { won: true, time: 100, lost: 1 })).count).toBe(3);
    // Der dritte Stern nur zusammen mit dem zweiten
    expect(starsFor(d, finished(d, { won: true, time: 200, lost: 0 })).count).toBe(1);
  });

  it('Überleben: zweiter Stern über Zellen am Ende', () => {
    const d = level(6);
    expect(starsFor(d, finished(d, { won: true, time: 70, lost: 0, playerCells: 2 })).count).toBe(1);
    expect(starsFor(d, finished(d, { won: true, time: 70, lost: 1, playerCells: 3 })).count).toBe(3);
  });

  it('nur Verbesserungen zählen, neue Sterne bringen XP', () => {
    const p = new ProgressStore(memoryStore());
    expect(p.recordStars(1, 2)).toBe(2);
    expect(p.recordStars(1, 1)).toBe(0);
    expect(p.recordStars(1, 3)).toBe(1);
    expect(p.starsOf(1)).toBe(3);
    const lines = matchXp({ won: true, captures: 0, seconds: 100, firstClear: false, newStars: 2 });
    expect(lines.find((l) => l.label.startsWith('Neue Sterne'))!.amount).toBe(2 * XP_RULES.star);
  });
});

describe('Freischaltung', () => {
  it('nächstes Level nach dem vorherigen, Boss erst mit genug Sternen', () => {
    const p = new ProgressStore(memoryStore());
    expect(levelLock(p, level(1)).unlocked).toBe(true);
    expect(levelLock(p, level(2)).unlocked).toBe(false);
    for (let id = 1; id <= 7; id++) {
      p.recordWin(id, 999);
      p.recordStars(id, 1);
    }
    expect(chapterStars(p, 1)).toBe(7);
    const boss = levelLock(p, level(8));
    expect(boss.unlocked).toBe(false);
    expect(boss.reason).toContain(String(BOSS_STARS));
    p.recordStars(2, 3);
    p.recordStars(3, 3);
    expect(chapterStars(p, 1)).toBeGreaterThanOrEqual(BOSS_STARS);
    expect(levelLock(p, level(8)).unlocked).toBe(true);
    const entry = chapterEntries(p)[0]!;
    expect(entry.maxStars).toBe(24);
    expect(entry.levels[1]!.stars).toBe(3);
  });
});

describe('Startseite: Weiter-Karte und Sporen-Preisanker', () => {
  it('schlägt das erste offene, ungeschaffte Level vor, danach fehlende Sterne', async () => {
    const { nextLevel } = await import('../src/games/tendril/campaign');
    const entry = (id: number, unlocked: boolean, completed: boolean, stars: number) =>
      ({ level: { id, name: `L${id}` }, unlocked, completed, stars, goal: '', goalIcon: '' }) as never;
    const chapter = (levels: never[]) => [{ id: 1, name: 'K1', theme: '', stars: 0, maxStars: 9, levels }];
    expect(nextLevel(chapter([entry(1, true, true, 3), entry(2, true, false, 0), entry(3, false, false, 0)]))?.entry).toMatchObject({ level: { id: 2 } });
    const replay = nextLevel(chapter([entry(1, true, true, 3), entry(2, true, true, 1)]));
    expect(replay?.replay).toBe(true);
    expect(replay?.entry).toMatchObject({ level: { id: 2 } });
    expect(nextLevel(chapter([entry(1, true, true, 3)]))?.entry).toMatchObject({ level: { id: 1 } });
  });

  it('markiert das Paket mit den meisten Sporen pro Euro als besten Wert', async () => {
    const { packValues, priceValue, SPORE_PACKS } = await import('../src/games/tendril/shop');
    expect(priceValue('4,99 €')).toBeCloseTo(4.99);
    const v = packValues(SPORE_PACKS);
    expect(v.best).toBe('spores_large');
    expect(v.bonus).toEqual({ spores_small: 0, spores_large: 20 });
    expect(packValues([{ id: 'a', price: '1 €', amount: 100 }]).best).toBeNull();
  });
});
