import { formatAmount } from '../shop';
import { richText } from './icons';
/**
 * Belohnungsmoment auf dem Ergebnisbildschirm: Sterne schlagen nacheinander ein (mit Klang),
 * XP und Sporen zählen hoch, Sporen fliegen in die Geldbörse oben rechts. Bei
 * „Bewegung reduzieren“ stehen sofort die Endwerte da. Die Knöpfe sind die ganze Zeit bedienbar.
 */
export interface RewardFx {
  star(index: number): void;
  coin(): void;
}

/** Zeitplan in Sekunden (passend zu den CSS-Verzögerungen der Sterne). */
export const STAR_DELAY = (i: number): number => 0.15 + i * 0.25;
const COUNT_START = 0.9;
const COUNT_TIME = 0.7;
const FLY_START = 1.1;
const FLY_TIME = 0.65;

export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Zahl in `el` von `from` auf `to` hochzählen; `format` baut den Text. */
export function countUp(el: HTMLElement, from: number, to: number, delay: number, time: number, format: (n: number) => string): void {
  if (reducedMotion() || to === from) {
    el.textContent = format(to);
    return;
  }
  el.textContent = format(from);
  const start = performance.now() + delay * 1000;
  const tick = (now: number): void => {
    if (!el.isConnected) return;
    const k = Math.min(1, Math.max(0, (now - start) / (time * 1000)));
    const eased = 1 - (1 - k) ** 3;
    el.textContent = format(Math.round(from + (to - from) * eased));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export interface RewardParts {
  panel: HTMLElement;
  starCount: number;
  xpEl?: HTMLElement | null | undefined;
  xpTotal?: number | undefined;
  sporesEl?: HTMLElement | null | undefined;
  spores?: number | undefined;
  wallet?: { el: HTMLElement; before: number; after: number; icon: string } | undefined;
}

export function playReward(parts: RewardParts, fx: RewardFx | undefined): void {
  const reduced = reducedMotion();
  const later = (seconds: number, fn: () => void): void => {
    if (reduced) return;
    window.setTimeout(() => {
      if (parts.panel.isConnected) fn();
    }, seconds * 1000);
  };
  for (let i = 0; i < parts.starCount; i++) later(STAR_DELAY(i) + 0.12, () => fx?.star(i));

  if (parts.xpEl && parts.xpTotal !== undefined) {
    countUp(parts.xpEl, 0, parts.xpTotal, COUNT_START, COUNT_TIME, (n) => `+${n} XP`);
  }
  if (parts.sporesEl && parts.spores !== undefined) {
    countUp(parts.sporesEl, 0, parts.spores, COUNT_START, COUNT_TIME, (n) => `+${n} Sporen`);
  }
  const w = parts.wallet;
  if (!w) return;
  // Symbol einmal setzen, gezählt wird nur die Zahl daneben.
  richText(w.el, `${w.icon} `);
  const num = document.createElement('span');
  num.className = 'wallet-num';
  w.el.append(num);
  if (reduced || !parts.sporesEl || w.after <= w.before) {
    num.textContent = formatAmount(w.after);
    return;
  }
  num.textContent = formatAmount(w.before);
  later(FLY_START, () => flySpores(parts.sporesEl!, w.el, w.icon, () => fx?.coin()));
  countUp(num, w.before, w.after, FLY_START + FLY_TIME * 0.6, 0.5, formatAmount);
  later(FLY_START + FLY_TIME, () => {
    w.el.classList.remove('bump');
    void w.el.offsetWidth;
    w.el.classList.add('bump');
  });
}

/** Ein paar Sporen-Symbole fliegen in einem Bogen von `from` nach `to`. */
function flySpores(from: HTMLElement, to: HTMLElement, icon: string, onLand: () => void): void {
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  const count = 6;
  for (let i = 0; i < count; i++) {
    const s = document.createElement('span');
    s.className = 'spore-fly';
    richText(s, icon);
    s.setAttribute('aria-hidden', 'true');
    const x0 = a.left + a.width / 2 + (i - count / 2) * 6;
    const y0 = a.top + a.height / 2;
    const x1 = b.left + b.width / 2;
    const y1 = b.top + b.height / 2;
    s.style.left = `${x0}px`;
    s.style.top = `${y0}px`;
    document.body.append(s);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const lift = -60 - i * 10;
    const anim = s.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.6)', opacity: 0 },
        { transform: `translate(calc(-50% + ${dx * 0.35}px), calc(-50% + ${dy * 0.35 + lift}px)) scale(1.2)`, opacity: 1, offset: 0.35 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.7)`, opacity: 0.9 },
      ],
      { duration: FLY_TIME * 1000, delay: i * 45, easing: 'cubic-bezier(0.5, 0, 0.6, 1)', fill: 'forwards' },
    );
    anim.onfinish = () => {
      s.remove();
      if (i % 2 === 0) onLand();
    };
  }
}
