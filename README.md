# Tendril

Mobil-optimiertes 2D-Echtzeit-Strategiespiel: Zellen wachsen, Tentakel verbinden, Energie erobert.
Vite + TypeScript + Canvas 2D, ohne Game-Engine. Plan und Regeln: [PLAN.md](PLAN.md).

## Entwicklung

```bash
npm install
npm run dev        # Dev-Server (auch im LAN erreichbar, zum Testen am Handy)
npm test           # Vitest
npm run build      # Typecheck + statischer Build nach dist/
npm run preview    # Build lokal ansehen
npm run simulate   # Balancing: KI-Ersatzspieler gegen jede Level-KI (SEEDS=20 npm run simulate)
```

`?debug` an die URL hängen zeigt FPS und Pixeldichte.

## Deployment

- **Vercel (aktiv):** Repo in Vercel importieren (Add New → Project → GitHub-Repo auswählen).
  `vercel.json` setzt Build (`npm run build`) und Output (`dist`). Jeder Push erzeugt automatisch
  ein Preview-Deployment, der Produktions-Branch ein Production-Deployment.
- **CI:** `.github/workflows/ci.yml` führt bei jedem Push Tests und Build aus.
- **Capacitor (später):** `base: './'` ist bereits gesetzt; `webDir` auf `dist` stellen.
