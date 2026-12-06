import { RARITY_LABEL, type Rarity } from '../../../core-framework/inventory/inventory';
import { SYNERGY_TEXT, TAG_LABEL, TAGS, type AbilityTag, type TendrilAbility } from '../abilities';
import type { Difficulty, LevelDef } from '../types';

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

/** Run-Karte im Menü. */
export interface RunMenuInfo {
  unlocked: boolean;
  /** Laufender Run: aktuelle Stufe (1-basiert) und Gesamtzahl. */
  active: { stage: number; total: number } | null;
  bestStage: number;
  won: number;
  onStart(): void;
  onResume(): void;
}

/** Eine gesammelte Fähigkeit mit Stapelzahl. */
export interface OwnedAbility {
  def: TendrilAbility;
  stacks: number;
}

export interface DraftInfo {
  /** Gerade geschaffte Stufe (1-basiert) und Gesamtzahl. */
  cleared: number;
  total: number;
  options: TendrilAbility[];
  owned: OwnedAbility[];
  /** Synergie-Stufe je Tag vor der Auswahl. */
  tagCounts: Record<AbilityTag, number>;
}

export interface RunEndInfo {
  won: boolean;
  /** Geschaffte Stufen. */
  cleared: number;
  total: number;
  owned: OwnedAbility[];
  newRecord: boolean;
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

  showMenu(
    entries: readonly LevelEntry[],
    settings: SettingsInfo,
    onSelect: (level: LevelDef) => void,
    run?: RunMenuInfo,
  ): void {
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
    if (run) panel.append(runCard(run));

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

  /** Nach einem Stufen-Sieg: 1 aus 3 Fähigkeiten wählen. */
  showDraft(info: DraftInfo, onPick: (id: string) => void): void {
    const panel = el('div', 'panel draft');
    panel.append(
      el('p', 'eyebrow', `Stufe ${info.cleared}/${info.total} geschafft`),
      el('h2', 'draft-title', 'Wähle eine Fähigkeit'),
    );
    const list = el('div', 'draft-list');
    for (const a of info.options) {
      const card = el('button', `ability-card rarity-${a.rarity}`) as HTMLButtonElement;
      card.type = 'button';
      const head = el('div', 'ability-head');
      head.append(el('span', 'ability-name', a.name), el('span', 'ability-rarity', RARITY_LABEL[a.rarity]));
      card.append(head, el('div', 'ability-desc', a.description), tagChips(a.tags));
      // Löst diese Wahl eine (höhere) Synergie aus?
      for (const tag of a.tags) {
        const before = level(info.tagCounts[tag]);
        const after = level(info.tagCounts[tag] + 1);
        if (after > before) card.append(el('div', 'ability-synergy', `Synergie [${TAG_LABEL[tag]}]: ${SYNERGY_TEXT[tag][after - 1]}`));
      }
      card.setAttribute('aria-label', `${a.name}, ${RARITY_LABEL[a.rarity]}: ${a.description}`);
      card.addEventListener('click', () => onPick(a.id));
      list.append(card);
    }
    panel.append(list);
    if (info.owned.length > 0) panel.append(ownedList(info.owned, info.tagCounts));
    this.open(panel, false);
  }

  /** Ende eines Runs (geschafft oder verloren). */
  showRunEnd(info: RunEndInfo, handlers: { again(): void; menu(): void }): void {
    const panel = el('div', 'panel');
    panel.append(
      el('h2', `result-title ${info.won ? 'won' : 'lost'}`, info.won ? 'Run geschafft!' : 'Run vorbei'),
    );
    const stats = el('div', 'stats');
    const stat = (value: string, label: string): HTMLElement => {
      const d = el('div');
      d.append(el('strong', undefined, value), label);
      return d;
    };
    stats.append(stat(`${info.cleared}/${info.total}`, 'Stufen'), stat(String(info.owned.length), 'Fähigkeiten'));
    panel.append(stats);
    if (info.newRecord && !info.won) panel.append(el('p', 'new-best', 'Neuer Rekord!'));
    if (info.owned.length > 0) panel.append(ownedList(info.owned));
    panel.append(button('Neuer Run', handlers.again, true), button('Levelauswahl', handlers.menu));
    this.open(panel, false);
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

function level(count: number): number {
  return count >= 3 ? 2 : count >= 2 ? 1 : 0;
}

function tagChips(tags: readonly AbilityTag[]): HTMLElement {
  const row = el('div', 'tag-row');
  for (const t of tags) row.append(el('span', `tag tag-${t}`, TAG_LABEL[t]));
  return row;
}

function ownedList(owned: readonly OwnedAbility[], tagCounts?: Record<AbilityTag, number>): HTMLElement {
  const box = el('div', 'owned');
  box.append(el('div', 'owned-title', 'Deine Fähigkeiten'));
  const row = el('div', 'owned-row');
  for (const { def, stacks } of owned) {
    row.append(el('span', `owned-chip rarity-${def.rarity as Rarity}`, stacks > 1 ? `${def.name} ×${stacks}` : def.name));
  }
  box.append(row);
  if (tagCounts) {
    const active = TAGS.filter((t) => level(tagCounts[t]) > 0);
    for (const t of active) box.append(el('div', 'owned-synergy', `[${TAG_LABEL[t]}] ${SYNERGY_TEXT[t][level(tagCounts[t]) - 1]}`));
  }
  return box;
}

function runCard(run: RunMenuInfo): HTMLElement {
  const box = el('div', 'run-card');
  const head = el('div', 'run-head');
  head.append(el('span', 'run-title', 'Run'), el('span', 'run-meta', '4 Stufen · Fähigkeiten sammeln'));
  box.append(head);
  if (!run.unlocked) {
    box.classList.add('locked');
    box.append(el('p', 'run-text', '🔒 Schaffe zuerst Level 1.'));
    return box;
  }
  const record = run.bestStage > 0 ? `Rekord: ${run.bestStage}/4 Stufen` : 'Noch kein Run gespielt';
  box.append(el('p', 'run-text', run.won > 0 ? `${record} · ${run.won}× geschafft` : record));
  if (run.active) {
    box.append(
      button(`Run fortsetzen · Stufe ${run.active.stage}/${run.active.total}`, run.onResume, true),
      button('Neuen Run starten', run.onStart),
    );
  } else {
    box.append(button('Run starten', run.onStart, true));
  }
  return box;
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
