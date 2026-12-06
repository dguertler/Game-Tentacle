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

test('Startbildschirm: drei Levels, nur das erste ist offen', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Tendril' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Level 1: Erster Kontakt/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: /Level 2: Zange/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Level 3: Netzwerk/ })).toBeDisabled();
});

test('Mobile-Schutz: kein Scrollen, Canvas ohne Browser-Gesten', async ({ page }) => {
  const touchAction = await page.locator('#game').evaluate((el) => getComputedStyle(el).touchAction);
  expect(touchAction).toBe('none');
  await page.mouse.wheel(0, 800);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('Level 1: Tutorial, Verbinden per Ziehen, Pause', async ({ page }) => {
  await page.getByRole('button', { name: /Level 1/ }).click();
  const hint = page.locator('#tutorial');
  await expect(hint).toBeVisible();
  await expect(hint).toContainText('Ziehe');

  // Spielerzelle (500, 1330) → neutrale Zelle (250, 1000)
  await drag(page, await toScreen(page, 500, 1330), await toScreen(page, 250, 1000));
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { tendril: { state: { tentacles: unknown[] } } }).tendril.state.tentacles.length))
    .toBeGreaterThan(0);
  await expect(hint).toBeHidden();

  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('heading', { name: 'Pause' })).toBeVisible();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.getByRole('heading', { name: 'Pause' })).toBeHidden();
});

test('Sieg schaltet Level 2 frei und bleibt nach Neuladen gespeichert', async ({ page }) => {
  await page.getByRole('button', { name: /Level 1/ }).click();
  // Sieg erzwingen: alle Gegnerzellen umfärben, die Engine erkennt das Spielende.
  await page.evaluate(() => {
    const s = (window as unknown as { tendril: { state: { cells: { owner: string }[] } } }).tendril.state;
    for (const c of s.cells) if (c.owner === 'enemy') c.owner = 'player';
  });
  await expect(page.getByRole('heading', { name: 'Gewonnen!' })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText('Neue Bestzeit!')).toBeVisible();
  // XP-Auswertung: Sieg und Erstabschluss, Konto-Balken hervorgehoben.
  await expect(page.locator('.xp-line').first()).toHaveText(/^Sieg\s*\+40 XP$/);
  await expect(page.locator('.xp-line', { hasText: 'Erstes Mal geschafft' })).toBeVisible();
  await expect(page.locator('.xp-bar.focus[data-track="account"]')).toContainText(/Nur noch \d+ XP bis Level/);
  await page.getByRole('button', { name: 'Levelauswahl' }).last().click();
  await expect(page.getByRole('button', { name: /Level 2: Zange/ })).toBeEnabled();
  await expect(page.locator('.account')).toContainText('Konto-Level 1');

  await page.reload();
  await expect(page.getByRole('button', { name: /Level 1: Erster Kontakt.*geschafft/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Level 2: Zange/ })).toBeEnabled();
  await expect(page.getByText(/Bestzeit/)).toBeVisible();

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

test('Run: nach Level 1 freigeschaltet, Sieg führt zur Fähigkeiten-Auswahl, Stand bleibt erhalten', async ({ page }) => {
  type Win = { tendril: { state: { cells: { owner: string }[] } } };
  const winNow = () =>
    page.evaluate(() => {
      for (const c of (window as unknown as Win).tendril.state.cells) if (c.owner === 'enemy') c.owner = 'player';
    });
  await expect(page.getByText('Schaffe zuerst Level 1.')).toBeVisible();
  await page.getByRole('button', { name: /Level 1/ }).click();
  await winNow();
  await page.getByRole('button', { name: 'Levelauswahl' }).last().click({ timeout: 5000 });

  await page.getByRole('button', { name: 'Run starten' }).click();
  await expect(page.locator('#hud-level')).toHaveText(/Run · Stufe 1/);
  await winNow();
  await expect(page.getByRole('heading', { name: 'Wähle eine Fähigkeit' })).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.ability-card')).toHaveCount(3);
  await expect(page.locator('.xp-bar[data-track="run"]')).toContainText('Run-Level 1');
  await page.locator('.ability-card').first().click();
  await expect(page.locator('#hud-level')).toHaveText(/Run · Stufe 2/);

  await page.reload();
  await expect(page.getByRole('button', { name: /Run fortsetzen · Stufe 2\/4/ })).toBeVisible();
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
  await expect(page.locator('.account')).toContainText('Konto-Level 2');
  await expect(page.getByRole('button', { name: 'Moos, ab Konto-Level 6' })).toBeDisabled();
  await page.getByRole('button', { name: 'Indigo', exact: true }).click();
  const color = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--player'));
  expect(await color()).toBe('#4f46e5');
  await page.reload();
  expect(await color()).toBe('#4f46e5');
  await expect(page.getByRole('button', { name: 'Indigo', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
