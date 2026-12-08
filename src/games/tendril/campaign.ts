/**
 * Kampagne: Freischaltung (vorheriges Level geschafft; Boss zusätzlich genug Sterne im Kapitel)
 * und die Einträge der Levelauswahl.
 */
import { CHAPTERS, LEVELS, chapterOf } from './levels';
import { goalIcon, goalText } from './objectives';
import { enemyLabel } from './personalities';
import type { ProgressStore } from './progress';
import type { TipId } from './tips';
import type { LevelDef } from './types';
import type { ChapterEntry, LevelEntry } from './ui/screens';

/** Sterne der Nicht-Boss-Level eines Kapitels. */
export function chapterStars(progress: ProgressStore, chapterId: number, includeBoss = false): number {
  const chapter = CHAPTERS.find((c) => c.id === chapterId);
  if (!chapter) return 0;
  return chapter.levels.filter((l) => includeBoss || !l.boss).reduce((s, l) => s + progress.starsOf(l.id), 0);
}

export function levelLock(progress: ProgressStore, def: LevelDef): { unlocked: boolean; reason?: string } {
  // Einmal geschafft bleibt offen – auch wenn davor später neue Level eingefügt wurden.
  if (progress.isCompleted(def.id)) return { unlocked: true };
  const i = LEVELS.indexOf(def);
  const previous = LEVELS[i - 1];
  if (previous && !progress.isCompleted(previous.id)) {
    const newChapter = chapterOf(previous.id) !== chapterOf(def.id);
    const reason = newChapter && previous.boss
      ? `Besiege zuerst den Boss von Kapitel ${chapterOf(previous.id)?.id ?? ''}.`
      : 'Schaffe zuerst das vorherige Level.';
    return { unlocked: false, reason };
  }
  if (def.boss) {
    const chapter = chapterOf(def.id);
    const have = chapter ? chapterStars(progress, chapter.id) : 0;
    const need = chapter?.bossStars ?? 0;
    if (have < need) return { unlocked: false, reason: `Boss: ★ ${need} im Kapitel nötig (du hast ${have}). Hol dir Sterne in früheren Leveln.` };
  }
  return { unlocked: true };
}

export function isLevelUnlocked(progress: ProgressStore, def: LevelDef): boolean {
  return levelLock(progress, def).unlocked;
}

export function levelEntry(progress: ProgressStore, def: LevelDef): LevelEntry {
  const lock = levelLock(progress, def);
  return {
    level: def,
    unlocked: lock.unlocked,
    lockReason: lock.reason,
    completed: progress.isCompleted(def.id),
    bestTime: progress.bestTime(def.id),
    stars: progress.starsOf(def.id),
    goal: goalText(def.goal),
    enemy: enemyLabel(def) ?? undefined,
    goalIcon: goalIcon(def.goal),
  };
}

export function chapterEntries(progress: ProgressStore): ChapterEntry[] {
  return CHAPTERS.map((c) => ({
    id: c.id,
    name: c.name,
    theme: c.theme,
    stars: chapterStars(progress, c.id, true),
    maxStars: c.levels.length * 3,
    bossStars: c.bossStars,
    levels: c.levels.map((l) => levelEntry(progress, l)),
  }));
}

/**
 * Level für die „Weiter“-Karte: das erste freie, noch nicht geschaffte Level; sonst das erste
 * mit fehlenden Sternen (zum Nochmal-Spielen); sonst das letzte freie.
 */
export function nextLevel(chapters: readonly ChapterEntry[]): { entry: LevelEntry; chapterName: string; replay: boolean } | null {
  const all = chapters.flatMap((c) => c.levels.map((entry) => ({ entry, chapterName: c.name })));
  const open = all.filter((x) => x.entry.unlocked);
  // Die vorderste Front: Kamen in früheren Kapiteln neue Level dazu, bleibt der Spieler trotzdem vorn.
  const fresh = open.filter((x) => !x.entry.completed).at(-1);
  if (fresh) return { ...fresh, replay: false };
  const missing = open.find((x) => x.entry.stars < 3) ?? open[open.length - 1];
  return missing ? { ...missing, replay: true } : null;
}

/**
 * Level, die ein neues Element einführen. Ist es geschafft, erscheint das Element auch auf
 * Run-Karten (immer gespiegelt, damit es fair bleibt).
 */
export const INTRO_LEVEL = { walls: 9, mito: 10, acid: 17, synapse: 18, membranes: 25, lysosome: 26, fog: 33, nucleus: 34 } as const;

/** Level, in dem eine Objekt-Erklärung bei jedem Start erscheint (sonst nur beim ersten Kontakt). */
export const INTRO_TIP_LEVEL: Partial<Record<TipId, number>> = {
  wall: INTRO_LEVEL.walls,
  'kind-mito': INTRO_LEVEL.mito,
  acid: INTRO_LEVEL.acid,
  'kind-synapse': INTRO_LEVEL.synapse,
  membrane: INTRO_LEVEL.membranes,
  'kind-lysosome': INTRO_LEVEL.lysosome,
  fog: INTRO_LEVEL.fog,
  'kind-nucleus': INTRO_LEVEL.nucleus,
};

/** Kampagnen-Elemente für Run-Karten nach dem Stand der Kampagne. */
export type RunKind = 'mito' | 'synapse' | 'lysosome';

export function runFeatures(progress: ProgressStore): { kinds: RunKind[]; walls: boolean; acid: boolean; membranes: boolean; fog: boolean } {
  const kinds: RunKind[] = [];
  if (progress.isCompleted(INTRO_LEVEL.mito)) kinds.push('mito');
  if (progress.isCompleted(INTRO_LEVEL.synapse)) kinds.push('synapse');
  if (progress.isCompleted(INTRO_LEVEL.lysosome)) kinds.push('lysosome');
  return {
    kinds,
    walls: progress.isCompleted(INTRO_LEVEL.walls),
    acid: progress.isCompleted(INTRO_LEVEL.acid),
    membranes: progress.isCompleted(INTRO_LEVEL.membranes),
    fog: progress.isCompleted(INTRO_LEVEL.fog),
  };
}
