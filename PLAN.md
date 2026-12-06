# Tendril – Projektplan

Mobil-optimiertes 2D-Echtzeit-Strategiespiel (Node-Capture mit Tentakel-Verbindungen) als Web-App.
Eigener Name und eigener Look; nur die Genre-Mechanik ist angelehnt.

## Spielregeln

| Thema | Regel |
|---|---|
| Energie | 0–100 pro Zelle. Eigene Zellen ohne Verbindung regenerieren 1–3 pro Sekunde (steigt mit der Energie), neutrale nicht. |
| Stufen | < 10: 0 Tentakel · 10–39: 1 · 40–79: 2 · ab 80: 3. Radius wächst mit der Energie. Unter der Zelle: gefüllter Punkt = belegte Verbindung, Ring = noch frei, blass = gesperrt. |
| Ausfahren | Kostet 1 Energie pro Abschnitt (25 Welteinheiten); jede steckende Energie ist als weiße Perle in der Verbindung sichtbar. Reicht sie nicht, zieht er sich zurück. Beim Ziehen zeigt eine Reichweiten-Vorschau das vorher an. |
| Fluss | Jede Verbindung sendet 1–3 Energiepunkte pro Sekunde, je nach Energie der Startzelle (50 → 2/s, 100 → 3/s). Zwei Verbindungen senden doppelt so viele Punkte. Jeder Punkt = 1 Energie: +1 bei eigener Zelle, −1 bei fremder. |
| Überlauf | Kommt ein Punkt an einer vollen eigenen Zelle (100) an, wandert er reihum auf deren ausgehende Verbindungen weiter; ohne solche verfällt er. |
| Richtungswechsel | Besteht eine eigene Verbindung b → a und man zieht a → b, zieht sich b → a zurück und a → b baut sich auf. |
| Kollision | Gegnerische Verbindungen treffen sich in der Mitte. Entgegenkommende Punkte löschen sich paarweise aus; überzählige Punkte der stärkeren Seite laufen durch und treffen die gegnerische Zelle. |
| Cut | Perlen und Punkte zwischen Schnittstelle und Ziel schießen als Stoß mit Zahl ins Ziel, der Rest zieht sich zur Startzelle zurück. |
| Übernahme | Alle ausgehenden Tentakel der Zelle ziehen sich zurück, ihre Energie geht an den neuen Besitzer. |
| Sieg / Niederlage | Sieg: Gegner hat keine Zelle mehr. Niederlage: Spieler hat keine Zelle mehr. |

## Technik

- **Stack:** Vite, TypeScript (strict), Canvas 2D, Vitest, Playwright. Keine Game-Engine.
- **Struktur:**
  - `src/game/` – `types.ts`, `engine.ts`, `levels.ts`, `ai.ts`, `geometry.ts` (kein DOM/Canvas-Zugriff, testbar)
  - `src/render/` – Renderer, Partikel-Pool, Effekte
  - `src/input/` – Pointer-Gesten → Verbinden / Schneiden, magnetisches Einrasten
  - `src/ui/` – HUD, Levelauswahl, Tutorial-Hand, Pause
  - `src/platform/` – Speicherstand (localStorage), Sound (WebAudio), Haptik
- **Game-Loop:** Simulation mit festem 60-Hz-Takt (Akkumulator, Frame-Zeit max. 0,25 s), Rendering per rAF entkoppelt.
- **Darstellung:** Feste Weltkoordinaten im Hochformat (1000×1600), Letterbox-Skalierung, DPR max. 2, keine Allokationen pro Frame.
- **Mobile:** `touch-action: none` auf dem Canvas, `overscroll-behavior: none` auf html/body, `100dvh`, Safe-Area-Ränder, `touch-action: manipulation` auf Buttons.
- **KI:** Bewertungsfunktion mit Parametern pro Level (Reaktionszeit, Aggressivität, Angriffe bündeln, Cuts ab Level 3).
- **Levels:** 3 handgebaute Levels (~6 / 10 / 15 Zellen). Fortschritt und Tutorial-Status in localStorage.
- **Deploy:** Vercel (Repo bleibt privat). `base: './'` – derselbe Build läuft auch in Capacitor. GitHub-Actions-CI testet und baut bei jedem Push.

## Design

- Hintergrund `#fcfbfc` mit dezentem Punkt-Raster
- Spieler `#0d9488`, Gegner `#e11d48`, Neutral `#64748b`
- Pulsierende Zellen, gerade Tentakel mit pulsierenden Energiepunkten (Zielzelle zuckt bei Ankunft), Partikel bei Übernahmen und Cuts
- HUD oben: Level, Neustart, Pause; animierte Tutorial-Hand in Level 1

## Etappen

1. **Gerüst:** Vite-Projekt, Mobile-CSS, Game-Loop, CI + Vercel-Config
2. **Engine:** Zellen, Tentakel, Fluss, Überlauf, Übernahme, Kollision, Cut/Burst + Vitest-Tests
3. **Steuerung & Darstellung:** Verbinden, Schneiden, Reichweiten-Vorschau, Pulsieren, Bezier, Impulse, Partikel
4. **KI & Spielablauf:** Gegner-KI, 3 Levels, Siegbedingung, Levelauswahl
5. **Feinschliff:** HUD, Tutorial-Hand, Sound & Haptik, Speicherstand, Playwright-Smoke-Test

## Manuelle Schritte

- Vercel: Repo einmalig in Vercel importieren (Vercel-GitHub-App für das private Repo freigeben)
- Test auf echtem iPhone (Safari respektiert `overscroll-behavior` nicht zuverlässig)
