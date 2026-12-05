import './style.css';
import { GameLoop } from './core/loop';
import { clearEvents, createGame } from './game/engine';
import { LEVELS } from './game/levels';
import type { GameState, LevelDef } from './game/types';
import { InputController } from './input/controller';
import { bindPointer } from './input/pointer';
import { lockMobileGestures, measureSafeAreaBottom } from './platform/mobile';
import { Background, COLORS } from './render/background';
import { CanvasSurface } from './render/canvas';
import { Renderer } from './render/renderer';
import { WORLD_HEIGHT, WORLD_WIDTH } from './render/viewport';
import { step } from './game/engine';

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

lockMobileGestures(canvas);

const realTime = (): number => performance.now() / 1000;
const debug = new URLSearchParams(location.search).has('debug');

let level: LevelDef = LEVELS[0]!;
let state: GameState = createGame(level);

const renderer = new Renderer();
const background = new Background();
const input = new InputController(() => state, 'player');

const surface = new CanvasSurface(
  canvas,
  () => ({ top: hud.getBoundingClientRect().height, right: 0, bottom: measureSafeAreaBottom(), left: 0 }),
  (vp) => input.setScale(vp.scale),
);
input.setScale(surface.viewport.scale);
bindPointer(canvas, input, () => surface.viewport, realTime);

function startLevel(def: LevelDef): void {
  level = def;
  state = createGame(def);
  renderer.reset();
  input.cancelAll();
  levelLabel.textContent = `Level ${def.id} · ${def.name}`;
  setPaused(false);
}

function setPaused(paused: boolean): void {
  loop.setPaused(paused);
  input.enabled = !paused;
  if (paused) input.cancelAll();
  pauseBtn.setAttribute('aria-label', paused ? 'Fortsetzen' : 'Pause');
  pauseBtn.classList.toggle('is-active', paused);
}

let fps = 60;

const loop = new GameLoop({
  update(dt) {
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
    if (state.status !== 'playing') drawGameOver(ctx, state);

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

/** Vorläufige Endanzeige; die richtige Ergebnis-Ansicht folgt in Etappe 4. */
function drawGameOver(ctx: CanvasRenderingContext2D, s: GameState): void {
  const won = s.status === 'won';
  ctx.fillStyle = 'rgba(252, 251, 252, 0.78)';
  ctx.fillRect(0, WORLD_HEIGHT / 2 - 150, WORLD_WIDTH, 300);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = won ? COLORS.player : COLORS.enemy;
  ctx.font = '800 92px system-ui, -apple-system, sans-serif';
  ctx.fillText(won ? 'Gewonnen!' : 'Verloren', WORLD_WIDTH / 2, WORLD_HEIGHT / 2 - 25);
  ctx.fillStyle = COLORS.ink;
  ctx.globalAlpha = 0.6;
  ctx.font = '500 34px system-ui, -apple-system, sans-serif';
  ctx.fillText('Neustart oben rechts', WORLD_WIDTH / 2, WORLD_HEIGHT / 2 + 60);
  ctx.globalAlpha = 1;
}

pauseBtn.addEventListener('click', () => setPaused(!loop.isPaused));
restartBtn.addEventListener('click', () => startLevel(level));

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    loop.stop();
    input.cancelAll();
  } else {
    loop.start();
    loop.resetClock();
  }
});

startLevel(level);
loop.start();

// Für Tests und Debugging im Browser (z. B. Playwright).
if (debug || import.meta.env.DEV) {
  (window as unknown as { tendril: unknown }).tendril = { get state() { return state; }, surface, input };
}
