import { richText } from './icons';
import { playReward, STAR_DELAY, type RewardFx, type RewardParts } from './reward';
import { RARITY_LABEL, type Rarity } from '../../../core-framework/inventory/inventory';
import { SYNERGY_TEXT, TAG_LABEL, TAGS, type AbilityTag, type TendrilAbility } from '../abilities';
import type { Difficulty, LevelDef } from '../types';
import type { XpLine } from '../xp';

/*
 * DOM-Overlays über dem Spielfeld: Levelauswahl, Pause und Ergebnis.
 * Buttons sind echte <button>-Elemente (Tastatur, Screenreader, große Touch-Ziele).
 */

export interface LevelEntry {
  level: LevelDef;
  unlocked: boolean;
  completed: boolean;
  bestTime?: number | undefined;
  /** Beste Sterne 0–3. */
  stars: number;
  /** Warum gesperrt (Text), falls gesperrt. */
  lockReason?: string | undefined;
  /** Ziel als Satz und Symbol. */
  goal: string;
  goalIcon: string;
  /** Gegner-Persönlichkeit(en), z. B. „Gegner: ⚔ Stürmer“. */
  enemy?: string | undefined;
}

/** Kapitel mit seinen Leveln für die Levelauswahl. */
export interface ChapterEntry {
  id: number;
  name: string;
  theme: string;
  stars: number;
  maxStars: number;
  /** Sterne aus den übrigen Leveln, die den Boss öffnen. */
  bossStars: number;
  levels: LevelEntry[];
}

export interface SettingsInfo {
  sound: boolean;
  haptics: boolean;
  /** Vibration gibt es nur auf manchen Geräten (nicht in iOS Safari). */
  hapticsSupported: boolean;
  onToggle(key: 'sound' | 'haptics'): void;
}

export interface PauseHandlers {
  resume(): void;
  restart(): void;
  /** Match verlassen (Kampagne: zur Levelauswahl, Run: zum Menü, der Run bleibt gespeichert). */
  menu(): void;
  leaveLabel: string;
  leaveDetail: string;
  settings: SettingsInfo;
}

/** Schalter für Sound und Vibration (Einstellungen-Seite und Pause). */
export function settingsList(settings: SettingsInfo): HTMLElement {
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
      settings.onToggle(key);
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    });
    return b;
  };
  list.append(row('sound', 'Sound', 'Klänge bei Treffern, Eroberungen und Knöpfen', settings.sound));
  if (settings.hapticsSupported) {
    list.append(row('haptics', 'Vibration', 'Kurzes Feedback beim Verbinden und Erobern', settings.haptics));
  }
  return list;
}

export interface ResultInfo {
  won: boolean;
  seconds: number;
  cellsOwned: number;
  cellsTotal: number;
  hasNext: boolean;
  newBest: boolean;
  /** Sterne dieses Matches mit den Bedingungen (nur Kampagne). */
  stars?: { count: number; criteria: { label: string; met: boolean }[]; newStars: number };
  /** Strategie-Tipp (nach mehreren Niederlagen in Folge). */
  tip?: string | null;
  /** Sporen nach dem Match (Ziel der fliegenden Sporen), nur mit Monetarisierung. */
  wallet?: { icon: string; amount: number } | undefined;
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
  /** Verfügbare Reroll-Marken. */
  rerolls: number;
}

export interface RunEndInfo {
  won: boolean;
  /** Geschaffte Stufen. */
  cleared: number;
  total: number;
  owned: OwnedAbility[];
  newRecord: boolean;
  /** Erreichtes Run-Level. */
  runLevel: number;
  /** Strategie-Tipp (nach mehreren Niederlagen in Folge). */
  tip?: string | null;
}

/** Ein Fortschrittsbalken (Run-Level oder Konto-Level). */
export interface XpBarInfo {
  id: 'run' | 'account';
  label: string;
  level: number;
  into: number;
  needed: number;
  maxed: boolean;
  /** Füllstand vor dem Gewinn (für die Animation); 0 nach einem Aufstieg. */
  fromFraction: number;
  levelUp: boolean;
}

/** XP-Auswertung eines Matches. */
export interface XpSummaryInfo {
  lines: XpLine[];
  bars: XpBarInfo[];
  /** Hervorgehobener Balken: der am nächsten an 100 %. */
  focus: 'run' | 'account' | null;
  /** Neuigkeiten: Aufstiege, Freischaltungen, Reroll-Marken. */
  news: string[];
  /** Verdiente Spielwährung (Anzeige als eigene Zeile). */
  currency?: { amount: number; label: string } | undefined;
  /** Freiwilliger Bonus (Werbung bzw. VIP), z. B. +50 % XP. `claim` liefert den Ergebnistext oder null. */
  bonus?: BonusOffer | undefined;
}

/** Ein Knopf für eine Belohnung per Werbung (bzw. ohne Werbung für VIPs). */
export interface BonusOffer {
  label: string;
  claim(): Promise<string | null>;
}

export interface ShopItemInfo {
  id: string;
  kind: 'skin' | 'trail';
  label: string;
  color?: string | undefined;
  description?: string | undefined;
  /** Preis in Spielwährung oder 'vip'. */
  price: number | 'vip';
  owned: boolean;
  selected: boolean;
  affordable: boolean;
}

export interface ShopInfo {
  currency: number;
  currencyLabel: string;
  currencyIcon: string;
  vip: boolean;
  vipPrice: string;
  vipBenefits: readonly string[];
  items: ShopItemInfo[];
  packs: { id: string; title: string; price: string }[];
}

export interface ShopHandlers {
  buyItem(id: string): void;
  useItem(id: string): void;
  buyPack(id: string): void;
  buyVip(): void;
  back(): void;
}

export interface SkinOption {
  id: string;
  label: string;
  color: string;
  unlocked: boolean;
  /** Konto-Level, ab dem die Farbe frei ist. */
  unlockLevel: number;
  selected: boolean;
}

/** Konto-Level und Farbwahl im Menü. */
export interface AccountMenuInfo {
  level: number;
  into: number;
  needed: number;
  maxed: boolean;
  next?: { level: number; label: string } | undefined;
  skins: SkinOption[];
  onSkin(id: string): void;
  /** Geldbörse und Shop (fehlt, wenn Monetarisierung aus ist). */
  shop?: { currency: number; icon: string; vip: boolean; onOpen(): void } | undefined;
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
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
  /** Klang/Vibration für Belohnungsmomente (von main gesetzt). */
  fx: RewardFx | undefined;

  constructor(
    private readonly root: HTMLElement,
    private readonly hud: HTMLElement,
  ) {}

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  hide(): void {
    this.root.hidden = true;
    this.root.classList.remove('is-home');
    this.root.replaceChildren();
    this.hud.hidden = false;
  }

  /**
   * Pause: Weiter, Neustart und Verlassen (beides mit Rückfrage, damit kein Fehltipp ein Match
   * kostet), dazu Sound/Vibration – damit man dafür nicht das Match verlassen muss.
   */
  showPause(handlers: PauseHandlers): void {
    const panel = el('div', 'panel pause');
    panel.dataset.screen = 'pause';
    const main = (): void => {
      const restart = button('Neustart', () =>
        confirmView('Level neu starten?', 'Der bisherige Fortschritt in diesem Match geht verloren.', 'Neu starten', handlers.restart),
      );
      const leave = button(handlers.leaveLabel, () =>
        confirmView(`${handlers.leaveLabel}?`, handlers.leaveDetail, handlers.leaveLabel, handlers.menu),
      );
      panel.replaceChildren(
        el('h2', 'result-title', 'Pause'),
        button('Weiter', handlers.resume, true),
        restart,
        leave,
        settingsList(handlers.settings),
      );
    };
    const confirmView = (title: string, detail: string, yes: string, action: () => void): void => {
      panel.dataset.screen = 'confirm';
      const no = button('Abbrechen', () => {
        panel.dataset.screen = 'pause';
        main();
      });
      panel.replaceChildren(el('h2', 'result-title', title), el('p', 'subtitle', detail), button(yes, action, true), no);
      if (usingKeyboard) no.focus({ preventScroll: true });
    };
    main();
    this.open(panel, true);
  }

  /** Zurück-Taste in der Pause: offene Rückfrage schließen, sonst weiterspielen. */
  backInPause(resume: () => void): void {
    const panel = this.root.querySelector<HTMLElement>('.panel.pause');
    if (panel?.dataset.screen === 'confirm') panel.querySelector<HTMLButtonElement>('button:last-of-type')?.click();
    else resume();
  }

  /** Welche Ansicht gerade offen ist (für die Zurück-Taste). */
  get screen(): string | undefined {
    return (this.root.firstElementChild as HTMLElement | null)?.dataset.screen;
  }

  showResult(info: ResultInfo, handlers: { next(): void; retry(): void; menu(): void }, xp?: XpSummaryInfo): void {
    const panel = el('div', 'panel result');
    panel.dataset.screen = 'result';
    panel.append(el('h2', `result-title ${info.won ? 'won' : 'lost'}`, info.won ? 'Gewonnen!' : 'Verloren'));
    if (info.stars) panel.append(starsBlock(info.stars));
    const stats = el('div', 'stats');
    const stat = (value: string, label: string): HTMLElement => {
      const d = el('div');
      d.append(el('strong', undefined, value), label);
      return d;
    };
    stats.append(stat(formatTime(info.seconds), 'Zeit'), stat(`${info.cellsOwned}/${info.cellsTotal}`, 'Zellen'));
    panel.append(stats);
    if (info.won && info.newBest) panel.append(el('p', 'new-best', 'Neue Bestzeit!'));
    if (info.tip) panel.append(lossTipEl(info.tip));
    if (xp) panel.append(xpSummary(xp, true));
    // Aktionen fest am unteren Rand: Der Hauptknopf ist immer ohne Scrollen erreichbar.
    const actions = el('div', 'result-actions');
    if (info.won && info.hasNext) actions.append(button('Nächstes Level', handlers.next, true));
    const row = el('div', 'result-row');
    row.append(button(info.won ? 'Nochmal' : 'Nochmal versuchen', handlers.retry, !info.won || !info.hasNext), button('Levelauswahl', handlers.menu));
    actions.append(row);
    if (xp?.bonus) actions.append(bonusChip(xp.bonus));
    panel.append(actions);
    let wallet: RewardParts['wallet'];
    if (info.wallet) {
      const pill = el('div', 'result-wallet');
      pill.setAttribute('aria-label', `${info.wallet.amount} Sporen`);
      panel.prepend(pill);
      const earned = xp?.currency?.amount ?? 0;
      wallet = { el: pill, before: info.wallet.amount - earned, after: info.wallet.amount, icon: info.wallet.icon };
    }
    this.open(panel, true);
    playReward(
      {
        panel,
        starCount: info.stars?.count ?? 0,
        xpEl: panel.querySelector<HTMLElement>('.xp-total strong'),
        xpTotal: xp ? xp.lines.reduce((n, l) => n + l.amount, 0) : undefined,
        sporesEl: panel.querySelector<HTMLElement>('.xp-spores'),
        spores: xp?.currency?.amount,
        wallet,
      },
      this.fx,
    );
  }

  /** Nach einem Stufen-Sieg: 1 aus 3 Fähigkeiten wählen. */
  showDraft(
    info: DraftInfo,
    onPick: (id: string) => void,
    onReroll: () => void,
    xp?: XpSummaryInfo,
    bonusReroll?: BonusOffer,
  ): void {
    const panel = el('div', 'panel draft');
    panel.append(
      el('p', 'eyebrow', `Stufe ${info.cleared}/${info.total} geschafft`),
      el('h2', 'draft-title', 'Wähle eine Fähigkeit'),
    );
    if (xp) panel.append(xpSummary(xp));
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
    if (info.rerolls > 0) {
      const b = button(`🎲 Neu würfeln · ${info.rerolls} ${info.rerolls === 1 ? 'Marke' : 'Marken'}`, onReroll);
      b.classList.add('reroll');
      panel.append(b);
    } else if (!bonusReroll) {
      panel.append(el('p', 'run-text center', 'Reroll-Marken gibt es für jeden Run-Level-Aufstieg.'));
    }
    if (bonusReroll) panel.append(bonusButton(bonusReroll));
    if (info.owned.length > 0) panel.append(ownedList(info.owned, info.tagCounts));
    this.open(panel, false);
  }

  /** Ende eines Runs (geschafft oder verloren). */
  showRunEnd(info: RunEndInfo, handlers: { again(): void; menu(): void }, xp?: XpSummaryInfo): void {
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
    stats.append(
      stat(`${info.cleared}/${info.total}`, 'Stufen'),
      stat(String(info.owned.length), 'Fähigkeiten'),
      stat(String(info.runLevel), 'Run-Level'),
    );
    panel.append(stats);
    if (info.newRecord && !info.won) panel.append(el('p', 'new-best', 'Neuer Rekord!'));
    if (xp) panel.append(xpSummary(xp));
    if (info.tip) panel.append(lossTipEl(info.tip));
    if (info.owned.length > 0) panel.append(ownedList(info.owned));
    panel.append(button('Neuer Run', handlers.again, true), button('Levelauswahl', handlers.menu));
    this.open(panel, false);
  }

  /** Nach einer Niederlage im Run: Stufe einmal wiederholen (Werbung/VIP) oder aufgeben. */
  showSecondChance(info: { stage: number; total: number; offer: BonusOffer }, handlers: { giveUp(): void }): void {
    const panel = el('div', 'panel');
    panel.append(
      el('h2', 'result-title lost', 'Verloren'),
      el('p', 'subtitle', `Stufe ${info.stage}/${info.total}. Einmal pro Run darfst du eine Stufe wiederholen.`),
      bonusButton(info.offer, true),
      button('Aufgeben', handlers.giveUp),
    );
    this.open(panel, false);
  }

  /** Shop: VIP-Pass, Kosmetik gegen Spielwährung, Währungspakete (alles simuliert). */
  /**
   * Eigene Ansicht (z. B. die Startseite mit Tabs). `home`: volle Fläche, Tab-Leiste unten fest.
   * Die Scrollposition bleibt erhalten, wenn `keepScroll` gesetzt ist (Neuzeichnen im selben Tab).
   */
  showPanel(panel: HTMLElement, opts: { home?: boolean; keepScroll?: boolean } = {}): void {
    if (opts.home) panel.dataset.screen ??= 'home';
    const top = opts.keepScroll ? this.root.scrollTop : 0;
    this.root.classList.toggle('is-home', !!opts.home);
    this.open(panel, false);
    this.root.scrollTop = top;
  }

  private open(panel: HTMLElement, showHud: boolean): void {
    if (!panel.classList.contains('home')) this.root.classList.remove('is-home');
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

/** XP-Zeilen, Balken (der nächste an 100 % hervorgehoben) und Neuigkeiten. */
function xpSummary(info: XpSummaryInfo, compact = false): HTMLElement {
  const box = el('div', `xp${compact ? ' compact' : ''}`);
  if (compact) {
    // Eine Zeile mit der Summe; die Aufschlüsselung klappt bei Bedarf auf.
    const total = info.lines.reduce((n, l) => n + l.amount, 0);
    const details = el('details', 'xp-details');
    const summary = el('summary', 'xp-total');
    summary.append(el('strong', undefined, `+${total} XP`));
    if (info.currency) summary.append(el('strong', 'xp-spores', `+${info.currency.amount} Sporen`));
    summary.append(el('span', 'xp-more', 'Details'));
    const lines = el('div', 'xp-lines');
    for (const l of info.lines) {
      const row = el('div', 'xp-line');
      row.append(el('span', undefined, l.label), el('strong', undefined, `+${l.amount} XP`));
      lines.append(row);
    }
    details.append(summary, lines);
    box.append(details);
    for (const bar of info.bars) box.append(xpBar(bar, bar.id === info.focus));
    for (const n of info.news) box.append(el('div', 'xp-news', n));
    return box;
  }
  const lines = el('div', 'xp-lines');
  for (const l of info.lines) {
    const row = el('div', 'xp-line');
    row.append(el('span', undefined, l.label), el('strong', undefined, `+${l.amount} XP`));
    lines.append(row);
  }
  box.append(lines);
  for (const bar of info.bars) box.append(xpBar(bar, bar.id === info.focus));
  if (info.currency) {
    const row = el('div', 'xp-line xp-currency');
    row.append(el('span', undefined, info.currency.label), el('strong', undefined, `+${info.currency.amount}`));
    lines.append(row);
  }
  for (const n of info.news) box.append(el('div', 'xp-news', n));
  if (info.bonus) box.append(bonusButton(info.bonus));
  return box;
}

/** Kleiner Bonus-Knopf (Werbung) unter den Hauptaktionen – nicht lauter als „Weiter“. */
function bonusChip(offer: BonusOffer): HTMLElement {
  const b = bonusButton(offer);
  b.classList.add('chip');
  return b;
}

/** Bonus-Knopf: nach dem Einlösen ersetzt ihn der Ergebnistext. */
function bonusButton(offer: BonusOffer, primary = false): HTMLElement {
  const b = button(offer.label, () => {
    b.disabled = true;
    void offer.claim().then((result) => {
      if (!b.isConnected) return;
      if (result) b.replaceWith(el('div', 'xp-news', result));
      else b.disabled = false;
    });
  }, primary);
  b.classList.add('bonus');
  return b;
}

export function shopItem(item: ShopItemInfo, info: ShopInfo, h: ShopHandlers): HTMLElement {
  const card = el('div', `shop-item${item.selected ? ' selected' : ''}`);
  const swatch = el('span', `shop-swatch ${item.kind}`);
  if (item.color) swatch.style.setProperty('--skin', item.color);
  card.append(swatch, el('div', 'shop-label', item.label));
  if (item.description) card.append(el('div', 'shop-desc', item.description));
  let action: HTMLButtonElement;
  if (item.owned) {
    action = button(item.selected ? 'Ausgewählt' : 'Verwenden', () => h.useItem(item.id), !item.selected);
    action.disabled = item.selected;
  } else if (item.price === 'vip') {
    action = button('Nur VIP', h.buyVip);
    action.disabled = info.vip;
  } else {
    action = button(`${info.currencyIcon} ${item.price}`, () => h.buyItem(item.id));
    action.disabled = !item.affordable;
    if (!item.affordable) action.title = `Zu wenig ${info.currencyLabel}`;
  }
  action.setAttribute('aria-label', `${item.label}: ${action.textContent}`);
  card.append(action);
  return card;
}

function xpBar(bar: XpBarInfo, focus: boolean): HTMLElement {
  const wrap = el('div', `xp-bar${focus ? ' focus' : ''}`);
  wrap.dataset.track = bar.id;
  const head = el('div', 'xp-bar-head');
  head.append(el('span', 'xp-bar-label', `${bar.label} ${bar.level}`));
  const rest = bar.needed - bar.into;
  const caption = bar.maxed
    ? 'Höchstes Level'
    : focus
      ? `Nur noch ${rest} XP bis Level ${bar.level + 1}!`
      : `${bar.into}/${bar.needed} XP`;
  head.append(el('span', 'xp-bar-caption', caption));
  const track = el('div', 'xp-track');
  const fill = el('div', 'xp-fill');
  const target = bar.maxed ? 1 : bar.into / Math.max(1, bar.needed);
  fill.style.width = `${Math.round(bar.fromFraction * 100)}%`;
  // Nach dem Einblenden zum neuen Stand wachsen lassen.
  requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.width = `${Math.round(target * 100)}%`)));
  track.append(fill);
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', `${bar.label} ${bar.level}`);
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', String(bar.needed));
  track.setAttribute('aria-valuenow', String(bar.into));
  wrap.append(head, track);
  return wrap;
}

export function accountCard(a: AccountMenuInfo): HTMLElement {
  const box = el('div', 'account');
  const head = el('div', 'xp-bar-head');
  head.append(
    el('span', 'xp-bar-label', `Konto-Level ${a.level}`),
    el('span', 'xp-bar-caption', a.maxed ? 'Höchstes Level' : `${a.into}/${a.needed} XP`),
  );
  const track = el('div', 'xp-track');
  const fill = el('div', 'xp-fill');
  fill.style.width = `${Math.round((a.maxed ? 1 : a.into / Math.max(1, a.needed)) * 100)}%`;
  track.append(fill);
  box.append(head, track);
  if (a.next) box.append(el('div', 'account-next', `Level ${a.next.level}: ${a.next.label}`));
  return box;
}

export function skinPicker(a: AccountMenuInfo): HTMLElement {
  const row = el('div', 'skins');
  row.append(el('span', 'skins-label', 'Farbe'));
  for (const skin of a.skins) {
    const b = el('button', `skin${skin.selected ? ' selected' : ''}`) as HTMLButtonElement;
    b.type = 'button';
    b.style.setProperty('--skin', skin.color);
    b.disabled = !skin.unlocked;
    b.setAttribute('aria-pressed', String(skin.selected));
    b.setAttribute('aria-label', skin.unlocked ? skin.label : `${skin.label}, ab Konto-Level ${skin.unlockLevel}`);
    b.title = skin.unlocked ? skin.label : `Ab Level ${skin.unlockLevel}`;
    if (!skin.unlocked) b.append(el('span', 'skin-lock', String(skin.unlockLevel)));
    b.addEventListener('click', () => {
      a.onSkin(skin.id);
      row.querySelectorAll('.skin').forEach((x) => {
        x.classList.toggle('selected', x === b);
        x.setAttribute('aria-pressed', String(x === b));
      });
    });
    row.append(b);
  }
  return row;
}

export function runCard(run: RunMenuInfo): HTMLElement {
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

export function el(tag: string, className?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) richText(e, text);
  return e;
}

export function button(label: string, onClick: () => void, primary = false): HTMLButtonElement {
  const b = el('button', `btn${primary ? ' primary' : ''}`, label) as HTMLButtonElement;
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** Strategie-Tipp auf Ergebnisbildschirmen. */
function lossTipEl(tip: string): HTMLElement {
  const p = el('p', 'loss-tip');
  p.append(el('strong', undefined, 'Tipp: '), tip);
  return p;
}

export function starString(n: number): string {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
}

/** Sterne auf dem Ergebnisbildschirm: drei Sterne, darunter die Bedingungen mit Haken. */
function starsBlock(stars: { count: number; criteria: { label: string; met: boolean }[]; newStars: number }): HTMLElement {
  const box = el('div', 'result-stars');
  const row = el('div', 'star-row');
  row.setAttribute('aria-label', `${stars.count} von 3 Sternen`);
  for (let i = 0; i < 3; i++) {
    const s = el('span', `star${i < stars.count ? ' on' : ''}`, '★');
    s.style.animationDelay = `${STAR_DELAY(i)}s`;
    row.append(s);
  }
  box.append(row);
  const list = el('ul', 'star-criteria');
  for (const c of stars.criteria) list.append(el('li', c.met ? 'met' : '', `${c.met ? '✓' : '○'} ${c.label}`));
  box.append(list);
  if (stars.newStars > 0) box.append(el('p', 'star-new', `+${stars.newStars} ${stars.newStars === 1 ? 'neuer Stern' : 'neue Sterne'}`));
  return box;
}
