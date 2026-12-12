---
name: tendril-ui
description: UI-Leitfaden für Tendril (src/games/tendril). Lesen, bevor Menüs, Ergebnis-, Shop- oder HUD-Oberflächen, style.css, Farben, Schriften, Icons oder Buttons geändert oder neu gebaut werden. Enthält Farbrollen, Abstands-Raster, Schriftskala, Icon- und Button-Regeln sowie spielspezifische Regeln (Daumenzone, eine Hauptaktion, Feedback-Zeiten).
---

# Tendril-UI-Leitfaden

Gilt für alles unter `src/games/tendril`. `src/core-framework` bleibt UI-frei.
Der Look ist eigenständig ("Präparat": warmes Papier, Laborfarben) und darf
keine bestehenden Spiele nachbilden.

## 1. Farben: nur Tokens, jede Farbe hat genau eine Rolle

Alle Farben stehen als Tokens in `:root` von `style.css` und für den Canvas
in `COLORS` (`render/background.ts`). Keine Hex- oder rgba-Literale in
Regeln; Abstufungen mit `color-mix(in srgb, var(--x) N%, var(--surface))`.

| Rolle | Token | Nur für |
|---|---|---|
| Spieler, Hauptaktion, Fokus | `--player` | eigene Zellen, primäre Buttons, aktive Tabs, Fokusring |
| Gegner | `--enemy`, `--enemy2`, `--enemy3` | ausschließlich Gegner; nie für Fehler- oder Warn-UI |
| Sterne, Serie | `--gold`, Text in `--gold-text` | Sterne, 🔥-Serie |
| Währung | `--currency`, `--currency-light` | Sporen, Belohnungen |
| Text | `--ink`, `--ink-2`, `--neutral` | Fließtext, Nebentext, Beschriftungen |
| Flächen | `--bg`, `--surface`, `--surface-2`, `--line`, `--line-strong` | Hintergrund, Karten, Trennlinien |

Neue Farben oder Skins nur mit grünem `tests/palette.test.ts`:
Text ≥ 4,5:1, weißer Text auf Skin/Gegner ≥ 3:1, und Unterscheidbarkeit
bei Protan/Deutan/Tritan (Spieler gegen Gegner ΔE > 18, Gegner
untereinander ΔE > 20). Skins bleiben im Blau-/Türkis-Bereich.

### Kampagnenkarte
Jedes Kapitel hat ein Gewebe (`assets/tissue-1…5.webp`, Kapitel 1 unten
Zellkultur bis Kapitel 5 oben Gehirn). Die Bilder sind vertikal gespiegelt
kachelbar, sehr blass und lassen die Mitte frei; Knoten bleiben im Korridor
(`ZIGZAG` 36–64 %). Text auf dem Gewebe braucht Kachel oder Lichthof.
Geschaffte Zellen und besiegte Bosse sind blau gefärbt, Magenta nur für
noch offene Bosse.

## 2. Abstände: Raster `--sp-*`

`--sp-0-5` 2 · `--sp-1` 4 · `--sp-1-5` 6 · `--sp-2` 8 · `--sp-3` 12 ·
`--sp-4` 16 · `--sp-5` 20 · `--sp-6` 24 px.
Jedes `padding`, `gap` und `margin` nutzt ein Token; negative Werte als
`calc(-1 * var(--sp-x))`. Feste Größen (Höhen, Radien, Icon-Maße) dürfen px
bleiben. Innerhalb einer Karte kleinerer Abstand als zwischen Karten.

## 3. Schrift: Skala `--text-*`

`2xs` 11 · `xs` 12 · `sm` 13 · `base` 14 · `md` 16 · `lg` 18 · `xl` 20 ·
`2xl` 24 · `3xl` 28 · `4xl` 36 · `5xl` 44 px. Kein Text unter 11 px.
Überschriften, Buttons, Zahlen und Tabs: `var(--display)` ("Tendril
Display", Baloo 2, Gewicht 700–800). Fließtext: Systemschrift. Canvas-Text
nutzt `DISPLAY_STACK` aus `ui/fonts.ts`. Zahlen mit `formatAmount()` aus
`shop.ts` (Tausenderpunkt), Zeiten als `m:ss`.

## 4. Icons: SVG statt Emoji

Text mit Glyphen (⚖ 🌱 ⚔ 🛡 ✂ 🔥 🎲 📺 🔒 ⏳ ◎ ◉ ✦) immer über
`richText(node, text)` aus `ui/icons.ts` setzen, nie per `textContent`.
Die Glyphe bleibt als versteckter Alternativtext erhalten, damit Tests und
Screenreader funktionieren. Neue Glyphen zuerst in `GLYPHS` anlegen.

## 5. Buttons und Bedienung

- Touch-Ziele mindestens 44 px, Hauptaktionen 52 px hoch.
- Eine Hauptaktion pro Bildschirm (`.btn.primary`), sie sitzt in der
  Daumenzone (unteres Drittel, gern `position: sticky`).
- Kantige "Bodenkante" per `box-shadow: 0 3px 0`/`0 4px 0`, `:active`
  drückt um 3 px nach unten. Kein Button ohne sichtbaren Druckzustand.
- `:focus-visible` immer mit 2-px-Ring in `--player`; nie `outline: none`
  ohne Ersatz.
- Hover nur in `@media (hover: hover)`.
- Überschriften mit `text-wrap: balance`.

## 6. Bewegung und Feedback

- Rückmeldung auf Eingaben innerhalb von 100 ms (Druckzustand, Ton, Puls).
- Belohnungen als Sequenz (Sterne → Zahlen zählen hoch → Sporen fliegen
  in die Börse), überspringbar durch Tippen.
- Jede Animation hat einen Zweig für `prefers-reduced-motion: reduce`
  (Endzustand sofort zeigen).

## 7. Prüfen vor dem Commit

1. `npx tsc --noEmit -p .` und `npm test` (inkl. Palettentest).
2. `npm run build`, dann `npx playwright test --trace off`.
3. Screenshots bei 390 × 664 (kurzer Bildschirm) und 390 × 844 ansehen:
   nichts darf unter sticky Aktionen oder die Tab-Leiste rutschen.
4. Viewport bleibt `user-scalable=no`: der Canvas braucht Pinch- und
   Doppeltipp-Gesten. Deshalb muss UI-Text ohne Zoom lesbar sein (Abschnitt 3).

## Spielfeld und Zellen

- Hintergrund im Match: eine helle, ruhige Fläche (`COLORS.background`), kein Raster, keine Gegenstände.
- Zellen malt `render/cell-art.ts` im Stil gefärbter Präparate (Vorlagen: `docs/design-prompts`). Jede Kombination aus Typ, Farbe und Besitz wird einmal vorgezeichnet und pro Bild nur skaliert und gedreht.
- Besitz ohne Farbe erkennbar halten: Spieler glatte Doppelmembran, Gegner Mikrovilli mit Köpfchen, neutral fast farblos.
- Zelltyp an der Silhouette erkennbar halten, nicht nur an einem Zeichen im Inneren. Die Mitte bleibt ruhig, dort steht die Energiezahl.
- Bosse: `boss` an der Zelle (`levels.ts`: `boss(e(...), 'mother')`). Nur Darstellung – größer über `displayRadius` (gilt auch fürs Tippen), eigene Grafik in `paintBoss`. Regeln bleiben beim Zelltyp.
- Kartenobjekte und Effekte folgen den Vorlagen 4 und 5 in `docs/design-prompts`; neue Objekte im gleichen Stil: durchscheinend, feine Struktur, ruhige Kanten, keine harten Schatten.
