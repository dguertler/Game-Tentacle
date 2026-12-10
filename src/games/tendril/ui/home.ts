import { levelEvolution } from '../evolution';
import { formatAmount } from '../shop';
/**
 * Hauptmenü: Kopfzeile mit Konto-Level, Sporen und Einstellungen, darunter je nach Tab
 * Kampagne (Levelpfad als Startseite, „Heute“-Leiste mit Tageszielen), Run (Tages-Run und
 * freier Run) oder Sammlung (Kosmetik, Shop, Zellatlas). Unten eine feste Tab-Leiste.
 * Gebaut aus echten Buttons (Tastatur, Screenreader, 44-px-Ziele).
 */
import { levelNumber } from '../levels';
import type { LevelDef, LevelGoal } from '../types';
import {
  accountCard,
  button,
  DIFFICULTY_LABEL,
  el,
  formatTime,
  runCard,
  settingsList,
  shopItem,
  skinPicker,
  starString,
  type AccountMenuInfo,
  type ChapterEntry,
  type LevelEntry,
  type RunMenuInfo,
  type SettingsInfo,
  type ShopHandlers,
  type ShopInfo,
} from './screens';

/** `settings` ist kein Tab der Leiste, sondern die Seite hinter dem Zahnrad oben rechts. */
export type HomeTab = 'campaign' | 'run' | 'evolution' | 'collection' | 'settings';
/** Bereiche der Sammlung. */
export type ShopSection = 'cosmetics' | 'shop' | 'atlas';

/** „Heute“: Serie und die drei Tagesziele. */
export interface TodayInfo {
  streak: { days: number; today: boolean; atRisk: boolean };
  goals: { text: string; progress: number; target: number; reward: number }[];
  bonus: { amount: number; paid: boolean };
  currencyIcon: string;
}

/** Tages-Run im Run-Tab. */
export interface DailyRunInfo {
  modifier: { label: string; text: string };
  reward: number;
  /** Belohnung heute noch offen? */
  rewardOpen: boolean;
  /** Heute beste geschaffte Stufen. */
  bestToday: number;
  total: number;
  /** Laufender Tages-Run. */
  active: { stage: number; total: number } | null;
  /** Ein anderer (freier) Run läuft und würde beim Start enden. */
  otherRunActive: boolean;
  onStart(): void;
  onResume(): void;
}

/** Zellatlas und Gegner-Steckbriefe: Einträge werden mit der ersten Begegnung aufgedeckt. */
export interface AtlasInfo {
  kinds: { name: string; text: string; seen: boolean }[];
  enemies: { icon: string; name: string; text: string; seen: boolean }[];
}

export interface ShopTabInfo {
  info: ShopInfo;
  handlers: Omit<ShopHandlers, 'back'>;
  section: ShopSection;
  onSection(section: ShopSection): void;
  /** Mehr-Prozent je Sporen-Paket und das Paket mit dem besten Wert. */
  packBonus: Record<string, number>;
  bestPack: string | null;
}

/** Tab Evolution: Punkte verteilen, neu verteilen (Werbung), XP gegen Sporen. */
export interface EvolutionInfo {
  /** Evolutionsstufe = alle Punkte aus Levelaufstiegen. */
  total: number;
  free: number;
  stats: { id: string; label: string; text: string; rank: number; max: number; effect: string; next: string }[];
  onRaise(id: string): void;
  /** Neu verteilen (per Werbung); fehlt, wenn noch nichts verteilt ist. */
  reset?: { label: string; onClick(): void } | undefined;
  /** Noch so viele Matches doppelte XP. */
  boost: number;
  offers?: { id: string; label: string; text: string; price: string; affordable: boolean; onBuy(): void }[] | undefined;
}

export interface HomeInfo {
  tab: HomeTab;
  onTab(tab: HomeTab): void;
  /** Neu zeichnen ohne Tabwechsel: Scrollposition bleibt, kein Sprung zum aktuellen Level. */
  keepScroll?: boolean | undefined;
  account: AccountMenuInfo;
  /** Nächstes Level für die „Weiter“-Karte; `replay`, wenn alles geschafft ist. */
  next: { entry: LevelEntry; chapterName: string; replay: boolean } | null;
  chapters: readonly ChapterEntry[];
  onSelect(level: LevelDef): void;
  run: RunMenuInfo;
  /** Run-Tab sichtbar (ab Konto-Level 3 oder sobald schon ein Run gespielt wurde). */
  showRunTab: boolean;
  today: TodayInfo;
  dailyRun: DailyRunInfo;
  atlas: AtlasInfo;
  settings: SettingsInfo;
  shop?: ShopTabInfo | undefined;
  /** Aktiver Bereich der Sammlung (auch ohne Shop). */
  section: ShopSection;
  onSection(section: ShopSection): void;
  stats: { completed: number; total: number; bestStage: number };
  evolution: EvolutionInfo;
}

/** Ab diesem Konto-Level zeigt die Sporen-Anzeige ein „+“ zum Kaufen. */
const SHOP_PLUS_LEVEL = 3;

const TAB_LABEL: Record<HomeTab, string> = { campaign: 'Kampagne', run: 'Run', evolution: 'Evolution', collection: 'Sammlung', settings: 'Einstellungen' };

/** Stroke-Icons (feste Zeichenketten, keine Nutzerdaten). */
const ICON: Record<Exclude<HomeTab, 'settings'> | 'gear' | 'play' | 'target' | 'lock', string> = {
  campaign: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18c6 0 2-12 8-12"/>',
  run: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  evolution: '<path d="M7 3c0 6 10 6 10 12s-10 3-10 6M17 3c0 6-10 6-10 12s10 3 10 6"/><path d="M9 7h6M9 17h6"/>',
  collection: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><circle cx="16.5" cy="16.5" r="3.5"/>',
  gear: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
};

function icon(name: keyof typeof ICON): HTMLElement {
  const s = el('span', 'home-ico');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;
  return s;
}

/** Die komplette Startseite für den gewählten Tab. */
export function renderHome(h: HomeInfo): HTMLElement {
  const tab = h.tab === 'run' && !h.showRunTab ? 'campaign' : h.tab;
  const panel = el('div', 'panel home');
  panel.dataset.tab = tab;
  panel.append(header(h, tab));
  const body = el('div', 'home-body');
  if (tab === 'campaign') campaignTab(body, h);
  else if (tab === 'run') runTab(body, h);
  else if (tab === 'settings') settingsTab(body, h);
  else if (tab === 'evolution') evolutionTab(body, h.evolution);
  else collectionTab(body, h);
  panel.append(body, nav(h, tab));
  return panel;
}

function header(h: HomeInfo, tab: HomeTab): HTMLElement {
  const a = h.account;
  const top = el('div', 'home-top');
  const ring = el('div', `home-level${a.shop?.vip ? ' vip' : ''}`, String(a.level));
  ring.setAttribute('aria-hidden', 'true');
  if (a.shop?.vip) ring.append(el('span', 'vip-badge', 'VIP'));
  const xpText = a.maxed ? 'Höchstes Level' : `${a.into}/${a.needed} XP`;
  const xp = el('div', 'home-account');
  xp.title = xpText;
  xp.setAttribute('aria-label', `Konto-Level ${a.level}, ${xpText}`);
  xp.append(el('span', 'home-account-label', `Konto-Level ${a.level}`));
  const track = el('div', 'home-track');
  const fill = el('div', 'home-fill');
  fill.style.width = `${Math.round((a.maxed ? 1 : a.into / Math.max(1, a.needed)) * 100)}%`;
  track.append(fill);
  xp.append(track, el('span', 'home-account-xp', xpText));
  top.append(ring, xp);
  if (a.shop) {
    const wallet = button('', () => {
      h.onSection('shop');
      h.onTab('collection');
    });
    wallet.className = 'home-wallet';
    wallet.append(el('span', 'home-wallet-amount', `${a.shop.icon} ${formatAmount(a.shop.currency)}`));
    // Das Kauf-Plus erst ab Konto-Level 3 – in den ersten Minuten zählt das Spiel, nicht der Shop.
    if (a.level >= SHOP_PLUS_LEVEL) wallet.append(el('span', 'home-plus', '+'));
    wallet.setAttribute('aria-label', `${a.shop.currency} Sporen – Sporen holen`);
    top.append(wallet);
  }
  const gear = button('', () => h.onTab('settings'));
  gear.className = `home-icon${tab === 'settings' ? ' active' : ''}`;
  if (tab === 'settings') gear.setAttribute('aria-current', 'page');
  gear.setAttribute('aria-label', 'Einstellungen');
  gear.append(icon('gear'));
  top.append(gear);
  return top;
}

function nav(h: HomeInfo, active: HomeTab): HTMLElement {
  const bar = el('nav', 'home-nav');
  bar.setAttribute('aria-label', 'Hauptmenü');
  const tabs: HomeTab[] = h.showRunTab ? ['campaign', 'run', 'evolution', 'collection'] : ['campaign', 'evolution', 'collection'];
  bar.style.setProperty('--tabs', String(tabs.length));
  for (const t of tabs) {
    const b = button('', () => h.onTab(t));
    b.className = `home-tab${t === active ? ' active' : ''}`;
    if (t === active) b.setAttribute('aria-current', 'page');
    b.append(icon(t as Exclude<HomeTab, 'settings'>), el('span', undefined, TAB_LABEL[t]));
    // Freie Evolutionspunkte: kleiner Zähler am Tab.
    if (t === 'evolution' && h.evolution.free > 0) {
      const badge = el('span', 'home-badge', String(h.evolution.free));
      badge.setAttribute('aria-label', `${h.evolution.free} freie Punkte`);
      b.append(badge);
    }
    bar.append(b);
  }
  return bar;
}

// -------------------------------------------------------------------------------- Level

/** Abstand zweier Level auf dem Pfad und Höhe eines Kapitel-Banners (px). */
const STEP = 92;
const BANNER = 84;
const PAD_TOP = 48;
const PAD_BOTTOM = 40;
/** Schlangenlinie: x-Position (Prozent der Breite) je Level im Kapitel, von unten nach oben. */
// Schmaler Korridor in der Mitte, damit links und rechts das Gewebe sichtbar bleibt.
const ZIGZAG = [36, 54, 64, 52, 36, 44, 62, 50];

interface PathNode {
  entry: LevelEntry;
  chapter: ChapterEntry;
  x: number;
  y: number;
}

/**
 * Levelauswahl als Pfad (Menü B): Kapitel 1 unten, spätere Kapitel darüber, das Level
 * schlängelt sich nach oben bis zum Boss. Ein Tipp auf einen Knoten zeigt das Level im
 * Blatt unten; „Spielen“ startet es. Gesperrte Knoten sind antippbar und nennen den Grund.
 */
function campaignTab(body: HTMLElement, h: HomeInfo): void {
  const stars = h.chapters.reduce((n, c) => n + c.stars, 0);
  const maxStars = h.chapters.reduce((n, c) => n + c.maxStars, 0);
  const head = el('div', 'path-head');
  head.append(el('h2', 'home-h2', 'Kampagne'), el('span', 'path-stars', `★ ${stars}/${maxStars}`));
  head.setAttribute('aria-label', `Kampagne, ${stars} von ${maxStars} Sternen`);
  body.append(head, todayStrip(h), nextUnlock(h.account));

  // Positionen: von oben nach unten das letzte Kapitel zuerst, im Kapitel der Boss oben.
  const nodes: PathNode[] = [];
  const banners: { chapter: ChapterEntry; y: number; top: number }[] = [];
  let y = PAD_TOP;
  let zoneTop = 0;
  for (const chapter of [...h.chapters].reverse()) {
    const levels = chapter.levels;
    for (let i = levels.length - 1; i >= 0; i--) {
      nodes.push({ entry: levels[i]!, chapter, x: ZIGZAG[i % ZIGZAG.length]!, y: y + STEP / 2 });
      y += STEP;
    }
    banners.push({ chapter, y: y + BANNER / 2, top: zoneTop });
    zoneTop = y + BANNER / 2;
    y += BANNER;
  }
  const height = y + PAD_BOTTOM;
  nodes.reverse(); // ab jetzt Level 1 zuerst
  // Vorderste offene Stelle (wie nextLevel): neue Level in früheren Kapiteln ziehen nicht zurück.
  const current = nodes.filter((n) => n.entry.unlocked && !n.entry.completed).at(-1) ?? null;
  const lastOpen = nodes.reduce((k, n, i) => (n.entry.unlocked || n.entry.completed ? i : k), 0);

  const map = el('div', 'path-map');
  map.style.height = `${height}px`;
  // Gewebe je Kapitel (Kapitel 1 unten = Zellkultur … Kapitel 5 oben = Gehirn), getrennt durch eine Membran.
  for (const b of banners) {
    const zone = el('div', `path-zone z${b.chapter.id}`);
    zone.setAttribute('aria-hidden', 'true');
    zone.style.top = `${b.top}px`;
    zone.style.height = `${(b.chapter.id === 1 ? height : b.y) - b.top}px`;
    map.append(zone);
  }
  for (const b of banners) {
    if (b.chapter.id === 1) continue;
    const membrane = el('div', 'path-membrane');
    membrane.setAttribute('aria-hidden', 'true');
    membrane.style.top = `${b.y}px`;
    map.append(membrane);
  }
  map.append(pathSvg(nodes, lastOpen, height));

  for (const b of banners) {
    const c = b.chapter;
    const locked = !c.levels[0]?.unlocked;
    const banner = el('div', `path-banner${locked ? ' locked' : ''}`);
    banner.style.top = `${b.y}px`;
    banner.append(
      el('span', 'path-banner-kicker', `Kapitel ${c.id}${locked ? ' · gesperrt' : ''}`),
      el('strong', undefined, c.name),
      el('span', 'path-banner-stars', `★ ${c.stars}/${c.maxStars}`),
    );
    banner.title = c.theme;
    banner.setAttribute('role', 'heading');
    banner.setAttribute('aria-level', '3');
    banner.setAttribute('aria-label', `Kapitel ${c.id}: ${c.name}, ${c.stars} von ${c.maxStars} Sternen${locked ? ', gesperrt' : ''}`);
    map.append(banner);
  }

  const sheet = el('div', 'path-sheet');
  sheet.setAttribute('aria-live', 'polite');
  const buttons = new Map<number, HTMLButtonElement>();
  const select = (node: PathNode): void => {
    for (const [id, b] of buttons) b.classList.toggle('selected', id === node.entry.level.id);
    fillSheet(sheet, node.entry, h.onSelect, h.evolution.total);
  };

  for (const node of nodes) {
    const b = pathNode(node, node === current);
    b.addEventListener('click', () => select(node));
    buttons.set(node.entry.level.id, b);
    map.append(b);
    const { entry } = node;
    if (entry.completed) {
      const s = el('span', 'path-node-stars', starString(entry.stars));
      s.setAttribute('aria-hidden', 'true');
      s.style.left = `${node.x}%`;
      s.style.top = `${node.y + (entry.level.boss ? 40 : 34)}px`;
      map.append(s);
    }
    if (entry.level.boss && !entry.completed) {
      const need = el('span', `path-boss-need${node.x > 50 ? ' left' : ''}`, `ab ★ ${node.chapter.bossStars}`);
      need.setAttribute('aria-hidden', 'true');
      need.style.left = `${node.x}%`;
      need.style.top = `${node.y}px`;
      map.append(need);
    }
    if (node === current) {
      const tip = el('div', `path-tip${node.x > 50 ? ' left' : ''}`);
      tip.setAttribute('aria-hidden', 'true');
      tip.style.left = `${node.x}%`;
      tip.style.top = `${node.y}px`;
      tip.append(el('strong', undefined, entry.level.name), el('span', undefined, levelFacts(entry, true)));
      map.append(tip);
    }
  }
  body.append(map);

  const dock = el('div', 'path-dock');
  const focusTarget = current ?? nodes[lastOpen] ?? nodes[0]!;
  const jump = button('', () => {
    buttons.get(focusTarget.entry.level.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    select(focusTarget);
  });
  jump.className = 'path-jump';
  jump.append(icon('target'), current ? 'Zum aktuellen Level' : 'Zum letzten Level');
  dock.append(jump, sheet);
  body.append(dock);
  // Den Sprung-Knopf nur zeigen, wenn das aktuelle Level aus dem Bild gescrollt ist.
  const target = buttons.get(focusTarget.entry.level.id);
  if (target && typeof IntersectionObserver !== 'undefined') {
    jump.hidden = true;
    new IntersectionObserver((entries) => {
      for (const e of entries) jump.hidden = e.isIntersecting;
    }, { rootMargin: '-80px 0px -200px 0px' }).observe(target);
  }
  select(focusTarget);

  if (!h.keepScroll) {
    // Nach dem Einhängen zum aktuellen Level scrollen (ein Frame später, sobald das Layout steht).
    requestAnimationFrame(() => buttons.get(focusTarget.entry.level.id)?.scrollIntoView({ block: 'center' }));
  }
}

/** Grauer Pfad durch alle Knoten, der geschaffte Teil in der Spielerfarbe. */
function pathSvg(nodes: readonly PathNode[], lastOpen: number, height: number): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'path-svg');
  svg.setAttribute('viewBox', `0 0 100 ${height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const d = (upTo: number): string => {
    let s = `M${nodes[0]!.x} ${nodes[0]!.y}`;
    for (let i = 1; i <= upTo; i++) {
      const a = nodes[i - 1]!;
      const b = nodes[i]!;
      const my = (a.y + b.y) / 2;
      s += ` C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`;
    }
    return s;
  };
  const line = (cls: string, upTo: number) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('class', cls);
    p.setAttribute('d', d(upTo));
    p.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.append(p);
  };
  line('path-line', nodes.length - 1);
  if (lastOpen > 0) line('path-line done', lastOpen);
  return svg;
}

function pathNode(node: PathNode, isCurrent: boolean): HTMLButtonElement {
  const { entry } = node;
  const { level } = entry;
  const state = entry.completed ? 'done' : isCurrent ? 'current' : entry.unlocked ? 'open' : 'locked';
  const b = el('button', `path-node ${state}${level.boss ? ' boss' : ''}`) as HTMLButtonElement;
  b.type = 'button';
  b.style.left = `${node.x}%`;
  b.style.top = `${node.y}px`;
  if (level.boss) {
    b.append(el('span', 'path-node-boss', 'Boss'), el('span', 'path-node-num', String(levelNumber(level.id))));
  } else {
    b.textContent = String(levelNumber(level.id));
    if (!entry.unlocked) b.append(icon('lock'));
  }
  if (!entry.unlocked) b.setAttribute('aria-disabled', 'true');
  b.setAttribute(
    'aria-label',
    `Level ${levelNumber(level.id)}: ${level.name}, ${level.boss ? 'Boss' : DIFFICULTY_LABEL[level.difficulty]}${entry.completed ? `, geschafft, ${entry.stars} von 3 Sternen` : ''}${entry.unlocked ? '' : ', gesperrt'}${isCurrent ? ', aktuell' : ''}`,
  );
  return b;
}

/** Ziel, Schwierigkeit und Gegner in einer Zeile; `short` nur mit Ziel-Symbol (für die Sprechblase). */
const GOAL_SHORT: Record<LevelGoal['type'], string> = {
  conquer: 'Erobern',
  hold: 'Halten',
  survive: 'Überleben',
  protect: 'Schützen',
  destroy: 'Zerstören',
};

function levelFacts(entry: LevelEntry, short = false): string {
  const goal = short ? GOAL_SHORT[entry.level.goal?.type ?? 'conquer'] : entry.goal;
  const parts = [`${entry.goalIcon} ${goal}`, entry.level.boss ? 'Boss' : DIFFICULTY_LABEL[entry.level.difficulty]];
  if (entry.enemy) parts.push(entry.enemy.replace(/^Gegner:\s*/, ''));
  return parts.join(' · ');
}

/** Blatt unten: gewähltes Level mit Sternen, Ziel, Gegner und „Spielen“ (oder Sperrgrund). */
function fillSheet(sheet: HTMLElement, entry: LevelEntry, onSelect: (level: LevelDef) => void, evolution: number): void {
  const { level } = entry;
  const info = el('div', 'path-sheet-info');
  info.append(
    el('span', 'path-sheet-kicker', `Level ${levelNumber(level.id)} · ${entry.unlocked ? starString(entry.stars) : 'gesperrt'}${entry.bestTime !== undefined ? ` · Bestzeit ${formatTime(entry.bestTime)}` : ''}`),
    el('strong', 'path-sheet-name', level.name),
    el('span', 'path-sheet-line', entry.unlocked ? levelFacts(entry) : entry.lockReason ?? 'Schaffe zuerst das vorherige Level.'),
  );
  // Gegner haben die empfohlene Evolutionsstufe; darunter wird es spürbar schwerer.
  const need = levelEvolution(level.id);
  if (need > 0) {
    const low = evolution < need;
    info.append(el('span', `evo-req${low ? ' is-low' : ''}`, `Empfohlen: Evolution ${need}${low ? ` · du hast ${evolution}` : ' ✓'}`));
  }
  const play = button(entry.unlocked ? 'Spielen' : 'Gesperrt', () => onSelect(level), true);
  play.className = 'path-play';
  play.disabled = !entry.unlocked;
  play.setAttribute('aria-label', entry.unlocked ? `Spielen: Level ${levelNumber(level.id)} ${level.name}` : `Level ${levelNumber(level.id)} gesperrt`);
  sheet.replaceChildren(info, play);
  sheet.classList.toggle('locked', !entry.unlocked);
}

// -------------------------------------------------------------------------------- Heute

/** „Heute“-Leiste über dem Levelpfad: Serie und die drei Tagesziele (einklappbar). */
function todayStrip(h: HomeInfo): HTMLElement {
  const t = h.today;
  const done = t.goals.filter((g) => g.progress >= g.target).length;
  const box = el('details', 'today');
  // Eingeklappt, damit der Levelpfad oben sichtbar bleibt; der Kopf zeigt Serie und Stand.
  (box as HTMLDetailsElement).open = false;
  const summary = el('summary', 'today-head');
  const streak = el('span', `today-streak${t.streak.atRisk ? ' risk' : ''}`, `🔥 ${t.streak.days}`);
  streak.setAttribute('aria-label', `Serie: ${t.streak.days} ${t.streak.days === 1 ? 'Tag' : 'Tage'}`);
  summary.append(el('strong', undefined, 'Heute'), streak, el('span', 'today-count', `${done}/${t.goals.length} Ziele`));
  box.append(summary);
  const list = el('ul', 'today-goals');
  for (const g of t.goals) {
    const ok = g.progress >= g.target;
    const li = el('li', ok ? 'done' : '');
    const bar = el('span', 'today-bar');
    const fill = el('span', 'today-fill');
    fill.style.width = `${Math.round((g.progress / Math.max(1, g.target)) * 100)}%`;
    bar.append(fill);
    const text = el('span', 'today-text');
    text.append(el('span', undefined, `${ok ? '✓ ' : ''}${g.text}`), el('span', 'today-prog', ok ? 'geschafft' : `${g.progress}/${g.target}`));
    li.append(text, bar, el('span', 'today-reward', `+${g.reward} ${t.currencyIcon}`));
    list.append(li);
  }
  box.append(list);
  const note = t.bonus.paid
    ? `Alle Ziele geschafft – +${t.bonus.amount} ${t.currencyIcon} Bonus erhalten.`
    : `Alle drei geschafft: +${t.bonus.amount} ${t.currencyIcon} Bonus.`;
  const foot = el('p', 'today-note', note);
  if (t.streak.atRisk) foot.textContent = `${note} Gestern verpasst – heute ein Ziel schaffen, sonst endet die Serie.`;
  box.append(foot);
  return box;
}

/** Nächste Freischaltung des Konto-Levels als Objekt mit Fortschritt. */
function nextUnlock(a: AccountMenuInfo): HTMLElement {
  const box = el('div', 'next-unlock');
  if (!a.next) {
    box.append(el('span', 'next-unlock-label', 'Alle Freischaltungen erhalten.'));
    return box;
  }
  const head = el('div', 'next-unlock-head');
  head.append(el('span', 'next-unlock-kicker', `Konto-Level ${a.next.level}`), el('strong', undefined, a.next.label));
  const bar = el('span', 'home-track');
  const fill = el('span', 'home-fill');
  fill.style.width = `${Math.round((a.maxed ? 1 : a.into / Math.max(1, a.needed)) * 100)}%`;
  bar.append(fill);
  box.append(head, bar);
  box.setAttribute('aria-label', `Nächste Freischaltung: ${a.next.label} mit Konto-Level ${a.next.level}`);
  return box;
}

// ---------------------------------------------------------------------------------- Run

function runTab(body: HTMLElement, h: HomeInfo): void {
  body.append(el('h2', 'home-h2', 'Run'), dailyRunCard(h.dailyRun, h.today.currencyIcon), runCard(h.run));
  body.append(el('p', 'run-text', 'Ein Run hat 4 Stufen. Nach jedem Sieg wählst du 1 aus 3 Fähigkeiten; mit Konto-Level kommen neue Fähigkeiten und Zelltypen dazu.'));
}

function dailyRunCard(d: DailyRunInfo, currencyIcon: string): HTMLElement {
  const box = el('div', 'daily-run');
  const head = el('div', 'daily-head');
  head.append(el('span', 'daily-kicker', 'Tages-Run'), el('span', 'daily-reward', d.rewardOpen ? `+${d.reward} ${currencyIcon} beim ersten Sieg heute` : '✓ Heute schon kassiert'));
  box.append(head, el('strong', 'daily-mod', d.modifier.label), el('p', 'daily-text', `${d.modifier.text} Gleiche Karten für alle, den ganzen Tag.`));
  if (d.bestToday > 0) box.append(el('p', 'daily-best', `Heute bisher: Stufe ${d.bestToday}/${d.total}`));
  if (d.active) {
    box.append(button(`Tages-Run fortsetzen · Stufe ${d.active.stage}/${d.active.total}`, d.onResume, true));
  } else {
    const start = button('Tages-Run starten', d.onStart, true);
    box.append(start);
    if (d.otherRunActive) box.append(el('p', 'daily-warn', 'Dein laufender freier Run endet dann.'));
  }
  return box;
}

// ----------------------------------------------------------------------------- Sammlung

const SECTION_LABEL: Record<ShopSection, string> = { cosmetics: 'Kosmetik', shop: 'Shop', atlas: 'Atlas' };

/** Sammlung: Konto und Statistik, darunter Kosmetik (kaufen + verwenden), Shop und Zellatlas. */
function collectionTab(body: HTMLElement, h: HomeInfo): void {
  body.append(el('h2', 'home-h2', 'Sammlung'), accountCard(h.account));
  const stats = el('div', 'home-stats');
  const stat = (value: string, label: string) => {
    const s = el('div', 'home-stat');
    s.append(el('strong', undefined, value), el('span', undefined, label));
    return s;
  };
  const stars = h.chapters.reduce((n, c) => n + c.stars, 0);
  const maxStars = h.chapters.reduce((n, c) => n + c.maxStars, 0);
  stats.append(
    stat(`${h.stats.completed}/${h.stats.total}`, 'Level geschafft'),
    stat(`★ ${stars}/${maxStars}`, 'Sterne'),
    stat(h.stats.bestStage > 0 ? `${h.stats.bestStage}/4` : '–', 'Run-Rekord'),
  );
  body.append(stats);

  const sections: ShopSection[] = h.shop ? ['cosmetics', 'shop', 'atlas'] : ['cosmetics', 'atlas'];
  const section = sections.includes(h.section) ? h.section : 'cosmetics';
  const tabs = el('div', 'seg');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Bereiche der Sammlung');
  for (const sec of sections) {
    const b = button(SECTION_LABEL[sec], () => h.onSection(sec));
    b.className = `seg-btn${sec === section ? ' active' : ''}`;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(sec === section));
    tabs.append(b);
  }
  body.append(tabs);
  if (section === 'cosmetics') cosmetics(body, h);
  else if (section === 'shop') shopSection(body, h.shop!);
  else atlas(body, h.atlas);
}

function cosmetics(body: HTMLElement, h: HomeInfo): void {
  body.append(el('h3', 'home-h3', 'Farben'), skinPicker(h.account));
  const s = h.shop;
  if (!s) return;
  for (const kind of ['skin', 'trail'] as const) {
    const items = s.info.items.filter((i) => i.kind === kind);
    if (items.length === 0) continue;
    if (kind === 'trail') body.append(el('h3', 'home-h3', 'Ranken'));
    const grid = el('div', 'shop-grid');
    for (const item of items) {
      const card = shopItem(item, s.info, { ...s.handlers, back: () => {} });
      card.prepend(itemPreview(item.kind, item.color, item.id));
      card.querySelector('.shop-swatch')?.remove();
      grid.append(card);
    }
    body.append(grid);
  }
}

function shopSection(body: HTMLElement, s: ShopTabInfo): void {
  const { info, handlers } = s;
  const vip = el('div', `vip-card${info.vip ? ' active' : ''}`);
  const text = el('div', 'vip-text');
  text.append(el('span', 'vip-flag', info.vip ? 'AKTIV' : 'ABO'), el('span', 'vip-title', 'VIP-Pass'));
  const list = el('ul', 'vip-list');
  for (const b of info.vipBenefits) list.append(el('li', undefined, b));
  text.append(list);
  if (!info.vip) {
    const buy = button(`${info.vipPrice} / Monat`, handlers.buyVip);
    buy.className = 'vip-buy';
    buy.setAttribute('aria-label', `VIP holen · ${info.vipPrice} pro Monat`);
    text.append(buy);
  }
  const orb = el('span', 'vip-orb');
  orb.setAttribute('aria-hidden', 'true');
  vip.append(text, orb);

  const grid = el('div', 'shop-grid');
  for (const p of info.packs) grid.append(packTile(p, s, info, handlers));
  // VIP steht am Ende statt als erstes Angebot: Zuerst sieht man, was es zu holen gibt.
  body.append(el('h3', 'home-h3', 'Sporen'), grid, vip, el('p', 'shop-note', 'Testmodus: Käufe und Werbung sind simuliert, es wird nichts berechnet.'));
}

function atlas(body: HTMLElement, a: AtlasInfo): void {
  const seenKinds = a.kinds.filter((k) => k.seen).length;
  body.append(el('h3', 'home-h3', `Zellatlas · ${seenKinds}/${a.kinds.length}`));
  const list = el('div', 'atlas-list');
  for (const k of a.kinds) {
    const row = el('div', `atlas-row${k.seen ? '' : ' unseen'}`);
    row.append(el('strong', undefined, k.seen ? k.name : '???'), el('span', undefined, k.seen ? k.text : 'Noch nicht entdeckt – spiel weiter in der Kampagne.'));
    list.append(row);
  }
  body.append(list);
  const seenEnemies = a.enemies.filter((e) => e.seen).length;
  body.append(el('h3', 'home-h3', `Gegner · ${seenEnemies}/${a.enemies.length}`));
  const enemies = el('div', 'atlas-list');
  for (const e of a.enemies) {
    const row = el('div', `atlas-row${e.seen ? '' : ' unseen'}`);
    row.append(el('strong', undefined, e.seen ? `${e.icon} ${e.name}` : '???'), el('span', undefined, e.seen ? e.text : 'Noch nicht begegnet.'));
    enemies.append(row);
  }
  body.append(enemies);
}

function packTile(p: ShopInfo['packs'][number], s: ShopTabInfo, info: ShopInfo, h: ShopTabInfo['handlers']): HTMLElement {
  const best = s.bestPack === p.id;
  const card = el('div', `shop-item pack${best ? ' best' : ''}`);
  const bonus = s.packBonus[p.id] ?? 0;
  if (best) card.append(el('span', 'pack-flag', bonus > 0 ? `Bester Wert · +${bonus} %` : 'Bester Wert'));
  card.append(el('div', 'pack-amount', `${info.currencyIcon} ${p.title.replace(` ${info.currencyLabel}`, '')}`), el('div', 'shop-desc', info.currencyLabel));
  const buy = button(p.price, () => h.buyPack(p.id), best);
  buy.setAttribute('aria-label', `${p.title} · ${p.price}`);
  card.append(buy);
  return card;
}

/** Vorschau im Spielstil: Zelle mit Verbindung zu einer grauen Zelle. */
function itemPreview(kind: 'skin' | 'trail', color: string | undefined, id: string): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 120 64');
  svg.setAttribute('class', `item-preview trail-${kind === 'trail' ? id : 'plain'}`);
  svg.setAttribute('aria-hidden', 'true');
  const fill = kind === 'skin' && color ? color : 'var(--player)';
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M30 40 Q60 10 92 26');
  path.setAttribute('class', 'item-link');
  path.style.stroke = fill;
  const a = document.createElementNS(NS, 'circle');
  a.setAttribute('cx', '30');
  a.setAttribute('cy', '40');
  a.setAttribute('r', '18');
  a.style.fill = fill;
  const b = document.createElementNS(NS, 'circle');
  b.setAttribute('cx', '92');
  b.setAttribute('cy', '26');
  b.setAttribute('r', '10');
  b.style.fill = 'var(--line-strong)';
  svg.append(path, a, b);
  return svg;
}

/** Build-Kennung (Commit · Datum), von Vite eingesetzt. */
declare const __BUILD__: string;

// -------------------------------------------------------------------------- Einstellungen

// -------------------------------------------------------------------------------- Evolution

function evolutionTab(body: HTMLElement, e: EvolutionInfo): void {
  body.append(el('h2', 'home-h2', 'Evolution'));
  const head = el('div', 'evo-head');
  const level = el('div', 'evo-level');
  level.append(el('strong', undefined, String(e.total)), el('span', undefined, 'Evolutionsstufe'));
  const free = el('p', 'evo-free');
  free.textContent =
    e.free > 0
      ? `${e.free} ${e.free === 1 ? 'Punkt' : 'Punkte'} frei – tippe auf + bei einem Wert.`
      : 'Jeder Levelaufstieg bringt 1 Punkt. Spätere Level verlangen eine höhere Evolutionsstufe.';
  head.append(level, free);
  body.append(head);

  const list = el('ul', 'evo-list');
  for (const st of e.stats) {
    const li = el('li', 'evo-stat');
    const info = el('div', 'evo-info');
    const title = el('div', 'evo-title');
    title.append(el('strong', undefined, st.label), el('span', 'evo-effect', st.rank > 0 ? st.effect : ''));
    const pips = el('div', 'evo-pips');
    pips.setAttribute('role', 'img');
    pips.setAttribute('aria-label', `Stufe ${st.rank} von ${st.max}`);
    for (let i = 0; i < st.max; i++) pips.append(el('span', i < st.rank ? 'on' : undefined));
    info.append(title, el('p', 'evo-text', st.text), pips);
    const plus = button('+', () => e.onRaise(st.id));
    plus.className = 'evo-plus';
    plus.disabled = e.free <= 0 || st.rank >= st.max;
    plus.setAttribute('aria-label', `${st.label} verbessern (${st.next})`);
    li.append(info, plus);
    list.append(li);
  }
  body.append(list);

  if (e.reset) {
    const r = button(e.reset.label, e.reset.onClick);
    r.className = 'btn evo-reset';
    body.append(r);
  }

  const more = el('section', 'evo-more');
  more.append(el('h3', undefined, 'Mehr XP'));
  more.append(el('p', 'evo-text', 'Wiederhole Level für mehr Sterne, spiel einen Run – dessen Gegner wachsen mit dir mit – oder hol dir XP im Tausch gegen Sporen.'));
  if (e.boost > 0) more.append(el('p', 'evo-boost', `Doppelte XP aktiv · noch ${e.boost} ${e.boost === 1 ? 'Match' : 'Matches'}`));
  for (const o of e.offers ?? []) {
    const row = el('div', 'evo-offer');
    const txt = el('div');
    txt.append(el('strong', undefined, o.label), el('p', 'evo-text', o.text));
    const buy = button(o.price, o.onBuy);
    buy.className = 'btn evo-buy';
    buy.disabled = !o.affordable;
    row.append(txt, buy);
    more.append(row);
  }
  body.append(more);
}

function settingsTab(body: HTMLElement, h: HomeInfo): void {
  body.append(
    el('h2', 'home-h2', 'Einstellungen'),
    settingsList(h.settings),
    el('p', 'settings-note', 'Dein Spielstand und alle Einstellungen bleiben auf diesem Gerät.'),
    el('p', 'settings-note settings-version', `Version ${typeof __BUILD__ === 'string' ? __BUILD__ : 'dev'}`),
  );
}
