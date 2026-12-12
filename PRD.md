# Tendril – Product Requirements Document (PRD)

Stand: 6. Dezember 2026 · Config-Version `tendril-2026.12.4` · Details zu Regeln und Technik: [PLAN.md](PLAN.md)

## 1. Projektziel

**Tendril** ist ein mobil-optimiertes 2D-Echtzeit-Strategiespiel im Genre „Node Capture“: Zellen sammeln
Energie, verbinden sich über Tentakel und erobern so neutrale und gegnerische Zellen. Gespielt wird im
Browser (Web-App, später auch als App über Capacitor), bedient mit einem Finger im Hochformat.

Das Projekt verfolgt zwei Ziele:

1. **Ein eigenständiges, gut spielbares Spiel** mit kurzen Matches (1–3 Minuten), klaren Regeln, eigenem
   Namen und eigenem Look. Nur die Genre-Mechanik ist angelehnt; es ist keine Nachbildung eines
   bestehenden Spiels (kein Name, keine Grafik, keine Levels von Vorbildern).
2. **Ein wiederverwendbares Meta-Game-Framework** (`src/core-framework/`), das Progression, Telemetrie,
   Schwierigkeit, Monetarisierung, Balancing und Debug-Werkzeuge spielneutral bereitstellt. Tendril ist
   das erste Spiel darauf; weitere Spiele sollen es ohne Änderungen nutzen können.

### Erfolgskriterien

| Bereich | Kriterium |
|---|---|
| Spielgefühl | Flüssig mit 60 Hz auf aktuellen Smartphones, keine Browser-Gesten (Scrollen, Zoomen) im Spiel |
| Schwierigkeit | Siegquoten im Zielbereich: Leicht 85 %, Mittel 70 %, Schwer 55 %, Mini-Boss 45 %, ganzer Run 30 % |
| Bindung | Sofort-nochmal-Rate, Rückkehr-Quote und Matches je Sitzung steigen von Version zu Version (A/B über `configVersion`) |
| Fairness | Monetarisierung ohne Stärkevorteil (nur Kosmetik und Bequemlichkeit) |
| Qualität | Alle Unit- und E2E-Tests grün in der CI bei jedem Push |
| Architektur | Framework importiert nie aus einem Spiel (per Test abgesichert) |

## 2. Zielgruppe und Plattform

- Gelegenheits- und Strategie-Spieler auf dem Smartphone, kurze Sitzungen unterwegs
- Primär iPhone/Android im Hochformat, Desktop-Browser als Nebenplattform
- Hosting auf Vercel, Repository bleibt privat; später App-Stores über Capacitor

## 3. Grundsätze

- **Datenschutz:** Telemetrie bleibt auf dem Gerät, keine persönlichen Daten, kein Upload. Eine Cloud-Anbindung
  kommt erst später und nur mit Einwilligung.
- **Mensch entscheidet:** Automatische Systeme (AutoBalancer) schlagen vor, wenden aber nichts selbst an.
- **Unsichtbare Hilfe:** Die anpassende Schwierigkeit ist für Spieler nicht sichtbar und ändert keine Regeln.
- **Kleine, messbare Schritte:** Jede Balancing-Änderung bekommt eine eigene Config-Version und ist zurücknehmbar.
- **Etappenweise Entwicklung:** Jeder Punkt wird geplant, freigegeben, umgesetzt, getestet und berichtet.

## 4. Kern-Gameplay (umgesetzt)

| Thema | Anforderung |
|---|---|
| Energie | 0–100 pro Zelle; eigene Zellen regenerieren 1–3/s, neutrale nicht |
| Stufen | Tentakel-Kapazität 0/1/2/3 ab 10/40/80 Energie; Radius wächst mit der Energie |
| Verbinden | Ziehen von Zelle zu Zelle; Ausfahren kostet Energie, Reichweiten-Vorschau beim Ziehen |
| Fluss | Jede Verbindung sendet 1–3 Energiepunkte/s; +1 bei eigener, −1 bei fremder Zelle; Überlauf wandert weiter |
| Kollision | Gegnerische Verbindungen treffen sich in der Mitte, Punkte löschen sich paarweise aus |
| Cut | Wischen durch eine Verbindung: der vordere Teil schießt als Stoß ins Ziel |
| Übernahme | Ausgehende Tentakel ziehen sich zurück, Energie geht an den neuen Besitzer |
| Sieg/Niederlage | Eine Seite hat keine Zelle mehr |
| Zelltypen | Normal, Brutzelle (doppelter Fluss), Bollwerk (halber Schaden) |
| Gegner-KI | Bewertungsfunktion mit Presets Leicht/Mittel/Schwer (Bedenkzeit, Aggression, Verteidigung, Bündeln, Cuts) |
| Feedback | Pulsierende Zellen, Partikel, Screen-Pulse, prozeduraler Sound mit steigender Kombo-Tonhöhe, Haptik |
| Tutorial | Animierte Hand in Level 1 |

## 5. Spielmodi (umgesetzt)

- **Kampagne:** 3 handgebaute Levels („Erster Kontakt“, „Zange“, „Netzwerk“) mit steigender Schwierigkeit,
  Bestzeiten und Freischaltung des nächsten Levels.
- **Run-Modus mit Fähigkeiten-Drafting:** ab Level 1 frei; 4 Stufen auf erzeugten, punktsymmetrischen Karten
  (Normal → Normal → Mini-Boss → Machtprobe). Nach jedem Sieg 1 aus 3 von 14 Fähigkeiten, 4 Seltenheiten
  (60/27/10/3 %), Pity-Timer, Synergien über Tags (Speed, Cut, Abwehr, Energie). Run-Stand übersteht Neustarts.

## 6. Meta-Game-Systeme

Reihenfolge nach Priorität. ✅ = fertig, getestet und in der CI grün.

| # | Punkt | Status | Inhalt |
|---|---|---|---|
| 1 | Fundament | ✅ | Trennung Framework/Spiel, typisierter Event-Bus, `game.config.json` mit Feature-Flags und `configVersion`, versionierter Speicherstand mit Migrationen (aktuell Schema v6), Screen-Pulse, Kombo-Tonhöhe |
| 2 | Telemetrie | ✅ | Alle Bus-Events lokal mit Sitzung und Config-Version (Ringpuffer 5000), Kennzahlen: Siegquote, Abbruchrate, Sofort-nochmal, APM, Rückkehr-Quote, je Level und je Config-Version; Drafting-Auswertung (Pick-Rate, Run-Siegquote je Fähigkeit). Cloud-Schnittstelle vorbereitet, ohne Upload |
| 3 | Runs + Drafting | ✅ | siehe Abschnitt 5 |
| 4 | Doppelte Progression | ✅ | XP für Sieg, Niederlage, Übernahmen, schnellen Sieg, Erstabschluss. Run-Level (Aufstieg = Reroll-Marke) und Konto-Level (schaltet Farben, Fähigkeiten und Zelltypen frei). Endbildschirm hebt den Balken hervor, der am nächsten an 100 % ist |
| 5 | Debug-Dashboard | ✅ | Nur im Testmodus (Entwickler-Build oder `?debug`); Drei-Finger-Tipp oder Taste `^`. Reiter: Telemetrie, AutoBalancer, Config & Cheats (Sieg/Niederlage erzwingen, XP, Freischaltungen, Regeln und Feature-Flags live), Monetarisierung |
| 6 | Schwierigkeit (DDA) | ✅ | Unsichtbare Spielstärke-Schätzung aus Ergebnis, Matchdauer und APM; Gegner ±20 % (Bedenkzeit, Aggression); nach 2 Niederlagen Gegner 12 % langsamer; Wellen in der Kampagne (+10 % nach 3 Siegen, danach −8 %) |
| 7 | Monetarisierung (simuliert) | ✅ | Belohnungs-Werbung (+50 % XP, Gratis-Reroll, zweite Chance im Run); Spielwährung „Sporen“ für Kosmetik (Farben, Ranken-Muster) und im Tab Evolution für XP (+100 XP für 60, doppelte XP für 5 Matches für 100), Pakete 1,99 €/4,99 €; VIP-Pass 4,99 €/Monat (Belohnungen ohne Werbung, täglich 50 Sporen, Gold-Farbe, Abzeichen). Alles simuliert, keine echten Zahlungen |
| 8 | AutoBalancer | ✅ | Vergleicht Siegquoten mit den Zielquoten. Datenquellen: Telemetrie der aktuellen Config-Version (Vorrang), sonst Simulation im Browser mit Ersatzspieler-KI. Vorschläge erst ab 20 Matches und mehr als 5 Prozentpunkten Abweichung, in kleinen Schritten, mit Begründung, Unsicherheit und geschätzter Wirkung. Stellschrauben: Gegner-Startenergie und KI-Tempo je Level/Run-Stufe, Stärke je Fähigkeit; Grundregeln tabu. „Anwenden“ erzeugt eine neue A/B-Version, Zurücknehmen und Zurücksetzen jederzeit möglich |
| 9 | KI, Arena, Ligen, Bestenliste | 🚧 Teil 1 (KI mit 6 Gewichten) fertig | siehe Abschnitt 7.1 |
| 10 | Tutorial & Level-Vielfalt | ✅ alle 6 Etappen fertig | siehe Abschnitt 7.2 |
| 11 | Evolution (Fähigkeiten verbessern) | ✅ | siehe Abschnitt 6.1 |

### 6.1 Evolution

- **Punkte:** Jeder Konto-Levelaufstieg gibt 1 Evolutionspunkt. Tab „Evolution“ (dritter von links, DNA-Symbol, Zähler bei freien Punkten) mit sechs Werten, je bis Stufe 10: Regeneration (+2,5 % Nachladen), Schlagkraft (+8 % Schaden), Strömung (+10 % Punkttempo, +2 % Fluss), Wachstum (+8 % Wachstum, −4 % Kosten), Membran (−6 % erlittener Schaden, höchstens −70 %), Schnitt (+12 % Stoß beim Kappen). Gleich viele Punkte in einem Wert wirken in der Simulation etwa gleich stark.
- **Neu verteilen:** per Belohnungs-Werbung (VIP ohne Werbung), sobald etwas verteilt ist.
- **Gegner wachsen mit:** Kampagnen-Gegner haben die Soll-Stufe E(n) des Levels, gleichmäßig auf alle Werte verteilt; Werte der Gegner werden nicht angezeigt. E(n) = Evolutionspunkte bei `xpPerLevel × (n−1) × Härte(n)` Konto-XP; Härte steigt ab Level 6 über 50 Level linear von 1 auf 1,5 (alles in `game.config.json` → `evolution`). Ergebnis: Level 2 Stufe 1, Level 8 Stufe 4, Level 16 Stufe 8, Level 24 Stufe 11 …
- **Sperre:** Ohne Evolution sind die ersten Level schaffbar, spätere praktisch nicht (Simulation, mittlere Ersatzspieler, 8 Seeds: mit Soll-Stufe ab E ≥ 11 69 % Siege, 3 Punkte darunter 57 %, ganz ohne 16 %; E 6–10: 69 % / 53 % / 23 %). Die schwierigkeitsangepasste Erleichterung (DDA) greift nicht, solange der Spieler unter der Soll-Stufe liegt – Aufholen geht nur über XP.
- **Mehr XP:** Level wiederholen, Runs (dort haben Gegner genau die Stufe des Spielers), Werbe-Bonus, XP gegen Sporen, doppelte XP für die nächsten 5 Matches (Niederlagen zählen mit, Käufe verlängern).
- **Anzeige:** Levelauswahl „Empfohlen: Evolution N“ (rot, wenn darunter), Niederlagen-Tipp „Dir fehlen X Evolutionspunkte …“, Ergebnis meldet „Konto-Level N erreicht! +1 Evolutionspunkt“.

## 7. Ausstehende Punkte

### 7.1 Punkt 9 – noch zu planen (bewusst „später“)

Für jeden Teil gilt: erst Planung mit Fragen und Freigabe, dann Umsetzung.

| Teil | Ziel | Offene Fragen |
|---|---|---|
| **KI mit 6 Gewichten** ✅ | Sechs Gewichte je 0–100 %: Expansion, Angriff, Verteidigung, Bündeln, Schneiden, Risiko. 50 % ist neutral (verhält sich exakt wie das Schwierigkeits-Preset); ausgeprägte Werte schalten Taktiken an oder ab. Fünf feste Persönlichkeiten: ⚖ Ausgewogen, 🌱 Sammler, ⚔ Stürmer, 🛡 Festung, ✂ Schlitzer. 27 Kampagnen-Level haben per Simulation passende Persönlichkeiten (Einführungslevel bleiben ausgewogen); Runs mischen ab Stufe 2 (in Stufe 3 ohne Stürmer/Schlitzer). Anzeige: Levelkarte, Weiter-Karte und Ansage beim Matchstart. Der AutoBalancer dreht weiter nur an Energie und Tempo | entschieden: feste Persönlichkeiten; Gewichte keine AutoBalancer-Stellschraube; für Spieler sichtbar |
| **KI-Arena** | KIs mit verschiedenen Gewichten spielen gegeneinander, um starke und abwechslungsreiche Gegner zu finden | **Noch unklar, ob Fähigkeiten in der Arena gelten.** Für Spieler sichtbar (Zuschauen/Wetten) oder nur internes Werkzeug? |
| **Ligen** | Spieler steigen in Ligen auf und ab (Saison-Rhythmus), als langfristiges Ziel | Grundlage: Kampagne, Runs oder eigener Wettkampfmodus? Saisonlänge? Belohnungen (nur Kosmetik)? Braucht ein Backend |
| **Bestenliste** | Vergleich mit anderen (Bestzeiten, Run-Erfolge, Liga-Punkte) | Global, Freunde oder beides? Schutz vor Schummeln? Datenschutz (Pseudonym, Einwilligung) |

### 7.2 Punkt 10 – Tutorial & Level-Vielfalt (geplant, Antworten liegen vor)

**Tutorial**
- Level 1 wird ein geführter Ablauf in Mini-Schritten ohne Textfenster: verbinden → neutrale Zelle erobern →
  schneiden → angreifen; der nächste Schritt startet erst nach Erfolg
- Tipps im passenden Moment (z. B. Schneiden beim ersten Angriff, Stufen-Ringe bei 40 Energie, neues Element
  beim ersten Auftauchen), Überspringen-Button, Tipp nach 2 Niederlagen in Folge
- Telemetrie `tutorial_step` je Schritt; Abbruchkurve im Debug-Dashboard

**Hindernisse** (Tentakel sind gerade Linien → Schnitt-Test; die KI nutzt dieselbe Prüfung)

| Hindernis | Wirkung |
|---|---|
| Zellwand | Tentakel können nicht hindurch |
| Säurezone | zehrt Energie aus Tentakeln, die sie kreuzen |
| Membran | nur in eine Richtung durchlässig |
| Nebel | Energie fremder Zellen verborgen, bis man angrenzt |

**Neue Zelltypen** (zusätzlich zu Brutzelle und Bollwerk)

| Zelle | Wirkung |
|---|---|
| Mitochondrium | regeneriert sehr schnell, fährt selbst keine Tentakel aus (reiner Versorger) |
| Zellkern | geht er verloren, ist das Match verloren |
| Synapse / Relais | leitet Energie verlustfrei weiter, Tentakel von ihr aus kosten weniger |
| Lysosom | platzt bei Übernahme und schadet den Nachbarn |

**Kampagne**
- 5 Kapitel à 8 Level, das letzte jeweils ein Boss-Level (~40 Level, kapitelweise gebaut). Je Kapitel:
  neues Element gefahrlos einführen → vertiefen → mit Bekanntem kombinieren → Boss
  1. Grundlagen (enthält die bisherigen 3 Level) · 2. Zellwände & Mitochondrien · 3. Säure & Synapsen ·
  4. Membran & Lysosom · 5. Nebel & Zellkern
- Level-Ziele: alle Gegner erobern (Standard), Zellkern schützen/zerstören, markierte Zellen 30 s halten, überleben
- 3 Sterne je Level: Sieg · Zielzeit · Zielzeit und wenige Verluste. Sterne geben XP/Sporen und öffnen Boss-Level
- Speicherstand-Migration: bisheriger Fortschritt bleibt erhalten (alte Level = Kapitel 1)

**Run-Modus:** Elemente erscheinen auf Run-Karten, sobald sie in der Kampagne eingeführt wurden – immer
gespiegelt, damit es fair bleibt.

**Qualität:** Jedes neue Element bekommt Unit-Tests, KI-Unterstützung, Simulation und AutoBalancer-Ziele.

**Umsetzung in Etappen (je mit Stopp):**
1. ✅ Tutorial, Tipps, Überspringen, Abbruch-Messung (4 Mini-Schritte mit Zeitgrenzen 60/30/25/25 s, Gegner wartet bis zum Angriff; 5 einmalige Tipps: Stufen, Angriff, Überlauf, Brutzelle, Bollwerk; 5 Strategie-Tipps nach Niederlagen; Events `tutorial_step`, `tip_shown`; Speicherstand v7)
2. ✅ Level-Ziele und 3 Sterne, Kapitel-Struktur und Speicherstand-Migration, Kapitel 1 auf 8 Level erweitern (neu: 4 Brückenkopf – Halten, 5 Gabelung, 6 Belagerung – Überleben 1:10, 7 Zwei Gipfel – 2 Zellen halten, 8 Mutterzelle – Boss ab ★ 10; Sterne: Sieg · Zielzeit bzw. Zellen am Ende · höchstens n Verluste, je neuer Stern +10 XP; Speicherstand v8 rechnet alten Ständen Sterne nach Bestzeit an; Ziel „Zellkern schützen“ folgt mit dem Zellkern in Etappe 6)
3. ✅ Zellwand + Mitochondrium, Kapitel 2 (Zellwand: feste Wandstücke, keine Verbindung führt hindurch, auch nicht für die KI; Mitochondrium: regeneriert 2,5×, verbindet sich nur mit eigenen Zellen und greift nie an – wird das Ziel erobert, zieht es die Verbindung zurück; Kapitel 2 „Zellwände & Mitochondrien“ mit 8 Leveln 9–16 inkl. Boss „Kraftwerk-Kern“, frei nach dem Boss von Kapitel 1; Level 9 und 10 führen gefahrlos ein, je ein einmaliger Tipp; ein kurzer Hinweis erklärt abgelehnte Verbindungen; Runs bekommen gespiegelte Wandpaare ab Level 9 und Mitochondrien ab Level 10; per Simulation abgestimmt)
4. ✅ Säurezone + Synapse, Kapitel 3 (Säurezone: runde gelbgrüne Flecken; Punkte, die sie durchqueren, werden anteilig zersetzt – je länger der Weg durch die Säure, desto mehr, höchstens 80 %; die KI rechnet den Verlust ein; Synapse: schnelles Relais – ihre Punkte laufen doppelt so schnell, ankommende eigene Punkte leitet sie sofort weiter, selbst regeneriert sie nur halb so schnell; Kapitel 3 „Säure & Synapsen“ mit 8 Leveln 17–24 inkl. Boss „Nervenknoten“, frei nach dem Boss von Kapitel 2; Level 17 und 18 führen gefahrlos ein, je ein einmaliger Tipp; Runs bekommen gespiegelte Säureflecken ab Level 17 und Synapsen ab Level 18; per Simulation abgestimmt)
5. ✅ Membran + Lysosom, Kapitel 4 (Membran: violettes Band mit Pfeilen, Verbindungen wachsen nur in Pfeilrichtung hindurch, in Gegenrichtung blockt sie wie eine Wand – auch für die KI, mit eigenem Hinweis; Lysosom: Zelle mit orangem Warnring, platzt bei der Übernahme und nimmt allen Zellen im Umkreis 280 je 15 Energie (mindestens 1 bleibt), auch eigenen und neutralen, danach eine gewöhnliche Zelle; die KI meidet Lysosomen neben eigenen Zellen und sucht sie neben fremden; Kapitel 4 „Membran & Lysosom“ mit 8 Leveln 25–32 inkl. Boss „Membranfestung“, frei nach dem Boss von Kapitel 3; Level 25 und 26 führen gefahrlos ein; Runs bekommen gespiegelte Membranpaare ab Level 25 (die eigene lässt hinaus, nicht herein) und Lysosomen ab Level 26; per Simulation abgestimmt)
6. ✅ Nebel + Zellkern, Kapitel 5 (Nebel: graue, treibende Schwaden; fremde Zellen darin erscheinen nur als gestrichelter Umriss mit „?“, bis eine eigene Zelle höchstens 320 entfernt ist, gegnerische Tentakel aus verborgenen Zellen sind unsichtbar, Halten-Ziele bleiben sichtbar; die KI sieht alles; Zellkern: doppelte Hülle mit Poren, nimmt 70 % Schaden, hält höchstens 2 Verbindungen; fällt der des Spielers, ist das Match sofort verloren, erobert der Spieler einen gegnerischen, sofort gewonnen; neue Ziele „Zellkern schützen“ (🛡) und „Zellkern zerstören“ (◉) mit HUD-Anzeige; Kapitel 5 „Nebel & Zellkern“ mit 8 Leveln 33–40 inkl. Finale „Urkern“ (Nebel, Wände und Säure), frei nach dem Boss von Kapitel 4; Level 33 und 34 führen gefahrlos ein; Runs bekommen ab Level 33 ein gespiegeltes Nebelpaar, Zellkerne bleiben der Kampagne vorbehalten; per Simulation abgestimmt)
7. ✅ Kapitel 1 auf 24 Level (Dezember 2026, von Hand gebaut, per Simulation abgestimmt). 16 neue Level (IDs 1001–1016) zwischen den 8 alten; alte IDs bleiben (Speicherstände, Telemetrie, Balancing), angezeigt wird die Position (Mutterzelle ist jetzt Level 24, Kapitel 2 beginnt bei 25). Aufbau in vier Blöcken à 6 nach Einführen · Entwickeln · Wendung · Meisterschaft, jeder Block mit Prüfung und Verschnaufpause (Sägezahn). Abwechslung nur mit normalen Zellen über Zellgröße, Abstände, Anordnung (Inseln, Ring, lange Mitte, Flanken), 1–3 Gegner, Persönlichkeit und Ziel; pro Level möglichst ein neuer Hebel. Boss-Sterne je Kapitel (Kapitel 1: ★ 30 von 69, die anderen weiter ★ 10). Geschaffte Level bleiben offen, wenn davor neue eingefügt werden; „Weiter“ und das aktuelle Level zeigen auf die vorderste offene Stelle. Leitfaden für die übrigen Kapitel in `.claude/skills/tendril-levels`. Offen: Kapitel 2–5 ebenso auf je 24 Level.
8. ✅ Hilfen, die das Spiel anhalten (Dezember 2026). Das Tutorial in Level 1 läuft bei jedem Start von Level 1. Bei Verbinden, Kappen und Angreifen steht das Spiel still (keine Zeit, keine Energie, kein Gegner), bis der Spieler die Handlung ausführt; beim Erobern läuft es, nach dem Kappen kurz, bis der Energiestoß ankommt. Gestrichelte Führungslinien für Verbinden und Kappen sind ständig sichtbar, dazu die animierte Hand. Neue Objekte (Zellwand, Mitochondrium, Säure, Synapse, Membran, Lysosom, Nebel, Zellkern, Brutzelle, Bollwerk) erklärt eine Karte „Neu“ mit „Verstanden“; solange sie offen ist, steht das Spiel, und das Objekt pulsiert mit gestricheltem Ring. Im Einführungs-Level erscheint sie bei jedem Start, sonst beim ersten Kontakt (auch in Runs); mehrere neue Objekte nacheinander.
9. ✅ Halten gilt für beide Seiten (Dezember 2026). Die Haltezeit zählt für jede Partei, der alle markierten Zellen gehören; ein Besitzwechsel setzt sie zurück. Hält der Gegner bis zum Ende, ist das Match verloren. Das HUD warnt rot „⚠ Gegner hält: x/y s“, der Fortschrittsbogen am Ziel erscheint in der Farbe des Halters. Ist die Zeit erreicht, schwillt die Zielzelle leuchtend an und explodiert: Je Zelle der Gegenseite fliegt ein Geschoss im Bogen, beim Aufschlag wird die Zelle ausgelöscht (neutral, 0 Energie), dann ist das Match entschieden. Während der Explosion (ca. 1,5 s) steht das Spiel, die Spielzeit für die Sterne läuft nicht. Nach einer Niederlage durch Halten erklärt ein Tipp, wie man die gegnerische Uhr stoppt. Die Halten-Level 4, 10, 21, 29 und 38 sind neu abgestimmt (schwächerer Gegner, Bestzeiten neu).

**Nachträge aus dem Feedback zu Etappe 2:**
- ✅ Ruhiges Bild: feste Reserve unten für Hinweise, das Spielfeld springt nicht mehr.
- ✅ Getrennte Gegner: bis zu 3 Gegnerfraktionen (Rot, Orange, Braun), je mit eigener KI; sie kämpfen auch gegeneinander (aber lieber gegen den Spieler). Zange und Gabelung nutzen zwei Gegner (per Simulation auf ~70 % Siegquote abgestimmt).
- ✅ Übermacht-Balken unter dem HUD: ein farbiges Segment je Partei, Breite = Anteil an allen Punkten (Energie in Zellen + Tentakeln; neutrale Zellen zählen nicht).

### 7.2b Menü und Shop (Variante A gewählt) ✅

Aus sieben Mockups (Menü A–D, Shop A–C) gewählt: **Menü A** und **Shop A**.
- Startseite mit fester Tab-Leiste unten: Start · Level · Shop · Profil (Shop nur mit Monetarisierung).
- Kopfzeile auf allen Tabs: Konto-Level-Ring (VIP: goldener Ring mit Abzeichen), XP-Balken, Sporen-Knopf (öffnet die Sporen-Pakete), Zahnrad → eigene Seite „Einstellungen“ (Sound, Vibration als Schalter; nicht in der Tab-Leiste).
- Start: „Weiter“-Karte mit Mini-Karte des Levels, Ziel, Sternen und großem Spielen-Knopf (erstes offenes ungeschafftes Level, sonst fehlende Sterne zum Nochmal-Spielen); Kacheln Kapitel-Fortschritt und Run; nächste Belohnung.
- Level: Levelpfad nach Menü B – Kapitel 1 unten, die Level schlängeln sich bis zum Boss von Kapitel 5 nach oben; Kapitel-Banner mit Sternen, geschaffter Weg in Spielerfarbe, Knoten geschafft (mit Sternen) / aktuell (groß, Halo, Sprechblase mit Ziel, Schwierigkeit, Gegner) / gesperrt / Boss (gestrichelt rot, „ab ★ 10“). Beim Öffnen springt die Ansicht zum aktuellen Level; Knopf „Zum aktuellen Level“. Tippen wählt ein Level, das Blatt unten zeigt Sterne, Bestzeit, Ziel, Gegner und „Spielen“ bzw. den Sperrgrund. Darunter die Run-Karte. Ergebnis → „Levelauswahl“ öffnet diesen Tab.
- Shop: VIP als Top-Angebot, Bereiche Farben / Ranken / Sporen, Kacheln mit Vorschau im Spielstil; Sporen-Pakete mit Preis-Anker „Bester Wert · +20 %“.
- Profil: Konto-Level, Statistik (Level, Sterne, Run-Rekord), Farbwahl.

### 7.2c Expertenrunde Menü & Look (Dezember 2026)

Drei Agents (UX, Visual, Markt/Retention) haben Menü und Look analysiert und diskutiert. Beschlossen: Paket 1 + 2 zuerst, danach Umbau auf die Tabs **Kampagne · Run · Sammlung**; Parteifarben bleiben vorerst Teal/Rot; Telemetrie bleibt lokal.

- ✅ **Paket 1 – Navigation:** Im Spiel nur noch der Pause-Knopf (kein Menü/Neustart im HUD). Pause mit Weiter, Neustart und „Zur Levelauswahl“ (beides mit Rückfrage) sowie Sound/Vibration. Zurück-Taste/-Geste: Rückfrage schließen → Pause → Startseite (verlässt nicht mehr die App). Ergebnis: Sterne oben, XP als Summe mit aufklappbaren Details, Aktionen fest unten (Nächstes Level; Nochmal + Levelauswahl), Werbung nur als kleiner Chip darunter. „Levelauswahl“ führt überall in den Level-Tab. Sporen-„+“ erst ab Konto-Level 3, VIP-Pass am Ende des Shops. Kopfzeile deckend; „Zum aktuellen Level“ nur, wenn es aus dem Bild ist.
- ✅ **Paket 2 – Lesbarkeit:** Besitz auch ohne Farbe erkennbar: neutrale Zellen fast farblos, Gegner mit Mikrovilli (Stiele mit Köpfchen), Spieler mit glatter Doppelmembran. Energiezahlen größer mit Kontur. Alle Spielerfarben liegen im kühlen Band (Grün–Blau), weit weg von den Gegnerfarben (Indigo → Blau, Bernstein → Eisblau, Pflaume → Lagune, Gold → Saphir; per Test abgesichert).
- ✅ **Belohnungssequenz:** Sterne erscheinen nacheinander mit Ton, XP und Sporen zählen hoch, Sporen fliegen zur Geldbörse (respektiert „Bewegung reduzieren“).
- ✅ **Tages-Inhalte (Speicherstand v9):** Tages-Run mit festem Seed und einem Modifikator des Tages für alle Parteien, beliebig oft spielbar, +100 Sporen einmal pro Tag für den ersten geschafften Lauf. Drei Tagesziele (z. B. „Erobere 30 Zellen“, „Schaffe 1 Stufe im Tages-Run“) mit Sporen und +50 Bonus für alle drei. Serie zählt ab dem ersten geschafften Ziel des Tages; ein verpasster Tag wird verziehen (Schutztag), erst zwei verpasste Tage beenden sie. Alles lokal nach Gerätedatum.
- ✅ **Tabs Kampagne · Run · Sammlung:** Kampagne ist die Startseite (Heute-Leiste mit Serie und Zielen, nächste Freischaltung, Levelpfad). Run-Tab erst ab Konto-Level 3 (oder wenn schon ein Run lief) mit Tages-Run und freiem Run. Sammlung: Konto, Statistik und Bereiche Kosmetik / Shop / Atlas (Zelltypen und Gegner werden mit der ersten Begegnung aufgedeckt). Einstellungen über das Zahnrad.
- ✅ **Erststart:** Ohne Fortschritt startet die App direkt in Level 1 mit Tutorial.
- ✅ **Look-Grundlage:** Display-Schrift Baloo 2 (OFL, im Bundle, nur lateinischer Zeichensatz, ~33 kB) für Überschriften, Knöpfe, Zahlen und die Energiezahlen auf dem Spielfeld; Fließtext bleibt in der Systemschrift. Eigene SVG-Symbole im Strichstil statt Emoji (Gegner-Typen, Ziele, Serie, Sporen, Reroll, Werbung, Tipp) – das Zeichen bleibt unsichtbar im Text für Vorlesen und Tests. Knöpfe mit fester Unterkante, die beim Drücken einsinkt.
- ✅ **Palette „Präparat“** (aus drei Mockup-Varianten gewählt): Agar-Beige als Nährboden, Erobern = Einfärben. Spieler Methylenblau (Standard-Skin), Gegner Fuchsin, Safranin und Bismarckbraun, neutrale Zellen „ungefärbt“ hell. Jede Farbe hat genau eine Rolle: Gold nur für Sterne und Serie, Sporen und Belohnungen in Kristallviolett, Rot/Magenta nur für Gegner. Alle Oberflächenfarben laufen über CSS-Tokens (`--bg`, `--surface`, `--ink`, `--neutral`, `--gold`, `--currency` …). Ein Test prüft Textkontraste (≥ 4,5:1), weiße Schrift auf Spieler- und Gegnerfarben und die Unterscheidbarkeit von Spieler und Gegnern bei Protanopie, Deuteranopie und Tritanopie; deshalb wurden die grünen Skins durch Blaugrün ersetzt (Moos → Türkis, Wald → Tiefsee, Indigo → Petrol).
- Raster und Schriftskala: alle Abstände auf 8 Raster-Tokens (`--sp-*`, 2–24 px), alle Schriftgrößen auf 11 Stufen (`--text-*`, 11–44 px). Fokusring, Hover nur bei Maus, ausbalancierte Überschriften, Zahlen mit Tausenderpunkt; kurze Bildschirme verdichten das Ergebnis.
- UI-Leitfaden als Projekt-Skill `.claude/skills/tendril-ui`: Farbrollen, Raster, Schrift, Icons, Buttons, Bewegung, Prüfschritte.
- Kampagnenkarte als Körperreise: je Kapitel ein Gewebe als Hintergrund (Zellkultur, Muskel, Darm mit Nervengeflecht, Leber, Gehirn), Membran an jedem Kapitelwechsel, Level als Zellen (ungefärbt = gesperrt, Methylenblau = geschafft, Magenta-Membran = Boss), Pfad als Perlenkette bzw. gefärbte Ranke, pulsierendes aktuelles Level. Gewebebilder als WebP (zusammen ca. 130 kB) in `src/games/tendril/assets`.

### 7.3 Weitere offene Punkte

| Punkt | Beschreibung |
|---|---|
| Multiplayer (Framework `multiplayer/`) | Geplantes Framework-Modul; Voraussetzung für echte Ligen-Duelle |
| Echte Monetarisierung | Simulierte Anbieter durch echte ersetzen (z. B. AdMob für Werbung, App-Store-/Play-Käufe); Schnittstellen `AdProvider`/`StoreProvider` sind vorbereitet |
| Cloud-Telemetrie | Upload nur mit Einwilligung; Schnittstelle vorhanden, Umsetzung offen |
| Cloud-Speicherstand | `CloudSaveAdapter`-Schnittstelle vorhanden, Umsetzung offen |
| Capacitor-App | `base: './'` ist gesetzt; App-Projekte für iOS/Android einrichten und testen |
| Balancing mit echten Daten | Erste Simulation: Ersatz-KI gewinnt alle Kampagnen-Level zu 100 % (Ziel 85/70/55 %), Mini-Boss nur 15 % (Ziel 45 %). Kampagne erst mit echten Matches nachjustieren; Mini-Boss-Vorschlag prüfen |
| Vercel-Import (manuell) | Repository einmalig in Vercel importieren und die Vercel-GitHub-App für das private Repo freigeben |
| Test auf echtem iPhone (manuell) | Safari respektiert `overscroll-behavior` nicht zuverlässig; Gesten, Haptik und Sound auf echtem Gerät prüfen |

## 8. Nicht-funktionale Anforderungen

- **Technik:** Vite, TypeScript (strict), Canvas 2D, keine Game-Engine. Fester 60-Hz-Simulationstakt, Rendering
  entkoppelt, Weltkoordinaten 1000×1600 mit Letterbox-Skalierung, keine Allokationen pro Frame.
- **Mobile:** keine Browser-Gesten auf dem Spielfeld, `100dvh`, Safe-Area-Ränder, große Touch-Ziele.
- **Speicherstand:** versioniert mit Schritt-Migrationen, alte Stände bleiben lesbar.
- **Konfiguration:** alle Balancing-Werte in `game.config.json`; lokale Overrides werden typgeprüft übernommen.
- **Tests:** Vitest für Regeln, Engine, KI, Framework-Module; Playwright-E2E im iPhone- und Desktop-Viewport;
  Simulation per `npm run simulate`. CI (GitHub Actions) bei jedem Push.
- **Debug-Werkzeuge** nur im Testmodus, nie im normalen Spiel sichtbar.

## 9. Design

- Spielfeld: ruhige, helle Fläche `#f7f4ee` ohne Raster, Muster oder Gegenstände; Spieler Methylenblau `#2563a8`
  (Skins wählbar), Gegner Rot `#b8235a`, Orange `#d9622b`, Braun `#7c4a1e`, Neutral `#857966`
- Zellen im Stil gefärbter Präparate unter dem Lichtmikroskop (`render/cell-art.ts`, Vorlagen in `docs/design-prompts`): durchscheinende Membran, Körnchen und Bläschen, ruhige Mitte für die Zahl. Jeder Typ hat eine eigene Silhouette: Normal rund, Mitochondrium längliche Kapsel mit Cristae, Synapse Nervenzelle mit Dendriten, Lysosom kleines Bläschen mit orangem Schein, Zellkern mit Porenkranz und Kernkörperchen, Brutzelle mit Tochterknospen, Bollwerk mit dicker geschichteter Wand. Jede Variante wird einmal vorgezeichnet und nur skaliert.
- Bosse (`boss` an der Zelle, nur Darstellung): 1,7× so groß (mindestens Radius 80), 2–3 Membranschichten, eigene Grafik und Tönung – Mutterzelle mit Tochterknospen, Kraftwerk-Kern als riesiges Mitochondrium, Nervenknoten mit langen Dendriten, Membranfestung mit vieleckiger Schichtwand (violett), Urkern mit dreifacher Kernhülle (rotbraun). Erobert tragen sie die Spielerfarbe. Die Regeln folgen weiter dem Zelltyp.
- Kartenobjekte: Zellwand als Zellulose-Band mit verdrillten Fasern, Säure als welliger gelbgrüner Fleck mit Bläschen, Membran als violettes Lipid-Band mit hellen Winkeln, Nebel als wolkige Schwaden, Halte-Ziel als gestrichelter Ring mit leuchtendem Bogen, Schild als himmelblaue Blase, Gelähmt als dunkler gestrichelter Ring mit gelben Funken.
- Effekte: wachsende Tentakel mit hellem Bläschen an der Spitze, Energiepunkte mit Schein, Funken am Kontaktpunkt, Stoß mit Tröpfchenschweif und weißem Rand, Kettenblitz mit Seitenast, Leuchtranke doppelt leuchtend, Strömung als feine Lichtwellen, Halte-Finale mit Strahlenkranz und Leuchtspuren.
- HUD: Titelkarte mit Level und Ziel, runder Pause-Knopf, Übermacht-Balken mit Prozenten.
- Pulsierende Zellen, gerade Tentakel mit sichtbaren Energiepunkten, Partikel bei Übernahmen und Cuts
- HUD oben: Level, Neustart, Pause; Menüs mit Konto-Level, Shop und Run-Einstieg
