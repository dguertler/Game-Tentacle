import type { Difficulty, LevelDef } from '../game/types';

/*
 * DOM-Overlays über dem Spielfeld: Levelauswahl, Pause und Ergebnis.
 * Buttons sind echte <button>-Elemente (Tastatur, Screenreader, große Touch-Ziele).
 */

export interface LevelEntry {
  level: LevelDef;
  unlocked: boolean;
  completed: boolean;
  bestTime?: number | undefined;
}

export interface SettingsInfo {
  sound: boolean;
  haptics: boolean;
  /** Vibration gibt es nur auf manchen Geräten (nicht in iOS Safari). */
  hapticsSupported: boolean;
  onToggle(key: 'sound' | 'haptics'): void;
}

export interface ResultInfo {
  won: boolean;
  seconds: number;
  cellsOwned: number;
  cellsTotal: number;
  hasNext: boolean;
  newBest: boolean;
}

const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Leicht',
  medium: 'Mittel',
  hard: 'Schwer',
};

let usingKeyboard = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => (usingKeyboard = true), true);
  window.addEventListener('pointerdown', () => (usingKeyboard = false), true);
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class Screens {
  constructor(
    private readonly root: HTMLElement,
    private readonly hud: HTMLElement,
  ) {}

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  hide(): void {
    this.root.hidden = true;
    this.root.replaceChildren();
    this.hud.hidden = false;
  }

  showMenu(entries: readonly LevelEntry[], settings: SettingsInfo, onSelect: (level: LevelDef) => void): void {
    const panel = el('div', 'panel');
    const title = el('h1', 'title');
    title.append('Tendr', span('accent', 'i'), 'l');
    panel.append(title, el('p', 'subtitle', 'Verbinde Zellen. Erobere das Feld.'));

    const list = el('div', 'level-list');
    for (const entry of entries) {
      const { level } = entry;
      const card = el('button', `level-card${entry.completed ? ' done' : ''}`) as HTMLButtonElement;
      card.type = 'button';
      card.disabled = !entry.unlocked;
      const info = el('div');
      info.append(el('div', 'level-name', level.name), el('div', 'level-hint', entry.unlocked ? level.hint : 'Schaffe zuerst das vorherige Level.'));
      if (entry.bestTime !== undefined) info.append(el('div', 'level-best', `Bestzeit ${formatTime(entry.bestTime)}`));
      card.append(
        el('span', 'level-num', entry.completed ? '✓' : entry.unlocked ? String(level.id) : '🔒'),
        info,
        el('span', `level-badge ${level.difficulty}`, DIFFICULTY_LABEL[level.difficulty]),
      );
      card.setAttribute(
        'aria-label',
        `Level ${level.id}: ${level.name}, ${DIFFICULTY_LABEL[level.difficulty]}${entry.completed ? ', geschafft' : ''}${entry.unlocked ? '' : ', gesperrt'}`,
      );
      card.addEventListener('click', () => onSelect(level));
      list.append(card);
    }
    panel.append(list);

    const row = el('div', 'settings');
    const toggle = (key: 'sound' | 'haptics', label: string, on: boolean): HTMLButtonElement => {
      const b = el('button', 'toggle', label) as HTMLButtonElement;
      b.type = 'button';
      b.setAttribute('aria-pressed', String(on));
      b.addEventListener('click', () => {
        settings.onToggle(key);
        b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      });
      return b;
    };
    row.append(toggle('sound', 'Sound', settings.sound));
    if (settings.hapticsSupported) row.append(toggle('haptics', 'Vibration', settings.haptics));
    panel.append(row);
    this.open(panel, false);
  }

  showPause(handlers: { resume(): void; restart(): void; menu(): void }): void {
    const panel = el('div', 'panel');
    panel.append(
      el('h2', 'result-title', 'Pause'),
      button('Weiter', handlers.resume, true),
      button('Neustart', handlers.restart),
      button('Levelauswahl', handlers.menu),
    );
    this.open(panel, true);
  }

  showResult(info: ResultInfo, handlers: { next(): void; retry(): void; menu(): void }): void {
    const panel = el('div', 'panel');
    panel.append(el('h2', `result-title ${info.won ? 'won' : 'lost'}`, info.won ? 'Gewonnen!' : 'Verloren'));
    const stats = el('div', 'stats');
    const stat = (value: string, label: string): HTMLElement => {
      const d = el('div');
      d.append(el('strong', undefined, value), label);
      return d;
    };
    stats.append(stat(formatTime(info.seconds), 'Zeit'), stat(`${info.cellsOwned}/${info.cellsTotal}`, 'Zellen'));
    panel.append(stats);
    if (info.won && info.newBest) panel.append(el('p', 'new-best', 'Neue Bestzeit!'));
    if (info.won && info.hasNext) panel.append(button('Nächstes Level', handlers.next, true));
    panel.append(button(info.won ? 'Nochmal' : 'Nochmal versuchen', handlers.retry, !info.won));
    panel.append(button('Levelauswahl', handlers.menu));
    this.open(panel, true);
  }

  private open(panel: HTMLElement, showHud: boolean): void {
    this.root.replaceChildren(panel);
    this.root.hidden = false;
    this.hud.hidden = !showHud;
    // Fokus auf die erste Aktion nur bei Tastaturbedienung; auf dem Handy wirkt er wie eine Vorauswahl.
    if (usingKeyboard) {
      panel.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    }
  }
}

function el(tag: string, className?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function span(className: string, text: string): HTMLElement {
  return el('span', className, text);
}

function button(label: string, onClick: () => void, primary = false): HTMLButtonElement {
  const b = el('button', `btn${primary ? ' primary' : ''}`, label) as HTMLButtonElement;
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}
