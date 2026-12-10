import './style.css';
import { GameLoop } from '../../core-framework/loop/loop';
import { AI_PRESETS, AiController } from './ai';
import { clearEvents, connect, createGame, defaultModifiers, factionPower, step } from './engine';
import { applyEvolution, effectText, EVO_INFO, EVO_STATS, EVOLUTION, evenRanks, levelEvolution, spentPoints } from './evolution';
import { LEVELS, levelNumber } from './levels';
import { ENEMY_FACTIONS, isEnemy, type ActiveFaction, type ConnectError, type GameState, type LevelDef, type Modifiers } from './types';
import { InputController } from './input/controller';
import { bindPointer } from '../../core-framework/input/pointer';
import { lockMobileGestures, measureSafeAreaBottom } from '../../core-framework/platform/mobile';
import { Background, COLORS, setPlayerColor } from './render/background';
import { CanvasSurface } from '../../core-framework/render/canvas';
import { Renderer } from './render/renderer';
import { ConfigStore } from '../../core-framework/config/config-store';
import { EventBus } from '../../core-framework/events/event-bus';
import { ComboCounter, semitones } from '../../core-framework/feedback/synth';
import { ScreenPulse } from '../../core-framework/render/screen-pulse';
import { computeMetrics } from '../../core-framework/telemetry/metrics';
import { TelemetryLogger } from '../../core-framework/telemetry/telemetry';
import { CONFIG_DEFAULTS, type TendrilFeature } from './config';
import { GAME_ID, publishEngineEvents, type TendrilEvents } from './events';
import { applyRules } from './rules';
import { RunMode } from './run-mode';
import { createSounds } from './sounds';
import { Haptics } from '../../core-framework/feedback/haptics';
import { ProgressStore } from './progress';
import { Screens, type AccountMenuInfo, type SettingsInfo, type XpBarInfo, type XpSummaryInfo } from './ui/screens';
import {
  closestToNext,
  nextUnlock,
  unlocksBetween,
  type LevelInfo,
  type XpGain,
} from '../../core-framework/progression/progression';
import { accountInfo, CELL_KIND_TEXT, cellKinds, DEFAULT_SKIN, SKINS, skinAvailable, skinColor, UNLOCKS, unlockText } from './unlocks';

/** Ab diesem Konto-Level erscheint der Run-Tab. */
const RUN_TAB_LEVEL = 3;
import { matchXp, total } from './xp';
import { DebugDashboard, onThreeFingerTap } from '../../core-framework/debug/dashboard';
import { createDebugTabs } from './debug-tabs';
import { applyBalance, balanceKey, balancedAi, balancedLevel } from './balance';
import { BalancerLog } from './autobalance';
import { adjustmentFor, recordMatch, type DdaAdjustment } from '../../core-framework/difficulty/difficulty';
import { EXPECTED_SECONDS, tuneAi } from './difficulty';
import {
  claimDaily,
  SimulatedAds,
  SimulatedStore,
  spend,
} from '../../core-framework/monetization/monetization';
import {
  AD_XP_BONUS,
  COSMETICS,
  CURRENCY,
  CURRENCY_ICON,
  SPORE_PACKS,
  packValues,
  sporesForXp,
  VIP_BENEFITS,
  VIP_DAILY,
  VIP_PRODUCT,
  XP_OFFERS,
  type Placement,
  type Trail,
} from './shop';
import type { BonusOffer } from './ui/screens';
import { Tutorial, TUTORIAL_STEPS } from './ui/tutorial';
import { HintBar } from './ui/hint-bar';
import { enemyAnnouncement, withPersonality } from './personalities';
import { PowerBar } from './ui/power-bar';
import { chapterEntries, INTRO_TIP_LEVEL, isLevelUnlocked, nextLevel } from './campaign';
import { richText } from './ui/icons';
import { loadFonts } from './ui/fonts';
import { renderHome, type AtlasInfo, type DailyRunInfo, type EvolutionInfo, type HomeTab, type ShopSection, type ShopTabInfo, type TodayInfo } from './ui/home';
import {
  DAILY_ALL_BONUS,
  DAILY_RUN_REWARD,
  dailyModifier,
  dayKey,
  goalText,
  record as recordGoal,
  rollOver,
  streakInfo,
  type DailyEvent,
  type DailyState,
} from './daily';
import { RUN_STAGES } from './run-levels';
import { levelPersonalities, PERSONALITIES, PERSONALITY_IDS } from './personalities';
import { goalStatus, starsFor } from './objectives';
import { evolutionTip, HOLD_LOSS_TIP, lossTip, lostByHold, OBJECT_TIPS, TIPS, tipParts, tipsAtStart, tipsFor, tipTargets, type TipId } from './tips';
import { IntroCard } from './ui/intro-card';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Element #${id} fehlt.`);
  return el as T;
}

const canvas = byId<HTMLCanvasElement>('game');
const hud = byId<HTMLElement>('hud');
const levelLabel = byId<HTMLElement>('hud-level');
const pauseBtn = byId<HTMLButtonElement>('btn-pause');
const screens = new Screens(byId('overlay'), hud);
screens.fx = {
  star: (i) => {
    sfx.play('star');
    if (i === 2) haptics.pulse('capture');
  },
  coin: () => sfx.play('coin'),
};
const tutorialHint = byId<HTMLElement>('tutorial');
const hudGoal = byId<HTMLElement>('hud-goal');
/** Hinweisleiste unten: Tutorial-Schritte und einmalige Tipps. */
const hintBar = new HintBar(tutorialHint);
const introCard = new IntroCard(tutorialHint.parentElement!);
/** Erklärkarten, die in diesem Match noch kommen. */
let introQueue: TipId[] = [];
/** Übermacht-Balken unter dem HUD. */
const powerBar = new PowerBar(byId<HTMLElement>('power-bar'));

lockMobileGestures(canvas);

const realTime = (): number => performance.now() / 1000;
const debug = new URLSearchParams(location.search).has('debug');
/** Testmodus: Entwickler-Version oder ?debug in der Adresse. Nur dann gibt es das Debug-Dashboard. */
const testMode = debug || import.meta.env.DEV;
/** Debug-Dashboard (nur im Testmodus, wird unten angelegt). */
let dashboard: DebugDashboard | null = null;

// ---------------------------------------------------------------- Zustand

let level: LevelDef = LEVELS[0]!;
let state: GameState = createGame(level);
/** Eine KI je Gegner-Fraktion (leer im Menü). */
let ais: AiController[] = [];
/** Echtzeit, zu der das Spiel endete (für die verzögerte Ergebnis-Anzeige). */
let gameOverAt = -1;
let tutorial: Tutorial | null = null;

// Konfiguration (game.config.json + lokale Overrides) bestimmt die Regeln.
const config = new ConfigStore(CONFIG_DEFAULTS, 'tendril:config');
applyRules(config.value.game.rules);
applyBalance(config.value.game.balance);
config.onChange((c) => {
  applyRules(c.game.rules);
  // Balancing-Werte gelten ab dem nächsten Match.
  applyBalance(c.game.balance);
});
const feature = (name: TendrilFeature): boolean => config.isEnabled(name);

/** Alle Meta-Systeme hören hier zu; das Spiel meldet nur, was passiert ist. */
const bus = new EventBus<TendrilEvents>();
// Telemetrie: jedes Bus-Event wird lokal mit configVersion protokolliert (kein Upload).
const telemetry = new TelemetryLogger({ key: 'tendril:telemetry', configVersion: () => config.version });
telemetry.attach(bus);
telemetry.log('session_started', { gameId: GAME_ID });
window.addEventListener('pagehide', () => telemetry.flush());

/** Läuft gerade ein Match, dessen Ende noch nicht gemeldet wurde? */
let matchOpen = false;
/** Modus des aktuellen Matches: Kampagne (Levelauswahl) oder Run. */
let mode: 'campaign' | 'run' = 'campaign';

const progress = new ProgressStore();
const runMode = new RunMode(progress, bus);
const sfx = createSounds(progress.data.sound);
const pulse = new ScreenPulse();
const combo = new ComboCounter(2.5, 6);
const haptics = new Haptics(progress.data.haptics);
/** Vom Spieler übernommene Zellen im laufenden Match (für XP). */
let matchCaptures = 0;
/** Spieler-Aktionen im laufenden Match (für die Spielstärke-Schätzung). */
let matchActions = 0;
/** Schwierigkeits-Anpassung des laufenden Matches (null = keine). */
let matchDifficulty: DdaAdjustment | null = null;

/** Gewählte Farbe anwenden (nur wenn sie mit dem Konto-Level freigeschaltet ist). */
function currentSkin(): string {
  const level = accountInfo(progress.data.accountXp).level;
  return skinAvailable(progress.data.skin, level, progress.data.wallet) ? progress.data.skin : DEFAULT_SKIN;
}

/** Farbe und Verbindungs-Muster anwenden (nur, was freigeschaltet bzw. gekauft ist). */
function applySkin(): void {
  setPlayerColor(skinColor(currentSkin()));
  const trail = progress.data.trail as Trail;
  renderer.playerTrail = trail !== 'plain' && progress.data.wallet.owned.includes(trail) ? trail : 'plain';
}

// ---------------------------------------------------------------- Monetarisierung (simuliert)

const ads = new SimulatedAds();
const store = new SimulatedStore();
const monetization = (): boolean => feature('monetization');

function earnCurrency(amount: number, source: string): void {
  if (amount <= 0) return;
  progress.data.wallet.currency += amount;
  progress.commit();
  bus.emit('currency_earned', { amount, source });
}

/** VIP-Tagesbonus abholen (einmal pro Tag). */
function claimVipDaily(): void {
  const amount = claimDaily(progress.data.wallet, VIP_DAILY);
  if (amount > 0) {
    progress.commit();
    bus.emit('currency_earned', { amount, source: 'vip_daily' });
  }
}

/** Ein Belohnungs-Angebot: VIPs bekommen die Belohnung sofort, alle anderen nach der Werbung. */
function rewardOffer(placement: Placement, label: string, reward: () => string | null): BonusOffer {
  const vip = progress.data.wallet.vip;
  bus.emit('ad_offered', { placement });
  return {
    label: vip ? `VIP: ${label}` : `📺 Werbung ansehen: ${label}`,
    claim: async () => {
      const completed = vip ? true : await ads.showRewarded(placement);
      bus.emit('ad_watched', { placement, completed, vip });
      return completed ? reward() : null;
    },
  };
}

/** Kurze Erklärung, wenn eine Verbindung an einem Spielelement scheitert. */
const REJECT_TEXT: Partial<Record<ConnectError, string>> = {
  blocked: 'Eine Zellwand ist im Weg – geh außen herum.',
  membrane: 'Die Membran lässt nur in Pfeilrichtung durch.',
  'supply-only': 'Mitochondrien versorgen nur eigene Zellen.',
};

const renderer = new Renderer();
applySkin();
claimVipDaily();
const background = new Background();
const input = new InputController(() => state, 'player', {
  onConnect: () => {
    bus.emit('player_action', { kind: 'connect' });
    sfx.play('connect');
    haptics.pulse('tap');
  },
  onReject: (_from, reason) => {
    sfx.play('reject');
    const text = REJECT_TEXT[reason];
    if (text && !tutorial?.active) hintBar.show(text, { seconds: 2.5 });
  },
  onCut: () => {
    bus.emit('player_action', { kind: 'cut' });
    sfx.play('cut');
    haptics.pulse('cut');
  },
});

// Audio darf erst nach einer Nutzergeste starten.
window.addEventListener('pointerdown', () => sfx.unlock(), { capture: true });

/** Platz (CSS-Pixel) unter dem Spielfeld für die Hinweisleiste. */
const HINT_RESERVE = 64;

const surface = new CanvasSurface(
  canvas,
  () => ({
    top: hud.hidden ? 0 : hud.getBoundingClientRect().height,
    right: 0,
    // Fester Platz unten für Hinweise und Tipps: Das Spielfeld bleibt ruhig stehen, egal ob
    // gerade ein Hinweis eingeblendet ist (er nutzt den Platz plus den leeren Kartenrand).
    bottom: Math.max(
      measureSafeAreaBottom() + HINT_RESERVE,
      // Offenes Debug-Dashboard: Spielfeld rückt darüber, das Match bleibt sichtbar.
      dashboard?.height ?? 0,
    ),
    left: 0,
  }),
  (vp) => input.setScale(vp.scale),
);
input.setScale(surface.viewport.scale);
bindPointer(canvas, input, () => surface.viewport, realTime);

// ---------------------------------------------------------------- Ablauf

/** Regeln des Matches mit Evolution: deine verteilten Stufen, die Gegner gleichmäßig verteilt. */
function evolvedMods(base: Partial<Record<ActiveFaction, Modifiers>>, enemyPoints: number): Partial<Record<ActiveFaction, Modifiers>> {
  const out: Partial<Record<ActiveFaction, Modifiers>> = { ...base };
  out.player = applyEvolution(base.player ?? defaultModifiers(), progress.data.evolution);
  const enemy = evenRanks(enemyPoints);
  for (const f of ENEMY_FACTIONS) out[f] = applyEvolution(base[f] ?? defaultModifiers(), enemy);
  return out;
}

/** Startet ein Kampagnen-Level. */
function startLevel(def: LevelDef): void {
  startMatch(def, 'campaign', {}, `Level ${levelNumber(def.id)} · ${def.name}`);
}

/** Startet die aktuelle Stufe des laufenden Runs (oder zeigt das offene Angebot). */
function startRunStage(): void {
  const run = runMode.snapshot;
  if (!run) return showMenu();
  if (run.awaitingPick) return showDraft();
  const stage = runMode.currentStage();
  if (!stage) return showMenu();
  startMatch(stage.level, 'run', stage.mods, `${runMode.dailyDay ? 'Tages-Run' : 'Run'} · ${stage.level.name}`);
}

function startMatch(
  def: LevelDef,
  matchMode: 'campaign' | 'run',
  mods: Partial<Record<ActiveFaction, Modifiers>>,
  label: string,
): void {
  endMatch('aborted');
  armBack();
  level = def;
  mode = matchMode;
  // AutoBalancer-Stellschrauben: Gegner-Startenergie und KI-Tempo je Level.
  const key = balanceKey(def, matchMode);
  // Evolution: Kampagnen-Gegner tragen die Stufe des Levels, Run-Gegner wachsen mit dir mit.
  const enemyEvo = matchMode === 'campaign' ? levelEvolution(def.id) : progress.evoPoints().total;
  state = createGame(balancedLevel(def, key), evolvedMods(mods, enemyEvo));
  // Anpassende Schwierigkeit: Wellen nur in der Kampagne (Runs haben ihren eigenen Sägezahn).
  matchDifficulty = feature('dda') ? adjustmentFor(progress.data.dda, matchMode === 'campaign') : null;
  // Unter der empfohlenen Evolution gibt es keine Erleichterung: Dann hilft nur Weiterentwickeln.
  if (matchDifficulty && matchMode === 'campaign' && progress.evoPoints().total < enemyEvo) {
    matchDifficulty = { ...matchDifficulty, strength: Math.max(0, matchDifficulty.strength), slowdown: 0 };
  }
  const baseAi = balancedAi(AI_PRESETS[def.difficulty], key);
  const aiConfig = matchDifficulty ? tuneAi(baseAi, matchDifficulty) : baseAi;
  const seed = (Math.random() * 2 ** 31) | 0;
  const enemyFactions = ENEMY_FACTIONS.filter((f) => def.cells.some((c) => c.owner === f));
  ais = enemyFactions.map((f, i) => new AiController(f, withPersonality(aiConfig, def.ai?.[f]), seed + i * 104729));
  powerBar.setup(['player', ...enemyFactions]);
  gameOverAt = -1;
  renderer.reset();
  input.cancelAll();
  levelLabel.textContent = label;
  screens.hide();
  tutorial?.finish();
  tutorial = null;
  hintBar.hide();
  introCard.dismiss();
  introQueue = [];
  // Das Tutorial läuft bei jedem Start von Level 1 (nicht nur beim ersten Mal).
  if (mode === 'campaign' && def.id === LEVELS[0]!.id) {
    tutorial = new Tutorial(
      hintBar,
      () => progress.set('tutorialDone', true),
      (step, index, result) => bus.emit('tutorial_step', { step, index, total: TUTORIAL_STEPS.length, result }),
    );
  }
  pulse.reset();
  combo.reset();
  matchCaptures = 0;
  matchActions = 0;
  surface.resize();
  setPaused(false);
  matchOpen = true;
  // Neue Objekte erklären: im Einführungs-Level bei jedem Start, sonst beim ersten Kontakt.
  introQueue = tipsAtStart(state).filter(
    (id) => OBJECT_TIPS.includes(id) && (!progress.data.tipsSeen.includes(id) || (mode === 'campaign' && INTRO_TIP_LEVEL[id] === def.id)),
  );
  if (!tutorial) showNextIntro();
  bus.emit('match_started', { gameId: GAME_ID, levelId: matchLevelId(), mode });
  if (matchDifficulty) {
    bus.emit('difficulty_applied', {
      skill: Math.round(progress.data.dda.skill * 1000) / 1000,
      strength: Math.round(matchDifficulty.strength * 1000) / 1000,
      slowdown: matchDifficulty.slowdown,
      phase: matchDifficulty.phase,
    });
  }
}

/** Nächste Erklärkarte; danach die Ansage der Gegner-Persönlichkeit. */
function showNextIntro(): void {
  const id = introQueue.shift();
  if (!id) {
    // Gegner-Persönlichkeit kurz ansagen, wenn kein Tipp und kein Tutorial die Leiste belegt.
    const announcement = enemyAnnouncement(level);
    if (matchOpen && !tutorial && !hintBar.visible && announcement) hintBar.show(announcement, { seconds: 5 });
    return;
  }
  progress.markTip(id);
  bus.emit('tip_shown', { id });
  const { title, text } = tipParts(id);
  introTip = id;
  input.cancelAll();
  introCard.open(title, text, 'Neu', showNextIntro);
}

/**
 * Zeigt den ersten noch ungesehenen Tipp aus `ids` (einmal pro Spieler). Nicht während des
 * Tutorials und nicht, solange schon ein Hinweis steht – ein verpasster Tipp kommt beim
 * nächsten Anlass wieder.
 */
function offerTip(ids: readonly TipId[]): void {
  if (ids.length === 0 || tutorial?.active || hintBar.visible) return;
  const id = ids.find((x) => !progress.data.tipsSeen.includes(x));
  if (!id) return;
  progress.markTip(id);
  hintBar.show(TIPS[id], { seconds: 7 });
  bus.emit('tip_shown', { id });
}

/** Zielanzeige im HUD (Halten, Überleben); nur bei Änderung ins DOM schreiben. */
let goalShown = '';
function updateGoal(): void {
  const g = matchOpen ? goalStatus(state) : null;
  const key = g ? `${g.text}|${g.done}|${g.danger ?? false}` : '';
  if (key === goalShown) return;
  goalShown = key;
  hudGoal.hidden = !g;
  if (g) {
    richText(hudGoal, g.text);
    hudGoal.classList.toggle('is-done', g.done);
    hudGoal.classList.toggle('is-danger', g.danger ?? false);
  }
}

/** Level-ID für die Telemetrie: Kampagnen-Nummer bzw. Run-Stufe. */
function matchLevelId(): string {
  return balanceKey(level, mode);
}

/** Meldet das Ende des laufenden Matches genau einmal. */
function endMatch(result: 'won' | 'lost' | 'aborted'): void {
  if (!matchOpen) return;
  matchOpen = false;
  introCard.dismiss();
  introQueue = [];
  // Spielstärke-Schätzung lernt aus jedem entschiedenen Match (auch wenn DDA gerade aus ist).
  if (result !== 'aborted') {
    progress.set(
      'dda',
      recordMatch(
        progress.data.dda,
        {
          won: result === 'won',
          durationSec: state.time,
          expectedSec: EXPECTED_SECONDS[level.difficulty],
          apm: matchActions / Math.max(state.time / 60, 0.25),
        },
        mode === 'campaign',
      ),
    );
  }
  bus.emit('match_ended', {
    gameId: GAME_ID,
    levelId: matchLevelId(),
    mode,
    result,
    durationMs: Math.round(state.time * 1000),
  });
}

function setPaused(paused: boolean): void {
  loop.setPaused(paused);
  input.enabled = !paused;
  if (paused) input.cancelAll();
  pauseBtn.setAttribute('aria-label', paused ? 'Fortsetzen' : 'Pause');
  pauseBtn.classList.toggle('is-active', paused);
}

/** Aktiver Tab der Startseite und Bereich im Shop. */
let homeTab: HomeTab = 'campaign';
let shopSection: ShopSection = 'cosmetics';

/** Startseite öffnen (beendet ein laufendes Match). */
function showMenu(tab: HomeTab = 'campaign'): void {
  endMatch('aborted');
  setPaused(true);
  // Hintergrund: das zuletzt gewählte Level als ruhende Vorschau ohne KI.
  if (state.status !== 'playing' || state.time > 0 || mode === 'run') {
    if (mode === 'run') level = LEVELS[0]!;
    mode = 'campaign';
    state = createGame(level);
    renderer.reset();
  }
  ais = [];
  hintBar.hide();
  homeTab = tab;
  renderHomeTab(false);
  surface.resize();
  if (tab !== 'campaign') armBack();
}

/** Tab wechseln bzw. neu zeichnen (z. B. nach einem Kauf), ohne den Hintergrund anzufassen. */
function switchTab(tab: HomeTab): void {
  const same = tab === homeTab;
  homeTab = tab;
  if (tab !== 'campaign') armBack();
  sfx.play('click');
  renderHomeTab(same);
}

function settingsInfo(): SettingsInfo {
  return {
    sound: progress.data.sound,
    haptics: progress.data.haptics,
    hapticsSupported: haptics.supported,
    onToggle: (key) => {
      const value = !progress.data[key];
      progress.set(key, value);
      if (key === 'sound') sfx.enabled = value;
      else haptics.enabled = value;
      sfx.play('click');
    },
  };
}

function renderHomeTab(keepScroll: boolean): void {
  const chapters = chapterEntries(progress);
  const account = accountMenu();
  screens.showPanel(
    renderHome({
      tab: homeTab,
      onTab: switchTab,
      keepScroll,
      account,
      next: nextLevel(chapters),
      chapters,
      onSelect: startLevel,
      run: {
        // Runs sind nach dem ersten Level freigeschaltet.
        unlocked: progress.isCompleted(LEVELS[0]!.id),
        active: runMode.snapshot ? { stage: runMode.snapshot.stage + 1, total: runMode.snapshot.totalStages } : null,
        bestStage: progress.data.runStats.bestStage,
        won: progress.data.runStats.won,
        onStart: () => {
          runMode.start();
          startRunStage();
        },
        onResume: () => {
          runMode.resume();
          startRunStage();
        },
      },
      showRunTab: showRunTab(),
      today: todayInfo(),
      dailyRun: dailyRunInfo(),
      atlas: atlasInfo(),
      section: shopSection,
      onSection: (section) => {
        shopSection = section;
        sfx.play('click');
        renderHomeTab(true);
      },
      settings: settingsInfo(),
      shop: monetization() ? shopTabInfo() : undefined,
      evolution: evolutionInfo(),
      stats: {
        completed: LEVELS.filter((l) => progress.isCompleted(l.id)).length,
        total: LEVELS.length,
        bestStage: progress.data.runStats.bestStage,
      },
    }),
    { home: true, keepScroll },
  );
}

/** Tab Evolution: Punkte verteilen, per Werbung neu verteilen, XP gegen Sporen. */
function evolutionInfo(): EvolutionInfo {
  const points = progress.evoPoints();
  const ranks = progress.data.evolution;
  const wallet = progress.data.wallet;
  const redraw = (): void => {
    homeTab = 'evolution';
    renderHomeTab(true);
  };
  const doReset = (): string => {
    progress.resetEvolution();
    bus.emit('evolution_reset', { points: points.total });
    return 'Alle Punkte sind wieder frei.';
  };
  return {
    total: points.total,
    free: points.free,
    stats: EVO_STATS.map((id) => ({
      id,
      label: EVO_INFO[id].label,
      text: EVO_INFO[id].text,
      rank: ranks[id],
      max: EVOLUTION.maxRank,
      effect: effectText(id, ranks[id]),
      next: effectText(id, Math.min(EVOLUTION.maxRank, ranks[id] + 1)),
    })),
    onRaise: (id) => {
      const stat = EVO_STATS.find((s) => s === id);
      if (!stat || !progress.raiseStat(stat)) return;
      bus.emit('evolution_raised', { stat, rank: progress.data.evolution[stat] });
      sfx.play('capture-good');
      haptics.pulse('capture');
      redraw();
    },
    reset:
      spentPoints(ranks) <= 0
        ? undefined
        : monetization()
          ? (() => {
              const offer = rewardOffer('evo_reset', 'Neu verteilen', doReset);
              return {
                label: offer.label,
                onClick: () => {
                  void offer.claim().then((done) => {
                    if (done) redraw();
                  });
                },
              };
            })()
          : {
              label: 'Neu verteilen',
              onClick: () => {
                doReset();
                redraw();
              },
            },
    boost: progress.data.xpBoost,
    offers: monetization()
      ? XP_OFFERS.map((o) => ({
          id: o.id,
          label: o.label,
          text: o.text,
          price: `${o.price} ${CURRENCY_ICON}`,
          affordable: wallet.currency >= o.price,
          onBuy: () => {
            if (!spend(wallet, o.price, o.id)) return;
            progress.commit();
            bus.emit('currency_spent', { amount: o.price, itemId: o.id });
            if (o.xp) creditAccount(o.xp, 'shop');
            if (o.matches) progress.addXpBoost(o.matches);
            sfx.play('capture-good');
            haptics.pulse('capture');
            redraw();
          },
        }))
      : undefined,
  };
}

/** Run-Tab ab Konto-Level 3 bzw. sobald schon ein Run gespielt wurde. */
function showRunTab(): boolean {
  return accountInfo(progress.data.accountXp).level >= RUN_TAB_LEVEL || progress.data.runStats.started > 0 || runMode.active;
}

/** Neuer Tag → neue Tagesziele (speichert, wenn sich etwas geändert hat). */
function dailyState(): DailyState {
  const daily = progress.data.daily;
  if (rollOver(daily, dayKey(), showRunTab())) progress.commit();
  return daily;
}

function todayInfo(): TodayInfo {
  const daily = dailyState();
  return {
    streak: streakInfo(daily, dayKey()),
    goals: daily.goals.map((g) => ({ text: goalText(g), progress: g.progress, target: g.target, reward: g.reward })),
    bonus: { amount: DAILY_ALL_BONUS, paid: daily.bonusPaid },
    currencyIcon: CURRENCY_ICON,
  };
}

function dailyRunInfo(): DailyRunInfo {
  const today = dayKey();
  const daily = progress.data.daily;
  const modifier = dailyModifier(today);
  const run = runMode.snapshot;
  const isDaily = runMode.dailyDay === today;
  return {
    modifier: { label: modifier.label, text: modifier.text },
    reward: DAILY_RUN_REWARD,
    rewardOpen: daily.runRewardDay !== today,
    bestToday: daily.runBestDay === today ? daily.runBest : 0,
    total: run?.totalStages ?? RUN_STAGES,
    active: isDaily && run ? { stage: run.stage + 1, total: run.totalStages } : null,
    otherRunActive: !!run && !isDaily,
    onStart: () => {
      runMode.startDaily(today);
      startRunStage();
    },
    onResume: () => {
      runMode.resume();
      startRunStage();
    },
  };
}

/** Zellatlas: Zelltypen und Gegner, die man in freigeschalteten Leveln bzw. Runs schon trifft. */
function atlasInfo(): AtlasInfo {
  const level = accountInfo(progress.data.accountXp).level;
  const reached = LEVELS.filter((l) => isLevelUnlocked(progress, l));
  const kinds = new Set<string>(cellKinds(level));
  const enemies = new Set<string>();
  for (const l of reached) {
    for (const c of l.cells) if (c.kind) kinds.add(c.kind);
    for (const id of levelPersonalities(l)) enemies.add(id);
  }
  const KIND_NAME: Record<keyof typeof CELL_KIND_TEXT, string> = {
    nursery: 'Brutzelle',
    bulwark: 'Bollwerk',
    mito: 'Mitochondrium',
    synapse: 'Synapse',
    lysosome: 'Lysosom',
    nucleus: 'Zellkern',
  };
  return {
    kinds: (Object.keys(KIND_NAME) as (keyof typeof KIND_NAME)[]).map((k) => ({
      name: KIND_NAME[k],
      text: CELL_KIND_TEXT[k].replace(/ Erscheint ab jetzt.*$/, ''),
      seen: kinds.has(k),
    })),
    enemies: PERSONALITY_IDS.map((id) => ({
      icon: PERSONALITIES[id].icon,
      name: PERSONALITIES[id].name,
      text: PERSONALITIES[id].text,
      seen: enemies.has(id),
    })),
  };
}

/** Geschaffter Tages-Run: Belohnung einmal pro Tag. */
function payDailyRun(xp: XpSummaryInfo): void {
  const end = runMode.lastEnd;
  const daily = progress.data.daily;
  if (!end?.dailyDay || end.result !== 'won' || daily.runRewardDay === end.dailyDay) return;
  daily.runRewardDay = end.dailyDay;
  progress.commit();
  earnCurrency(DAILY_RUN_REWARD, 'daily_run');
  xp.news.push(`Tages-Run geschafft! +${DAILY_RUN_REWARD} ${CURRENCY_ICON}`);
}

/** Meldungen der Tagesziele für den nächsten Ergebnis-Bildschirm. */
let dailyNews: string[] = [];

/** Ereignis für die Tagesziele werten und Belohnungen auszahlen. */
function recordDaily(e: DailyEvent): void {
  const daily = dailyState();
  const res = recordGoal(daily, dayKey(), e, showRunTab());
  if (res.completed.length === 0 && !res.bonus) {
    progress.commit();
    return;
  }
  for (const g of res.completed) {
    const line = `Tagesziel geschafft: ${goalText(g)} · +${g.reward} ${CURRENCY_ICON}`;
    dailyNews.push(line);
    if (matchOpen) hintBar.show(`✔ ${goalText(g)}`);
  }
  if (res.bonus) dailyNews.push(`Alle Tagesziele geschafft! +${DAILY_ALL_BONUS} ${CURRENCY_ICON}`);
  if (res.streakUp) dailyNews.push(`🔥 Serie: ${daily.streak} ${daily.streak === 1 ? 'Tag' : 'Tage'}`);
  progress.commit();
  earnCurrency(res.reward, 'daily_goal');
}

function accountMenu(): AccountMenuInfo {
  const info = accountInfo(progress.data.accountXp);
  const next = nextUnlock(UNLOCKS, info.level);
  const current = currentSkin();
  const wallet = progress.data.wallet;
  // Gekaufte bzw. VIP-Farben erscheinen in der Auswahl, sobald man sie besitzt.
  const extra = COSMETICS.filter((c) => c.kind === 'skin' && skinAvailable(c.id, info.level, wallet)).map((c) => ({
    id: c.id,
    label: c.label,
    color: c.color!,
    unlocked: true,
    unlockLevel: 1,
    selected: c.id === current,
  }));
  return {
    level: info.level,
    into: info.into,
    needed: info.needed,
    maxed: info.maxed,
    next: next ? { level: next.level, label: next.label } : undefined,
    skins: SKINS.map((skin) => {
      const unlockLevel = UNLOCKS.find((u) => u.kind === 'skin' && u.id === skin.id)?.level ?? 1;
      return { ...skin, unlocked: unlockLevel <= info.level, unlockLevel, selected: skin.id === current };
    }).concat(extra),
    onSkin: (id) => {
      progress.set('skin', id);
      applySkin();
      sfx.play('click');
    },
    shop: monetization() ? { currency: wallet.currency, icon: CURRENCY_ICON, vip: wallet.vip, onOpen: () => {
          shopSection = 'shop';
          switchTab('collection');
        } } : undefined,
  };
}

/** Shop (simuliert): VIP-Pass, Kosmetik gegen Sporen, Sporen-Pakete. */
function shopTabInfo(): ShopTabInfo {
  const wallet = progress.data.wallet;
  const skin = currentSkin();
  const values = packValues(SPORE_PACKS);
  return {
    section: shopSection,
    onSection: (section) => {
      shopSection = section;
      if (homeTab === 'collection') renderHomeTab(true);
    },
    packBonus: values.bonus,
    bestPack: values.best,
    info: {
      currency: wallet.currency,
      currencyLabel: CURRENCY,
      currencyIcon: CURRENCY_ICON,
      vip: wallet.vip,
      vipPrice: VIP_PRODUCT.price,
      vipBenefits: VIP_BENEFITS,
      items: COSMETICS.map((c) => {
        const owned = c.price === 'vip' ? wallet.vip : wallet.owned.includes(c.id);
        return {
          id: c.id,
          kind: c.kind,
          label: c.label,
          color: c.color,
          description: c.description,
          price: c.price,
          owned,
          selected: c.kind === 'skin' ? skin === c.id : renderer.playerTrail === c.id,
          affordable: typeof c.price === 'number' && wallet.currency >= c.price,
        };
      }),
      packs: SPORE_PACKS.map((p) => ({ id: p.id, title: p.title, price: p.price })),
    },
    handlers: {
      buyItem: (id) => {
        const item = COSMETICS.find((c) => c.id === id);
        if (!item || typeof item.price !== 'number' || !spend(wallet, item.price, id)) return;
        progress.commit();
        bus.emit('currency_spent', { amount: item.price, itemId: id });
        sfx.play('capture-good');
        haptics.pulse('capture');
        useCosmetic(id);
      },
      useItem: useCosmetic,
      buyPack: (id) => {
        const pack = SPORE_PACKS.find((p) => p.id === id);
        if (!pack) return;
        void store.purchase(pack).then((ok) => {
          bus.emit('purchase', { productId: pack.id, price: pack.price, completed: ok });
          if (ok) earnCurrency(pack.amount, 'purchase');
          showShop();
        });
      },
      buyVip: () => {
        void store.purchase(VIP_PRODUCT).then((ok) => {
          bus.emit('purchase', { productId: VIP_PRODUCT.id, price: VIP_PRODUCT.price, completed: ok });
          if (ok) {
            wallet.vip = true;
            progress.commit();
            claimVipDaily();
          }
          showShop();
        });
      },
    },
  };
}

/** Shop-Tab neu zeichnen (nach Kauf/Auswahl), Scrollposition bleibt. */
function showShop(): void {
  homeTab = 'collection';
  renderHomeTab(true);
}

/** Gekaufte Kosmetik anlegen und den Shop neu zeichnen. */
function useCosmetic(id: string): void {
  const item = COSMETICS.find((c) => c.id === id);
  if (!item) return;
  if (item.kind === 'skin') progress.set('skin', id);
  else progress.set('trail', id);
  applySkin();
  sfx.play('click');
  showShop();
}

/** Bonus-XP (z. B. +50 % per Werbung): Konto und laufender Run. Gibt den Ergebnistext zurück. */
function grantBonusXp(amount: number): string {
  const { news } = creditAccount(amount, 'ad');
  if (runMode.active) runMode.addXp(amount);
  return [`+${amount} XP Bonus erhalten!`, ...news].join(' · ');
}

/** Konto-XP gutschreiben, Aufstiege und Freischaltungen melden. */
function creditAccount(amount: number, source: string): { gain: XpGain; news: string[] } {
  const news: string[] = [];
  const account = progress.addAccountXp(amount);
  bus.emit('xp_gained', { track: 'account', amount: account.amount, level: account.after.level, source });
  for (const level of account.levelsGained) {
    bus.emit('level_up', { track: 'account', level });
    news.push(`Konto-Level ${level} erreicht! +1 Evolutionspunkt`);
  }
  for (const u of unlocksBetween(UNLOCKS, account.before.level, account.after.level)) {
    bus.emit('unlock_granted', { kind: u.kind, id: u.id, level: u.level });
    news.push(`Neu: ${u.label} – ${unlockText(u)}`);
  }
  return { gain: account, news };
}

/**
 * Schreibt die XP des gerade beendeten Matches gut (Konto und ggf. Run) und meldet
 * Aufstiege und Freischaltungen. `showRunBar`: Run-Balken anzeigen (nur solange der Run weitergeht).
 */
function awardXp(won: boolean, firstClear: boolean, showRunBar: boolean, newStars = 0): XpSummaryInfo {
  const lines = matchXp({ won, captures: matchCaptures, seconds: state.time, firstClear, newStars });
  // Doppelte XP (Shop): zählt je beendetem Match, auch bei einer Niederlage.
  if (progress.useXpBoost()) lines.push({ label: 'Doppelte XP', amount: total(lines) });
  const amount = total(lines);
  const news: string[] = [];
  const bars: (XpBarInfo & { after: LevelInfo })[] = [];

  if (mode === 'run') {
    const run = runMode.addXp(amount);
    if (run) {
      if (run.tokens > 0) news.push(`🎲 +${run.tokens} Reroll-${run.tokens === 1 ? 'Marke' : 'Marken'} (Run-Level ${run.gain.after.level})`);
      if (showRunBar) bars.push(barOf('run', 'Run-Level', run.gain));
    }
  }

  const account = creditAccount(amount, mode);
  news.push(...account.news, ...dailyNews);
  dailyNews = [];
  bars.push(barOf('account', 'Konto-Level', account.gain));
  const focus = closestToNext(bars.map((b) => ({ id: b.id, info: b.after })));

  // Sporen fürs Spielen; freiwillig +50 % XP per Werbung (VIP: ohne Werbung).
  const spores = sporesForXp(amount);
  earnCurrency(spores, 'match');
  const extra = Math.round(amount * AD_XP_BONUS);
  return {
    lines,
    bars,
    focus,
    news,
    currency: monetization() ? { amount: spores, label: `${CURRENCY_ICON} ${CURRENCY}` } : undefined,
    bonus: monetization() ? rewardOffer('xp_bonus', `+${extra} XP`, () => grantBonusXp(extra)) : undefined,
  };
}

function barOf(id: 'run' | 'account', label: string, gain: XpGain): XpBarInfo & { after: LevelInfo } {
  const levelUp = gain.levelsGained.length > 0;
  return {
    after: gain.after,
    id,
    label,
    level: gain.after.level,
    into: gain.after.into,
    needed: gain.after.needed,
    maxed: gain.after.maxed,
    fromFraction: levelUp ? 0 : gain.before.fraction,
    levelUp,
  };
}

/** Fähigkeiten-Auswahl nach einem Stufen-Sieg. */
function showDraft(xp?: XpSummaryInfo): void {
  const run = runMode.snapshot;
  if (!run) return showMenu();
  setPaused(true);
  const inv = runMode.inventory();
  screens.showDraft(
    {
      cleared: run.stage,
      total: run.totalStages,
      options: runMode.offer(),
      owned: inv.list,
      tagCounts: { speed: inv.tagCount('speed'), cut: inv.tagCount('cut'), defense: inv.tagCount('defense'), energy: inv.tagCount('energy') },
      rerolls: run.rerolls,
    },
    (id) => {
      if (!runMode.pick(id)) return;
      sfx.play('click');
      haptics.pulse('tap');
      startRunStage();
    },
    () => {
      if (!runMode.reroll()) return;
      sfx.play('click');
      haptics.pulse('tap');
      showDraft();
    },
    xp,
    monetization() && runMode.bonusRerollAvailable
      ? rewardOffer('free_reroll', 'Gratis neu würfeln', () => {
          if (!runMode.reroll(true)) return null;
          showDraft();
          return 'Neu gewürfelt!';
        })
      : undefined,
  );
}

function showRunEnd(
  won: boolean,
  cleared: number,
  stages: number,
  owned: ReturnType<RunMode['inventory']>['list'],
  xp: XpSummaryInfo,
): void {
  screens.showRunEnd(
    {
      won,
      cleared,
      total: stages,
      owned,
      newRecord: runMode.lastEnd?.newRecord ?? false,
      runLevel: runMode.lastEnd?.runLevel ?? 1,
      tip: won ? null : lostByHold(state) ? HOLD_LOSS_TIP : lossTip(progress.data.dda.lossStreak),
    },
    {
      again: () => {
        runMode.start();
        startRunStage();
      },
      menu: () => showMenu('campaign'),
    },
    xp,
  );
}

function showPause(): void {
  if (state.status !== 'playing' || screens.isOpen) return;
  setPaused(true);
  hintBar.hide();
  screens.showPause({
    resume: resumeMatch,
    restart: restartMatch,
    menu: () => showMenu(mode === 'run' ? 'run' : 'campaign'),
    leaveLabel: mode === 'run' ? 'Zum Menü' : 'Zur Levelauswahl',
    leaveDetail: mode === 'run'
      ? 'Die laufende Stufe endet. Dein Run bleibt gespeichert und kann fortgesetzt werden.'
      : 'Das Match wird abgebrochen und zählt nicht.',
    settings: settingsInfo(),
  });
}

function resumeMatch(): void {
  screens.hide();
  setPaused(false);
  tutorial?.showHint();
}

/** Startet das aktuelle Level bzw. die aktuelle Run-Stufe neu. */
function restartMatch(): void {
  if (mode === 'run') startRunStage();
  else startLevel(level);
}

function showResult(): void {
  if (mode === 'run') return showRunResult();
  const won = state.status === 'won';
  const firstClear = won && !progress.isCompleted(level.id);
  const newBest = won ? progress.recordWin(level.id, state.time) : false;
  const stars = starsFor(level, state);
  const newStars = won ? progress.recordStars(level.id, stars.count) : 0;
  if (won) bus.emit('stars_earned', { levelId: String(level.id), stars: stars.count, newStars });
  if (won) recordDaily({ kind: 'win', stars: stars.count, seconds: state.time });
  const xp = awardXp(won, firstClear, false, newStars);
  hintBar.hide();
  const index = LEVELS.indexOf(level);
  const next = LEVELS[index + 1];
  input.enabled = false;
  input.cancelAll();
  screens.showResult(
    {
      won,
      seconds: state.time,
      cellsOwned: state.cells.filter((c) => c.owner === 'player').length,
      cellsTotal: state.cells.length,
      hasNext: !!next && isLevelUnlocked(progress, next),
      newBest,
      stars: { ...stars, newStars },
      tip: won
        ? null
        : lostByHold(state)
          ? HOLD_LOSS_TIP
          : (evolutionTip(levelEvolution(level.id) - progress.evoPoints().total) ?? lossTip(progress.data.dda.lossStreak)),
      wallet: monetization() ? { icon: CURRENCY_ICON, amount: progress.data.wallet.currency } : undefined,
    },
    {
      next: () => next && startLevel(next),
      retry: () => startLevel(level),
      menu: () => showMenu('campaign'),
    },
    xp,
  );
}

/** Ergebnis einer Run-Stufe: weiter zur Auswahl oder Run-Ende. */
function showRunResult(): void {
  hintBar.hide();
  const run = runMode.snapshot;
  input.enabled = false;
  input.cancelAll();
  if (!run) return showMenu();
  const owned = runMode.inventory().list;
  const stages = run.totalStages;
  const won = state.status === 'won';
  // Run-Balken nur zeigen, wenn es danach weitergeht (Sieg, nicht letzte Stufe).
  const continues = won && run.stage < stages - 1;
  const daily = runMode.dailyDay;
  if (won) {
    recordDaily({ kind: 'win', stars: 0, seconds: state.time });
    if (daily) recordDaily({ kind: 'dailyStage' });
  }
  const xp = awardXp(won, false, continues);
  if (won) {
    const cleared = run.stage + 1;
    const next = runMode.stageWon();
    if (next === 'finished') payDailyRun(xp);
    if (next === 'finished') showRunEnd(true, cleared, stages, owned, xp);
    else showDraft(xp);
  } else {
    const cleared = run.stage;
    const giveUp = (): void => {
      runMode.stageLost();
      showRunEnd(false, cleared, stages, owned, xp);
    };
    // Zweite Chance: einmal pro Run die verlorene Stufe wiederholen (Werbung bzw. VIP).
    if (monetization() && runMode.secondChanceAvailable) {
      screens.showSecondChance(
        {
          stage: run.stage + 1,
          total: stages,
          offer: rewardOffer('second_chance', 'Zweite Chance: Stufe wiederholen', () => {
            if (!runMode.useSecondChance()) return null;
            startRunStage();
            return 'Weiter geht’s!';
          }),
        },
        { giveUp },
      );
    } else {
      giveUp();
    }
  }
}

/** Hebt die Objekte der offenen Erklärkarte mit einem pulsierenden, gestrichelten Ring hervor. */
let introTip: TipId | null = null;
function drawIntroTargets(ctx: CanvasRenderingContext2D, now: number): void {
  if (!introTip) return;
  const pulse = (Math.sin(now * 4) + 1) / 2;
  ctx.save();
  ctx.strokeStyle = COLORS.player;
  ctx.lineWidth = 6;
  ctx.setLineDash([16, 12]);
  ctx.lineDashOffset = -now * 30;
  ctx.globalAlpha = 0.55 + pulse * 0.35;
  for (const t of tipTargets(state, introTip)) {
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r + pulse * 10, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- Loop

let fps = 60;

const loop = new GameLoop({
  update(dt) {
    // Erklärkarte offen oder Tutorial wartet auf eine Handlung: Die Zeit steht still,
    // Eingaben des Tutorials werden trotzdem verarbeitet (Schritt mit dt = 0).
    const frozen = introCard.isOpen || (tutorial?.frozen(state) ?? false);
    if (!frozen && !tutorial?.holdEnemy) for (const a of ais) a.update(state, dt);
    step(state, frozen ? 0 : dt);
    renderer.update(state, frozen ? 0 : dt);
    pulse.update(dt);
    tutorial?.update(state);
    if (matchOpen && !tutorial?.active) offerTip(tipsFor(state, state.events));
    if (state.events.length > 0) {
      renderer.consumeEvents(state, state.events);
      tutorial?.handleEvents(state, state.events);
      publishEngineEvents(bus, state, state.events);
      for (const e of state.events) if (e.type === 'game-over') endMatch(e.status);
      clearEvents(state);
    }
  },
  render(_alpha, frameTime) {
    const { ctx } = surface;
    const now = realTime();
    input.prune(now);
    background.draw(ctx, surface.viewport);
    surface.applyWorldTransform();
    renderer.draw(ctx, state, input, state.time, now);
    if (tutorial?.active && !screens.isOpen) tutorial.draw(ctx, state, now);
    if (introCard.isOpen) drawIntroTargets(ctx, now);
    updateGoal();
    powerBar.update(factionPower(state));
    if (pulse.active) {
      const vp = surface.viewport;
      ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);
      pulse.draw(ctx, vp.cssWidth, vp.cssHeight);
    }

    // Ergebnis kurz verzögert zeigen, damit die letzte Übernahme sichtbar bleibt.
    if (state.status !== 'playing' && !screens.isOpen) {
      if (gameOverAt < 0) gameOverAt = now;
      else if (now - gameOverAt > 1.1) showResult();
    }

    if (debug && frameTime > 0) {
      fps = fps * 0.95 + (1 / frameTime) * 0.05;
      ctx.setTransform(surface.viewport.dpr, 0, 0, surface.viewport.dpr, 0, 0);
      ctx.fillStyle = COLORS.ink;
      ctx.font = '12px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(
        `${fps.toFixed(0)} fps · dpr ${surface.viewport.dpr} · ${state.tentacles.length} tentakel`,
        8,
        surface.viewport.cssHeight - 10,
      );
    }
  },
});

// ---------------------------------------------------------------- Feedback (hört auf den Bus)

bus.on('player_action', () => matchActions++);
bus.on('node_captured', (e) => {
  if (e.to === 'player') {
    matchCaptures++;
    // Schnell aufeinanderfolgende Übernahmen klingen jeweils zwei Halbtöne höher.
    const step = combo.hit(state.time);
    sfx.play('capture-good', feature('comboPitch') ? semitones(step * 2) : 1);
    haptics.pulse('capture');
    if (feature('screenPulse')) pulse.trigger(COLORS.player, 0.55 + step * 0.08);
  } else if (e.from === 'player') {
    sfx.play('capture-bad');
    haptics.pulse('loss');
    if (feature('screenPulse')) pulse.trigger(COLORS.enemy, 0.6);
  }
});
bus.on('node_captured', (e) => {
  if (e.to === 'player' && matchOpen) recordDaily({ kind: 'capture' });
});
bus.on('tentacle_cut', (e) => {
  if (e.owner === 'player' && matchOpen) recordDaily({ kind: 'cut' });
});
bus.on('tentacle_attached', (e) => {
  if (e.owner === 'player') sfx.play('attach');
});
bus.on('burst_hit', () => sfx.play('burst'));
bus.on('match_ended', (e) => {
  if (e.result === 'aborted') return;
  sfx.play(e.result === 'won' ? 'win' : 'lose');
  haptics.pulse(e.result === 'won' ? 'win' : 'loss');
});

// ---------------------------------------------------------------- Bedienelemente

pauseBtn.addEventListener('click', () => {
  if (screens.isOpen) return;
  showPause();
});

// Zurück-Taste/-Geste (Android, Browser): Ein eigener Verlaufseintrag fängt sie ab, damit sie
// nicht die ganze App verlässt. Reihenfolge: Rückfrage schließen → Pause → Startseite.
function armBack(): void {
  if ((history.state as { tendril?: string } | null)?.tendril !== 'back') history.pushState({ tendril: 'back' }, '');
}

window.addEventListener('popstate', () => {
  const screen = screens.isOpen ? screens.screen : undefined;
  if (screen === 'home') {
    // Auf dem Start-Tab darf die nächste Zurück-Geste die App verlassen.
    if (homeTab !== 'campaign') {
      switchTab('campaign');
      armBack();
    }
  } else if (screen === 'pause' || screen === 'confirm') {
    screens.backInPause(resumeMatch);
    armBack();
  } else if (!screens.isOpen && state.status === 'playing') {
    showPause();
    armBack();
  } else if (screen === 'result') {
    showMenu('campaign');
  } else {
    // Fähigkeiten-Wahl, Run-Ende usw.: dort entscheidet ein Knopf, Zurück tut nichts.
    armBack();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || e.key === 'p') {
    if (!screens.isOpen) showPause();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    telemetry.flush();
    loop.stop();
    input.cancelAll();
    // Beim Verlassen der App automatisch pausieren.
    if (state.status === 'playing' && !screens.isOpen) showPause();
  } else {
    loop.start();
    loop.resetClock();
  }
});

void loadFonts();
loop.start();
// Erststart: direkt ins erste Level (mit Tutorial) statt auf die Startseite.
if (progress.data.completed.length === 0 && !progress.data.tutorialDone && !runMode.active) startLevel(LEVELS[0]!);
else showMenu();

// ---------------------------------------------------------------- Debug-Dashboard (nur Testmodus)

if (testMode) {
  const dash = new DebugDashboard(
    createDebugTabs({
      inMatch: () => matchOpen && state.status === 'playing',
      forceResult: (won) => {
        if (!matchOpen || state.status !== 'playing') return;
        // Alle Zellen der unterlegenen Seite umfärben; die Engine erkennt das Spielende im nächsten Schritt.
        for (const c of state.cells) {
          if (won && isEnemy(c.owner)) c.owner = 'player';
          else if (!won && c.owner === 'player') c.owner = 'enemy';
        }
      },
      progress,
      runMode,
      config,
      telemetry,
      matchDifficulty: () => (matchOpen ? matchDifficulty : null),
      ads,
      balancer: new BalancerLog(config),
      onProgressChanged: () => {
        applySkin();
        // Menü offen (dort läuft keine KI)? Dann mit neuem Stand neu zeichnen.
        if (ais.length === 0 && screens.isOpen) showMenu(homeTab);
      },
      restartRunStage: () => {
        if (mode === 'run' && matchOpen) startRunStage();
        else if (ais.length === 0 && screens.isOpen) showMenu(homeTab);
      },
    }),
    {
      heightFraction: 0.5,
      onToggle: () => {
        input.cancelAll();
        surface.resize();
      },
    },
  );
  dashboard = dash;
  onThreeFingerTap(window, () => dash.toggle());
  // Am Desktop: Taste ^ bzw. ` öffnet und schließt das Dashboard.
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Backquote' || e.key === '^' || e.key === '`') dash.toggle();
  });
}

// Für Tests und Debugging im Browser (z. B. Playwright).
if (debug || import.meta.env.DEV) {
  (window as unknown as { tendril: unknown }).tendril = {
    get state() {
      return state;
    },
    surface,
    input,
    bus,
    config,
    telemetry,
    metrics: () => computeMetrics(telemetry.all),
    /** Startet das Kampagnen-Level mit dieser (stabilen) ID. */
    startLevel: (id: number) => startLevel(LEVELS.find((l) => l.id === id)!),
    runMode,
    get dashboard() {
      return dashboard;
    },
    ads,
    startRun: (seed?: number) => {
      runMode.start(seed);
      startRunStage();
    },
    connect: (from: number, to: number) => connect(state, from, to),
  };
}
