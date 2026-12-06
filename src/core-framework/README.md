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
| `telemetry/` | `TelemetryLogger` (alle Bus-Events lokal mit Sitzung und `configVersion`, Ringpuffer 5000, Cloud-Schnittstelle ohne Upload), `computeMetrics` (Siegquote, Abbruchrate, Sofort-nochmal-Rate, APM, Retention-Schätzung, je Level und Config-Version) |
| `platform/` | Mobile-Gesten sperren, Safe-Area messen |

Geplant (siehe PLAN.md): `progression/`, `inventory/`, `difficulty/`,
`monetization/`, `multiplayer/`.
