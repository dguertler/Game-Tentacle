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
```

`?debug` an die URL hängen zeigt FPS und Pixeldichte.

## Deployment

- **GitHub Pages:** Der Workflow `.github/workflows/deploy.yml` baut und deployt bei jedem Push.
  Einmalig in den Repo-Einstellungen unter *Pages* die Quelle auf **GitHub Actions** stellen.
- **Vercel:** Framework „Vite“, Build `npm run build`, Output `dist`.
- **Capacitor (später):** `base: './'` ist bereits gesetzt; `webDir` auf `dist` stellen.
