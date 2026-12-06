# Tendril

Mobil-optimiertes 2D-Echtzeit-Strategiespiel: Zellen wachsen, Tentakel verbinden, Energie erobert.
Vite + TypeScript + Canvas 2D, ohne Game-Engine. Produktanforderungen und offene Punkte: [PRD.md](PRD.md). Plan und Regeln: [PLAN.md](PLAN.md).

## Entwicklung

```bash
npm install
npm run dev        # Dev-Server (auch im LAN erreichbar, zum Testen am Handy)
npm test           # Vitest (Regeln, Engine, KI, Eingabe, Speicherstand)
npm run test:e2e   # Playwright-Smoke-Test im Handy- und Desktop-Viewport
npm run build      # Typecheck + statischer Build nach dist/
npm run preview    # Build lokal ansehen
npm run simulate   # Balancing: KI-Ersatzspieler gegen jede Level-KI (SEEDS=20 npm run simulate)
```

`?debug` an die URL hängen zeigt FPS und Pixeldichte.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `src/core-framework/` | Wiederverwendbares Meta-Game-Framework: Event-Bus, Config, Speicherstand, Sound/Haptik, Canvas, Loop (siehe README dort) |
| `src/games/tendril/` | Das Spiel: Engine, KI, Levels, Regeln, Darstellung, Gesten, Menüs; Run-Modus (`run-mode.ts`, `run-levels.ts`, `abilities.ts`) |

Balancing-Werte stehen in `src/games/tendril/game.config.json` (zusammen mit Feature-Flags und `configVersion`), die KI-Stufen in `AI_PRESETS` in `src/games/tendril/ai.ts`.

## Deployment

- **Vercel (aktiv):** Repo in Vercel importieren (Add New → Project → GitHub-Repo auswählen).
  `vercel.json` setzt Build (`npm run build`) und Output (`dist`). Jeder Push erzeugt automatisch
  ein Preview-Deployment, der Produktions-Branch ein Production-Deployment.
- **CI:** `.github/workflows/ci.yml` führt bei jedem Push Tests und Build aus.
- **Capacitor (später):** `base: './'` ist bereits gesetzt; `webDir` auf `dist` stellen.
