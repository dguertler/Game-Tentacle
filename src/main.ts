import './style.css';
import { GameLoop } from './core/loop';
import { AI_PRESETS, AiController } from './game/ai';
import { clearEvents, createGame, step } from './game/engine';
import { LEVELS } from './game/levels';
import type { GameState, LevelDef } from './game/types';
import { InputController } from './input/controller';
import { bindPointer } from './input/pointer';
import { lockMobileGestures, measureSafeAreaBottom } from './platform/mobile';
import { Background, COLORS } from './render/background';
import { CanvasSurface } from './render/canvas';
import { Renderer } from './render/renderer';
import { Screens } from './ui/screens';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element #${id} fehlt.`);
  return el as T;
}

const canvas = byId<HTMLCanvasElement>('game');
const hud = byId<HTMLElement>('hud');
const levelLabel = byId<HTMLElement>('hud-level');
const pauseBtn = byId<HTMLButtonElement>('btn-pause');
const restartBtn = byId<HTMLButtonElement>('btn-restart');
const menuBtn = byId<HTMLButtonElement>('btn-menu');
const screens = new Screens(byId('overlay'), hud);

lockMobileGestures(canvas);

const realTime = (): number => performance.now() / 1000;
const debug = new URLSearchParams(location.search).has('debug');

// ---------------------------------------------------------------- Zustand

let level: LevelDef = LEVELS[0]!;
let state: GameState = createGame(level);
let ai: AiController | null = null;
/** Echtzeit, zu der das Spiel endete (für die verzögerte Ergebnis-Anzeige). */
let gameOverAt = -1;
/** Geschaffte Levels; in Etappe 5 dauerhaft gespeichert. */
const completed = new Set<number>();

const renderer = new Renderer();
const background = new Background();
const input = new InputController(() => state, 'player');

const surface = new CanvasSurface(
  canvas,
  () => ({ top: hud.hidden ? 0 : hud.getBoundingClientRect().height, right: 0, bottom: measureSafeAreaBottom(), left: 0 }),
  (vp) => input.setScale(vp.scale),
);
input.setScale(surface.viewport.scale);
bindPointer(canvas, input, () => surface.viewport, realTime);

// ---------------------------------------------------------------- Ablauf

function startLevel(def: LevelDef): void {
  level = def;
  state = createGame(def);
  ai = new AiController('enemy', AI_PRESETS[def.difficulty], (Math.random() * 2 ** 31) | 0);
  gameOverAt = -1;
  renderer.reset();
  input.cancelAll();
  levelLabel.textContent = `Level ${def.id} · ${def.name}`;
  screens.hide();
  surface.resize();
  setPaused(false);
}

function setPaused(paused: boolean): void {
  loop.setPaused(paused);
  input.enabled = !paused;
  if (paused) input.cancelAll();
  pauseBtn.setAttribute('aria-label', paused ? 'Fortsetzen' : 'Pause');
  pauseBtn.classList.toggle('is-active', paused);
}

function showMenu(): void {
  setPaused(true);
  // Hintergrund: das zuletzt gewählte Level als ruhende Vorschau ohne KI.
  if (state.status !== 'playing' || state.time > 0) {
    state = createGame(level);
    renderer.reset();
  }
  ai = null;
  screens.showMenu(
    LEVELS.map((l) => ({ level: l, unlocked: true, completed: completed.has(l.id) })),
    startLevel,
  );
  surface.resize();
}

function showPause(): void {
  if (state.status !== 'playing' || screens.isOpen) return;
  setPaused(true);
  screens.showPause({
    resume: () => {
      screens.hide();
      setPaused(false);
    },
    restart: () => startLevel(level),
    menu: showMenu,
  });
}

function showResult(): void {
  const won = state.status === 'won';
  if (won) completed.add(level.id);
  const index = LEVELS.indexOf(level);
  const next = LEVELS[index + 1];
  input.enabled = false;
  input.cancelAll();
  screens.showResult(
    {
      won,
      seconds: state.time,
      cellsOwned: state.cells.filter((c) => c.owner === 'player').length,
      cellsTotal: state.cells.length,
      hasNext: !!next,
    },
    {
      next: () => next && startLevel(next),
      retry: () => startLevel(level),
      menu: showMenu,
    },
  );
}

// ---------------------------------------------------------------- Loop

let fps = 60;

const loop = new GameLoop({
  update(dt) {
    ai?.update(state, dt);
    step(state, dt);
    renderer.update(state, dt);
    if (state.events.length > 0) {
      renderer.consumeEvents(state, state.events);
      clearEvents(state);
    }
  },
  render(_alpha, frameTime) {
    const { ctx } = surface;
    const now = realTime();
    input.prune(now);
    background.draw(ctx, surface.viewport);
    surface.applyWorldTransform();
    renderer.draw(ctx, state, input, state.time, now);

    // Ergebnis kurz verzögert zeigen, damit die letzte Übernahme sichtbar bleibt.
    if (state.status !== 'playing' && !screens.isOpen) {
      if (gameOverAt < 0) gameOverAt = now;
      else if (now - gameOverAt > 1.1) showResult();
    }

    if (debug && frameTime > 0) {
      fps = fps * 0.95 + (1 / frameTime) * 0.05;
      ctx.setTransform(surface.viewport.dpr, 0, 0, surface.viewport.dpr, 0, 0);
      ctx.fillStyle = COLORS.ink;
      ctx.font = '12px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(
        `${fps.toFixed(0)} fps · dpr ${surface.viewport.dpr} · ${state.tentacles.length} tentakel`,
        8,
        surface.viewport.cssHeight - 10,
      );
    }
  },
});

// ---------------------------------------------------------------- Bedienelemente

pauseBtn.addEventListener('click', () => {
  if (screens.isOpen) return;
  showPause();
});
restartBtn.addEventListener('click', () => startLevel(level));
menuBtn.addEventListener('click', showMenu);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'p') {
    if (!screens.isOpen) showPause();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    loop.stop();
    input.cancelAll();
    // Beim Verlassen der App automatisch pausieren.
    if (state.status === 'playing' && !screens.isOpen) showPause();
  } else {
    loop.start();
    loop.resetClock();
  }
});

loop.start();
showMenu();

// Für Tests und Debugging im Browser (z. B. Playwright).
if (debug || import.meta.env.DEV) {
  (window as unknown as { tendril: unknown }).tendril = {
    get state() {
      return state;
    },
    surface,
    input,
    startLevel: (i: number) => startLevel(LEVELS[i]!),
  };
}
