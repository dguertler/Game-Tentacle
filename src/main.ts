import './style.css';
import { GameLoop } from './core/loop';
import { Background } from './render/background';
import { CanvasSurface } from './render/canvas';
import { drawDemo } from './render/demo';
import { lockMobileGestures, measureSafeAreaBottom } from './platform/mobile';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element #${id} fehlt.`);
  return el as T;
}

const canvas = byId<HTMLCanvasElement>('game');
const hud = byId<HTMLElement>('hud');
const pauseBtn = byId<HTMLButtonElement>('btn-pause');

lockMobileGestures(canvas);

const surface = new CanvasSurface(canvas, () => ({
  top: hud.getBoundingClientRect().height,
  right: 0,
  bottom: measureSafeAreaBottom(),
  left: 0,
}));
const background = new Background();
const debug = new URLSearchParams(location.search).has('debug');

let simTime = 0;
let fps = 60;

const loop = new GameLoop({
  update(dt) {
    simTime += dt;
  },
  render(_alpha, frameTime) {
    const { ctx } = surface;
    background.draw(ctx, surface.viewport);
    surface.applyWorldTransform();
    drawDemo(ctx, simTime);

    if (debug && frameTime > 0) {
      fps = fps * 0.95 + (1 / frameTime) * 0.05;
      ctx.setTransform(surface.viewport.dpr, 0, 0, surface.viewport.dpr, 0, 0);
      ctx.fillStyle = '#0f172a';
      ctx.font = '12px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${fps.toFixed(0)} fps · dpr ${surface.viewport.dpr}`, 8, surface.viewport.cssHeight - 10);
    }
  },
});

pauseBtn.addEventListener('click', () => {
  loop.setPaused(!loop.isPaused);
  pauseBtn.setAttribute('aria-label', loop.isPaused ? 'Fortsetzen' : 'Pause');
  pauseBtn.classList.toggle('is-active', loop.isPaused);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) loop.stop();
  else {
    loop.start();
    loop.resetClock();
  }
});

loop.start();
