# core-framework

Wiederverwendbares Meta-Game-Framework. Es kennt kein konkretes Spiel: Ein Spiel meldet über
den Event-Bus nur, was passiert ist (`match_started`, `match_ended`, `player_action` und eigene
Events), und die Systeme hier reagieren darauf. Ein Test (`tests/framework/boundaries.test.ts`)
stellt sicher, dass nichts aus `src/games/` importiert wird.

| Ordner | Inhalt |
|---|---|
| `events/` | Typisierter `EventBus` (Fehler in Zuhörern werden isoliert), `CoreEvents` |
| `config/` | `ConfigStore`: Basis-Config des Spiels + geprüfte lokale Overrides, Feature-Flags, `configVersion` |
| `storage/` | `SaveStore` mit `schemaVersion`, Migrationen, Übernahme alter Schlüssel, `CloudSaveAdapter`-Schnittstelle |
| `feedback/` | Prozeduraler WebAudio-`Synth` mit Rezepten und Tonhöhe, `ComboCounter`, `Haptics` |
| `render/` | Canvas mit DPR/Letterbox, Viewport-Umrechnung, Partikel-Pool, `ScreenPulse` |
| `input/` | Pointer-Events → beliebige Gesten-Empfänger (`PointerSink`) |
| `loop/` | Fester 60-Hz-Simulationstakt, entkoppeltes Rendering |
| `telemetry/` | `TelemetryLogger` (alle Bus-Events lokal mit Sitzung und `configVersion`, Ringpuffer 5000, Cloud-Schnittstelle ohne Upload), `computeMetrics` (Siegquote, Abbruchrate, Sofort-nochmal-Rate, APM, Retention-Schätzung, je Level und Config-Version), `computeDraftStats` (Pick-Rate und Run-Siegquote je Fähigkeit), `computeTutorialFunnel` (Abbruch-Messung je Tutorial-Schritt) |
| `inventory/` | Fähigkeiten mit 4 Seltenheiten und Tags, `Inventory` (Stapel, Tag-Zählung, Synergie-Stufen), `createOffer` (1 aus n nach Gewicht, Pity-Timer), `nextPity` |
| `run/` | `RunSnapshot`: Stufen, Inventar, offenes Angebot, Run-XP und Reroll-Marken – speicherbar und geprüft |
| `debug/` | `DebugDashboard` (unteres Panel mit Reitern über dem laufenden Spiel, eigene Styles), `onThreeFingerTap`, Bausteine für Reiter (Kennzahl, Schieberegler, Schalter, Tabelle, Download) |
| `balancing/` | AutoBalancer: `suggest` vergleicht beobachtete mit Ziel-Siegquoten und schlägt kleine Änderungen an Stellschrauben vor (Mindestdaten, Toleranz, Schrittgrenze, Wilson-Spanne), `patchFromChanges` (Config-Override), `nextVersion` (A/B-Versionen) |
| `difficulty/` | DDA: Spielstärke-Schätzung (`performance`, `recordMatch`), Anpassung mit Höchstwert, Wellen und Schutz nach Niederlagen (`adjustmentFor`) |
| `monetization/` | Simuliert: Geldbörse (eine Spielwährung, Besitz, VIP, Tagesbonus), `AdProvider`/`StoreProvider` mit Test-Umsetzungen `SimulatedAds` und `SimulatedStore`, `computeMonetizationStats` |
| `progression/` | XP-Kurven (`levelInfo`, `gainXp`), `closestToNext` (welcher Balken hervorgehoben wird), Freischalt-Tabellen (`isUnlocked`, `unlocksBetween`, `nextUnlock`) |
| `util/` | Deterministischer Zufall (`createRng`, `weighted`, `pick`) |
| `platform/` | Mobile-Gesten sperren, Safe-Area messen |

Geplant (siehe PLAN.md): `multiplayer/`.
