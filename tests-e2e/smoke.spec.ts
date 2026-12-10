import { expect, test, type Page } from '@playwright/test';

/** Weltkoordinaten → Seitenkoordinaten (über den Debug-Zugang ?debug). */
async function toScreen(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([wx, wy]) => {
      const t = (window as unknown as { tendril: { surface: { viewport: { scale: number; offsetX: number; offsetY: number } } } }).tendril;
      const vp = t.surface.viewport;
      const r = document.getElementById('game')!.getBoundingClientRect();
      return { x: r.left + wx! * vp.scale + vp.offsetX, y: r.top + wy! * vp.scale + vp.offsetY };
    },
    [x, y],
  );
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}

/** Tab der Startseite öffnen (Kampagne, Run, Sammlung). */
async function openTab(page: Page, name: 'Kampagne' | 'Run' | 'Sammlung'): Promise<void> {
  await page.getByRole('navigation', { name: 'Hauptmenü' }).getByRole('button', { name, exact: true }).click();
}

/** Laufendes Level über die Pause verlassen (mit Rückfrage) → Kampagne. */
async function leaveMatch(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Zur Levelauswahl' }).click();
  await page.getByRole('button', { name: 'Zur Levelauswahl' }).click();
  await expect(page.getByRole('heading', { name: 'Kampagne' })).toBeVisible();
}

/** Speicherstand anlegen und neu laden (Konto-Level 3 = 230 XP: Run-Tab und Sporen-Knopf sichtbar). */
async function seed(page: Page, data: Record<string, unknown>): Promise<void> {
  await page.evaluate((d) => localStorage.setItem('tendril:save', JSON.stringify({ schemaVersion: 8, savedAt: 1, data: d })), data);
  await page.reload();
}

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/?debug');
});

test.afterEach(() => {
  expect(errors, 'Konsolenfehler').toEqual([]);
});

test('Erststart: direkt Level 1 mit Tutorial; Kampagne zeigt 5 Kapitel mit 56 Leveln', async ({ page }) => {
  await expect(page.locator('#tutorial')).toBeVisible();
  await expect(page.locator('#hud-level')).toContainText('Erster Kontakt');
  await leaveMatch(page);
  // Run-Tab erst ab Konto-Level 3.
  const nav = page.getByRole('navigation', { name: 'Hauptmenü' });
  await expect(nav.getByRole('button')).toHaveText(['Kampagne', 'Evolution', 'Sammlung']);
  await expect(page.locator('.today')).toBeVisible();
  await expect(page.locator('.today-goals li')).toHaveCount(3);
  // Eigene Symbole statt Emoji (das Zeichen bleibt unsichtbar im Text) und die gebündelte Schrift.
  await expect(page.locator('.today-streak .ico-flame svg')).toBeVisible();
  await expect(page.locator('.today-streak')).toHaveText('🔥 0');
  await expect.poll(() => page.evaluate(() => [...document.fonts].some((f) => f.family.includes('Tendril Display') && f.status === 'loaded'))).toBe(true);
  await expect(page.getByRole('heading', { name: 'Kapitel 1: Grundlagen, 0 von 72 Sternen' })).toBeVisible();
  await expect(page.locator('.path-node')).toHaveCount(56);
  await expect(page.getByRole('button', { name: /Level 1: Erster Kontakt/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: /Level 2: Kurze Wege/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Level 24: Mutterzelle, Boss/ })).toBeDisabled();
  // Der Boss nennt die nötigen Sterne des Kapitels.
  await expect(page.locator('.path-boss-need').first()).toHaveText(/ab ★ \d+/);
  // Aktuelles Level ist im Blatt unten gewählt; ein gesperrtes nennt seinen Grund.
  await expect(page.locator('.path-sheet')).toContainText('Erster Kontakt');
  // Gesperrte Knoten sind aria-disabled, aber antippbar (zeigen den Grund).
  await page.getByRole('button', { name: /Level 2: Kurze Wege/ }).click({ force: true });
  await expect(page.locator('.path-sheet')).toContainText('Schaffe zuerst das vorherige Level.');
  await expect(page.getByRole('button', { name: 'Level 2 gesperrt' })).toBeDisabled();
  await page.getByRole('button', { name: /Level 1: Erster Kontakt/ }).click();
  await page.getByRole('button', { name: 'Spielen: Level 1 Erster Kontakt' }).click();
  await expect(page.locator('#tutorial')).toBeVisible();
});

test('Zahnrad öffnet eigene Einstellungen, Sammlung zeigt keine', async ({ page }) => {
  await leaveMatch(page);
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  const sound = page.getByRole('button', { name: 'Sound' });
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await openTab(page, 'Sammlung');
  await expect(page.getByRole('heading', { name: 'Sammlung' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sound' })).toHaveCount(0);
  // Nach Neuladen (noch Erststart → Level 1) bleibt die Einstellung, auch in der Pause.
  await page.reload();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Sound' })).toHaveAttribute('aria-pressed', 'false');
});

test('Mobile-Schutz: kein Scrollen, Canvas ohne Browser-Gesten', async ({ page }) => {
  const touchAction = await page.locator('#game').evaluate((el) => getComputedStyle(el).touchAction);
  expect(touchAction).toBe('none');
  await page.mouse.wheel(0, 800);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('Level 1: Tutorial, Verbinden per Ziehen, Pause', async ({ page }) => {
  const hint = page.locator('#tutorial');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Ziehe');
  await expect(hint.getByRole('button', { name: 'Überspringen' })).toBeVisible();

  // Spielerzelle (500, 1330) → neutrale Zelle (250, 1000)
  await drag(page, await toScreen(page, 500, 1330), await toScreen(page, 250, 1000));
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { tendril: { state: { tentacles: unknown[] } } }).tendril.state.tentacles.length))
    .toBeGreaterThan(0);
  // Nächster Mini-Schritt: warten, bis die Zelle erobert ist.
  await expect(hint).toContainText('warte');

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('heading', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByRole('heading', { name: 'Pause' })).toBeHidden();
  // Nur noch ein Knopf im HUD; Verlassen geht über die Pause und fragt nach.
  await expect(page.locator('#hud button')).toHaveCount(1);
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Sound' })).toBeVisible();
  await page.getByRole('button', { name: 'Zur Levelauswahl' }).click();
  await expect(page.getByRole('heading', { name: 'Zur Levelauswahl?' })).toBeVisible();
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page.getByRole('heading', { name: 'Pause' })).toBeVisible();
  // Zurück-Taste: schließt die Pause, im Spiel öffnet sie sie wieder.
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Pause' })).toBeHidden();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: 'Weiter' }).click();
});

test('Sieg schaltet Level 2 frei und bleibt nach Neuladen gespeichert', async ({ page }) => {
  // Tutorial überspringen, damit die Spielzeit läuft (sonst steht sie bis zur ersten Verbindung).
  await page.locator('#tutorial').getByRole('button', { name: 'Überspringen' }).click();
  await page.waitForTimeout(400);
  // Sieg erzwingen: alle Gegnerzellen umfärben, die Engine erkennt das Spielende.
  await page.evaluate(() => {
    const s = (window as unknown as { tendril: { state: { cells: { owner: string }[] } } }).tendril.state;
    for (const c of s.cells) if (c.owner === 'enemy') c.owner = 'player';
  });
  await expect(page.getByRole('heading', { name: 'Gewonnen!' })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText('Neue Bestzeit!')).toBeVisible();
  // Schneller Sieg ohne Verluste: 3 Sterne, als neue Sterne mit XP.
  await expect(page.locator('.star-row')).toHaveAttribute('aria-label', '3 von 3 Sternen');
  await expect(page.locator('.xp-total')).toContainText('+110 XP');
  await page.locator('.xp-total').click();
  await expect(page.locator('.xp-line', { hasText: 'Neue Sterne ×3' })).toBeVisible();
  // XP-Auswertung: Sieg und Erstabschluss, Konto-Balken hervorgehoben.
  await expect(page.locator('.xp-line').first()).toHaveText(/^Sieg\s*\+40 XP$/);
  await expect(page.locator('.xp-line', { hasText: 'Erstes Mal geschafft' })).toBeVisible();
  await expect(page.locator('.xp-bar.focus[data-track="account"]')).toContainText(/Nur noch \d+ XP bis Level/);
  await page.getByRole('button', { name: 'Levelauswahl' }).last().click();
  await expect(page.getByRole('button', { name: /Level 2: Kurze Wege/ })).toBeEnabled();
  // 40 Sieg + 15 schnell + 25 Erstabschluss + 30 Sterne = 110 XP → Konto-Level 2
  await expect(page.locator('.home-account')).toContainText('Konto-Level 2');

  await page.reload();
  // Kein Erststart mehr: Kampagne, das Blatt schlägt Level 2 vor.
  await expect(page.getByRole('button', { name: 'Spielen: Level 2 Kurze Wege' })).toBeVisible();
  await openTab(page, 'Kampagne');
  await expect(page.getByRole('button', { name: /Level 1: Erster Kontakt.*geschafft, 3 von 3 Sternen/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Kapitel 1: Grundlagen, 3 von 72 Sternen' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Level 2: Kurze Wege/ })).toBeEnabled();
  await page.getByRole('button', { name: /Level 1: Erster Kontakt/ }).click();
  await expect(page.locator('.path-sheet')).toContainText(/Bestzeit/);

  // Telemetrie hat das Match lokal mit configVersion protokolliert und über den Neustart behalten.
  const ended = await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tendril:telemetry:events') ?? '[]') as {
      type: string;
      v: string;
      p: { result?: string };
    }[];
    return raw.filter((r) => r.type === 'match_ended').map((r) => [r.p.result, r.v.startsWith('tendril-')]);
  });
  expect(ended).toContainEqual(['won', true]);
});

test('Run-Tab ab Konto-Level 3: Sieg führt zur Fähigkeiten-Auswahl, Stand bleibt erhalten', async ({ page }) => {
  type Win = { tendril: { state: { cells: { owner: string }[] } } };
  const winNow = () =>
    page.evaluate(() => {
      for (const c of (window as unknown as Win).tendril.state.cells) if (c.owner === 'enemy') c.owner = 'player';
    });
  await seed(page, { completed: [1], tutorialDone: true, accountXp: 230 });
  await openTab(page, 'Run');
  await expect(page.locator('.daily-run')).toContainText('Tages-Run');
  await page.getByRole('button', { name: 'Run starten', exact: true }).click();
  await expect(page.locator('#hud-level')).toHaveText(/^Run · Stufe 1/);
  await winNow();
  await expect(page.getByRole('heading', { name: 'Wähle eine Fähigkeit' })).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.ability-card')).toHaveCount(3);
  await expect(page.locator('.xp-bar[data-track="run"]')).toContainText('Run-Level 1');
  await page.locator('.ability-card').first().click();
  await expect(page.locator('#hud-level')).toHaveText(/Run · Stufe 2/);

  await page.reload();
  await openTab(page, 'Run');
  await expect(page.getByRole('button', { name: /Run fortsetzen · Stufe 2\/4/ })).toBeVisible();
  // Tages-Run würde den freien Run beenden – darauf wird hingewiesen.
  await expect(page.locator('.daily-warn')).toBeVisible();
});

test('Tages-Run: gleicher Seed, zählt fürs Tagesziel, Serie startet', async ({ page }) => {
  type T = { tendril: { state: { cells: { owner: string }[] } } };
  const today = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await seed(page, {
    completed: [1],
    tutorialDone: true,
    accountXp: 230,
    daily: {
      day: today,
      goals: [
        { type: 'dailyStage', target: 1, reward: 30, progress: 0 },
        { type: 'win', target: 3, reward: 30, progress: 0 },
        { type: 'cut', target: 5, reward: 30, progress: 0 },
      ],
    },
  });
  await expect(page.locator('.today-count')).toHaveText('0/3 Ziele');
  await expect(page.locator('.today-streak')).toHaveText('🔥 0');
  await openTab(page, 'Run');
  await page.getByRole('button', { name: 'Tages-Run starten' }).click();
  await expect(page.locator('#hud-level')).toHaveText(/^Tages-Run · Stufe 1/);
  await page.evaluate(() => {
    for (const c of (window as unknown as T).tendril.state.cells) if (c.owner === 'enemy') c.owner = 'player';
  });
  await expect(page.getByRole('heading', { name: 'Wähle eine Fähigkeit' })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText('Tagesziel geschafft: Schaffe 1 Stufe im Tages-Run · +30 ✦')).toBeVisible();
  await expect(page.getByText('🔥 Serie: 1 Tag')).toBeVisible();
  const daily = await page.evaluate(() => JSON.parse(localStorage.getItem('tendril:save') ?? '{}').data.daily);
  expect(daily.runDay).toBe(today);
  expect(daily.streak).toBe(1);
  expect(daily.goals.map((g: { progress: number }) => g.progress)).toEqual([1, 1, 0]);
});

test('Konto-Level schaltet Farben frei; die Wahl bleibt gespeichert', async ({ page }) => {
  // Speicherstand mit Konto-Level 2 (100 XP) anlegen.
  await page.evaluate(() => {
    localStorage.setItem(
      'tendril:save',
      JSON.stringify({ schemaVersion: 4, savedAt: 1, data: { completed: [1], accountXp: 100 } }),
    );
  });
  await page.reload();
  await expect(page.locator('.home-account')).toContainText('Konto-Level 2');
  await openTab(page, 'Sammlung');
  await expect(page.locator('.account')).toContainText('Konto-Level 2');
  await expect(page.getByRole('button', { name: 'Türkis, ab Konto-Level 6' })).toBeDisabled();
  await page.getByRole('button', { name: 'Petrol', exact: true }).click();
  const color = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--player'));
  expect(await color()).toBe('#0f8a80');
  await page.reload();
  expect(await color()).toBe('#0f8a80');
  await openTab(page, 'Sammlung');
  await expect(page.getByRole('button', { name: 'Petrol', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('Debug-Dashboard: Drei-Finger-Tipp, Cheats und Regeln live ändern', async ({ page }) => {
  await leaveMatch(page);
  // Drei Finger gleichzeitig aufs Display.
  await page.evaluate(() => {
    const touch = (id: number) =>
      new Touch({ identifier: id, target: document.body, clientX: 100 + id * 40, clientY: 300 });
    const touches = [touch(1), touch(2), touch(3)];
    document.body.dispatchEvent(new TouchEvent('touchstart', { touches, bubbles: true }));
    document.body.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true }));
  });
  const dash = page.getByRole('region', { name: 'Debug-Dashboard' });
  await expect(dash).toBeVisible();
  await expect(dash.getByRole('tab')).toHaveText(['Telemetrie', 'AutoBalancer', 'Config & Cheats', 'Monetarisierung']);
  await expect(dash).toContainText('Siegquote');

  // Konto-Level per Cheat erhöhen: Menü zeigt es sofort.
  await dash.getByRole('tab', { name: 'Config & Cheats' }).click();
  await dash.getByRole('button', { name: 'Level +1' }).click();
  await expect(page.locator('.home-account')).toContainText('Konto-Level 2');

  // Regel live ändern: Override mit eigener Config-Version.
  const flow = dash.locator('.dbg-slider', { hasText: 'Fluss bei 100 Energie' }).locator('input');
  await flow.fill('4');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tendril:config') ?? '{}'));
  expect(saved.game.rules.flowMax).toBe(4);
  expect(saved.configVersion).toMatch(/\+dev$/);
  await dash.getByRole('button', { name: 'Alles zurücksetzen' }).click();
  expect(await page.evaluate(() => localStorage.getItem('tendril:config'))).toBe('{}');

  // Laufendes Match sofort gewinnen; das Dashboard bleibt dabei offen.
  await page.evaluate(() => (window as unknown as { tendril: { startLevel(id: number): void } }).tendril.startLevel(1));
  await dash.getByRole('tab', { name: 'Config & Cheats' }).click();
  await dash.getByRole('button', { name: 'Sofort gewinnen' }).click();
  await expect(page.getByRole('heading', { name: 'Gewonnen!' })).toBeVisible({ timeout: 5000 });
  await dash.getByRole('button', { name: 'Debug-Dashboard schließen' }).click();
  await expect(dash).toBeHidden();
});

test('Ohne Testmodus öffnet der Drei-Finger-Tipp nichts', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const touches = [1, 2, 3].map((id) => new Touch({ identifier: id, target: document.body, clientX: 100 * id, clientY: 300 }));
    document.body.dispatchEvent(new TouchEvent('touchstart', { touches, bubbles: true }));
  });
  await expect(page.locator('.dbg')).toHaveCount(0);
});

test('Schwierigkeit: nach 2 Niederlagen startet das nächste Match mit langsamerem Gegner', async ({ page }) => {
  type T = { tendril: { state: { cells: { owner: string }[] }; startLevel(id: number): void } };
  const lose = async () => {
    await page.evaluate(() => {
      const t = (window as unknown as T).tendril;
      t.startLevel(1);
      for (const c of t.state.cells) if (c.owner === 'player') c.owner = 'enemy';
    });
    await expect(page.getByRole('heading', { name: 'Verloren' })).toBeVisible({ timeout: 5000 });
  };
  await lose();
  await lose();
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(1));
  const applied = await page.evaluate(() => {
    const t = (window as unknown as { tendril: { telemetry: { all: { type: string; p: { slowdown?: number } }[] } } }).tendril;
    return t.telemetry.all.filter((r) => r.type === 'difficulty_applied').map((r) => r.p.slowdown);
  });
  // Erststart (Level 1) + zwei Niederlagen ohne Anpassung, dann 12 % langsamer.
  expect(applied).toEqual([0, 0, 0, 0.12]);
  // Für Spieler unsichtbar: kein Hinweis auf dem Bildschirm.
  await expect(page.getByText(/schwächer|Schwierigkeit/)).toHaveCount(0);
});

test('Monetarisierung (simuliert): Werbe-Bonus, Shop, VIP und zweite Chance', async ({ page }) => {
  type T = {
    tendril: {
      state: { cells: { owner: string }[] };
      startLevel(id: number): void;
      startRun(seed?: number): void;
      ads: { seconds: number };
    };
  };
  await page.evaluate(() => {
    localStorage.setItem('tendril:save', JSON.stringify({ schemaVersion: 6, savedAt: 1, data: { completed: [1], tutorialDone: true, accountXp: 230 } }));
  });
  await page.reload();
  await page.evaluate(() => ((window as unknown as T).tendril.ads.seconds = 1));

  // +50 % XP per Werbung nach einem Sieg; Sporen werden gutgeschrieben.
  await page.evaluate(() => {
    const t = (window as unknown as T).tendril;
    t.startLevel(1);
    for (const c of t.state.cells) if (c.owner === 'enemy') c.owner = 'player';
  });
  await expect(page.getByRole('heading', { name: 'Gewonnen!' })).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.xp-spores')).toContainText('Sporen');
  await page.getByRole('button', { name: /Werbung ansehen/ }).click();
  await expect(page.getByRole('dialog', { name: 'Werbung (Test)' })).toBeVisible();
  await expect(page.getByText(/XP Bonus erhalten/)).toBeVisible({ timeout: 4000 });

  // Shop: Sporen kaufen (Testkauf), Farbe kaufen und anlegen.
  await page.getByRole('button', { name: 'Levelauswahl' }).last().click();
  await openTab(page, 'Sammlung');
  await expect(page.getByRole('tab', { name: 'Kosmetik' })).toHaveAttribute('aria-selected', 'true');
  // Sporen-Knopf oben führt direkt zum Shop; das größere Paket ist als „Bester Wert“ markiert.
  await page.getByRole('button', { name: /Sporen holen/ }).click();
  await expect(page.getByRole('tab', { name: 'Shop' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.pack-flag')).toHaveText('Bester Wert · +20 %');
  await page.getByRole('button', { name: /500 Sporen · 1,99 €/ }).click();
  await page.getByRole('dialog', { name: 'Testkauf' }).getByRole('button', { name: 'Kaufen' }).click();
  await page.getByRole('tab', { name: 'Kosmetik' }).click();
  await page.getByRole('button', { name: 'Mitternacht: ✦ 150' }).click();
  await expect(page.getByRole('button', { name: 'Mitternacht: Ausgewählt' })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--player'))).toBe('#1e3a8a');

  // VIP: Belohnungen ohne Werbung, Tagesbonus, Abzeichen.
  await page.getByRole('tab', { name: 'Shop' }).click();
  await page.getByRole('button', { name: /VIP holen/ }).click();
  await page.getByRole('dialog', { name: 'Testkauf' }).getByRole('button', { name: 'Kaufen' }).click();
  await expect(page.locator('.vip-card.active')).toBeVisible();
  await expect(page.locator('.home-top .vip-badge')).toBeVisible();

  // Zweite Chance im Run: VIP sofort, die Stufe startet neu.
  await page.evaluate(() => {
    const t = (window as unknown as T).tendril;
    t.startRun(9);
    for (const c of t.state.cells) if (c.owner === 'player') c.owner = 'enemy';
  });
  await page.getByRole('button', { name: /VIP: Zweite Chance/ }).click({ timeout: 5000 });
  await expect(page.locator('#hud-level')).toHaveText(/Run · Stufe 1/);
  await page.evaluate(() => {
    for (const c of (window as unknown as T).tendril.state.cells) if (c.owner === 'player') c.owner = 'enemy';
  });
  // Zweite Niederlage: keine weitere Chance, der Run ist vorbei.
  await expect(page.getByRole('heading', { name: 'Run vorbei' })).toBeVisible({ timeout: 5000 });
});

test('AutoBalancer: Simulation, Vorschlag anwenden (neue Version) und zurücknehmen', async ({ page }) => {
  // Simuliert alle 40 Level – auf langsamen CI-Rechnern dauert das.
  test.setTimeout(180_000);
  await page.keyboard.press('Backquote');
  const dash = page.getByRole('region', { name: 'Debug-Dashboard' });
  await dash.getByRole('tab', { name: 'AutoBalancer' }).click();
  await expect(dash).toContainText('Keine offenen Vorschläge');
  await dash.getByRole('button', { name: 'Simulation starten' }).click();
  await expect(dash.getByRole('button', { name: 'Neu simulieren' })).toBeVisible({ timeout: 150_000 });

  // Die Ersatz-KI gewinnt Level 1 fast immer (Ziel 85 %) → Vorschlag: Gegner stärker.
  const card = dash.locator('.dbg-card', { hasText: 'Level 1 „Erster Kontakt“' }).first();
  await expect(card).toContainText('simuliert');
  await expect(card).toContainText('Zu leicht');
  await card.getByRole('button', { name: 'Anwenden' }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tendril:config') ?? '{}'));
  expect(saved.configVersion).toMatch(/-ab1$/);
  expect(saved.game.balance.levels['1'].enemyEnergy).toBeGreaterThan(1);
  await expect(dash.locator('.dbg-section', { hasText: 'Angewendet' })).toContainText(saved.configVersion);

  // Nächstes Match nutzt die neuen Werte.
  type T = { tendril: { state: { cells: { owner: string; energy: number }[] }; startLevel(id: number): void } };
  const enemyEnergy = () =>
    page.evaluate(() => {
      const t = (window as unknown as T).tendril;
      t.startLevel(1);
      return t.state.cells.find((c) => c.owner === 'enemy')!.energy;
    });
  expect(await enemyEnergy()).toBe(Math.round(30 * saved.game.balance.levels['1'].enemyEnergy));

  await dash.getByRole('tab', { name: 'AutoBalancer' }).click();
  await dash.getByRole('button', { name: 'Letzte zurücknehmen' }).click();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('tendril:config') ?? '{}'));
  expect(after.configVersion).not.toMatch(/-ab/);
  expect(await enemyEnergy()).toBe(30);
});

test('Tutorial: Überspringen beendet es dauerhaft, die Abbruch-Messung zählt mit', async ({ page }) => {
  const hint = page.locator('#tutorial');
  await hint.getByRole('button', { name: 'Überspringen' }).click();
  // Der Tutorial-Schritt verschwindet; ein einmaliger Tipp darf direkt danach erscheinen.
  await expect(hint.getByRole('button', { name: 'Überspringen' })).toBeHidden();
  await expect(hint).not.toContainText('Ziehe');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tendril:save') ?? '{}'));
  expect(saved.data.tutorialDone).toBe(true);
  const steps = await page.evaluate(() =>
    (window as unknown as { tendril: { telemetry: { all: { type: string; p: { step: string; result: string } }[] } } }).tendril.telemetry.all
      .filter((r) => r.type === 'tutorial_step')
      .map((r) => `${r.p.step}:${r.p.result}`),
  );
  expect(steps).toEqual(['connect:started', 'connect:skipped']);
  // Neustart über die Pause (mit Rückfrage): Level 1 zeigt die Hilfen wieder.
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Neustart' }).click();
  await page.getByRole('button', { name: 'Neu starten' }).click();
  await expect(hint.getByRole('button', { name: 'Überspringen' })).toBeVisible();
  await expect(hint).toContainText('Ziehe');
});

test('Tutorial hält das Spiel an, bis verbunden wird', async ({ page }) => {
  type T = { tendril: { state: { time: number } } };
  const time = () => page.evaluate(() => (window as unknown as T).tendril.state.time);
  await page.waitForTimeout(600);
  expect(await time()).toBe(0);
  await drag(page, await toScreen(page, 500, 1330), await toScreen(page, 750, 1000));
  await expect.poll(time).toBeGreaterThan(0.3);
});

test('Neues Objekt: Erklärkarte hält das Spiel an, bis „Verstanden“ getippt wird – im Einführungs-Level jedes Mal', async ({ page }) => {
  type T = { tendril: { state: { time: number }; startLevel(id: number): void } };
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(9));
  const card = page.getByRole('dialog', { name: 'Zellwand' });
  await expect(card).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as T).tendril.state.time)).toBe(0);
  await card.getByRole('button', { name: 'Verstanden' }).click();
  await expect(card).toBeHidden();
  await expect.poll(() => page.evaluate(() => (window as unknown as T).tendril.state.time)).toBeGreaterThan(0.3);
  // Erneut gewählt: Die Erklärung erscheint wieder.
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(9));
  await expect(page.getByRole('dialog', { name: 'Zellwand' })).toBeVisible();
});

test('Nach 2 Niederlagen in Folge zeigt der Ergebnisbildschirm einen Strategie-Tipp', async ({ page }) => {
  type T = { tendril: { state: { cells: { owner: string }[] }; startLevel(id: number): void } };
  const lose = async () => {
    await page.evaluate(() => {
      const t = (window as unknown as T).tendril;
      t.startLevel(1);
      for (const c of t.state.cells) if (c.owner === 'player') c.owner = 'enemy';
    });
    await expect(page.getByRole('heading', { name: 'Verloren' })).toBeVisible({ timeout: 5000 });
  };
  await lose();
  await expect(page.locator('.loss-tip')).toHaveCount(0);
  await lose();
  await expect(page.locator('.loss-tip')).toContainText('Tipp');
});

test('Halten-Ziel: Markierung, Anzeige im HUD und Sieg nach der Haltezeit', async ({ page }) => {
  type T = { tendril: { state: { cells: { owner: string }[]; holdTime: number; goal: { cells: number[] } }; startLevel(id: number): void } };
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(4));
  const goal = page.locator('#hud-goal');
  await expect(goal).toHaveText('◎ Halten: 0/1 Zellen');
  await page.evaluate(() => {
    const s = (window as unknown as T).tendril.state;
    s.cells[s.goal.cells[0]!]!.owner = 'player';
  });
  await expect(goal).toContainText(/Halten: \d+\/20 s/);
  // Haltezeit vorspulen statt 20 s zu warten.
  await page.evaluate(() => {
    (window as unknown as T).tendril.state.holdTime = 19.9;
  });
  await expect(page.getByRole('heading', { name: 'Gewonnen!' })).toBeVisible({ timeout: 5000 });
  await expect(goal).toBeHidden();
});

test('Halten-Ziel: Hält der Gegner die Zelle bis zum Ende, explodiert sie und das Match ist verloren', async ({ page }) => {
  type T = { tendril: { state: { cells: { owner: string }[]; holdTime: number; finale: unknown; goal: { cells: number[] } }; startLevel(id: number): void } };
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(4));
  const goal = page.locator('#hud-goal');
  await page.evaluate(() => {
    const s = (window as unknown as T).tendril.state;
    s.cells[s.goal.cells[0]!]!.owner = 'enemy';
  });
  await expect(goal).toContainText(/Gegner hält: \d+\/20 s/);
  await expect(goal).toHaveClass(/is-danger/);
  await page.evaluate(() => {
    (window as unknown as T).tendril.state.holdTime = 19.9;
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as T).tendril.state.finale !== null)).toBe(true);
  await expect(page.getByRole('heading', { name: 'Verloren' })).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.loss-tip')).toContainText('bis zum Ende gehalten');
});

test('Übermacht-Balken: ein Segment je Partei, Breite nach Punkten, Feld bleibt ruhig', async ({ page }) => {
  type T = { tendril: { state: { cells: { owner: string; energy: number }[] }; startLevel(id: number): void } };
  const hudHeight = () => page.locator('#hud').evaluate((el) => el.getBoundingClientRect().height);
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(2));
  const bar = page.locator('#power-bar');
  await expect(bar.locator('.power-seg')).toHaveCount(3);
  await expect(bar.locator('.power-enemy2')).toHaveCount(1);
  const h = await hudHeight();
  // Alle Gegnerzellen leeren: der Spieler-Anteil wächst auf (fast) 100 %.
  await page.evaluate(() => {
    const s = (window as unknown as T).tendril.state;
    for (const c of s.cells) if (c.owner === 'enemy' || c.owner === 'enemy2') c.energy = 0.01;
  });
  await expect(bar).toHaveAttribute('aria-label', /Du (9\d|100) %/);
  expect(await hudHeight()).toBe(h);
});

test('Kapitel 2: Zellwand blockiert die Verbindung und erklärt warum', async ({ page }) => {
  type T = { tendril: { state: { tentacles: unknown[]; walls: unknown[] }; startLevel(id: number): void } };
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(9));
  expect(await page.evaluate(() => (window as unknown as T).tendril.state.walls.length)).toBe(1);
  await page.getByRole('button', { name: 'Verstanden' }).click();
  // Von der Spielerzelle (500,1350) zur Zelle hinter der Wand (500,560).
  await drag(page, await toScreen(page, 500, 1350), await toScreen(page, 500, 560));
  await expect(page.locator('#tutorial .hint-text')).toHaveText('Eine Zellwand ist im Weg – geh außen herum.');
  expect(await page.evaluate(() => (window as unknown as T).tendril.state.tentacles.length)).toBe(0);
});

test('Kapitel 3: Säure zersetzt Punkte, der Tipp erklärt sie', async ({ page }) => {
  type T = { tendril: { state: { acid: unknown[]; tentacles: { acidLoss: number }[] }; startLevel(id: number): void } };
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(17));
  expect(await page.evaluate(() => (window as unknown as T).tendril.state.acid.length)).toBe(1);
  await expect(page.getByRole('dialog', { name: /Säure/ })).toContainText('Verbindungen hindurch verlieren');
  await page.getByRole('button', { name: 'Verstanden' }).click();
  // Quer durch den Säuresee: von der Spielerzelle (500,1350) zur Zelle oben (500,520).
  await drag(page, await toScreen(page, 500, 1350), await toScreen(page, 500, 520));
  await expect
    .poll(() => page.evaluate(() => (window as unknown as T).tendril.state.tentacles[0]?.acidLoss ?? 0))
    .toBeGreaterThan(0.3);
});

test('Kapitel 4: Membran lässt nur in Pfeilrichtung durch und erklärt warum', async ({ page }) => {
  type T = { tendril: { state: { membranes: unknown[]; tentacles: unknown[] }; startLevel(id: number): void } };
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(27));
  expect(await page.evaluate(() => (window as unknown as T).tendril.state.membranes.length)).toBe(2);
  await page.getByRole('button', { name: 'Verstanden' }).click();
  // Rechte Membran lässt nur nach unten durch: von unten (500,1380) nach oben rechts (750,550) geht nicht.
  await drag(page, await toScreen(page, 500, 1380), await toScreen(page, 750, 550));
  await expect(page.locator('#tutorial .hint-text')).toHaveText('Die Membran lässt nur in Pfeilrichtung durch.');
  expect(await page.evaluate(() => (window as unknown as T).tendril.state.tentacles.length)).toBe(0);
});

test('Kapitel 5: Zellkern-Ziel im HUD, Nebelfelder im Nebel-Level', async ({ page }) => {
  type T = { tendril: { state: { cells: { owner: string; kind: string; energy: number }[]; fog: unknown[] }; startLevel(id: number): void } };
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(34));
  await expect(page.locator('#hud-goal')).toContainText('🛡 Zellkern');
  expect(await page.evaluate(() => (window as unknown as T).tendril.state.cells[0]!.kind)).toBe('nucleus');
  // Nebel-Level davor hat Nebelfelder.
  await page.evaluate(() => (window as unknown as T).tendril.startLevel(33));
  expect(await page.evaluate(() => (window as unknown as T).tendril.state.fog.length)).toBe(1);
});

test('Gegner-Persönlichkeit wird beim Matchstart angesagt', async ({ page }) => {
  await page.evaluate(() => (window as unknown as { tendril: { startLevel(id: number): void } }).tendril.startLevel(2));
  await expect(page.locator('#tutorial .hint-text')).toHaveText(
    'Rot: ✂ Schlitzer – kappt Verbindungen für plötzliche Energiestöße · Orange: 🌱 Sammler – erobert erst neutrale Zellen und greift spät an',
  );
});

test('Evolution: freie Punkte verteilen, Levelauswahl zeigt die empfohlene Stufe', async ({ page }) => {
  // Konto-Level 3 = 2 Evolutionspunkte.
  await seed(page, { completed: [1], tutorialDone: true, accountXp: 230 });
  await page.evaluate(() => ((window as unknown as { tendril: { ads: { seconds: number } } }).tendril.ads.seconds = 0));
  const nav = page.getByRole('navigation', { name: 'Hauptmenü' });
  await expect(nav.locator('.home-badge')).toHaveText('2');
  await nav.getByRole('button', { name: /Evolution/ }).click();
  await expect(page.getByRole('heading', { name: 'Evolution' })).toBeVisible();
  await expect(page.locator('.evo-stat')).toHaveCount(6);
  await page.getByRole('button', { name: /Regeneration verbessern/ }).click();
  await page.getByRole('button', { name: /Regeneration verbessern/ }).click();
  await expect(page.locator('.evo-stat').first().locator('.evo-pips .on')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /Schlagkraft verbessern/ })).toBeDisabled();
  await expect(nav.locator('.home-badge')).toHaveCount(0);
  // Neu verteilen (simulierte Werbung) gibt die Punkte zurück.
  await page.locator('.evo-reset').click();
  await expect(nav.locator('.home-badge')).toHaveText('2');
  // Levelauswahl: Level 2 empfiehlt Evolution 1 – mit 2 Punkten erfüllt.
  await nav.getByRole('button', { name: 'Kampagne', exact: true }).click();
  await page.locator('.path-node').nth(1).click();
  await expect(page.locator('.path-sheet .evo-req')).toHaveText('Empfohlen: Evolution 1 ✓');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tendril:save') ?? '{}').data.evolution);
  expect(saved.regen).toBe(0);
});
