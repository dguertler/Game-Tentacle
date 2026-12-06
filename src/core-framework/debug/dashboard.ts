/**
 * Debug-Dashboard: unteres Panel mit Reitern, das über dem laufenden Spiel liegt.
 * Spielneutral – das Spiel liefert die Reiter. Nur im Testmodus einbinden.
 * Bringt eigene Styles mit, damit es in jedem Spiel gleich aussieht.
 */

export interface DebugTab {
  id: string;
  label: string;
  /** Baut den Inhalt des Reiters neu auf (bei jedem Öffnen und nach `refresh()`). */
  render(root: HTMLElement, dashboard: DebugDashboard): void;
}

export interface DashboardOptions {
  /** Höhe des Panels als Anteil der Fensterhöhe. */
  heightFraction?: number;
  onToggle?(open: boolean): void;
}

export class DebugDashboard {
  readonly element: HTMLElement;
  private readonly body: HTMLElement;
  private readonly tabBar: HTMLElement;
  private active: string;

  constructor(
    private readonly tabs: readonly DebugTab[],
    private readonly options: DashboardOptions = {},
  ) {
    injectStyles();
    this.active = tabs[0]?.id ?? '';
    this.element = h('section', 'dbg');
    this.element.hidden = true;
    this.element.setAttribute('aria-label', 'Debug-Dashboard');
    this.element.style.height = `${Math.round((options.heightFraction ?? 0.5) * 100)}dvh`;

    const head = h('div', 'dbg-head');
    this.tabBar = h('div', 'dbg-tabs');
    this.tabBar.setAttribute('role', 'tablist');
    for (const tab of tabs) {
      const b = h('button', 'dbg-tab', tab.label) as HTMLButtonElement;
      b.type = 'button';
      b.dataset.tab = tab.id;
      b.setAttribute('role', 'tab');
      b.addEventListener('click', () => this.show(tab.id));
      this.tabBar.append(b);
    }
    const close = h('button', 'dbg-close', '×') as HTMLButtonElement;
    close.type = 'button';
    close.setAttribute('aria-label', 'Debug-Dashboard schließen');
    close.addEventListener('click', () => this.close());
    head.append(this.tabBar, close);

    this.body = h('div', 'dbg-body');
    this.element.append(head, this.body);
    // Gesten im Panel dürfen nicht ans Spielfeld durchgehen.
    for (const type of ['pointerdown', 'touchstart', 'wheel'] as const) {
      this.element.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    }
    document.body.append(this.element);
  }

  /** ID des aktiven Reiters. */
  get current(): string {
    return this.active;
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  /** Höhe in CSS-Pixeln (0, wenn geschlossen) – damit das Spielfeld darüber Platz findet. */
  get height(): number {
    return this.isOpen ? this.element.getBoundingClientRect().height : 0;
  }

  open(tabId = this.active): void {
    this.element.hidden = false;
    this.show(tabId);
    this.options.onToggle?.(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.element.hidden = true;
    this.body.replaceChildren();
    this.options.onToggle?.(false);
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  show(tabId: string): void {
    const tab = this.tabs.find((t) => t.id === tabId) ?? this.tabs[0];
    if (!tab) return;
    this.active = tab.id;
    for (const b of this.tabBar.querySelectorAll<HTMLButtonElement>('.dbg-tab')) {
      const on = b.dataset.tab === tab.id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    }
    this.refresh();
  }

  /** Baut den aktiven Reiter neu auf (z. B. nach einer Aktion). */
  refresh(): void {
    if (!this.isOpen) return;
    const tab = this.tabs.find((t) => t.id === this.active);
    const scroll = this.body.scrollTop;
    this.body.replaceChildren();
    tab?.render(this.body, this);
    this.body.scrollTop = scroll;
  }
}

/**
 * Ruft `onTap` auf, sobald drei Finger gleichzeitig das Display berühren (einmal pro Geste).
 * Gibt eine Funktion zum Abmelden zurück.
 */
export function onThreeFingerTap(target: Window | HTMLElement, onTap: () => void): () => void {
  let fired = false;
  const start = (e: Event): void => {
    const touches = (e as TouchEvent).touches;
    if (!fired && touches && touches.length >= 3) {
      fired = true;
      onTap();
    }
  };
  const end = (e: Event): void => {
    const touches = (e as TouchEvent).touches;
    if (!touches || touches.length === 0) fired = false;
  };
  target.addEventListener('touchstart', start, { capture: true, passive: true });
  target.addEventListener('touchend', end, { capture: true, passive: true });
  target.addEventListener('touchcancel', end, { capture: true, passive: true });
  return () => {
    target.removeEventListener('touchstart', start, { capture: true });
    target.removeEventListener('touchend', end, { capture: true });
    target.removeEventListener('touchcancel', end, { capture: true });
  };
}

// ---------------------------------------------------------------- Bausteine für Reiter

export function h(tag: string, className?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function section(root: HTMLElement, title: string): HTMLElement {
  const box = h('div', 'dbg-section');
  box.append(h('h3', 'dbg-title', title));
  root.append(box);
  return box;
}

/** Kennzahl: Beschriftung links, Wert rechts. */
export function stat(label: string, value: string): HTMLElement {
  const row = h('div', 'dbg-stat');
  row.append(h('span', undefined, label), h('strong', undefined, value));
  return row;
}

export function button(
  label: string,
  onClick: () => void,
  variant: 'default' | 'danger' | 'primary' | 'selected' = 'default',
): HTMLButtonElement {
  const b = h('button', `dbg-btn${variant === 'default' ? '' : ` ${variant}`}`, label) as HTMLButtonElement;
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

export function buttonRow(...buttons: HTMLElement[]): HTMLElement {
  const row = h('div', 'dbg-row');
  row.append(...buttons);
  return row;
}

export interface SliderOptions {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** Ist der Wert gegenüber der Basis verändert? */
  changed?: boolean;
  format?(v: number): string;
  onInput(v: number): void;
}

export function slider(o: SliderOptions): HTMLElement {
  const fmt = o.format ?? ((v: number) => String(v));
  const wrap = h('label', `dbg-slider${o.changed ? ' changed' : ''}`);
  const head = h('div', 'dbg-stat');
  const value = h('strong', undefined, fmt(o.value));
  head.append(h('span', undefined, o.label), value);
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(o.min);
  input.max = String(o.max);
  input.step = String(o.step);
  input.value = String(o.value);
  input.addEventListener('input', () => {
    const v = Number(input.value);
    value.textContent = fmt(v);
    wrap.classList.add('changed');
    o.onInput(v);
  });
  wrap.append(head, input);
  return wrap;
}

export function toggle(label: string, on: boolean, onChange: (on: boolean) => void): HTMLElement {
  const wrap = h('label', 'dbg-toggle');
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = on;
  input.addEventListener('change', () => onChange(input.checked));
  wrap.append(input, h('span', undefined, label));
  return wrap;
}

export function table(headers: readonly string[], rows: readonly (readonly string[])[]): HTMLElement {
  const t = h('table', 'dbg-table');
  const head = h('tr');
  for (const x of headers) head.append(h('th', undefined, x));
  t.append(head);
  for (const r of rows) {
    const tr = h('tr');
    for (const x of r) tr.append(h('td', undefined, x));
    t.append(tr);
  }
  if (rows.length === 0) {
    const tr = h('tr');
    const td = h('td', 'dbg-empty', 'Noch keine Daten');
    td.setAttribute('colspan', String(headers.length));
    tr.append(td);
    t.append(tr);
  }
  return t;
}

/** Fortschrittsbalken 0–1. */
export function progressBar(fraction: number): HTMLElement {
  const bar = h('div', 'dbg-progress');
  const fill = h('div');
  fill.style.width = `${Math.round(Math.min(1, Math.max(0, fraction)) * 100)}%`;
  bar.append(fill);
  return bar;
}

/** Anteil als Prozent mit Fallzahl, z. B. „62 % (n=13)“. */
export function percent(r: { value: number | null; n: number }): string {
  return r.value === null ? '–' : `${Math.round(r.value * 100)} % (n=${r.n})`;
}

/** Bietet einen Text als Datei zum Herunterladen an. */
export function download(filename: string, text: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let styled = false;

function injectStyles(): void {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const style = document.createElement('style');
  style.textContent = `
.dbg{position:fixed;left:0;right:0;bottom:0;z-index:50;display:flex;flex-direction:column;
  background:#0f172a;color:#e2e8f0;font:13px/1.4 ui-sans-serif,system-ui,sans-serif;
  border-radius:16px 16px 0 0;box-shadow:0 -8px 30px rgba(15,23,42,.35);
  padding-bottom:env(safe-area-inset-bottom);touch-action:pan-y}
.dbg[hidden]{display:none}
.dbg-head{display:flex;align-items:center;gap:6px;padding:8px 8px 6px;border-bottom:1px solid rgba(148,163,184,.2)}
.dbg-tabs{display:flex;flex-wrap:wrap;gap:4px;flex:1}
.dbg-tab,.dbg-close,.dbg-btn{font:inherit;color:inherit;background:rgba(148,163,184,.14);border:0;border-radius:8px;
  padding:7px 10px;cursor:pointer;white-space:nowrap}
.dbg-tab{font-size:12px;padding:6px 9px}
.dbg-tab.active{background:#e2e8f0;color:#0f172a;font-weight:700}
.dbg-close{font-size:18px;line-height:1;padding:5px 11px}
.dbg-body{flex:1;overflow-y:auto;padding:10px 12px 16px;overscroll-behavior:contain}
.dbg-section{margin-bottom:14px}
.dbg-title{margin:0 0 6px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8}
.dbg-stat{display:flex;justify-content:space-between;gap:12px;padding:2px 0}
.dbg-stat strong{color:#fff;font-variant-numeric:tabular-nums}
.dbg-row{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
.dbg-btn:active{background:rgba(148,163,184,.3)}
.dbg-btn.danger{background:rgba(225,29,72,.25)}
.dbg-slider{display:block;margin:6px 0}
.dbg-slider input{width:100%;accent-color:#2dd4bf}
.dbg-slider.changed strong{color:#fbbf24}
.dbg-toggle{display:flex;align-items:center;gap:8px;padding:4px 0}
.dbg-table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.dbg-table th{text-align:left;font-weight:600;color:#94a3b8;padding:3px 4px;border-bottom:1px solid rgba(148,163,184,.25)}
.dbg-table td{padding:3px 4px;border-bottom:1px solid rgba(148,163,184,.1)}
.dbg-empty{color:#64748b;text-align:center}
.dbg-note{color:#94a3b8;margin:4px 0}
.dbg-card{background:rgba(148,163,184,.1);border-radius:10px;padding:8px 10px;margin:6px 0}
.dbg-card .dbg-row{margin-bottom:0}
.dbg-chip{display:inline-block;font-size:11px;padding:1px 7px;border-radius:999px;background:rgba(45,212,191,.2);color:#5eead4;margin-left:6px}
.dbg-btn.primary{background:#2dd4bf;color:#0f172a;font-weight:700}
.dbg-btn.selected{background:#e2e8f0;color:#0f172a;font-weight:700}
.dbg-progress{height:6px;border-radius:3px;background:rgba(148,163,184,.2);overflow:hidden;margin:6px 0}
.dbg-progress > div{height:100%;background:#2dd4bf}
`;
  document.head.append(style);
}
