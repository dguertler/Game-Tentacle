/**
 * Monetarisierung – vorerst vollständig SIMULIERT: keine echte Werbung, keine Zahlungen.
 * Spielneutral: Geldbörse (eine Spielwährung, Besitz, VIP), Schnittstellen für Werbung und
 * Käufe mit Test-Umsetzungen (DOM-Dialoge) und Kennzahlen aus der Telemetrie.
 * Später ersetzen echte Anbieter (z. B. AdMob, App-Store-Käufe) nur die Umsetzungen.
 */
import type { TelemetryRecord } from '../telemetry/telemetry';
import { rate, type Rate } from '../telemetry/metrics';

// ---------------------------------------------------------------- Geldbörse

export interface WalletState {
  /** Guthaben der Spielwährung. */
  currency: number;
  /** IDs gekaufter Gegenstände. */
  owned: string[];
  /** VIP-Pass aktiv (simuliertes Abo). */
  vip: boolean;
  /** Tag (YYYY-MM-DD) des zuletzt abgeholten VIP-Tagesbonus. */
  lastDaily: string;
}

export function defaultWallet(): WalletState {
  return { currency: 0, owned: [], vip: false, lastDaily: '' };
}

export function sanitizeWallet(raw: unknown): WalletState {
  const w = defaultWallet();
  if (!raw || typeof raw !== 'object') return w;
  const r = raw as Record<string, unknown>;
  if (Number.isInteger(r.currency) && (r.currency as number) >= 0) w.currency = r.currency as number;
  if (Array.isArray(r.owned)) w.owned = [...new Set(r.owned.filter((x): x is string => typeof x === 'string'))];
  if (typeof r.vip === 'boolean') w.vip = r.vip;
  if (typeof r.lastDaily === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastDaily)) w.lastDaily = r.lastDaily;
  return w;
}

/** Zieht den Preis ab, wenn das Guthaben reicht. Gibt false zurück, wenn nicht (nichts geändert). */
export function spend(wallet: WalletState, price: number, itemId: string): boolean {
  if (wallet.owned.includes(itemId) || wallet.currency < price) return false;
  wallet.currency -= price;
  wallet.owned.push(itemId);
  return true;
}

/** VIP-Tagesbonus: einmal pro Kalendertag. Gibt den Betrag zurück (0, wenn schon abgeholt oder kein VIP). */
export function claimDaily(wallet: WalletState, amount: number, today = new Date().toISOString().slice(0, 10)): number {
  if (!wallet.vip || wallet.lastDaily === today) return 0;
  wallet.lastDaily = today;
  wallet.currency += amount;
  return amount;
}

// ---------------------------------------------------------------- Werbung und Käufe

export interface AdProvider {
  /** Zeigt eine Belohnungs-Werbung. true = bis zum Ende angesehen (Belohnung geben). */
  showRewarded(placement: string): Promise<boolean>;
}

export interface Product {
  id: string;
  title: string;
  /** Angezeigter Preis, z. B. „1,99 €“. */
  price: string;
}

export interface StoreProvider {
  /** Kauft ein Produkt mit Echtgeld. true = gekauft. */
  purchase(product: Product): Promise<boolean>;
}

/** Test-Werbung: Vollbild mit Countdown. Wer vorher abbricht, bekommt keine Belohnung. */
export class SimulatedAds implements AdProvider {
  /** Dauer in Sekunden (0 = sofort, z. B. für Tests). */
  seconds = 5;

  showRewarded(placement: string): Promise<boolean> {
    injectStyles();
    return new Promise((resolve) => {
      if (this.seconds <= 0) return resolve(true);
      const root = el('div', 'sim-overlay');
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-label', 'Werbung (Test)');
      const box = el('div', 'sim-box');
      const label = el('div', 'sim-ad-label', 'Werbung (Test)');
      const art = el('div', 'sim-ad-art', '📺');
      const info = el('p', 'sim-text', `Platzierung: ${placement}. Hier liefe ein Werbevideo.`);
      const count = el('p', 'sim-count');
      const cancel = el('button', 'sim-btn', 'Abbrechen (keine Belohnung)') as HTMLButtonElement;
      cancel.type = 'button';
      box.append(label, art, info, count, cancel);
      root.append(box);
      document.body.append(root);
      let left = this.seconds;
      const tick = (): void => {
        count.textContent = `Belohnung in ${left} s`;
      };
      tick();
      const finish = (ok: boolean): void => {
        clearInterval(timer);
        root.remove();
        resolve(ok);
      };
      const timer = setInterval(() => {
        left--;
        if (left <= 0) finish(true);
        else tick();
      }, 1000);
      cancel.addEventListener('click', () => finish(false));
    });
  }
}

/** Test-Kauf: Bestätigungsdialog, es wird nichts berechnet. */
export class SimulatedStore implements StoreProvider {
  purchase(product: Product): Promise<boolean> {
    injectStyles();
    return new Promise((resolve) => {
      const root = el('div', 'sim-overlay');
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-label', 'Testkauf');
      const box = el('div', 'sim-box');
      box.append(
        el('div', 'sim-ad-label', 'Testkauf'),
        el('h3', 'sim-title', product.title),
        el('p', 'sim-price', product.price),
        el('p', 'sim-text', 'Simuliert – es wird nichts berechnet.'),
      );
      const buy = el('button', 'sim-btn primary', 'Kaufen') as HTMLButtonElement;
      const cancel = el('button', 'sim-btn', 'Abbrechen') as HTMLButtonElement;
      buy.type = cancel.type = 'button';
      const finish = (ok: boolean): void => {
        root.remove();
        resolve(ok);
      };
      buy.addEventListener('click', () => finish(true));
      cancel.addEventListener('click', () => finish(false));
      box.append(buy, cancel);
      root.append(box);
      document.body.append(root);
    });
  }
}

// ---------------------------------------------------------------- Kennzahlen

export interface PlacementStats {
  placement: string;
  offered: number;
  started: number;
  completed: number;
  /** Angenommen, wenn angeboten. */
  takeRate: Rate;
  /** Bis zum Ende angesehen, wenn gestartet. */
  completionRate: Rate;
}

export interface MonetizationStats {
  placements: PlacementStats[];
  purchases: { productId: string; started: number; completed: number }[];
  currencyEarned: number;
  currencySpent: number;
}

/** Auswertung aus `ad_offered`, `ad_watched`, `purchase`, `currency_earned`, `currency_spent`. */
export function computeMonetizationStats(records: readonly TelemetryRecord[]): MonetizationStats {
  const placements = new Map<string, { offered: number; started: number; completed: number }>();
  const purchases = new Map<string, { started: number; completed: number }>();
  const pl = (id: string) => {
    let e = placements.get(id);
    if (!e) placements.set(id, (e = { offered: 0, started: 0, completed: 0 }));
    return e;
  };
  let earned = 0;
  let spent = 0;
  for (const r of records) {
    const p = r.p as Record<string, unknown>;
    if (r.type === 'ad_offered' && typeof p.placement === 'string') pl(p.placement).offered++;
    else if (r.type === 'ad_watched' && typeof p.placement === 'string') {
      const e = pl(p.placement);
      e.started++;
      if (p.completed === true) e.completed++;
    } else if (r.type === 'purchase' && typeof p.productId === 'string') {
      let e = purchases.get(p.productId);
      if (!e) purchases.set(p.productId, (e = { started: 0, completed: 0 }));
      e.started++;
      if (p.completed === true) e.completed++;
    } else if (r.type === 'currency_earned' && typeof p.amount === 'number') earned += p.amount;
    else if (r.type === 'currency_spent' && typeof p.amount === 'number') spent += p.amount;
  }
  return {
    placements: [...placements.entries()]
      .map(([placement, e]) => ({
        placement,
        ...e,
        takeRate: rate(e.started, e.offered),
        completionRate: rate(e.completed, e.started),
      }))
      .sort((a, b) => a.placement.localeCompare(b.placement)),
    purchases: [...purchases.entries()].map(([productId, e]) => ({ productId, ...e })),
    currencyEarned: earned,
    currencySpent: spent,
  };
}

// ---------------------------------------------------------------- DOM

function el(tag: string, className?: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

let styled = false;

function injectStyles(): void {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const style = document.createElement('style');
  style.textContent = `
.sim-overlay{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:24px;
  background:rgba(15,23,42,.97);font:15px/1.4 ui-sans-serif,system-ui,sans-serif;color:#fff}
.sim-box{width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px;text-align:center}
.sim-ad-label{align-self:center;padding:3px 10px;border-radius:999px;background:#fbbf24;color:#0f172a;
  font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase}
.sim-ad-art{font-size:72px;line-height:1.2}
.sim-title{margin:0;font-size:22px}
.sim-price{margin:0;font-size:28px;font-weight:800}
.sim-text,.sim-count{margin:0;color:#cbd5e1}
.sim-count{font-weight:700;color:#fff}
.sim-btn{font:inherit;padding:12px;border-radius:12px;border:1.5px solid rgba(255,255,255,.3);background:transparent;color:#fff;cursor:pointer}
.sim-btn.primary{background:#fff;color:#0f172a;font-weight:800;border-color:#fff}
`;
  document.head.append(style);
}
