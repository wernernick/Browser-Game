# Super Dieter – Bauplan

Ein eigenes Hüpfspiel von links nach rechts für den Handy-Browser. Das Genre ist das
Vorbild, sonst nichts: Held, Gegner, Welten, Grafik, Level und Musik sind selbst
erfunden. Keine Klempner, Pilze, Schildkröten, Fragezeichen-Blöcke, Röhren,
Fahnenmasten oder nachgebauten Level und Melodien. Texte auf Deutsch.

## Geschichte
Dieter ist Kleingärtner in der Kolonie Morgentau: gelbe Regenjacke, Gummistiefel,
Bommelmütze. Über Nacht haben die Gartenroboter der Firma Blitzblank sein ganzes Gemüse
eingesaugt. Dieter holt es zurück, durch Gärten, Moorwald und über Dächer bis ins Werk.

## Spiel in Kürze
- Laufen, springen (kurz tippen: klein, halten: hoch), auf Gegner springen, Kisten von
  unten oder oben zerbrechen. Ziel jedes Levels ist das Gartentor.
- **Radieschen** sammeln und gegen Mützen tauschen, je Level drei versteckte
  **Gartenzwerge** finden, Bestzeiten schlagen.
- **Hilfsmittel:** Thermoskanne (schneller), Gießkanne (Wasser spritzen), Regenschirm
  (gleiten).
- **Treffer und Stürze:** Ein Treffer kostet erst das Hilfsmittel, dann ein Herz. Ein
  Sturz oder Teich kostet immer ein Herz und setzt Dieter an den letzten Halt; Uhr und
  Eingesammeltes laufen weiter. Ohne Herzen gilt `retryRun()`: volle Herzen, Stand vom
  letzten Halt, die Uhr läuft durch, Sterben verbessert also nie die Bestzeit. Auf
  „Knackig“ beginnt das Level stattdessen samt Uhr von vorn.
- **Regentonnen** sind Haltepunkte. Drei Schwierigkeitsgrade ändern Herzen, Tempo der
  Gegner und den Neustart. Keine begrenzten Leben, kein Spielende.

## Technik
Statische Dateien ohne Build-Step, ES-Module mit relativen Pfaden und `.js`-Endung,
Canvas 2D, `localStorage`, GitHub Pages. Hoch- und Querformat.

## Grafikstil (Wunsch von Nick: „wie auf dem Gameboy, nur farbenfroh“)
- Echte Pixelgrafik: 16 × 16 Pixel je Feld (`VIEW` in config.js), kleine Leinwand mit
  rund 144 Pixeln Höhe, ohne Glättung und in ganzen Gerätepixeln vergrößert.
- Je Figur oder Kachel höchstens drei Farben plus durchsichtig, dunkle Umrisse, große
  klare Formen, zwei bis vier Bilder je Bewegung. Keine Verläufe, keine Transparenz.
- Farbenfroh: kräftige Farben, jede Welt mit eigener Palette. Dieters gelbe Jacke hebt
  sich überall vom Hintergrund ab.
- Schrift und Anzeigen im gleichen Pixelstil, aber gut lesbar. Eigene Pixelbilder als
  Daten im Code, keine Bilddateien und nichts aus alten Spielen.
- Der Ton passt dazu: zwei Rechteckstimmen, eine Bassstimme, Rauschen.
- **Querformat:** Das Bild füllt den Schirm, neun bis zehn Felder hoch. Die Tasten
  liegen in den unteren Ecken; die Kamera hält Dieter über und zwischen ihnen.
- **Hochformat:** Das Bild steht oben in voller Breite, mindestens 14 Felder breit
  (`VIEW.minWidth`) und neun bis 13 hoch. Die Tasten liegen darunter in einer eigenen
  Fläche und verdecken nichts.
- Die Vergrößerung ist die größte ganze Zahl, bei der beide Mindestmaße passen. Die Kamera folgt auch senkrecht; kein
  Sprung ins Ungewisse unterhalb des Bildrands.

## Pakete (jedes geht durch Thread Q)
`main` bekommt die Pakete einzeln nach der Freigabe; spielbar ist es ab Paket 5.

1. **Daten und Spielstand:** `manifest.json`, `js/config.js` (Bewegung, Zeichen der
   Karten, Gegner, Hilfsmittel, Mützen), `js/state.js` (Fortschritt, Einstellungen, Lauf
   am letzten Haltepunkt).
2. **Spielmechanik:** `js/engine.js`, rein rechnend, ohne DOM. Feste Rechenschritte,
   Laufen und Springen mit Nachsicht an Kanten, Zusammenstöße ohne Durchfallen bei hohem
   Tempo, Gegner, Kisten, Bretter, Trampoline, Hilfsmittel, Haltepunkte, Endgegner.
   Eingabe als Objekt `{ left, right, jump, action }`; Ereignisse (Sprung, Treffer,
   Radieschen …) als Liste für Ton und Effekte. Das Tor bleibt zu, solange ein
   Endgegner lebt. Ein gespeicherter Haltepunkt, der auf der Karte keine Regentonne ist,
   wird ignoriert (Start am Levelanfang). Gleiche Eingaben ergeben denselben Lauf.
3. **Level und Balancing:** `js/levels.js`, je Level
   `{ id, rev, world, name, rows, powers }`; `powers` nennt je Truhe `T` ein Hilfsmittel
   aus `POWERS`, zeilenweise von oben links gelesen, z. B. `['coffee', 'can']`. Dazu Reihenfolge und Freischaltung. Zwölf
   Level in vier Welten, das letzte mit Endgegner; das erste erklärt die Steuerung durch
   seinen Aufbau. Jede Karte prüfen: gleiche Zeilenlänge, bekannte Zeichen, genau ein
   Start, ein Tor, drei Zwerge, so viele `powers` wie Truhen. Ein Programm muss jedes Level schaffen können, auch auf
   „Knackig“. Bei jeder Änderung einer Karte `rev` erhöhen.
4. **Grafik, Oberfläche, Ton:** `index.html`, `style.css`, `js/render.js` (Kamera,
   Hintergründe in Ebenen), `js/sprites.js` (eigene Pixelfiguren mit Bewegung, siehe
   Grafikstil),
   `js/icons.js`, `js/sound.js` (selbst erzeugte Klänge und eigene Melodien mit WebAudio,
   erst nach der ersten Berührung). Titelbild, Levelauswahl, Pause, Sieg, Mützen,
   Einstellungen. Abstand zum Vorbild: Dieter ohne rote Kappe, Latzhose, Schnurrbart und
   weiße Handschuhe; die Schnecke ohne Panzer, den man wegtreten kann; der Maulwurf kommt
   aus einem Erdhügel, nie aus einer Wand.
5. **Zusammenbau und Steuerung:** `js/input.js`, `js/ui.js`, `js/main.js`. Tasten auf dem
   Bildschirm für beide Daumen, mehrere Finger gleichzeitig, Rutschen von links nach
   rechts ohne Absetzen; dazu Tastatur. Pause beim Verlassen des Tabs, Weiterspielen am
   Haltepunkt, `?v=` und Import-Map gegen alten Browser-Cache.

## Hinweise aus Paket 2 (`js/engine.js`, Nutzung im Dateikopf)
**Gemessen in der Engine, für Paket 3** (Felder):

| | hoch | breiteste Lücke bei gleicher Höhe |
|---|---|---|
| normal | 3,5 (kurz getippt 0,8) | 6, bequem 4 |
| Kaffee | 3,5 | 8 |
| Schirm | 3,5 | 11 |
| Trampolin | 7,3 | |

- Eine Wand von 3 Feldern ist zu schaffen, 4 nicht. Hilfsmittel gehen bei einem Treffer
  verloren: Der Hauptweg muss ohne sie gehen.
- Das Tor zählt als 2×2 Felder, `G` links unten; nur sehr hohe Sprünge kommen darüber.
  Direkt dahinter muss der Weg an einer Wand enden, von der man zurücklaufen kann.
- Bretter `>` und `v` fahren vom Zeichen aus 4 Felder nach rechts bzw. unten und zurück,
  das Zeichen ist das linke der 3 Felder. Sie fahren durch Wände: Weg frei halten.
- Wespen schwingen 2,5 Felder zur Seite und 0,7 hoch und runter um ihr Zeichen; über dem
  Boden deshalb mindestens ein Feld frei lassen. Auf dem Trampolin muss man landen, nur
  dagegenlaufen löst es nicht aus.
- Der Endgegner ist 2 Felder breit (halbes Feld links und rechts vom Zeichen) und wacht
  ab 11 Feldern auf. Er braucht eine ebene Arena von etwa 16 Feldern und 6 Felder Luft.
- Laubbläser besiegt nur die Gießkanne (oder eine Kiste, die unter ihm zerbricht). Nie so
  setzen, dass er den einzigen Weg ohne Kanne versperrt; überspringen geht.

**Für Paket 4 und 5**
- `enemy.state`: mole `hidden`/`up`, blower `calm`/`gust`, boss `asleep`/`dizzy`/`roll`/`hop`;
  `enemy.hurt > 0` und `hero.hurt > 0` zum Blinken; `item.active` und `item.time` für
  Regentonne und Trampolin.
- Nach `advance()` immer `drainEvents()` abholen; Haltepunkt, Sieg und Niederlage kommen nur
  dort. In der Pause `advance()` nicht aufrufen.

## Hinweise aus Paket 3 (`js/levels.js`, Nutzung im Dateikopf)
- `LEVELS` in Spielreihenfolge, `levelById()`, `levelsOf(worldId)`, `nextLevel(id)`,
  `isUnlocked(state, id)`. Drei Level je Welt, zusammen 36 Zwerge.
- `woods-3` (36 Zeilen) und `factory-2` (38) sind Türme: Es geht im Zickzack rund 25 Felder
  hinauf. Die Kamera muss dort senkrecht gut folgen.
- Zwerge liegen auch in Kammern unter Kisten im Boden (Zeichen `K` in der obersten
  Bodenzeile) und auf Brettern unter Lücken. Die Kiste im Boden muss sich vom Boden abheben.
- Im letzten Level beginnt die Arena hinter der einzelnen Steinstufe nach der Regentonne.
- Der Endgegner ist etwas langsamer (3,4 statt 4) und länger benommen (1,7 statt 1,4 s).

## Hinweise aus Paket 4
- Zusätzlich zum Plan: `js/font.js` (eigene Pixelschrift, als Schriftdatei im Gerät erzeugt),
  `js/backdrop.js` (Hintergründe), `js/screens.js` (füllt Listen, Anzeige und Menüs). Die
  Nutzung steht in jedem Dateikopf, die Liste der `data-action` oben in `index.html`.
- **Start:** `await loadFont()`, `fillIcons()`, `createRenderer($('game'))`, `applyControls()`,
  `fillTitle()`, `showScreen('title')`, `layout(view)`.
- **Je Frame im Spiel:** `game.advance()`, Ereignisse einmal mit `drainEvents()` holen und an
  `view.handle()` und `sound.handle()` geben, dann `view.draw(game, dt, { hat: state.hat })` und
  `fillHud(game)`. In der Pause `dt = 0`. Ohne Spiel `view.drawTitle(dt, { hat: state.hat })`.
- `layout(view)` nach jedem `showScreen()`, `applyControls()` und bei `resize`; `view.enter(game)`
  nach `layout()` bei jedem neuen `Game`. Zuerst `game` setzen, dann `showScreen(null)`.
- **Tasten:** `.is-down` an `[data-key]` setzen, solange gedrückt. `.has-can` setzt `fillHud()`.
- **Musik:** Titel und Menüs `title`, im Level die Welt des Levels, beim Ereignis `boss` das Stück
  `boss`, bei Sieg und Niederlage `null`. `sound.unlock()` bei jedem `pointerup`, `click` und
  `keydown`; `sound.pause()` bei Pause und verdecktem Tab.
- **Meldungen** mit `showBanner()`: Levelname beim Start, Hilfsmittel (`POWERS[…].text`),
  „Regentonne! Hier geht es weiter.“, beim Ereignis `locked` „Das Tor ist zu. Erst muss Blitzblank
  3000 weg.“
- Die Kamera hält Dieter über den Tasten, auch wenn sie groß eingestellt sind.

## Hinweise aus Paket 5
- `js/input.js` (Tasten und Tastatur), `js/ui.js` (Knöpfe, Fokus, Gestenschutz), `js/main.js`
  (Ablauf). Neue Knöpfe: `data-action` in `index.html`, gleichnamige Aktion in `main.js`.
- Ein Finger trifft auch knapp neben der Taste und bleibt danach bei seinem Tastenpaar.
- Beim Verlassen werden Uhr und Herzen mitgespeichert: Weggehen und Wiederkommen verbessert
  weder Bestzeit noch Herzen.
- In der Levelauswahl geht ein offener Lauf an der Regentonne weiter, außer die
  Schwierigkeit wurde geändert; „Level neu starten“ steht in der Pause.
- Prototyp und neue Oberfläche haben getrennte Dateien; ab `?v=2` gibt es nur noch `index.html`.

## Prüfpunkte für Thread Q
- Läuft ohne Build-Step; alle Importe relativ mit `.js`.
- Nur eigene Grafiken, Klänge und Level; nichts erinnert an eine bestehende Figur.
- Mechanik übersteht große Zeitsprünge, volle Karten und widersprüchliche Eingaben, und
  niemand bleibt in Wänden stecken oder fällt hindurch.
- Pixel bleiben scharf und gleich groß, auch beim Scrollen und in jeder Bildschirmgröße.
- Steuertasten mindestens 56 × 56 px, übrige Touch-Ziele 44 × 44 px; nichts überdeckt den
  Helden; brauchbar von 360 × 640 bis 932 × 430 px.
- Kein ungewolltes Zoomen, Scrollen oder Textmarkieren beim Spielen.
- Kein Ton vor der ersten Berührung und keiner bei Stummschaltung.
- Leerer oder kaputter Spielstand wird abgefangen.

## Veröffentlichen
In `index.html` alle `?v=…` gemeinsam hochzählen und neue Module in die Import-Map
eintragen.
