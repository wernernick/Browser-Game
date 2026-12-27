# Spielesammlung

Vier Browserspiele für das Handy mit gemeinsamem Startmenü. Reines HTML, CSS und
JavaScript ohne Build-Schritt, veröffentlicht über GitHub Pages.

| Ordner | Spiel | Spielstand (`localStorage`) |
| --- | --- | --- |
| `nodeflow/` | Nodeflow mit Casino | `nodeflow-infinite-save`, `-backup` |
| `colonia-aurelia/` | Colonia Aurelia, übernommen aus `ceasar-3` (ca7dec9) | `colonia-aurelia-save`, `-backup` |
| `super-dieter/` | Super Dieter, übernommen aus `super-dieter` (9a96901) | `super-dieter-save`, `-backup` |
| `flipper/` | Flipper mit dem Tisch „Mitternachtskirmes“ | `flipper-save`, `-backup` |

`rennspiel/` ist ein Prototyp (eine Teststrecke, noch nicht im Startmenü); er speichert nur
`rennspiel-prototyp-bestzeit`.

`index.html` ist das Startmenü, die Bilder dazu liegen in `covers/`.

- **Veröffentlichen:** In der `index.html` des geänderten Spiels alle `?v=…` gemeinsam
  hochzählen und neue Module in die Import-Map eintragen. Jedes Spiel zählt für sich.
- **Speicher-Schlüssel nie umbenennen.** Sie gelten für die ganze Adresse
  `wernernick.github.io`; darum gehen Spielstände beim Umzug nicht verloren. Neue Spiele
  brauchen eigene Schlüssel.
- **`manifest.json`:** kein `"id"` eintragen, sonst halten Geräte die Spiele für dieselbe
  App. `"scope": "../"` hält den Weg zum Startmenü in der App.
- **Rückweg:** Jedes Spiel verlinkt mit „Alle Spiele“ auf `../`. Eine eingefroren
  aufgehobene Seite lädt bei der Rückkehr neu, damit sie keinen neueren Spielstand
  überschreibt (`pagehide` und `pageshow` in `main.js`).
