/**
 * Level-Ziele und Sterne der Kampagne: Texte für Menü und HUD, Sterne-Auswertung am Matchende.
 */
import { isHidden } from './engine';
import type { GameState, LevelDef, LevelGoal } from './types';

const time = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Ziel als Satz für die Levelauswahl. */
export function goalText(goal: LevelGoal | undefined): string {
  if (!goal || goal.type === 'conquer') return 'Erobere alle gegnerischen Zellen.';
  if (goal.type === 'hold') {
    const n = goal.cells.length;
    const what = n === 1 ? 'die markierte Zelle' : `alle ${n} markierten Zellen`;
    return `Halte ${what} ${goal.seconds} s am Stück. Schafft der Gegner das zuerst, verlierst du.`;
  }
  if (goal.type === 'protect') return 'Schütze deinen Zellkern und erobere alle gegnerischen Zellen.';
  if (goal.type === 'destroy') return 'Erobere den gegnerischen Zellkern.';
  return `Überlebe ${time(goal.seconds)} – behalte mindestens eine Zelle.`;
}

/** Kurzes Symbol für das Ziel (Menü). */
export function goalIcon(goal: LevelGoal | undefined): string {
  if (!goal || goal.type === 'conquer') return '⚔';
  if (goal.type === 'protect') return '🛡';
  if (goal.type === 'destroy') return '◉';
  return goal.type === 'hold' ? '◎' : '⏳';
}

/** Laufender Stand des Ziels für das HUD, null bei „erobern“. */
export function goalStatus(state: GameState): { text: string; done: boolean; danger?: boolean } | null {
  const g = state.goal;
  if (g.type === 'hold') {
    const secs = `${Math.floor(Math.min(state.holdTime, g.seconds))}/${g.seconds} s`;
    if (state.holdOwner === 'player') return { text: `◎ Halten: ${secs}`, done: true };
    // Hält der Gegner alle Zielzellen, läuft seine Uhr: Erreicht er die Zeit, ist das Match verloren.
    if (state.holdOwner) return { text: `⚠ Gegner hält: ${secs}`, done: false, danger: true };
    const held = g.cells.filter((id) => state.cells[id]?.owner === 'player').length;
    return { text: `◎ Halten: ${held}/${g.cells.length} Zellen`, done: false };
  }
  if (g.type === 'survive') return { text: `⏳ Überleben: noch ${time(Math.max(0, g.seconds - state.time))}`, done: false };
  if (g.type === 'protect') {
    const core = state.cells.find((c) => c.kind === 'nucleus' && c.owner === 'player');
    return { text: `🛡 Zellkern: ${core ? Math.floor(core.energy) : 0} Energie`, done: false };
  }
  if (g.type === 'destroy') {
    const core = state.cells.find((c) => c.kind === 'nucleus' && c.owner !== 'player');
    // Im Nebel verrät das HUD die Energie nicht.
    const value = !core ? '0' : isHidden(state, core) ? '?' : String(Math.floor(core.energy));
    return { text: `◉ Gegnerischer Zellkern: ${value}`, done: false };
  }
  return null;
}

export interface StarCriterion {
  label: string;
  met: boolean;
}

export interface StarResult {
  /** 0 (verloren) bis 3. */
  count: number;
  criteria: StarCriterion[];
}

/** Sterne eines beendeten Matches. Ohne Regeln (z. B. Run): nur der erste Stern. */
export function starsFor(def: LevelDef, state: GameState): StarResult {
  const won = state.status === 'won';
  const rule = def.stars;
  const criteria: StarCriterion[] = [{ label: 'Ziel erreicht', met: won }];
  if (!rule) return { count: won ? 1 : 0, criteria };
  const playerCells = state.cells.filter((c) => c.owner === 'player').length;
  if (rule.time !== undefined) criteria.push({ label: `Schneller als ${time(rule.time)}`, met: won && state.time <= rule.time });
  else criteria.push({ label: `Mindestens ${rule.endCells ?? 1} eigene Zellen am Ende`, met: won && playerCells >= (rule.endCells ?? 1) });
  criteria.push({
    label: rule.maxLost === 0 ? 'Keine Zelle verloren' : `Höchstens ${rule.maxLost} ${rule.maxLost === 1 ? 'Zelle' : 'Zellen'} verloren`,
    met: won && state.lost <= rule.maxLost,
  });
  // Sterne bauen aufeinander auf: der dritte nur zusammen mit dem zweiten.
  let count = 0;
  for (const c of criteria) {
    if (!c.met) break;
    count++;
  }
  return { count, criteria };
}

/** Sterne als Text, z. B. „★★☆“. */
export function starText(n: number, max = 3): string {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, max - n));
}
