/**
 * Übermacht-Balken unter dem HUD: ein Segment je Partei, Breite = Anteil an allen Punkten
 * (100 % = Summe aller aktiven Parteien). Feste Höhe, damit das Spielfeld nicht springt;
 * das DOM wird nur bei merklicher Änderung angefasst.
 */
import type { ActiveFaction } from '../types';

const NAMES: Record<ActiveFaction, string> = {
  player: 'Du',
  enemy: 'Rot',
  enemy2: 'Orange',
  enemy3: 'Braun',
};

/** Anteile in Prozent (Summe 100), Parteien mit 0 Punkten bekommen 0. */
export function powerShares(values: Partial<Record<ActiveFaction, number>>): Partial<Record<ActiveFaction, number>> {
  const entries = Object.entries(values) as [ActiveFaction, number][];
  const total = entries.reduce((s, [, v]) => s + Math.max(0, v), 0);
  const out: Partial<Record<ActiveFaction, number>> = {};
  for (const [f, v] of entries) out[f] = total > 0 ? (Math.max(0, v) / total) * 100 : 100 / entries.length;
  return out;
}

export class PowerBar {
  private segments = new Map<ActiveFaction, HTMLElement>();
  private shown = new Map<ActiveFaction, number>();
  private label = '';

  constructor(private readonly root: HTMLElement) {}

  /** Neue Parteien für ein Match (Reihenfolge = Anzeige von links nach rechts). */
  setup(factions: readonly ActiveFaction[]): void {
    this.root.replaceChildren();
    this.segments.clear();
    this.shown.clear();
    this.label = '';
    for (const f of factions) {
      const seg = document.createElement('span');
      seg.className = `power-seg power-${f}`;
      seg.style.width = `${100 / factions.length}%`;
      this.root.append(seg);
      this.segments.set(f, seg);
    }
  }

  update(values: Partial<Record<ActiveFaction, number>>): void {
    const shares = powerShares(values);
    for (const [f, seg] of this.segments) {
      const share = shares[f] ?? 0;
      if (Math.abs((this.shown.get(f) ?? -1) - share) < 0.25) continue;
      this.shown.set(f, share);
      seg.style.width = `${share.toFixed(2)}%`;
      // Prozentzahl nur, wenn das Segment breit genug dafür ist.
      const text = share >= 12 ? `${Math.round(share)} %` : '';
      if (seg.textContent !== text) seg.textContent = text;
    }
    const label = [...this.segments.keys()].map((f) => `${NAMES[f]} ${Math.round(shares[f] ?? 0)} %`).join(', ');
    if (label !== this.label) {
      this.label = label;
      this.root.setAttribute('aria-label', `Übermacht: ${label}`);
    }
  }

  /** Aktueller Anteil (für Tests und Debug). */
  share(f: ActiveFaction): number {
    return this.shown.get(f) ?? 0;
  }
}
