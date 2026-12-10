import { describe, expect, it } from 'vitest';
import { memoryStore } from '../src/core-framework/storage/key-value';
import { chapterEntries, chapterStars, levelLock } from '../src/games/tendril/campaign';
import { FINALE_DURATION, canConnect, clearEvents, connect, createGame, step } from '../src/games/tendril/engine';
import { BOSS_STARS, CHAPTERS, LEVELS, levelNumber } from '../src/games/tendril/levels';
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
  it('hat 24 Level mit eindeutigen IDs, das letzte ist der Boss', () => {
    const c = CHAPTERS[0]!;
    expect(c.levels).toHaveLength(24);
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
    expect(c.levels.at(-1)!.boss).toBe(true);
    expect(c.levels.filter((l) => l.boss)).toHaveLength(1);
    for (const l of c.levels) expect(l.stars, `Level ${l.id}`).toBeDefined();
    // Die alten Level behalten ihre IDs (Speicherstände), angezeigt wird die Position.
    expect(c.levels[0]!.id).toBe(1);
    expect(levelNumber(8)).toBe(24);
    expect(levelNumber(9)).toBe(25);
  });

  it('Sägezahn: vier Blöcke à 6, jeder mit einer Prüfung und einer Verschnaufpause danach', () => {
    const c = CHAPTERS[0]!.levels;
    for (let b = 0; b < 4; b++) {
      const block = c.slice(b * 6, b * 6 + 6);
      const peak = block.findIndex((l) => l.boss || l.difficulty === 'hard' || (b === 0 && l.difficulty === 'medium'));
      expect(peak, `Block ${b + 1}`).toBeGreaterThanOrEqual(0);
      if (b < 3) expect(block.some((l, i) => i > peak && l.difficulty === 'easy'), `Block ${b + 1}`).toBe(true);
    }
    // Block A nur mit einem Gegner, drei Gegner erst in der zweiten Hälfte.
    const enemies = (l: LevelDef) => new Set(l.cells.filter((x) => x.owner !== 'player' && x.owner !== 'neutral').map((x) => x.owner)).size;
    expect(c.slice(0, 6).every((l) => enemies(l) === 1)).toBe(true);
    expect(c.findIndex((l) => enemies(l) === 3)).toBeGreaterThanOrEqual(12);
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
    // Gegner würde sonst angreifen – hier ohne KI. Nach der Haltezeit folgt die Explosion.
    run(state, goal.seconds + FINALE_DURATION + 1);
    expect(state.status).toBe('won');
  });

  it('Halten: Die Uhr gilt auch für den Gegner, ein Besitzwechsel setzt sie zurück', () => {
    const state = createGame(level(4));
    const goal = state.goal;
    if (goal.type !== 'hold') throw new Error('Level 4 sollte ein Halten-Level sein');
    const target = state.cells[goal.cells[0]!]!;
    target.owner = 'enemy';
    run(state, 5);
    expect(state.holdOwner).toBe('enemy');
    expect(state.holdTime).toBeGreaterThan(4);
    expect(goalStatus(state)).toMatchObject({ text: expect.stringContaining('Gegner hält: 4/20 s'), danger: true });
    target.owner = 'player';
    step(state, 1 / 60);
    expect(state.holdOwner).toBe('player');
    expect(state.holdTime).toBeLessThan(0.1);
  });

  it('Halten: Erreicht der Gegner die Zeit, explodiert die Zelle und löscht die eigenen Zellen aus', () => {
    const state = createGame(level(4));
    const goal = state.goal;
    if (goal.type !== 'hold') throw new Error('Level 4 sollte ein Halten-Level sein');
    state.cells[goal.cells[0]!]!.owner = 'enemy';
    const mine = state.cells.filter((c) => c.owner === 'player').map((c) => c.id);
    let detonated = false;
    for (let i = 0; i < (goal.seconds + 0.5) * 60 && !state.finale; i++) {
      step(state, 1 / 60);
      detonated ||= state.events.some((e) => e.type === 'detonate');
      state.events.length = 0;
    }
    expect(detonated).toBe(true);
    expect(state.finale?.targets).toEqual(mine);
    expect(state.status).toBe('playing');
    const before = state.time;
    // Während der Explosion ist keine Verbindung möglich und die Spielzeit steht.
    expect(canConnect(state, mine[0]!, goal.cells[0]!)).toBe('game-over');
    const erased: number[] = [];
    for (let i = 0; i < (FINALE_DURATION + 0.5) * 60 && state.status === 'playing'; i++) {
      step(state, 1 / 60);
      for (const e of state.events) if (e.type === 'erase') erased.push(e.cellId);
      state.events.length = 0;
    }
    expect(state.status).toBe('lost');
    expect(state.time).toBe(before);
    expect(erased).toEqual(mine);
    for (const id of mine) expect(state.cells[id]!.owner).toBe('neutral');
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
    const c1 = CHAPTERS[0]!;
    expect(levelLock(p, c1.levels[0]!).unlocked).toBe(true);
    expect(levelLock(p, c1.levels[1]!).unlocked).toBe(false);
    for (const l of c1.levels.slice(0, -1)) {
      p.recordWin(l.id, 999);
      p.recordStars(l.id, 1);
    }
    expect(chapterStars(p, 1)).toBe(23);
    const boss = levelLock(p, level(8));
    expect(boss.unlocked).toBe(false);
    expect(boss.reason).toContain(String(c1.bossStars));
    for (const l of c1.levels.slice(0, 4)) p.recordStars(l.id, 3);
    expect(chapterStars(p, 1)).toBe(31);
    expect(levelLock(p, level(8)).unlocked).toBe(true);
    const entry = chapterEntries(p)[0]!;
    expect(entry.maxStars).toBe(72);
    expect(entry.bossStars).toBe(30);
    expect(entry.levels[1]!.stars).toBe(3);
    // Kapitel 2 bleibt bei 8 Leveln und 10 Boss-Sternen.
    expect(CHAPTERS[1]!.bossStars).toBe(BOSS_STARS);
  });

  it('alter Speicherstand: geschaffte Level bleiben offen, neue erscheinen, weiter geht es vorn', async () => {
    const { nextLevel } = await import('../src/games/tendril/campaign');
    const p = new ProgressStore(memoryStore());
    for (let id = 1; id <= 10; id++) p.recordWin(id, 999);
    // Level 2 liegt jetzt hinter neuen, noch offenen Leveln – bleibt aber spielbar.
    expect(levelLock(p, level(2)).unlocked).toBe(true);
    expect(levelLock(p, level(1001)).unlocked).toBe(true);
    expect(levelLock(p, level(1002)).unlocked).toBe(false);
    expect(levelLock(p, level(11)).unlocked).toBe(true);
    expect(nextLevel(chapterEntries(p))?.entry.level.id).toBe(11);
  });
});

describe('Startseite: Weiter-Karte und Sporen-Preisanker', () => {
  it('schlägt das erste offene, ungeschaffte Level vor, danach fehlende Sterne', async () => {
    const { nextLevel } = await import('../src/games/tendril/campaign');
    const entry = (id: number, unlocked: boolean, completed: boolean, stars: number) =>
      ({ level: { id, name: `L${id}` }, unlocked, completed, stars, goal: '', goalIcon: '' }) as never;
    const chapter = (levels: never[]) => [{ id: 1, name: 'K1', theme: '', stars: 0, maxStars: 9, bossStars: 3, levels }];
    expect(nextLevel(chapter([entry(1, true, true, 3), entry(2, true, false, 0), entry(3, false, false, 0)]))?.entry).toMatchObject({ level: { id: 2 } });
    const replay = nextLevel(chapter([entry(1, true, true, 3), entry(2, true, true, 1)]));
    expect(replay?.replay).toBe(true);
    expect(replay?.entry).toMatchObject({ level: { id: 2 } });
    expect(nextLevel(chapter([entry(1, true, true, 3)]))?.entry).toMatchObject({ level: { id: 1 } });
    // Zwei offene Stellen (neues Level weiter vorn eingefügt): die vorderste gewinnt.
    expect(nextLevel(chapter([entry(1, true, true, 3), entry(9, true, false, 0), entry(2, true, true, 3), entry(3, true, false, 0)]))?.entry).toMatchObject({ level: { id: 3 } });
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
