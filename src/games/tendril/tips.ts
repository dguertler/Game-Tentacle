/**
 * Tipps im passenden Moment: Jeder erscheint einmal pro Spieler, genau dann, wenn die Mechanik
 * zum ersten Mal wichtig wird. Dazu Strategie-Tipps für den Ergebnisbildschirm nach
 * mehreren Niederlagen in Folge.
 */
import { isEnemy, type CellKind, type GameEvent, type GameState } from './types';

export type TipId = 'tiers' | 'attacked' | 'overflow' | 'kind-nursery' | 'kind-bulwark' | 'kind-mito' | 'wall' | 'kind-synapse' | 'acid' | 'membrane' | 'kind-lysosome' | 'fog' | 'kind-nucleus';

export const TIPS: Record<TipId, string> = {
  tiers: 'Ab 40 Energie hält eine Zelle 2 Verbindungen, ab 80 drei. Die Ringe unter der Zelle zeigen freie Plätze.',
  attacked: 'Du wirst angegriffen! Ziehe eine Gegenverbindung zur angreifenden Zelle – die Punkte löschen sich in der Mitte aus.',
  overflow: 'Volle Zelle: Überschüssige Energie fließt über ihre Verbindungen weiter. Nutze sie als Versorger.',
  'kind-nursery': 'Brutzelle (mit kreisenden Punkten): Ihre Verbindungen liefern doppelt so viel Energie.',
  'kind-bulwark': 'Bollwerk (doppelter Rand): Nimmt nur halben Schaden – schwer zu erobern, gut zu halten.',
  'kind-mito': 'Mitochondrium (gefaltete Linie): Lädt sich sehr schnell auf, versorgt aber nur deine eigenen Zellen.',
  wall: 'Zellwand: Keine Verbindung kommt hindurch. Geh über andere Zellen außen herum.',
  'kind-synapse': 'Synapse (Stern mit Fortsätzen): Leitet ankommende Energie sofort weiter, und ihre Verbindungen sind doppelt so schnell. Selbst erzeugt sie wenig.',
  fog: 'Nebel: Fremde Zellen darin siehst du nur als „?“, bis eine deiner Zellen nah genug ist. Auch gegnerische Verbindungen bleiben verborgen.',
  'kind-nucleus': 'Zellkern (doppelte Hülle mit Poren): das Herz einer Partei. Fällt deiner, ist das Match verloren – eroberst du den gegnerischen, hast du gewonnen. Er nimmt weniger Schaden und hält höchstens 2 Verbindungen.',
  membrane: 'Membran (Band mit Pfeilen): Verbindungen wachsen nur in Pfeilrichtung hindurch, in Gegenrichtung blockt sie wie eine Wand.',
  'kind-lysosome': 'Lysosom (Bläschen mit Warnring): Wer es erobert, bringt es zum Platzen – alle Zellen in der Nähe verlieren 15 Energie, auch deine.',
  acid: 'Säure (gelbgrüner Fleck): Verbindungen hindurch verlieren unterwegs Energie – je länger der Weg durch die Säure, desto mehr.',
};

/** Strategie-Tipps nach Niederlagen, der Reihe nach. */
export const LOSS_TIPS: readonly string[] = [
  'Erobere zuerst nahe, schwache graue Zellen – sie kosten wenig und bringen schnell Nachschub.',
  'Bündle Angriffe: Zwei Verbindungen auf dasselbe Ziel erobern es mehr als doppelt so schnell.',
  'Kappen holt Energie zurück: Schneide eine aussichtslose Verbindung nah an der Startzelle.',
  'Verteidige früh: Eine Gegenverbindung stoppt einen Angriff, bevor die Zelle fällt.',
  'Schneide kurz vor dem Ziel: Der Energiestoß kann eine geschwächte Zelle auf einen Schlag erobern.',
];

/** Strategie-Tipp für die n-te Niederlage in Folge (ab der zweiten), sonst null. */
export function lossTip(lossStreak: number): string | null {
  if (lossStreak < 2) return null;
  return LOSS_TIPS[(lossStreak - 2) % LOSS_TIPS.length]!;
}

const KIND_TIP: Partial<Record<CellKind, TipId>> = { nursery: 'kind-nursery', bulwark: 'kind-bulwark', mito: 'kind-mito', synapse: 'kind-synapse', lysosome: 'kind-lysosome', nucleus: 'kind-nucleus' };

/** Tipps, die zu Beginn eines Matches fällig sind (neue Zelltypen auf der Karte). */
export function tipsAtStart(state: GameState): TipId[] {
  const out: TipId[] = [];
  if (state.walls.length > 0) out.push('wall');
  if (state.acid.length > 0) out.push('acid');
  if (state.membranes.length > 0) out.push('membrane');
  if (state.fog.length > 0) out.push('fog');
  for (const c of state.cells) {
    const id = KIND_TIP[c.kind];
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Tipps, die die Ereignisse dieses Schritts auslösen. */
export function tipsFor(state: GameState, events: readonly GameEvent[]): TipId[] {
  const out: TipId[] = [];
  for (const e of events) {
    if (e.type === 'attach') {
      const t = state.tentacles.find((x) => x.id === e.tentacleId);
      if (t && isEnemy(t.owner) && state.cells[t.to]?.owner === 'player') out.push('attacked');
    } else if (e.type === 'relay' && state.cells[e.cellId]?.owner === 'player') {
      out.push('overflow');
    }
  }
  if (state.cells.some((c) => c.owner === 'player' && c.energy >= 40)) out.push('tiers');
  return out;
}
