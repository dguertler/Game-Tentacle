import { describe, expect, it } from 'vitest';
import {
  activeOutgoing,
  canConnect,
  canReach,
  connect,
  cutTentacle,
  effectiveEnergy,
  findCuts,
  getTentacle,
  retract,
  step,
} from '../src/games/tendril/engine';
import { curvePoint, tentacleCurve } from '../src/games/tendril/geometry';
import { RULES, regenFor, tentacleEnergy } from '../src/games/tendril/rules';
import type { GameState, Tentacle } from '../src/games/tendril/types';
import { cell, game, run, runUntil } from './helpers';

function connected(state: GameState, from: number, to: number): Tentacle {
  const r = connect(state, from, to);
  if (!r.ok) throw new Error(`connect fehlgeschlagen: ${r.reason}`);
  return getTentacle(state, r.tentacleId)!;
}

/** Summe aller Energie in Zellen, Tentakeln und Bursts. */
function totalEnergy(s: GameState): number {
  let e = 0;
  for (const c of s.cells) e += c.energy + c.overflow;
  for (const t of s.tentacles) e += tentacleEnergy(Math.max(t.extent, 0)) + t.packets.length + t.pending;
  for (const b of s.bursts) e += b.amount;
  return e;
}

describe('Regeneration', () => {
  it('eigene Zellen regenerieren, neutrale nicht, Deckel bei 100', () => {
    const s = game([cell(100, 100, 'player', 20), cell(500, 100, 'neutral', 20), cell(900, 100, 'enemy', 99)]);
    run(s, 5);
    // Rate steigt mit der Energie: zwischen Start- und Endrate.
    expect(s.cells[0]!.energy).toBeGreaterThan(20 + 5 * regenFor(20));
    expect(s.cells[0]!.energy).toBeLessThan(20 + 5 * regenFor(30));
    expect(s.cells[1]!.energy).toBe(20);
    expect(s.cells[2]!.energy).toBe(100);
  });
});

describe('Verbinden', () => {
  const base = () =>
    game([
      cell(100, 100, 'player', 50),
      cell(500, 100, 'neutral', 10),
      cell(100, 500, 'player', 5),
      cell(500, 500, 'enemy', 50),
    ]);

  it('prüft Besitz, Ziel und Kapazität', () => {
    const s = base();
    expect(canConnect(s, 1, 0)).toBe('not-owner');
    expect(canConnect(s, 0, 0)).toBe('same-cell');
    expect(canConnect(s, 2, 0)).toBe('no-capacity'); // 5 Energie → 0 Tentakel
    expect(canConnect(s, 0, 99)).toBe('invalid-cell');
    expect(canConnect(s, 0, 1)).toBeNull();
  });

  it('verbietet doppelte Tentakel', () => {
    const s = base();
    connected(s, 0, 1);
    expect(canConnect(s, 0, 1)).toBe('exists');
  });

  it('Richtungswechsel: a → b ersetzt eine bestehende eigene Verbindung b → a', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'player', 60), cell(900, 900, 'enemy', 10)]);
    const ba = connected(s, 1, 0);
    runUntil(s, () => ba.state === 'attached');
    expect(canConnect(s, 0, 1)).toBeNull();
    const ab = connected(s, 0, 1);
    expect(ba.state).toBe('retracting');
    expect(s.events.some((e) => e.type === 'retract' && e.reason === 'reversed')).toBe(true);
    runUntil(s, () => ab.state === 'attached', 5);
    expect(ab.state).toBe('attached');
    expect(s.tentacles.includes(ba)).toBe(false);
  });

  it('eine Zelle mit 50 Energie hält genau 2 Tentakel', () => {
    const s = base();
    connected(s, 0, 1);
    connected(s, 0, 3);
    expect(canConnect(s, 0, 2)).toBe('no-capacity');
  });

  it('canReach vergleicht Energie mit den Wachstumskosten', () => {
    const s = game([cell(0, 0, 'player', 15), cell(400, 0, 'neutral', 10), cell(300, 0, 'neutral', 10)]);
    expect(canReach(s, 0, 1)).toBe(false); // kostet 16
    expect(canReach(s, 0, 2)).toBe(true); // kostet 12
  });
});

describe('Wachstum', () => {
  it('kostet Energie proportional zur Länge und hängt nach length/growSpeed an', () => {
    const s = game([cell(0, 0, 'player', 50), cell(400, 0, 'neutral', 30), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    const time = runUntil(s, () => t.state === 'attached');
    expect(time).toBeCloseTo(400 / RULES.growSpeed, 1);
    // Während des Wachstums regeneriert die Zelle weiter.
    // Stufe richtet sich nach Zelle + Tentakel (≈ 50 → Stufe 2).
    expect(s.cells[0]!.energy).toBeCloseTo(50 - 16 + time * regenFor(50), 0);
    expect(s.events.some((e) => e.type === 'attach')).toBe(true);
  });

  it('zieht sich bei zu wenig Energie zurück und erstattet sie', () => {
    const s = game([cell(0, 0, 'player', 12), cell(800, 0, 'neutral', 30), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1); // kostet 32
    runUntil(s, () => t.state === 'retracting', 10);
    expect(t.state).toBe('retracting');
    runUntil(s, () => s.tentacles.length === 0, 10);
    expect(s.tentacles).toHaveLength(0);
    // Energie zurück (plus Regeneration), nichts verloren.
    expect(s.cells[0]!.energy).toBeGreaterThan(12);
  });
});

describe('Fluss, Angriff und Übernahme', () => {
  it('ein angehängter Tentakel leitet die Regeneration ins Ziel, die Quelle wächst nicht', () => {
    const s = game([cell(0, 0, 'player', 50), cell(400, 0, 'player', 20), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    runUntil(s, () => t.state === 'attached');
    const src = s.cells[0]!.energy;
    const dst = s.cells[1]!.energy;
    run(s, 5);
    expect(s.cells[0]!.energy).toBeCloseTo(src, 5);
    // Ziel: eigene Regeneration + der Fluss der Quelle; ein Teil ist noch unterwegs.
    const gain = s.cells[1]!.energy - dst + t.packets.length + t.pending;
    expect(gain).toBeGreaterThanOrEqual(5 * (regenFor(dst) + regenFor(src)) - 0.1);
    expect(gain).toBeLessThanOrEqual(5 * (regenFor(dst + 30) + regenFor(src)) + 0.1);
  });

  it('jede weitere Verbindung sendet mit voller Rate: zwei Verbindungen = doppelt so viele Punkte', () => {
    const s = game([
      cell(500, 0, 'player', 100),
      cell(100, 400, 'player', 10),
      cell(900, 400, 'player', 10),
      cell(900, 1500, 'enemy', 10),
    ]);
    const a = connected(s, 0, 1);
    const b = connected(s, 0, 2);
    runUntil(s, () => a.state === 'attached' && b.state === 'attached');
    // Gesendete Punkte = neu gestartete (unterwegs + angekommen) + Zuwachs an Angespartem.
    const measure = (t: typeof a) => {
      s.cells[0]!.energy = 60;
      s.events.length = 0;
      const pending = t.pending;
      const onWay = t.packets.length;
      run(s, 1);
      const arrived = s.events.filter((e) => e.type === 'packet-hit' && e.tentacleId === t.id).length;
      return t.packets.length - onWay + arrived + t.pending - pending;
    };
    const outA = measure(a);
    const outB = measure(b);
    // Jede der beiden Verbindungen sendet die volle Rate der Zelle (Energie konstant 60, kein Wachstum).
    expect(outA).toBeCloseTo(regenFor(60), 1);
    expect(outB).toBeCloseTo(regenFor(60), 1);
  });

  it('erobert eine neutrale Zelle und übernimmt den Überschuss', () => {
    const s = game([cell(0, 0, 'player', 50), cell(400, 0, 'neutral', 6), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    runUntil(s, () => s.cells[1]!.owner === 'player', 30);
    expect(s.cells[1]!.owner).toBe('player');
    expect(s.cells[1]!.energy).toBeGreaterThanOrEqual(0);
    expect(s.events.some((e) => e.type === 'capture' && e.cellId === 1 && e.from === 'neutral')).toBe(true);
    // Danach unterstützt derselbe Tentakel die eigene Zelle.
    expect(t.state).toBe('attached');
    const before = s.cells[1]!.energy;
    run(s, 2);
    expect(s.cells[1]!.energy).toBeGreaterThan(before);
  });

  it('eine übernommene Zelle zieht ihre Tentakel ein, die Energie geht an den neuen Besitzer', () => {
    const s = game([
      cell(0, 0, 'player', 100),
      cell(400, 0, 'enemy', 30),
      cell(400, 400, 'neutral', 100),
      cell(900, 900, 'enemy', 50), // damit das Spiel nach der Übernahme weiterläuft
    ]);
    const enemyT = connected(s, 1, 2);
    runUntil(s, () => enemyT.state === 'attached');
    s.cells[1]!.energy = 1; // fast leer
    const atk = connected(s, 0, 1);
    runUntil(s, () => s.cells[1]!.owner === 'player', 30);
    expect(s.cells[1]!.owner).toBe('player');
    expect(enemyT.state).toBe('retracting');
    const e = s.cells[1]!.energy;
    runUntil(s, () => !s.tentacles.includes(enemyT), 5);
    // Erstattung (≈ 16) landet in der jetzt eigenen Zelle.
    expect(s.cells[1]!.energy).toBeGreaterThan(e + 10);
    expect(atk.state).toBe('attached');
  });
});

describe('Überlauf', () => {
  it('eine volle Zelle leitet Überschuss über ihre Tentakel weiter', () => {
    const s = game([
      cell(0, 0, 'player', 100),
      cell(400, 0, 'player', 100),
      cell(800, 0, 'player', 10),
      cell(900, 900, 'enemy', 10),
    ]);
    const a = connected(s, 0, 1);
    const b = connected(s, 1, 2);
    runUntil(s, () => a.state === 'attached' && b.state === 'attached');
    s.cells[1]!.energy = 100;
    run(s, 4); // Punkte sind jetzt auf beiden Strecken unterwegs
    s.cells[1]!.energy = 100;
    s.cells[2]!.energy = 10; // Platz bis zur Obergrenze lassen
    run(s, 8);
    // Zelle 2: eigene Regen (1,2–3) + Fluss von 1 (3) + durchgereichte Punkte von 0 (3)
    const gain = s.cells[2]!.energy - 10;
    expect(gain).toBeGreaterThanOrEqual(8 * (regenFor(10) + 3 + 3) - 3);
    expect(gain).toBeLessThanOrEqual(8 * (3 + 3 + 3) + 3);
    expect(s.cells[1]!.energy).toBe(100);
    expect(s.events.some((e) => e.type === 'relay' && e.cellId === 1)).toBe(true);
  });

  it('ohne ausgehende Tentakel verfällt der Überschuss', () => {
    const s = game([cell(0, 0, 'player', 100), cell(900, 900, 'enemy', 10)]);
    run(s, 3);
    expect(s.cells[0]!.energy).toBe(100);
    expect(s.cells[0]!.overflow).toBeLessThan(0.1);
  });
});

describe('Energiepunkte', () => {
  it('Energie fließt in ganzen Punkten: jede Ankunft zieht beim Gegner genau 1 ab', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'neutral', 50), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    runUntil(s, () => t.state === 'attached');
    const seen = new Set<number>();
    for (let i = 0; i < 600; i++) {
      step(s, 1 / 60);
      seen.add(s.cells[1]!.energy);
      for (const p of t.packets) expect(p).toBeLessThanOrEqual(t.length + RULES.packetSpeed / 60);
    }
    // Neutrale Zelle regeneriert nicht: ihre Energie ändert sich nur in ganzen Schritten.
    for (const e of seen) expect(Number.isInteger(e)).toBe(true);
    expect(s.cells[1]!.energy).toBeLessThan(50);
    expect(s.events.some((e) => e.type === 'packet-hit' && e.cellId === 1)).toBe(true);
  });

  it('Punkte brauchen Zeit: Ankunft erst nach length / packetSpeed', () => {
    const s = game([cell(0, 0, 'player', 100), cell(520, 0, 'neutral', 50), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    runUntil(s, () => t.state === 'attached');
    s.events.length = 0;
    const firstPacket = runUntil(s, () => t.packets.length > 0, 5);
    const arrival = runUntil(s, () => s.events.some((e) => e.type === 'packet-hit'), 5);
    expect(firstPacket).toBeLessThan(1);
    expect(arrival).toBeCloseTo(520 / RULES.packetSpeed, 1);
  });

  it('eine volle Zelle ohne ausgehende Verbindung lässt ankommende Punkte verfallen', () => {
    const s = game([cell(0, 0, 'player', 100), cell(400, 0, 'player', 100), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    runUntil(s, () => t.state === 'attached');
    run(s, 5);
    expect(s.cells[1]!.energy).toBe(100);
    expect(s.events.some((e) => e.type === 'relay')).toBe(false);
  });

  it('beim Einziehen gehen Punkte unterwegs an die Startzelle zurück', () => {
    const s = game([cell(0, 0, 'player', 100), cell(600, 0, 'neutral', 90), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    runUntil(s, () => t.state === 'attached');
    run(s, 1.5);
    const total = totalEnergy(s);
    expect(t.packets.length).toBeGreaterThan(0);
    retract(s, t.id);
    expect(t.packets).toHaveLength(0);
    expect(totalEnergy(s)).toBeCloseTo(total, 5);
  });
});

describe('Clash', () => {
  it('gegnerische Tentakel treffen sich sichtbar in der Mitte', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'enemy', 60)]);
    const p = connected(s, 0, 1);
    const e = connected(s, 1, 0);
    runUntil(s, () => p.state === 'clashing' && e.state === 'clashing');
    expect(p.extent).toBeCloseTo(200, 5);
    expect(e.extent).toBeCloseTo(200, 5);
  });

  it('bei gleicher Stärke löschen sich die Punkte in der Mitte aus', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'enemy', 60)]);
    const p = connected(s, 0, 1);
    const e = connected(s, 1, 0);
    runUntil(s, () => p.state === 'clashing' && e.state === 'clashing');
    const before = [s.cells[0]!.energy, s.cells[1]!.energy];
    s.events.length = 0;
    run(s, 10);
    const hits = s.events.filter((ev) => ev.type === 'annihilate');
    expect(hits.length).toBeGreaterThan(10);
    for (const h of hits) if (h.type === 'annihilate') expect(Math.abs(h.position - 200)).toBeLessThan(10);
    // Kein Punkt kommt durch: keine Zelle verliert Energie.
    expect(s.events.some((ev) => ev.type === 'packet-hit')).toBe(false);
    expect(s.cells[0]!.energy).toBeCloseTo(before[0]!, 5);
    expect(s.cells[1]!.energy).toBeCloseTo(before[1]!, 5);
    expect(p.extent).toBeCloseTo(200, 5);
  });

  it('die stärkere Seite schickt überzählige Punkte durch und erobert die Zelle', () => {
    // Grün (Stufe 3: 3 Punkte/s) gegen Rot (Stufe 1: 2 Punkte/s)
    const s = game([cell(0, 0, 'player', 95), cell(400, 0, 'enemy', 25), cell(900, 900, 'enemy', 10)]);
    const p = connected(s, 0, 1);
    const e = connected(s, 1, 0);
    runUntil(s, () => p.state === 'clashing' && e.state === 'clashing');
    const enemyBefore = s.cells[1]!.energy;
    run(s, 6);
    // Grüne Punkte laufen durch die Mitte und treffen die rote Zelle.
    expect(s.events.some((ev) => ev.type === 'packet-hit' && ev.cellId === 1 && ev.owner === 'player')).toBe(true);
    expect(s.events.some((ev) => ev.type === 'packet-hit' && ev.cellId === 0)).toBe(false);
    expect(s.cells[1]!.energy).toBeLessThan(enemyBefore);
    runUntil(s, () => s.cells[1]!.owner === 'player', 60);
    expect(s.cells[1]!.owner).toBe('player');
    expect(e.state).toBe('retracting');
    runUntil(s, () => p.state === 'attached', 5);
    expect(p.state).toBe('attached');
  });

  it('Gegen-Tentakel gegen einen angehängten Angriff: beide treffen sich in der Mitte', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'enemy', 60)]);
    const e = connected(s, 1, 0);
    runUntil(s, () => e.state === 'attached');
    const p = connected(s, 0, 1);
    step(s, 1 / 60);
    expect(e.state).toBe('clashing');
    runUntil(s, () => p.state === 'clashing' && e.extent <= 200 + 1e-6, 5);
    expect(p.extent).toBeCloseTo(200, 5);
    expect(e.extent).toBeCloseTo(200, 5);
  });

  it('Gegen-Tentakel schiebt den angehängten Angriff so schnell zurück, wie er selbst wächst', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'enemy', 60)]);
    const e = connected(s, 1, 0);
    runUntil(s, () => e.state === 'attached');
    const p = connected(s, 0, 1);
    for (let i = 0; i < 30; i++) {
      step(s, 1 / 60);
      // Beide Spitzen treffen sich an der Spitze des Gegen-Tentakels.
      expect(e.extent + p.extent).toBeCloseTo(400, 3);
    }
    expect(p.extent).toBeGreaterThan(100);
    expect(p.extent).toBeLessThan(200);
    expect(e.state).toBe('clashing');
  });

  it('zieht sich eine Seite zurück, wächst die andere bis zur Zelle durch', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'enemy', 60)]);
    const p = connected(s, 0, 1);
    const e = connected(s, 1, 0);
    runUntil(s, () => p.state === 'clashing');
    retract(s, e.id);
    expect(p.state).toBe('growing');
    runUntil(s, () => p.state === 'attached', 5);
    expect(p.state).toBe('attached');
  });
});

describe('Cut & Burst', () => {
  it('der äußere Teil schießt als Burst ins Ziel, der innere zieht sich zurück', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'enemy', 50)]);
    const t = connected(s, 0, 1);
    runUntil(s, () => t.state === 'attached');
    const enemyBefore = s.cells[1]!.energy;
    const total = totalEnergy(s);
    expect(cutTentacle(s, t.id, 0.25)).toBe(true);
    // Burst = Energie der äußeren 75 %
    expect(s.bursts).toHaveLength(1);
    expect(s.bursts[0]!.amount).toBeCloseTo(tentacleEnergy(300), 5);
    expect(totalEnergy(s)).toBeCloseTo(total, 5);
    expect(t.state).toBe('retracting');
    expect(t.extent).toBeCloseTo(100, 5);
    run(s, 0.5);
    expect(s.bursts).toHaveLength(0);
    expect(s.events.some((e) => e.type === 'burst-hit' && e.cellId === 1)).toBe(true);
    // Gegner verliert den Burst (und regeneriert inzwischen etwas).
    expect(s.cells[1]!.energy).toBeLessThan(enemyBefore - tentacleEnergy(300) + 2);
  });

  it('ein Cut kann eine Zelle übernehmen', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'neutral', 10), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    runUntil(s, () => t.state === 'attached');
    cutTentacle(s, t.id, 0.05); // Burst ≈ 15 > 10
    run(s, 0.5);
    expect(s.cells[1]!.owner).toBe('player');
  });

  it('ein wachsender Tentakel verliert beim Cut den äußeren Teil', () => {
    const s = game([cell(0, 0, 'player', 60), cell(800, 0, 'neutral', 10), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    run(s, 1); // ≈ 280 Einheiten ausgefahren
    const total = totalEnergy(s);
    cutTentacle(s, t.id, 0.1); // Schnitt bei 80
    expect(s.bursts).toHaveLength(0);
    expect(totalEnergy(s)).toBeLessThan(total - tentacleEnergy(150));
    expect(t.extent).toBeCloseTo(80, 5);
  });

  it('findCuts findet nur eigene Tentakel unter der Wischspur', () => {
    const s = game([cell(0, 0, 'player', 60), cell(400, 0, 'enemy', 60), cell(0, 600, 'player', 60)]);
    const t = connected(s, 0, 1);
    connected(s, 1, 2);
    run(s, 3);
    const c = tentacleCurve(0, 0, 0, 1, 400, 0, RULES.tentacleBend);
    const mid = curvePoint(c, 0.5);
    const hits = findCuts(s, mid.x, mid.y - 50, mid.x, mid.y + 50, 'player');
    expect(hits).toHaveLength(1);
    expect(hits[0]!.tentacleId).toBe(t.id);
    expect(hits[0]!.fraction).toBeCloseTo(0.5, 1);
    expect(findCuts(s, 900, 900, 950, 950, 'player')).toHaveLength(0);
  });
});

describe('Kapazität', () => {
  it('sinkt die Stufe durch einen Angriff, zieht die Zelle ihren neuesten Tentakel ein', () => {
    const s = game([
      cell(500, 500, 'player', 45),
      cell(500, 100, 'neutral', 100),
      cell(100, 500, 'neutral', 100),
      cell(900, 500, 'enemy', 100),
    ]);
    const a = connected(s, 0, 1);
    const b = connected(s, 0, 2);
    runUntil(s, () => a.state === 'attached' && b.state === 'attached');
    expect(activeOutgoing(s, 0)).toBe(2);
    s.cells[0]!.energy = 1; // effektiv < 40 → nur noch 1 Tentakel
    step(s, 1 / 60);
    expect(effectiveEnergy(s, s.cells[0]!)).toBeLessThan(40);
    expect(b.state).toBe('retracting');
    expect(a.state).toBe('attached');
  });
});

describe('Spielende', () => {
  it('Sieg, wenn der Gegner keine Zelle mehr hat', () => {
    const s = game([cell(0, 0, 'player', 80), cell(0, 400, 'player', 80), cell(400, 200, 'enemy', 3)]);
    const t = connected(s, 0, 2);
    connected(s, 1, 2);
    runUntil(s, () => s.status !== 'playing', 30);
    expect(s.status).toBe('won');
    expect(t.state).toBe('attached');
    expect(canConnect(s, 0, 1)).toBe('game-over');
  });

  it('Niederlage, wenn der Spieler keine Zelle mehr hat', () => {
    const s = game([cell(0, 0, 'player', 3), cell(400, 0, 'enemy', 80), cell(400, 400, 'enemy', 80)]);
    connected(s, 1, 0);
    connected(s, 2, 0);
    runUntil(s, () => s.status !== 'playing', 30);
    expect(s.status).toBe('lost');
  });

  it('eine größere Zelle gewinnt 1 gegen 1 (höhere Regeneration)', () => {
    const s = game([cell(0, 0, 'player', 80), cell(400, 0, 'enemy', 20), cell(900, 900, 'enemy', 10)]);
    const t = connected(s, 0, 1);
    runUntil(s, () => s.cells[1]!.owner === 'player', 60);
    expect(s.cells[1]!.owner).toBe('player');
    expect(t.state).toBe('attached');
  });
});

describe('Energieerhaltung', () => {
  it('Ausfahren und Einziehen verliert keine Energie', () => {
    const s = game([cell(0, 0, 'player', 100), cell(400, 0, 'player', 100), cell(900, 900, 'enemy', 100)]);
    const start = totalEnergy(s);
    const t = connected(s, 0, 1);
    runUntil(s, () => t.state === 'attached');
    retract(s, t.id);
    runUntil(s, () => s.tentacles.length === 0, 5);
    // Alle Zellen waren voll, Regeneration verfällt: Gesamtenergie unverändert.
    expect(totalEnergy(s)).toBeCloseTo(start, 0);
  });
});

describe('Zelltypen', () => {
  it('eine Brutzelle erzeugt doppelt so viel Energie', () => {
    const s = game([
      { ...cell(100, 100, 'player', 20), kind: 'nursery' },
      cell(500, 100, 'player', 20),
      cell(900, 900, 'enemy', 10),
    ]);
    run(s, 2);
    const nursery = s.cells[0]!.energy - 20;
    const normal = s.cells[1]!.energy - 20;
    expect(nursery).toBeGreaterThan(normal * 1.9);
  });

  it('ein Bollwerk nimmt nur halben Schaden – auch als neutrale Zelle', () => {
    const attack = (kind: 'normal' | 'bulwark') => {
      const s = game([cell(0, 0, 'player', 100), { ...cell(300, 0, 'neutral', 30), kind }, cell(900, 900, 'enemy', 10)]);
      const r = connect(s, 0, 1);
      if (!r.ok) throw new Error(r.reason);
      return runUntil(s, () => s.cells[1]!.owner === 'player', 120);
    };
    const normal = attack('normal');
    const bulwark = attack('bulwark');
    expect(bulwark).toBeGreaterThan(normal * 1.5);
  });
});
