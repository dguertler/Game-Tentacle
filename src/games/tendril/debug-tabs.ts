/**
 * Reiter des Debug-Dashboards für Tendril: Telemetrie, AutoBalancer, Config & Cheats,
 * Monetarisierung. Nur im Testmodus eingebunden (Entwickler-Version oder ?debug).
 */
import type { ConfigStore } from '../../core-framework/config/config-store';
import {
  button,
  buttonRow,
  download,
  h,
  percent,
  progressBar,
  section,
  slider,
  stat,
  table,
  toggle,
  type DebugTab,
} from '../../core-framework/debug/dashboard';
import { levelInfo, xpForLevel } from '../../core-framework/progression/progression';
import { adjustmentFor, defaultDda, type DdaAdjustment } from '../../core-framework/difficulty/difficulty';
import { computeMonetizationStats, type SimulatedAds } from '../../core-framework/monetization/monetization';
import { COSMETICS, CURRENCY, SPORE_PACKS, VIP_PRODUCT } from './shop';
import { computeDraftStats, computeMetrics, computeTutorialFunnel } from '../../core-framework/telemetry/metrics';
import type { TelemetryLogger } from '../../core-framework/telemetry/telemetry';
import { ABILITIES } from './abilities';
import { formatRate, type Observation, type Suggestion } from '../../core-framework/balancing/balancer';
import { analyze, forVersion, PROXY_LABEL, RUN_TARGET, type BalancerLog } from './autobalance';
import { simulateAll, type Proxy } from './simulation';
import { CONFIG_DEFAULTS, type TendrilFeature, type TendrilGameConfig } from './config';
import type { ProgressStore } from './progress';
import type { Rules } from './rules';
import type { RunMode } from './run-mode';
import { ACCOUNT_CURVE, RUN_CURVE, UNLOCKS } from './unlocks';

export interface DebugContext {
  /** Läuft gerade ein Match, das noch nicht entschieden ist? */
  inMatch(): boolean;
  /** Beendet das laufende Match sofort. */
  forceResult(won: boolean): void;
  progress: ProgressStore;
  runMode: RunMode;
  config: ConfigStore<TendrilGameConfig>;
  telemetry: TelemetryLogger;
  /** Nach Änderungen am Fortschritt: Farbe anwenden, Menü neu zeichnen. */
  onProgressChanged(): void;
  /** Startet die aktuelle Run-Stufe neu (nach Stufenwechsel). */
  restartRunStage(): void;
  /** Schwierigkeits-Anpassung des laufenden Matches (null = keins oder DDA aus). */
  matchDifficulty(): DdaAdjustment | null;
  /** Simulierte Werbung (Dauer einstellbar). */
  ads: SimulatedAds;
  /** Verlauf und verworfene Vorschläge des AutoBalancers. */
  balancer: BalancerLog;
}

/** Regelwerte, die live verändert werden dürfen, mit sinnvollen Grenzen. */
const RULE_SLIDERS: { key: keyof Rules; label: string; min: number; max: number; step: number }[] = [
  { key: 'flowMin', label: 'Fluss bei 0 Energie (/s)', min: 0.2, max: 3, step: 0.1 },
  { key: 'flowMax', label: 'Fluss bei 100 Energie (/s)', min: 1, max: 6, step: 0.1 },
  { key: 'growSpeed', label: 'Wachstum (Einheiten/s)', min: 100, max: 600, step: 10 },
  { key: 'retractSpeed', label: 'Einziehen (Einheiten/s)', min: 200, max: 1200, step: 20 },
  { key: 'costPerUnit', label: 'Kosten je Einheit', min: 0.01, max: 0.1, step: 0.005 },
  { key: 'packetSpeed', label: 'Punkt-Tempo (Einheiten/s)', min: 100, max: 600, step: 10 },
  { key: 'burstSpeed', label: 'Cut-Stoß-Tempo (Einheiten/s)', min: 400, max: 2000, step: 50 },
];

const FEATURE_LABEL: Record<TendrilFeature, string> = {
  screenPulse: 'Bildschirm-Puls bei Übernahmen',
  comboPitch: 'Steigende Tonhöhe bei Kombos',
  dda: 'Anpassende Schwierigkeit (DDA)',
  monetization: 'Monetarisierung (Shop, Werbung, VIP)',
};

const TUTORIAL_STEP_LABEL: Record<string, string> = {
  connect: 'Verbinden',
  capture: 'Erobern',
  cut: 'Schneiden',
  attack: 'Angreifen',
};

/** Overrides aus dem Dashboard bekommen eine eigene configVersion, damit sie die Telemetrie nicht vermischen. */
const DEV_VERSION = `${CONFIG_DEFAULTS.configVersion}+dev`;

export function createDebugTabs(ctx: DebugContext): DebugTab[] {
  const sim: SimState = { proxy: 'easy', perKey: 20, results: null, version: '', running: null };
  return [
    { id: 'telemetry', label: 'Telemetrie', render: (root, d) => telemetryTab(root, ctx, () => d.refresh()) },
    { id: 'balancer', label: 'AutoBalancer', render: (root, d) => balancerTab(root, ctx, sim, () => d.current === 'balancer' && d.refresh()) },
    { id: 'cheats', label: 'Config & Cheats', render: (root, d) => cheatsTab(root, ctx, () => d.refresh()) },
    { id: 'monetization', label: 'Monetarisierung', render: (root, d) => monetizationTab(root, ctx, () => d.refresh()) },
  ];
}


// ---------------------------------------------------------------- Telemetrie

function telemetryTab(root: HTMLElement, ctx: DebugContext, refresh: () => void): void {
  const records = ctx.telemetry.all;
  const m = computeMetrics(records);
  const d = computeDraftStats(records);
  const num = (v: number | null, digits = 1): string => (v === null ? '–' : v.toFixed(digits));

  const overview = section(root, 'Übersicht');
  overview.append(
    stat('Config-Version', ctx.config.version),
    stat('Events · Sitzungen · aktive Tage', `${m.events} · ${m.sessions} · ${m.activeDays}`),
    stat('Rückkehr-Quote (Tage)', percent(m.returnRate)),
    stat('Matches (gewonnen/verloren/abgebrochen)', `${m.matches.won}/${m.matches.lost}/${m.matches.aborted}`),
    stat('Siegquote', percent(m.winRate)),
    stat('Abbruchrate', percent(m.abortRate)),
    stat('Sofort nochmal', percent(m.immediateReplayRate)),
    stat('APM', num(m.apm)),
    stat('Ø Sitzung (min) · Matches/Sitzung', `${num(m.avgSessionMinutes)} · ${num(m.matchesPerSession)}`),
  );

  section(root, 'Je Level').append(
    table(
      ['Level', 'Gespielt', 'Siege', 'Abbruch', 'Ø Sieg (s)'],
      m.byLevel.map((l) => [l.levelId, String(l.played), percent(l.winRate), percent(l.abortRate), num(l.avgWinSeconds, 0)]),
    ),
  );

  section(root, 'Je Config-Version').append(
    table(['Version', 'Siegquote'], m.byConfigVersion.map((v) => [v.version, percent(v.winRate)])),
  );

  const runs = section(root, 'Runs & Fähigkeiten');
  runs.append(
    stat('Beendete Runs · geschafft', `${d.runs} · ${percent(d.runWinRate)}`),
    stat('Ø erreichte Stufe', num(d.avgStage)),
    stat('Eingesetzte Rerolls', String(d.rerolls)),
    table(
      ['Fähigkeit', 'Angeb.', 'Gewählt', 'Pick-Rate', 'Run-Siege'],
      d.abilities.map((a) => [
        ABILITIES.find((x) => x.id === a.id)?.name ?? a.id,
        String(a.offered),
        String(a.picked),
        percent(a.pickRate),
        percent(a.runWinRate),
      ]),
    ),
  );

  const funnel = computeTutorialFunnel(records);
  const tut = section(root, 'Tutorial (Abbruch-Messung)');
  tut.append(
    stat('Begonnen · beendet · übersprungen', `${funnel.starts} · ${funnel.finished} · ${funnel.skipped}`),
    table(
      ['Schritt', 'Erreicht', 'Geschafft', 'Zeitgrenze', 'Übersprungen'],
      funnel.steps.map((st) => [
        `${st.index + 1}. ${TUTORIAL_STEP_LABEL[st.step] ?? st.step}`,
        percent(st.reached),
        String(st.completed),
        String(st.timeout),
        String(st.skipped),
      ]),
    ),
    h('p', 'dbg-note', 'Viele Zeitgrenzen bei einem Schritt deuten auf eine unklare Erklärung hin.'),
  );

  section(root, 'Daten').append(
    buttonRow(
      button('Aktualisieren', refresh),
      button('Als JSON exportieren', () => download(`tendril-telemetrie-${new Date().toISOString().slice(0, 10)}.json`, ctx.telemetry.export())),
      button(
        'Telemetrie löschen',
        () => {
          if (confirm('Alle Telemetrie-Daten auf diesem Gerät löschen?')) {
            ctx.telemetry.clear();
            refresh();
          }
        },
        'danger',
      ),
    ),
  );
}

// ---------------------------------------------------------------- Config & Cheats

function cheatsTab(root: HTMLElement, ctx: DebugContext, refresh: () => void): void {
  // Match
  const match = section(root, 'Match');
  if (ctx.inMatch()) {
    match.append(
      buttonRow(
        button('Sofort gewinnen', () => ctx.forceResult(true)),
        button('Sofort verlieren', () => ctx.forceResult(false), 'danger'),
      ),
    );
  } else {
    match.append(h('p', 'dbg-note', 'Kein laufendes Match.'));
  }

  // Konto
  const p = ctx.progress;
  const info = levelInfo(ACCOUNT_CURVE, p.data.accountXp);
  const setXp = (xp: number): void => {
    p.data.accountXp = Math.max(0, Math.round(xp));
    p.commit();
    ctx.onProgressChanged();
    refresh();
  };
  const maxUnlock = Math.max(...UNLOCKS.map((u) => u.level));
  const account = section(root, 'Konto');
  account.append(
    stat('Konto-Level', `${info.level} (${p.data.accountXp} XP, ${info.into}/${info.needed})`),
    buttonRow(
      button('+100 XP', () => setXp(p.data.accountXp + 100)),
      button('Level −1', () => setXp(xpForLevel(ACCOUNT_CURVE, Math.max(1, info.level - 1)))),
      button('Level +1', () => setXp(xpForLevel(ACCOUNT_CURVE, info.level + 1))),
    ),
    buttonRow(
      button(`Alles freischalten (Level ${maxUnlock})`, () => setXp(xpForLevel(ACCOUNT_CURVE, maxUnlock))),
      button('Konto-XP auf 0', () => setXp(0), 'danger'),
    ),
    stat('Tutorial · gesehene Tipps', `${p.data.tutorialDone ? 'erledigt' : 'offen'} · ${p.data.tipsSeen.length}`),
    buttonRow(
      button('Tutorial & Tipps zurücksetzen', () => {
        p.data.tipsSeen = [];
        p.set('tutorialDone', false);
        refresh();
      }),
    ),
  );

  // Run
  const runBox = section(root, 'Run');
  const run = ctx.runMode.snapshot;
  if (run) {
    const runLevel = levelInfo(RUN_CURVE, run.xp).level;
    runBox.append(
      stat('Stufe · Run-Level · Marken', `${run.stage + 1}/${run.totalStages} · ${runLevel} · ${run.rerolls}`),
    );
    const stages = buttonRow();
    for (let i = 0; i < run.totalStages; i++) {
      stages.append(
        button(`Stufe ${i + 1}`, () => {
          run.stage = i;
          run.awaitingPick = false;
          run.offer = [];
          p.set('run', run);
          ctx.restartRunStage();
          refresh();
        }),
      );
    }
    runBox.append(
      stages,
      buttonRow(
        button('+1 Reroll-Marke', () => {
          run.rerolls++;
          p.set('run', run);
          ctx.onProgressChanged();
          refresh();
        }),
      ),
    );
  } else {
    runBox.append(h('p', 'dbg-note', 'Kein Run aktiv.'));
  }

  // Schwierigkeit (DDA)
  const dda = p.data.dda;
  const pct = (v: number): string => `${v > 0 ? '+' : ''}${Math.round(v * 100)} %`;
  const phaseLabel = { normal: 'normal', peak: 'härteres Match', relief: 'leichteres Match' } as const;
  const next = adjustmentFor(dda, true);
  const current = ctx.matchDifficulty();
  const ddaBox = section(root, 'Schwierigkeit (DDA, unsichtbar für Spieler)');
  ddaBox.append(
    stat('Geschätzte Spielstärke', `${dda.skill.toFixed(2)} (−1 … +1, ${dda.matches} Matches)`),
    stat('Siege / Niederlagen in Folge', `${dda.winStreak} / ${dda.lossStreak}`),
    stat('Laufendes Match', current ? `Gegner ${pct(current.strength)}, Reaktion ${pct(-current.slowdown)}, ${phaseLabel[current.phase]}` : '–'),
    stat('Nächstes Kampagnen-Match', `Gegner ${pct(next.strength)}, Reaktion ${pct(-next.slowdown)}, ${phaseLabel[next.phase]}`),
    slider({
      label: 'Spielstärke setzen (wirkt ab dem nächsten Match)',
      min: -1,
      max: 1,
      step: 0.05,
      value: dda.skill,
      format: (v) => v.toFixed(2),
      onInput: (v) => p.set('dda', { ...p.data.dda, skill: v }),
    }),
    buttonRow(
      button('2 Niederlagen simulieren', () => {
        p.set('dda', { ...p.data.dda, lossStreak: 2, winStreak: 0 });
        refresh();
      }),
      button('Schätzung zurücksetzen', () => {
        p.set('dda', defaultDda());
        refresh();
      }, 'danger'),
    ),
  );

  // Regeln
  const cfg = ctx.config;
  const rules = cfg.value.game.rules;
  const base = CONFIG_DEFAULTS.game.rules;
  const rulesBox = section(root, 'Regeln (wirken sofort)');
  rulesBox.append(
    stat('Config-Version', cfg.version),
    h('p', 'dbg-note', 'Geänderte Werte werden gespeichert und laufen in der Telemetrie unter eigener Version (+dev).'),
  );
  for (const s of RULE_SLIDERS) {
    const value = rules[s.key] as number;
    rulesBox.append(
      slider({
        ...s,
        value,
        changed: value !== base[s.key],
        format: (v) => (s.step < 0.01 ? v.toFixed(3) : s.step < 1 ? v.toFixed(1) : String(v)),
        onInput: (v) => cfg.applyOverride({ configVersion: DEV_VERSION, game: { rules: { [s.key]: v } } }),
      }),
    );
  }
  for (const [key, label] of Object.entries(FEATURE_LABEL) as [TendrilFeature, string][]) {
    rulesBox.append(
      toggle(label, cfg.isEnabled(key), (on) => cfg.applyOverride({ configVersion: DEV_VERSION, features: { [key]: on } })),
    );
  }
  rulesBox.append(
    buttonRow(
      button(
        'Alles zurücksetzen',
        () => {
          cfg.resetOverrides();
          refresh();
        },
        'danger',
      ),
    ),
  );
}

// ---------------------------------------------------------------- AutoBalancer

interface SimState {
  proxy: Exclude<Proxy, 'passive'>;
  perKey: number;
  results: Observation[] | null;
  /** Config-Version, für die `results` gelten. */
  version: string;
  running: { done: number; total: number; signal: { cancelled: boolean } } | null;
}

const pct = formatRate;
const obsText = (o: Observation | null | undefined): string => (o && o.n > 0 ? `${pct(o.wins / o.n)} (n=${o.n})` : '–');
const factor = (v: number): string => `×${v.toFixed(2)}`;

function balancerTab(root: HTMLElement, ctx: DebugContext, sim: SimState, refresh: () => void): void {
  const cfg = ctx.config;
  const version = cfg.version;
  if (sim.version !== version) sim.results = null;
  const records = forVersion(ctx.telemetry.all, version);
  const a = analyze(cfg.value.game, records, sim.results);
  const log = ctx.balancer;

  // Vorschläge
  const open = a.suggestions.filter((s) => !log.isDismissed(s));
  const box = section(root, `Vorschläge (${open.length})`);
  if (open.length === 0) {
    box.append(
      h(
        'p',
        'dbg-note',
        'Keine offenen Vorschläge. Der AutoBalancer braucht mindestens 20 entschiedene Matches je Level (echt oder simuliert) und meldet sich nur, wenn eine Siegquote mehr als 5 Prozentpunkte vom Ziel abweicht.',
      ),
    );
  }
  for (const s of open) box.append(suggestionCard(s, ctx, refresh));

  // Ziele und Stand
  const st = section(root, 'Ziele & Stand');
  st.append(
    stat('Config-Version', version),
    stat('Entschiedene Matches dieser Version', String(a.versionMatches)),
    table(
      ['Ziel', 'Soll', 'Echt', 'Simuliert'],
      [
        ...a.status.map((x) => [x.target.label, pct(x.target.target), obsText(x.telemetry), obsText(x.simulation)]),
        [RUN_TARGET.label, pct(RUN_TARGET.target), obsText(a.run), '–'],
      ],
    ),
    h('p', 'dbg-note', 'Gezählt wird nur die aktuelle Config-Version – nach jeder Änderung wird neu gemessen.'),
  );

  // Simulation
  const sb = section(root, 'Simulation');
  sb.append(
    h('p', 'dbg-note', `Ein Ersatzspieler (die Spiel-KI) spielt ${sim.perKey} Matches je Level gegen die Level-KI – ohne Fähigkeiten. Echte Daten haben Vorrang.`),
    buttonRow(
      ...(Object.keys(PROXY_LABEL) as (keyof typeof PROXY_LABEL)[]).map((p) =>
        button(PROXY_LABEL[p], () => {
          if (sim.running) return;
          sim.proxy = p;
          sim.results = null;
          refresh();
        }, sim.proxy === p ? 'selected' : 'default'),
      ),
    ),
  );
  if (sim.running) {
    const r = sim.running;
    sb.append(
      stat('Läuft …', `${r.done}/${r.total} Matches`),
      progressBar(r.total > 0 ? r.done / r.total : 0),
      buttonRow(button('Abbrechen', () => {
        r.signal.cancelled = true;
      }, 'danger')),
    );
  } else {
    sb.append(
      buttonRow(
        button(sim.results ? 'Neu simulieren' : 'Simulation starten', () => {
          const signal = { cancelled: false };
          sim.running = { done: 0, total: 0, signal };
          refresh();
          void simulateAll(sim.perKey, sim.proxy, (p) => {
            if (!sim.running) return;
            sim.running.done = p.done;
            sim.running.total = p.total;
            refresh();
          }, signal).then((results) => {
            sim.running = null;
            if (!signal.cancelled) {
              sim.results = results;
              sim.version = version;
            }
            refresh();
          });
        }, 'primary'),
      ),
    );
  }

  // Verlauf
  const hist = section(root, 'Angewendet');
  if (log.history.length === 0) hist.append(h('p', 'dbg-note', 'Noch nichts angewendet.'));
  for (const e of [...log.history].reverse()) {
    const card = h('div', 'dbg-card');
    card.append(
      stat(e.label, e.versionAfter),
      ...e.changes.map((c) => h('div', 'dbg-note', `${c.label}: ${factor(c.from)} → ${factor(c.to)}`)),
    );
    hist.append(card);
  }
  hist.append(
    buttonRow(
      button('Letzte zurücknehmen', () => {
        log.undo();
        refresh();
      }),
      button('Alle Balancing-Werte zurücksetzen', () => {
        log.resetAll();
        refresh();
      }, 'danger'),
    ),
    h('p', 'dbg-note', 'Änderungen gelten ab dem nächsten Match.'),
  );

  // Aktuelle Werte
  const b = cfg.value.game.balance;
  const levelLabel = new Map(a.status.map((x) => [x.target.key, x.target.label]));
  section(root, 'Aktuelle Werte').append(
    table(
      ['Level', 'Gegner-Energie', 'KI-Tempo'],
      Object.entries(b.levels).map(([k, l]) => [levelLabel.get(k) ?? k, factor(l.enemyEnergy), factor(l.aiSpeed)]),
    ),
    table(
      ['Fähigkeit', 'Stärke'],
      Object.entries(b.abilities).map(([id, v]) => [ABILITIES.find((x) => x.id === id)?.name ?? id, factor(v)]),
    ),
  );
}

function suggestionCard(s: Suggestion, ctx: DebugContext, refresh: () => void): HTMLElement {
  const card = h('div', 'dbg-card');
  const title = h('div', 'dbg-stat');
  const name = h('strong', undefined, s.label);
  name.append(h('span', 'dbg-chip', s.source === 'telemetry' ? 'echt' : 'simuliert'));
  title.append(name);
  card.append(
    title,
    h('p', 'dbg-note', s.reason),
    ...s.changes.map((c) => stat(c.label, `${factor(c.from)} → ${factor(c.to)}`)),
    stat('Erwartet (Schätzung)', `${pct(s.observed)} → ≈ ${pct(s.expected)}`),
    buttonRow(
      button('Anwenden', () => {
        ctx.balancer.apply(s);
        refresh();
      }, 'primary'),
      button('Verwerfen', () => {
        ctx.balancer.dismiss(s);
        refresh();
      }),
    ),
  );
  return card;
}

// ---------------------------------------------------------------- Monetarisierung (simuliert)

const PLACEMENT_LABEL: Record<string, string> = {
  xp_bonus: '+50 % XP',
  free_reroll: 'Gratis neu würfeln',
  second_chance: 'Zweite Chance',
  evo_reset: 'Evolution neu verteilen',
};

function monetizationTab(root: HTMLElement, ctx: DebugContext, refresh: () => void): void {
  const p = ctx.progress;
  const wallet = p.data.wallet;
  const changed = (): void => {
    p.commit();
    ctx.onProgressChanged();
    refresh();
  };

  const state = section(root, 'Konto (simuliert)');
  state.append(
    stat(CURRENCY, String(wallet.currency)),
    stat('VIP-Pass', wallet.vip ? 'aktiv' : 'nein'),
    stat('Gekauft', wallet.owned.length > 0 ? wallet.owned.map((id) => COSMETICS.find((c) => c.id === id)?.label ?? id).join(', ') : '–'),
    buttonRow(
      button(`+500 ${CURRENCY}`, () => {
        wallet.currency += 500;
        changed();
      }),
      button(wallet.vip ? 'VIP beenden' : 'VIP aktivieren', () => {
        wallet.vip = !wallet.vip;
        changed();
      }),
      button('Käufe zurücksetzen', () => {
        wallet.currency = 0;
        wallet.owned = [];
        wallet.vip = false;
        wallet.lastDaily = '';
        changed();
      }, 'danger'),
    ),
    toggle('Werbung sofort (ohne 5-s-Wartezeit)', ctx.ads.seconds === 0, (on) => {
      ctx.ads.seconds = on ? 0 : 5;
    }),
  );

  const stats = computeMonetizationStats(ctx.telemetry.all);
  section(root, 'Belohnungs-Werbung').append(
    table(
      ['Platzierung', 'Angeb.', 'Gestartet', 'Annahme', 'Zu Ende'],
      stats.placements.map((s) => [
        PLACEMENT_LABEL[s.placement] ?? s.placement,
        String(s.offered),
        String(s.started),
        percent(s.takeRate),
        percent(s.completionRate),
      ]),
    ),
    h('p', 'dbg-note', 'Annahme = gestartet, wenn angeboten. VIPs zählen als gestartet und zu Ende angesehen.'),
  );
  const title = (id: string): string =>
    id === VIP_PRODUCT.id ? 'VIP-Pass' : (SPORE_PACKS.find((x) => x.id === id)?.title ?? id);
  section(root, 'Käufe (Echtgeld, simuliert)').append(
    table(
      ['Produkt', 'Versucht', 'Gekauft'],
      stats.purchases.map((x) => [title(x.productId), String(x.started), String(x.completed)]),
    ),
  );
  section(root, CURRENCY).append(
    stat('Verdient (Spielen, Käufe, VIP-Bonus)', String(stats.currencyEarned)),
    stat('Ausgegeben', String(stats.currencySpent)),
  );
}
