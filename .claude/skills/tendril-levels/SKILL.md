---
name: tendril-levels
description: Level-Design-Leitfaden für die Tendril-Kampagne (src/games/tendril/levels.ts). Lesen, bevor Kampagnen-Level gebaut, umsortiert oder abgestimmt werden, vor allem beim Ausbau eines Kapitels auf 24 Level. Enthält Kapitelaufbau, Schwierigkeits-Sägezahn, Variations-Hebel, ID-Regeln und den Simulations-Ablauf mit Zielwerten.
---

# Tendril-Level-Leitfaden

Grundlage: Kapitel 1 (24 Level, Dezember 2026). Quellen der Praxis: Einführen ·
Entwickeln · Wendung · Abschluss (Kishōtenketsu, Nintendo), Sägezahn-Kurve mit
Verschnaufpausen, eine neue Mechanik nach der anderen, Prüfung durch Simulation
statt Bauchgefühl.

## 1. Aufbau eines Kapitels (24 Level)

Vier Blöcke à 6 Level, das letzte Level des Kapitels ist der Boss.

| Block | Rolle | Typisch |
|---|---|---|
| A · Einführen | Das neue Element gefahrlos zeigen, dann allein üben | 1 Gegner, kleine Karten, leicht |
| B · Entwickeln | Element mit ungleichen Größen und Abständen | 1 Gegner, Halten-Ziel, erste Prüfung „schwer“ |
| C · Wendung | Mehr Gegner, ungewohnte Startpositionen, ältere Elemente dazu | 2–3 Gegner, Überleben |
| D · Meisterschaft | Große Karten, alles kombiniert, kurz vor dem Boss etwas leichter | schwer, dann Generalprobe, Boss |

Sägezahn: Jeder Block hat eine Prüfung (hart bzw. in Block A mittel) und danach
mindestens ein leichtes Level als Verschnaufpause. Nie ein neues Element und
eine Spitze im selben Level.

## 2. Hebel für Abwechslung (pro Level möglichst nur einer neu)

- **Zellgröße:** Energie 4–8 (winzig), 10–25 (normal), 45–70 (Riese). Riesen sind teuer, geben aber mehr Ranken.
- **Abstände:** dicht (~180–200) bis weit (~350–450). Mindestabstand 180 (Test).
- **Anordnung:** Gerade Mitte, Inseln, Ring um eine Riesenzelle, Flanken, lange Mitte.
- **Start:** klein gegen groß, mehrere eigene Zellen, Gegner an den Seiten statt oben.
- **Gegner:** 1 → 2 (`e2`) → 3 (`enemy3`); Persönlichkeit balanced, gatherer (sammelt, eher leicht), slicer, striker (aggressiv), fortress (zäh).
- **Ziel:** erobern, halten (`cells` = Index einer neutralen Zelle), überleben, Zellkern schützen/zerstören.
- **Kapitel-Elemente:** nur was bis dahin eingeführt ist; ab Block C auch Elemente früherer Kapitel.

## 3. IDs und Reihenfolge

- Alte IDs nie ändern (Speicherstand, Telemetrie, `game.config.json`).
- Neue Level eines Kapitels: ID `1000 × Kapitel + n` (Kapitel 1: 1001 ff., Kapitel 2: 2001 ff.).
- Reihenfolge über eine `CHAPTER_n_ORDER`-Liste; angezeigt wird `levelNumber()`.
- Für jede neue ID einen Eintrag in `game.config.json` → `balance.levels`.
- `Chapter.bossStars` auf gut die Hälfte der möglichen Sterne davor setzen.
- `INTRO_LEVEL` in `campaign.ts` zeigt auf die IDs, die Elemente einführen.

## 4. Abstimmen per Simulation

```
IDS=2001,2002 PROXIES=easy,medium,hard SEEDS=12 npm run simulate
```

Bezugsgröße ist der Spieler `medium` (12 Matches):

| Schwierigkeit | Siege medium | Zusatz |
|---|---|---|
| leicht | 12/12 | easy-Spieler ≥ 10/12, keine Zeitlimits („offen“) |
| mittel | 9–11/12 | |
| schwer | 8–11/12 | |
| Boss | 5–7/12 | |

Stellschrauben in dieser Reihenfolge: Gegner-Startenergie, eigene Startenergie,
Persönlichkeit, erst dann die Karte. Viele „offen“ heißt: Zellen wechseln ständig
den Besitzer – weniger, etwas größere Zellen. Sternzeit = Ø Siegzeit von
`medium` × 1,2, auf 10 s gerundet.

## 5. Prüfen

`npm test` (Gültigkeit, Mindestabstand, Sägezahn, Freischaltung alter Stände),
`npm run build`, `npx playwright test --trace off`, dann die Karte ansehen.


## Halten-Level

Die Haltezeit gilt für beide Seiten: Hält der Gegner die Zielzellen bis zum Ende, verliert der Spieler. Halten-Level sind deshalb ein Wettlauf um die Zielzelle. Liegt sie gleich weit von beiden Startzellen, kippt die Siegquote schon bei wenigen Energiepunkten Unterschied beim Gegner; mit 24 Seeds simulieren und in Schritten von 1–2 Energie abstimmen.
