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
- **Struktur:** strikt getrennt in ein wiederverwendbares Framework und das austauschbare Spiel
  - `src/core-framework/` – Event-Bus, Config-Store, versionierter Speicherstand, Synth/Haptik, Canvas/Viewport/Partikel/Screen-Pulse, Pointer, Game-Loop (siehe dortiges README). Importiert nie aus einem Spiel (per Test abgesichert).
  - `src/games/tendril/` – `engine.ts`, `ai.ts`, `levels.ts`, `rules.ts`, `game.config.json`, `events.ts` (Spiel-Events + Brücke zum Bus), `render/`, `input/`, `ui/`, `main.ts`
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

## Meta-Game-Ausbau (Phase 2)

Reihenfolge nach Priorität, je Punkt mit Stopp und Freigabe:

1. ✅ **Fundament:** Framework/Spiel getrennt, Event-Bus, `game.config.json` (Feature-Flags, `configVersion`), versionierter Speicherstand mit Migration, Screen-Pulse und Kombo-Tonhöhe
2. ✅ **Telemetrie-Logger** (nur lokal, Cloud-Schnittstelle vorbereitet; keine persönlichen Daten)
3. ✅ **Runs + Fähigkeiten-Drafting:** Zusatzmodus neben der Kampagne (ab Level 1 frei), 4 Stufen auf erzeugten, punktsymmetrischen Karten (Normal → Normal → Mini-Boss → Machtprobe), nach jedem Sieg 1 aus 3 von 14 Fähigkeiten, 4 Seltenheiten (60/27/10/3 %), Pity-Timer nach 7 Auswahlen, Synergien ab 2 bzw. 3 gleichen Tags ([Speed], [Cut], [Abwehr], [Energie]); Run-Stand bleibt über Neustarts erhalten
4. ✅ **Doppelte Progression:** XP für Sieg (40), Niederlage (10), Übernahmen (3, max. 15), schnellen Sieg (< 90 s: 15) und Erstabschluss (25). Run-Level im Run (jeder Aufstieg = 1 Reroll-Marke fürs Fähigkeiten-Angebot) und Konto-Level über alle Modi. Konto-Level schaltet frei: Farben (Indigo 2, Moos 6, Bernstein 9), Fähigkeiten (Sabotage 3, Energie-Vampir 5, Kettenblitz 7, Vierter Arm 10), Zelltypen auf Run-Karten (Brutzelle 4: doppelte Energie; Bollwerk 8: halber Schaden, immer als gespiegeltes Paar). Endbildschirme heben den Balken hervor, der am nächsten an 100 % ist. Alte Speicherstände bekommen rückwirkend Konto-XP
5. ✅ **Debug-Dashboard** (nur im Testmodus: Entwickler-Version oder `?debug`): Drei-Finger-Tipp bzw. Taste `^` öffnet ein unteres Panel, das Match läuft darüber weiter. Reiter: Telemetrie (Kennzahlen, je Level, je Config-Version, Pick-Rate und Run-Siegquote je Fähigkeit, JSON-Export, Löschen), AutoBalancer, Config & Cheats (Match sofort gewinnen/verlieren, Konto-XP/Level, Alles freischalten, Run-Stufe und Reroll-Marken, Regel-Schieberegler und Feature-Flags live; Änderungen laufen in der Telemetrie unter eigener Version `+dev`), Monetarisierung
6. ✅ **Schwierigkeit (DDA, unsichtbar):** Spielstärke-Schätzung (−1 … +1, gleitender Mittelwert) aus Ergebnis, Matchdauer im Verhältnis zur typischen Dauer und APM. Gegner ±20 % (Bedenkzeit und Angriffslust; Regeln bleiben gleich) in Kampagne und Run. Nach 2 Niederlagen in Folge reagiert der Gegner 12 % langsamer, bis zum nächsten Sieg. Wellen in der Kampagne: nach 3 Siegen in Folge ein härteres Match (+10 %), danach ein leichteres (−8 %); Runs nutzen ihren eigenen Sägezahn. Feature-Flag `dda`, Event `difficulty_applied`, Anzeige und Regler im Debug-Dashboard; `configVersion` auf `tendril-2026.12.2` erhöht (mit Punkt 7: `.3`). Simulation (Mini-Boss, 24 Karten, mittlerer Ersatzspieler): Gegner +20 % → 7 Siege, normal → 10, −20 % mit Schutz → 13
7. ✅ **Monetarisierung (simuliert, Feature-Flag `monetization`):** Belohnungs-Werbung (5-s-Testbildschirm, Abbrechen = keine Belohnung) für +50 % XP nach jedem Match, 1× Gratis-Reroll je Fähigkeiten-Auswahl und 1× zweite Chance je Run. Eine Spielwährung „Sporen“ (¼ der XP pro Match, kaufbar in Paketen 1,99 €/4,99 €) nur für Kosmetik: 3 Farben (150), Ranken-Muster Leuchtranken (250) und Strömung (300). VIP-Pass 4,99 €/Monat: alle Werbe-Belohnungen ohne Werbung, täglich 50 Sporen, exklusive Farbe Gold, Abzeichen – kein Stärkevorteil. Testkäufe per Bestätigungsdialog ohne Zahlung. Telemetrie: Angebote, Annahme- und Abschlussquote je Platzierung, Käufe, Sporen; Debug-Reiter mit Kennzahlen, +500 Sporen, VIP an/aus, Käufe zurücksetzen, Werbung ohne Wartezeit
8. ✅ **AutoBalancer (Vorschlag, Mensch bestätigt):** Zielquoten Leicht 85 %, Mittel 70 %, Schwer 55 %, Mini-Boss 45 %, ganzer Run 30 %. Datenquellen: Telemetrie der aktuellen Config-Version (Vorrang), sonst Simulation im Browser (Ersatzspieler-KI Anfänger/Durchschnitt/Profi, 20 Matches je Level, in Häppchen ohne Ruckeln). Vorschläge erst ab 20 entschiedenen Matches und mehr als 5 Prozentpunkten Abweichung; je Vorschlag höchstens 15 Prozentpunkte der Lücke (kleine Schritte, dann neu messen), mit Begründung, 95-%-Spanne und geschätztem Effekt. Stellschrauben in `game.config.json` → `balance`: je Level/Run-Stufe Gegner-Startenergie und KI-Tempo (0,6–1,6), je Fähigkeit Stärke (0,5–1,5; Runs mit der Fähigkeit sollen etwa so oft gewinnen wie alle Runs, Toleranz 10 Prozentpunkte). Grundregeln bleiben tabu. „Anwenden“ erzeugt eine neue Config-Version (`…-ab1`, `-ab2` …), „Verwerfen“ gilt für die aktuelle Version; Verlauf, „Letzte zurücknehmen“ und „Alle Balancing-Werte zurücksetzen“. `configVersion` auf `tendril-2026.12.4` erhöht
9. *Später:* KI mit 6 Gewichten, AI-Arena, Ligen, Leaderboard

## Manuelle Schritte

- Vercel: Repo einmalig in Vercel importieren (Vercel-GitHub-App für das private Repo freigeben)
- Test auf echtem iPhone (Safari respektiert `overscroll-behavior` nicht zuverlässig)
