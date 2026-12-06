import { createRng } from '../../core-framework/util/random';
import {
  activeOutgoing,
  canConnect,
  connect,
  acidBetween,
  LYSIS_RANGE,
  connectionCost,
  cutTentacle,
  freeSlots,
  retract,
} from './engine';
import { regenFor, tentacleEnergy } from './rules';
import type { ActiveFaction, Cell, GameState, Tentacle } from './types';

/*
 * Taktische KI. Sie nutzt dieselben Befehle wie der Spieler (connect, retract, cutTentacle)
 * und denkt in Intervallen nach, statt in jedem Tick zu handeln. Jede Runde bewertet sie
 * mögliche Aktionen und führt die besten aus:
 *   – neutrale Zellen erobern (nahe und schwache zuerst)
 *   – bedrohte eigene Zellen stützen oder den Angreifer mit einem Gegen-Tentakel blockieren
 *   – angreifen, wenn der eigene Fluss die Regeneration des Ziels übersteigt
 *   – Angriffe auf dasselbe Ziel bündeln
 *   – aussichtslose Angriffe abbrechen, um Energie zurückzuholen
 *   – (schwer) Tentakel kurz vor der Startzelle schneiden, wenn der Burst das Ziel erobert
 */

/** Gegner-KIs greifen einander seltener an als den Spieler (Faktor auf die Angriffsbewertung). */
export const RIVAL_FACTOR = 0.35;

/**
 * Sechs Gewichte (je 0..1) formen die Persönlichkeit einer KI. 0,5 ist neutral: Eine KI mit
 * lauter 0,5 verhält sich genau wie das Schwierigkeits-Preset allein.
 */
export interface AiWeights {
  /** Neutrale Zellen erobern. */
  expand: number;
  /** Fremde Zellen angreifen. */
  attack: number;
  /** Bedrohte eigene Zellen stützen und Angreifer blocken. */
  defend: number;
  /** Angriffe auf ein Ziel bündeln. */
  focus: number;
  /** Cut-Taktik (Energiestoß zur sofortigen Übernahme). */
  cut: number;
  /** Wie wenig Reserve sie behält (hoch = riskant). */
  risk: number;
}

export const NEUTRAL_WEIGHTS: AiWeights = { expand: 0.5, attack: 0.5, defend: 0.5, focus: 0.5, cut: 0.5, risk: 0.5 };

/** Gewicht → Faktor auf die Bewertung: 0 → 0,25, 0,5 → 1, 1 → 1,75. */
export function weightFactor(w: number): number {
  return 0.25 + 1.5 * Math.min(Math.max(w, 0), 1);
}

export interface AiConfig {
  /** Mittlere Bedenkzeit zwischen zwei Entscheidungen (Sekunden). */
  thinkInterval: number;
  /** Zufällige Abweichung der Bedenkzeit (Anteil, 0..1). */
  jitter: number;
  /** Verzögerung vor der ersten Aktion. */
  startDelay: number;
  /** Aktionen pro Entscheidung. */
  actionsPerThink: number;
  /** 0..1: Wie gern greift die KI fremde Zellen an statt neutrale zu erobern. */
  aggression: number;
  /** Bedrohte eigene Zellen stützen / Angreifer blockieren. */
  defend: boolean;
  /** Angriffe auf dasselbe Ziel bündeln. */
  focus: boolean;
  /** Cut-Taktik nutzen (Burst zur sofortigen Übernahme). */
  useCuts: boolean;
  /** Energie, die eine Zelle nach dem Ausfahren mindestens behalten will. */
  reserve: number;
  /** Persönlichkeit (Standard: neutral). */
  weights?: AiWeights;
}

export const AI_PRESETS = {
  easy: {
    thinkInterval: 2.6,
    jitter: 0.4,
    startDelay: 3,
    actionsPerThink: 1,
    aggression: 0.3,
    defend: false,
    focus: true,
    useCuts: false,
    reserve: 8,
  },
  medium: {
    thinkInterval: 2.1,
    jitter: 0.3,
    startDelay: 2.5,
    actionsPerThink: 1,
    aggression: 0.55,
    defend: true,
    focus: true,
    useCuts: false,
    reserve: 5,
  },
  hard: {
    thinkInterval: 1.3,
    jitter: 0.25,
    startDelay: 1.8,
    actionsPerThink: 1,
    aggression: 0.8,
    defend: true,
    focus: true,
    useCuts: true,
    reserve: 3,
  },
} as const satisfies Record<string, AiConfig>;

export { createRng };

type Action =
  | { kind: 'connect'; from: number; to: number; score: number }
  | { kind: 'retract'; tentacle: number; score: number }
  | { kind: 'cut'; tentacle: number; fraction: number; score: number };

const MIN_SCORE = 0.05;

export class AiController {
  private timer: number;
  private readonly rng: () => number;
  /** Seit wann ein Tentakel angehängt ist (Simulationszeit), um festgefahrene Angriffe zu erkennen. */
  private readonly attachedSince = new Map<number, number>();

  /** Aus Preset und Gewichten abgeleitetes Verhalten. */
  private readonly f: {
    expand: number;
    attack: number;
    defend: number;
    focus: number;
    cut: number;
    defendOn: boolean;
    focusOn: boolean;
    cutsOn: boolean;
    reserve: number;
  };

  constructor(
    readonly faction: ActiveFaction,
    readonly config: AiConfig,
    seed = 1,
  ) {
    this.rng = createRng(seed);
    this.timer = config.startDelay;
    const w = config.weights ?? NEUTRAL_WEIGHTS;
    this.f = {
      expand: weightFactor(w.expand),
      attack: weightFactor(w.attack),
      defend: weightFactor(w.defend),
      focus: weightFactor(w.focus),
      cut: weightFactor(w.cut),
      // Ausgeprägte Persönlichkeiten schalten Taktiken an oder ab, die das Preset sonst vorgibt.
      defendOn: config.defend ? w.defend > 0.1 : w.defend >= 0.8,
      focusOn: config.focus ? w.focus > 0.1 : w.focus >= 0.8,
      cutsOn: config.useCuts ? w.cut > 0.1 : w.cut >= 0.8,
      reserve: config.reserve * (2 - 2 * Math.min(Math.max(w.risk, 0), 1)),
    };
  }

  update(state: GameState, dt: number): void {
    if (state.status !== 'playing') return;
    this.timer -= dt;
    if (this.timer > 0) return;
    const j = this.config.jitter;
    this.timer = this.config.thinkInterval * (1 - j + this.rng() * 2 * j);
    this.think(state);
  }

  /** Eine Entscheidungsrunde (öffentlich für Tests). */
  think(state: GameState): void {
    this.trackAttachments(state);
    const actions = this.collectActions(state);
    actions.sort((a, b) => b.score - a.score);
    let done = 0;
    const usedSources = new Set<number>();
    for (const a of actions) {
      if (done >= this.config.actionsPerThink || a.score < MIN_SCORE) break;
      if (a.kind === 'connect') {
        if (usedSources.has(a.from)) continue;
        if (canConnect(state, a.from, a.to) !== null) continue;
        if (connect(state, a.from, a.to).ok) {
          usedSources.add(a.from);
          done++;
        }
      } else if (a.kind === 'retract') {
        if (retract(state, a.tentacle, 'manual')) done++;
      } else if (cutTentacle(state, a.tentacle, a.fraction)) {
        done++;
      }
    }
  }

  // -------------------------------------------------------------------------

  private trackAttachments(state: GameState): void {
    const alive = new Set<number>();
    for (const t of state.tentacles) {
      if (t.owner !== this.faction || t.state !== 'attached') continue;
      alive.add(t.id);
      if (!this.attachedSince.has(t.id)) this.attachedSince.set(t.id, state.time);
    }
    for (const id of this.attachedSince.keys()) if (!alive.has(id)) this.attachedSince.delete(id);
  }

  private collectActions(state: GameState): Action[] {
    const me = this.faction;
    const actions: Action[] = [];
    const threat = this.threatMap(state);

    for (const src of state.cells) {
      if (src.owner !== me) continue;
      const slots = freeSlots(state, src);
      const srcThreat = threat[src.id] ?? 0;

      if (slots > 0) {
        const regen = regenFor(src.energy);
        for (const target of state.cells) {
          if (target.id === src.id) continue;
          if (canConnect(state, src.id, target.id) !== null) continue;
          // Säure auf dem Weg zersetzt einen Teil des Flusses.
          const newShare = state.acid.length > 0 ? regen * (1 - acidBetween(state, src.id, target.id).loss) : regen;
          // Eigene Verbindung target → src nicht ständig umdrehen.
          if (hasOwnLink(state, target.id, src.id, me)) continue;
          const cost = connectionCost(state, src.id, target.id);
          if (src.energy < cost + this.f.reserve) continue;

          let score = 0;
          if (target.owner === 'neutral') {
            score = this.scoreNeutral(state, target, cost, newShare);
          } else if (target.owner === me) {
            score = this.scoreSupport(state, src, target, cost, threat);
          } else {
            score = this.scoreAttack(state, src, target, cost, newShare);
            // Mehrere Gegner: Sie bekämpfen sich auch gegenseitig, aber seltener als den Spieler.
            if (me !== 'player' && target.owner !== 'player') score *= RIVAL_FACTOR;
          }
          // Eine selbst bedrohte Zelle schwächt sich nicht durch neue Tentakel (außer zur Abwehr).
          if (srcThreat > 0 && !(target.owner !== me && target.owner !== 'neutral' && attacks(state, target.id, src.id))) {
            score *= 0.3;
          }
          if (score > 0) actions.push({ kind: 'connect', from: src.id, to: target.id, score: score * (0.9 + this.rng() * 0.2) });
        }
      }
    }

    for (const t of state.tentacles) {
      if (t.owner !== me || t.state === 'retracting') continue;
      const src = state.cells[t.from];
      const target = state.cells[t.to];
      if (!src || !target) continue;

      // Cut: Burst reicht zur sofortigen Übernahme.
      if (this.f.cutsOn && t.state === 'attached' && target.owner !== me) {
        const fraction = 0.08;
        const burst = tentacleEnergy(t.length * (1 - fraction));
        if (burst > target.energy + 2) actions.push({ kind: 'cut', tentacle: t.id, fraction, score: 3 * this.f.cut });
      }

      // Festgefahrener Angriff: kein Fortschritt seit einer Weile → Energie zurückholen.
      if (t.state === 'attached' && target.owner !== me) {
        const since = this.attachedSince.get(t.id) ?? state.time;
        const net = attackFlow(state, target.id, me) - defenseOf(state, target);
        const help = this.f.focusOn ? this.potentialFlow(state, t.from, target.id) : 0;
        if (net + help <= 0.05 && state.time - since > 6) {
          actions.push({ kind: 'retract', tentacle: t.id, score: 0.6 });
        }
      }

      // Versorgung einer vollen Zelle, die nichts weitergibt, verpufft: Quelle wieder freimachen.
      // (Typisch nach dem Erobern eines Mitochondriums: Der Eroberungs-Tentakel speist es weiter,
      // die Quelle kommt nie wieder auf Angriffsenergie.) Mitochondrien selbst dürfen weiter speisen.
      if (
        target.owner === me && src.kind !== 'mito' && t.state === 'attached' &&
        target.energy >= 95 && activeOutgoing(state, target.id) === 0 && (threat[target.id] ?? 0) === 0
      ) {
        actions.push({ kind: 'retract', tentacle: t.id, score: 0.9 });
      }

      // Bedrohte Quelle mit wenig Energie: Unterstützung für Dritte abbrechen.
      if (this.f.defendOn && target.owner === me && (threat[src.id] ?? 0) > 0 && src.energy < 12) {
        actions.push({ kind: 'retract', tentacle: t.id, score: 1.2 });
      }

      // Aussichtsloser Kampf: Der Gegner schickt deutlich mehr Punkte, und die eigene Zelle wird knapp.
      if (t.state === 'clashing' && target.owner !== me && src.energy < 15) {
        const mine = shareOf(src);
        const theirs = shareOf(target);
        if (theirs > mine * 1.3) actions.push({ kind: 'retract', tentacle: t.id, score: 0.8 });
      }
    }
    return actions;
  }

  private scoreNeutral(state: GameState, target: Cell, cost: number, share: number): number {
    // Zeit bis zur Eroberung ≈ Wachstum + Energie / Fluss (inkl. bereits laufender eigener Angriffe).
    const flow = share + attackFlow(state, target.id, this.faction);
    const time = cost / 4 + toughness(target) / Math.max(flow, 0.1);
    let score = (14 / (time + 4)) * (1.2 - this.config.aggression * 0.5) * kindValue(state, target, this.faction) * this.f.expand;
    // Schon angegriffen: Bündeln lohnt, aber nicht unbegrenzt.
    if (attackFlow(state, target.id, this.faction) > 0) score *= this.f.focusOn ? 1.1 : 0.5;
    return score;
  }

  private scoreAttack(state: GameState, src: Cell, target: Cell, cost: number, share: number): number {
    const cfg = this.config;
    const existing = attackFlow(state, target.id, this.faction);
    const defense = defenseOf(state, target);
    const blocking = attacks(state, target.id, src.id);

    // Abwehr: Gegen-Tentakel gegen einen laufenden Angriff erzeugt einen Clash.
    if (blocking) {
      if (!this.f.defendOn) return 0;
      const theirShare = shareOf(target);
      return (share >= theirShare * 0.9 ? 2.2 : 0.4) * this.f.defend;
    }

    let net = share + existing - defense;
    let bundled = false;
    if (net <= 0.1 && this.f.focusOn) {
      // Bündeln: Reicht der Fluss aller eigenen Zellen, die das Ziel noch erreichen können?
      net = share + existing + this.potentialFlow(state, src.id, target.id) - defense;
      bundled = true;
    }
    if (net <= 0.1) return 0; // aussichtslos
    const time = cost / 4 + toughness(target) / net;
    let score = (16 / (time + 4)) * cfg.aggression * kindValue(state, target, this.faction) * this.f.attack;
    if (bundled) score *= 0.7; // erster Schritt eines gemeinsamen Angriffs
    if (this.f.focusOn && existing > 0) score *= 1 + 0.6 * this.f.focus;
    // Gegnerische Zellen, die gerade selbst angreifen, sind weich.
    if (outputs(state, target.id) > 0) score *= 1.25;
    return score;
  }

  private scoreSupport(state: GameState, src: Cell, target: Cell, cost: number, threat: number[]): number {
    const t = threat[target.id] ?? 0;
    if (t > 0 && this.f.defendOn) {
      // Je knapper die bedrohte Zelle, desto dringender.
      const urgency = t / Math.max(target.energy, 3);
      return Math.min(2.5, 0.6 + urgency * 4) * (20 / (cost + 20)) * this.f.defend;
    }
    // Mitochondrium kann nur eigene Zellen versorgen: seine starke Regeneration an die Front geben,
    // bevorzugt an Zellen, die gerade angreifen oder nah am Gegner liegen.
    if (src.kind === 'mito') {
      if (src.energy < 40 || target.kind === 'mito') return 0;
      const self = this.frontDistance(state, src);
      const front = this.frontDistance(state, target);
      let score = 0.5 * (20 / (cost + 20)) * (front <= self ? 1.4 : 0.8);
      if (outputs(state, target.id) > 0) score *= 1.4;
      if (target.energy >= 90 && outputs(state, target.id) === 0) score *= 0.5;
      return score;
    }
    // Volle Zelle ohne Ausgänge verschwendet Regeneration → zur Front weiterleiten.
    if (src.energy >= 95 && outputs(state, src.id) === 0 && activeOutgoing(state, src.id) === 0) {
      const front = this.frontDistance(state, target);
      const self = this.frontDistance(state, src);
      if (front < self) return 0.25 * (20 / (cost + 20));
    }
    return 0;
  }

  /** Fluss, den weitere eigene Zellen (außer `exclude`) zusätzlich auf das Ziel richten könnten. */
  private potentialFlow(state: GameState, exclude: number, targetId: number): number {
    let f = 0;
    for (const c of state.cells) {
      if (c.owner !== this.faction || c.id === exclude) continue;
      if (freeSlots(state, c) <= 0 || canConnect(state, c.id, targetId) !== null) continue;
      if (hasOwnLink(state, targetId, c.id, this.faction)) continue;
      if (c.energy < connectionCost(state, c.id, targetId) + this.f.reserve) continue;
      f += regenFor(c.energy);
    }
    return f;
  }

  /** Angriffsfluss gegnerischer Tentakel pro eigener Zelle. */
  private threatMap(state: GameState): number[] {
    const threat: number[] = [];
    for (const t of state.tentacles) {
      if (t.owner === this.faction || t.state !== 'attached') continue;
      const target = state.cells[t.to];
      if (!target || target.owner !== this.faction) continue;
      const src = state.cells[t.from];
      if (src) threat[t.to] = (threat[t.to] ?? 0) + shareOf(src);
    }
    return threat;
  }

  /** Abstand zur nächsten fremden (nicht neutralen) Zelle. */
  private frontDistance(state: GameState, cell: Cell): number {
    let best = Infinity;
    for (const c of state.cells) {
      if (c.owner === 'neutral' || c.owner === this.faction) continue;
      best = Math.min(best, Math.hypot(c.x - cell.x, c.y - cell.y));
    }
    return best;
  }
}

// ---------------------------------------------------------------------------
// Fluss-Abschätzungen (spiegeln die Regeln der Engine)
// ---------------------------------------------------------------------------

function outputs(state: GameState, cellId: number): number {
  let n = 0;
  for (const t of state.tentacles) {
    if (t.from === cellId && (t.state === 'attached' || t.state === 'clashing')) n++;
  }
  return n;
}

/** Fluss pro angehängtem Tentakel einer Zelle. */
function shareOf(cell: Cell): number {
  return regenFor(cell.energy);
}

/** Summe des Angriffsflusses einer Fraktion auf eine Zelle. */
function attackFlow(state: GameState, targetId: number, faction: ActiveFaction): number {
  let f = 0;
  for (const t of state.tentacles) {
    if (t.to !== targetId || t.owner !== faction || t.state !== 'attached') continue;
    const src = state.cells[t.from];
    if (src) f += shareOf(src);
  }
  return f;
}

/** Wie stark sich eine Zelle pro Sekunde selbst verteidigt (Regeneration + Unterstützung). */
function defenseOf(state: GameState, cell: Cell): number {
  if (cell.owner === 'neutral') return 0;
  let d = outputs(state, cell.id) === 0 ? regenFor(cell.energy) : 0;
  for (const t of state.tentacles) {
    if (t.to !== cell.id || t.owner !== cell.owner || t.state !== 'attached') continue;
    const src = state.cells[t.from];
    if (src) d += shareOf(src);
  }
  return d;
}

/** Greift `from` gerade `to` mit einem angehängten Tentakel an? */
function attacks(state: GameState, from: number, to: number): boolean {
  return state.tentacles.some((t: Tentacle) => t.from === from && t.to === to && t.state !== 'retracting');
}

/** Besteht eine aktive eigene Verbindung from → to? */
function hasOwnLink(state: GameState, from: number, to: number, owner: ActiveFaction): boolean {
  return state.tentacles.some((t) => t.from === from && t.to === to && t.owner === owner && t.state !== 'retracting');
}

/** Wie viel Angriffsenergie die Zelle braucht (ein Bollwerk nimmt nur halben Schaden). */
function toughness(cell: Cell): number {
  return cell.kind === 'bulwark' ? cell.energy * 2 : cell.energy;
}

/** Besondere Zellen sind wertvollere Ziele. */
function kindValue(state: GameState, cell: Cell, me: ActiveFaction): number {
  const kind =
    cell.kind === 'nursery' ? 1.35
    : cell.kind === 'mito' ? 1.4
    : cell.kind === 'synapse' ? 1.2
    : cell.kind === 'bulwark' ? 1.1
    : cell.kind === 'lysosome' ? lysosomeValue(state, cell, me)
    : cell.kind === 'nucleus' ? 2
    : 1;
  // Halten-Ziel: Die markierten Zellen sind für beide Seiten besonders wertvoll.
  const goal = state.goal.type === 'hold' && state.goal.cells.includes(cell.id) ? 1.8 : 1;
  return kind * goal;
}

/**
 * Lysosom: Beim Erobern platzt es und schadet allen Nachbarn. Lohnend, wenn vor allem
 * fremde Zellen in Reichweite liegen, riskant neben eigenen.
 */
function lysosomeValue(state: GameState, cell: Cell, me: ActiveFaction): number {
  let own = 0;
  let foreign = 0;
  for (const o of state.cells) {
    if (o.id === cell.id || Math.hypot(o.x - cell.x, o.y - cell.y) > LYSIS_RANGE) continue;
    if (o.owner === me) own++;
    else if (o.owner !== 'neutral') foreign++;
  }
  return Math.max(0.3, 1 + foreign * 0.3 - own * 0.25);
}
