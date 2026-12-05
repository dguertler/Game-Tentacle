# Tendril

Mobil-optimiertes 2D-Echtzeit-Strategiespiel: Zellen wachsen, Tentakel verbinden, Energie erobert.
Vite + TypeScript + Canvas 2D, ohne Game-Engine. Plan und Regeln: [PLAN.md](PLAN.md).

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
| `src/game/` | Spiellogik ohne DOM: Regeln, Engine, KI, Levels, Geometrie |
| `src/render/` | Canvas-Darstellung, Viewport, Partikel |
| `src/input/` | Gesten (Verbinden, Schneiden) und Pointer-Anbindung |
| `src/ui/` | Menüs, Ergebnis, Tutorial |
| `src/platform/` | Speicherstand, Sound (WebAudio), Vibration, Mobile-Gestensperre |

Balancing-Werte stehen gesammelt in `src/game/rules.ts` und `AI_PRESETS` in `src/game/ai.ts`.

## Deployment

- **Vercel (aktiv):** Repo in Vercel importieren (Add New → Project → GitHub-Repo auswählen).
  `vercel.json` setzt Build (`npm run build`) und Output (`dist`). Jeder Push erzeugt automatisch
  ein Preview-Deployment, der Produktions-Branch ein Production-Deployment.
- **CI:** `.github/workflows/ci.yml` führt bei jedem Push Tests und Build aus.
- **Capacitor (später):** `base: './'` ist bereits gesetzt; `webDir` auf `dist` stellen.
