/**
 * Startseite (Menü A): Kopfzeile mit Konto-Level, Sporen und Einstellungen, darunter je nach
 * Tab Start („Weiter“-Karte mit großem Spielen-Knopf), Levelauswahl, Shop oder Profil.
 * Unten eine feste Tab-Leiste. Gebaut aus echten Buttons (Tastatur, Screenreader, 44-px-Ziele).
 */
import { BOSS_STARS } from '../levels';
import type { Faction, LevelDef, LevelGoal } from '../types';
import {
  accountCard,
  button,
  DIFFICULTY_LABEL,
  el,
  formatTime,
  runCard,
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
export type HomeTab = 'start' | 'levels' | 'shop' | 'profile' | 'settings';
export type ShopSection = 'skin' | 'trail' | 'packs';

export interface ShopTabInfo {
  info: ShopInfo;
  handlers: Omit<ShopHandlers, 'back'>;
  section: ShopSection;
  onSection(section: ShopSection): void;
  /** Mehr-Prozent je Sporen-Paket und das Paket mit dem besten Wert. */
  packBonus: Record<string, number>;
  bestPack: string | null;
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
  settings: SettingsInfo;
  shop?: ShopTabInfo | undefined;
  stats: { completed: number; total: number; bestStage: number };
}

const TAB_LABEL: Record<HomeTab, string> = { start: 'Start', levels: 'Level', shop: 'Shop', profile: 'Profil', settings: 'Einstellungen' };

/** Stroke-Icons (feste Zeichenketten, keine Nutzerdaten). */
const ICON: Record<Exclude<HomeTab, 'settings'> | 'gear' | 'play' | 'target', string> = {
  start: '<path d="M3 11l9-7 9 7v9H3z"/>',
  levels: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18c6 0 2-12 8-12"/>',
  shop: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 5-6 8-6s7 2 8 6"/>',
  gear: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/>',
};

function icon(name: keyof typeof ICON): HTMLElement {
  const s = el('span', 'home-ico');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;
  return s;
}

/** Die komplette Startseite für den gewählten Tab. */
export function renderHome(h: HomeInfo): HTMLElement {
  const tab = h.tab === 'shop' && !h.shop ? 'start' : h.tab;
  const panel = el('div', 'panel home');
  panel.dataset.tab = tab;
  panel.append(header(h, tab));
  const body = el('div', 'home-body');
  if (tab === 'start') startTab(body, h);
  else if (tab === 'levels') levelsTab(body, h);
  else if (tab === 'shop') shopTab(body, h.shop!);
  else if (tab === 'settings') settingsTab(body, h);
  else profileTab(body, h);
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
      h.shop?.onSection('packs');
      h.onTab('shop');
    });
    wallet.className = 'home-wallet';
    wallet.append(`${a.shop.icon} ${a.shop.currency}`, el('span', 'home-plus', '+'));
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
  const tabs: HomeTab[] = h.shop ? ['start', 'levels', 'shop', 'profile'] : ['start', 'levels', 'profile'];
  bar.style.setProperty('--tabs', String(tabs.length));
  for (const t of tabs) {
    const b = button('', () => h.onTab(t));
    b.className = `home-tab${t === active ? ' active' : ''}`;
    if (t === active) b.setAttribute('aria-current', 'page');
    b.append(icon(t as Exclude<HomeTab, 'settings'>), el('span', undefined, TAB_LABEL[t]));
    bar.append(b);
  }
  return bar;
}

// --------------------------------------------------------------------------------- Start

function startTab(body: HTMLElement, h: HomeInfo): void {
  const title = el('h1', 'title home-title');
  title.append('Tendr', el('span', 'accent', 'i'), 'l');
  body.append(title);
  if (h.next) body.append(heroCard(h.next, h.onSelect));

  const tiles = el('div', 'home-tiles');
  const chapter = h.chapters.find((c) => c.levels.some((l) => l.level.id === h.next?.entry.level.id)) ?? h.chapters[0];
  if (chapter) {
    const t = button('', () => h.onTab('levels'));
    t.className = 'home-tile';
    t.setAttribute('aria-label', `Kapitel ${chapter.id}: ${chapter.name}, ${chapter.stars} von ${chapter.maxStars} Sternen – Levelauswahl`);
    const bar = el('span', 'home-track gold');
    const fill = el('span', 'home-fill');
    fill.style.width = `${Math.round((chapter.stars / Math.max(1, chapter.maxStars)) * 100)}%`;
    bar.append(fill);
    t.append(
      el('span', 'tile-kicker', `Kapitel ${chapter.id}`),
      el('span', 'tile-title', chapter.name),
      el('span', 'tile-stars', `★ ${chapter.stars}/${chapter.maxStars}`),
      bar,
    );
    tiles.append(t);
  }
  tiles.append(runTile(h.run));
  body.append(tiles);
  if (h.account.next) {
    body.append(el('p', 'home-reward', `Nächste Belohnung: Konto-Level ${h.account.next.level} – ${h.account.next.label}`));
  }
}

function heroCard(next: NonNullable<HomeInfo['next']>, onSelect: (level: LevelDef) => void): HTMLElement {
  const { entry } = next;
  const lv = entry.level;
  const card = el('div', 'hero');
  const row = el('div', 'hero-row');
  row.append(levelPreview(lv));
  const text = el('div', 'hero-text');
  text.append(
    el('span', 'tile-kicker', `${next.replay ? 'Nochmal' : 'Weiter'} · Level ${lv.id}`),
    el('span', 'hero-name', lv.name),
  );
  const stars = el('span', 'hero-stars', starString(entry.stars));
  stars.setAttribute('aria-label', `${entry.stars} von 3 Sternen`);
  text.append(stars, el('span', 'hero-goal', `${entry.goalIcon} ${entry.goal}`));
  if (entry.enemy) text.append(el('span', 'hero-enemy', entry.enemy));
  row.append(text);
  card.append(row, el('p', 'hero-hint', lv.hint));
  const play = button('', () => onSelect(lv), true);
  play.classList.add('hero-play');
  play.append(icon('play'), 'Spielen');
  play.setAttribute('aria-label', `Spielen: Level ${lv.id} ${lv.name}`);
  card.append(play);
  return card;
}

const PREVIEW_FILL: Record<Faction, string> = {
  player: 'var(--player)',
  enemy: '#e11d48',
  enemy2: '#ea580c',
  enemy3: '#9333ea',
  neutral: '#94a3b8',
};

/** Kleine Karte des Levels aus seinen Zellen (Weltkoordinaten 1000×1600). */
function levelPreview(def: LevelDef): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1000 1600');
  svg.setAttribute('class', 'hero-map');
  svg.setAttribute('aria-hidden', 'true');
  for (const c of def.cells) {
    const circle = document.createElementNS(NS, 'circle');
    circle.setAttribute('cx', String(c.x));
    circle.setAttribute('cy', String(c.y));
    circle.setAttribute('r', String(60 + Math.min(100, c.energy) * 0.8));
    circle.style.fill = PREVIEW_FILL[c.owner];
    svg.append(circle);
  }
  return svg;
}

function runTile(run: RunMenuInfo): HTMLElement {
  const label = !run.unlocked ? 'Run gesperrt' : run.active ? `Run fortsetzen · Stufe ${run.active.stage}/${run.active.total}` : 'Run starten';
  const t = button('', () => (run.active ? run.onResume() : run.onStart()));
  t.className = 'home-tile dark';
  t.disabled = !run.unlocked;
  t.setAttribute('aria-label', run.unlocked ? label : 'Run: schaffe zuerst Level 1');
  const record = run.bestStage > 0 ? `Rekord: Stufe ${run.bestStage}/4` : 'Fähigkeiten sammeln';
  t.append(
    el('span', 'tile-kicker', 'Run'),
    el('span', 'tile-title', '4 Stufen'),
    el('span', 'tile-meta', run.unlocked ? record : 'Schaffe zuerst Level 1.'),
  );
  if (run.unlocked) t.append(el('span', 'tile-action', run.active ? `Weiter · Stufe ${run.active.stage} ›` : 'Starten ›'));
  return t;
}

// -------------------------------------------------------------------------------- Level

/** Abstand zweier Level auf dem Pfad und Höhe eines Kapitel-Banners (px). */
const STEP = 92;
const BANNER = 84;
const PAD_TOP = 48;
const PAD_BOTTOM = 40;
/** Schlangenlinie: x-Position (Prozent der Breite) je Level im Kapitel, von unten nach oben. */
const ZIGZAG = [26, 58, 76, 52, 24, 40, 70, 50];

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
function levelsTab(body: HTMLElement, h: HomeInfo): void {
  const stars = h.chapters.reduce((n, c) => n + c.stars, 0);
  const maxStars = h.chapters.reduce((n, c) => n + c.maxStars, 0);
  const head = el('div', 'path-head');
  head.append(el('h2', 'home-h2', 'Levelauswahl'), el('span', 'path-stars', `★ ${stars}/${maxStars}`));
  head.setAttribute('aria-label', `Levelauswahl, ${stars} von ${maxStars} Sternen`);
  body.append(head);

  // Positionen: von oben nach unten das letzte Kapitel zuerst, im Kapitel der Boss oben.
  const nodes: PathNode[] = [];
  const banners: { chapter: ChapterEntry; y: number }[] = [];
  let y = PAD_TOP;
  for (const chapter of [...h.chapters].reverse()) {
    const levels = chapter.levels;
    for (let i = levels.length - 1; i >= 0; i--) {
      nodes.push({ entry: levels[i]!, chapter, x: ZIGZAG[i % ZIGZAG.length]!, y: y + STEP / 2 });
      y += STEP;
    }
    banners.push({ chapter, y: y + BANNER / 2 });
    y += BANNER;
  }
  const height = y + PAD_BOTTOM;
  nodes.reverse(); // ab jetzt Level 1 zuerst
  const current = nodes.find((n) => n.entry.unlocked && !n.entry.completed) ?? null;
  const lastOpen = nodes.reduce((k, n, i) => (n.entry.unlocked || n.entry.completed ? i : k), 0);

  const map = el('div', 'path-map');
  map.style.height = `${height}px`;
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
    fillSheet(sheet, node.entry, h.onSelect);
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
      const need = el('span', `path-boss-need${node.x > 50 ? ' left' : ''}`, `ab ★ ${BOSS_STARS}`);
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
  body.append(map, runCard(h.run));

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
  // Ein paar ruhende Zellen am Rand als Deko (fest verteilt, kein Zufall).
  for (let i = 0; i < nodes.length; i += 3) {
    const n = nodes[i]!;
    const c = document.createElementNS(NS, 'ellipse');
    c.setAttribute('class', 'path-dot');
    c.setAttribute('cx', String(n.x > 50 ? 8 + (i % 4) : 92 - (i % 4)));
    c.setAttribute('cy', String(n.y + 20));
    c.setAttribute('rx', String(1.2 + (i % 3) * 0.4));
    c.setAttribute('ry', String(5 + (i % 3) * 2));
    svg.append(c);
  }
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
    b.append(el('span', 'path-node-boss', 'Boss'), el('span', 'path-node-num', String(level.id)));
  } else {
    b.textContent = String(level.id);
  }
  if (!entry.unlocked) b.setAttribute('aria-disabled', 'true');
  b.setAttribute(
    'aria-label',
    `Level ${level.id}: ${level.name}, ${level.boss ? 'Boss' : DIFFICULTY_LABEL[level.difficulty]}${entry.completed ? `, geschafft, ${entry.stars} von 3 Sternen` : ''}${entry.unlocked ? '' : ', gesperrt'}${isCurrent ? ', aktuell' : ''}`,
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
function fillSheet(sheet: HTMLElement, entry: LevelEntry, onSelect: (level: LevelDef) => void): void {
  const { level } = entry;
  const info = el('div', 'path-sheet-info');
  info.append(
    el('span', 'path-sheet-kicker', `Level ${level.id} · ${entry.unlocked ? starString(entry.stars) : 'gesperrt'}${entry.bestTime !== undefined ? ` · Bestzeit ${formatTime(entry.bestTime)}` : ''}`),
    el('strong', 'path-sheet-name', level.name),
    el('span', 'path-sheet-line', entry.unlocked ? levelFacts(entry) : entry.lockReason ?? 'Schaffe zuerst das vorherige Level.'),
  );
  const play = button(entry.unlocked ? 'Spielen' : 'Gesperrt', () => onSelect(level), true);
  play.className = 'path-play';
  play.disabled = !entry.unlocked;
  play.setAttribute('aria-label', entry.unlocked ? `Level ${level.id} spielen` : `Level ${level.id} gesperrt`);
  sheet.replaceChildren(info, play);
  sheet.classList.toggle('locked', !entry.unlocked);
}

// --------------------------------------------------------------------------------- Shop

const SECTION_LABEL: Record<ShopSection, string> = { skin: 'Farben', trail: 'Ranken', packs: 'Sporen' };

function shopTab(body: HTMLElement, s: ShopTabInfo): void {
  const { info, handlers } = s;
  body.append(el('h2', 'home-h2', 'Shop'));

  const vip = el('div', `vip-card${info.vip ? ' active' : ''}`);
  const text = el('div', 'vip-text');
  text.append(el('span', 'vip-flag', info.vip ? 'AKTIV' : 'TOP-ANGEBOT'), el('span', 'vip-title', 'VIP-Pass'));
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
  body.append(vip);

  const tabs = el('div', 'seg');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Shop-Bereiche');
  for (const sec of ['skin', 'trail', 'packs'] as const) {
    const b = button(SECTION_LABEL[sec], () => s.onSection(sec));
    b.className = `seg-btn${sec === s.section ? ' active' : ''}`;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(sec === s.section));
    tabs.append(b);
  }
  body.append(tabs);

  const grid = el('div', 'shop-grid');
  if (s.section === 'packs') {
    for (const p of info.packs) grid.append(packTile(p, s, info, handlers));
  } else {
    for (const item of info.items.filter((i) => i.kind === s.section)) {
      const card = shopItem(item, info, { ...handlers, back: () => {} });
      card.prepend(itemPreview(item.kind, item.color, item.id));
      card.querySelector('.shop-swatch')?.remove();
      grid.append(card);
    }
  }
  body.append(grid, el('p', 'shop-note', 'Testmodus: Käufe und Werbung sind simuliert, es wird nichts berechnet.'));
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
  b.style.fill = '#94a3b8';
  svg.append(path, a, b);
  return svg;
}

// ------------------------------------------------------------------------------- Profil

function profileTab(body: HTMLElement, h: HomeInfo): void {
  body.append(el('h2', 'home-h2', 'Profil'), accountCard(h.account));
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
  body.append(stats, skinPicker(h.account));

}

// -------------------------------------------------------------------------- Einstellungen

function settingsTab(body: HTMLElement, h: HomeInfo): void {
  body.append(el('h2', 'home-h2', 'Einstellungen'));
  const list = el('div', 'settings-list');
  const row = (key: 'sound' | 'haptics', label: string, detail: string, on: boolean): HTMLElement => {
    const b = el('button', 'setting-row') as HTMLButtonElement;
    b.type = 'button';
    b.setAttribute('aria-pressed', String(on));
    const text = el('span', 'setting-text');
    text.append(el('strong', undefined, label), el('span', undefined, detail));
    const sw = el('span', 'setting-switch');
    sw.setAttribute('aria-hidden', 'true');
    b.append(text, sw);
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => {
      h.settings.onToggle(key);
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    });
    return b;
  };
  list.append(row('sound', 'Sound', 'Klänge bei Treffern, Eroberungen und Knöpfen', h.settings.sound));
  if (h.settings.hapticsSupported) {
    list.append(row('haptics', 'Vibration', 'Kurzes Feedback beim Verbinden und Erobern', h.settings.haptics));
  }
  body.append(list, el('p', 'settings-note', 'Dein Spielstand und alle Einstellungen bleiben auf diesem Gerät.'))
}
