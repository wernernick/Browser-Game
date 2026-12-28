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

## Ausbau 2: Mehr Spiel, gleiche Tasten, moderner Pixel-Look
Gewünscht: mehr Funktionen, wie man sie aus ähnlichen Spielen kennt; die Tasten dürfen nicht überladen, sollen eher besser angeordnet
werden; der Pixel-Look bleibt, bekommt aber eine moderne Anmutung mit 3D. Alles Eigene bleibt eigen: Figuren, Level, Bilder, Musik.

### Reihenfolge und Veröffentlichung
Jedes Paket geht durch Thread Q. Zwei Teile, die sich nicht in die Quere kommen:
- **Look:** Paket 4a (Bild), dann 5a (Anschluss). Erscheint für sich als `?v=4` mit den zwölf bekannten Leveln, damit Nick früh sieht, ob er gefällt.
- **Spiel:** Paket 2 → 3 → 4b → 5b. Erscheint gemeinsam als `?v=5`.
Beide bauen auf Paket 1. Wer später fertig wird, führt vorher `main` zusammen.

### Steuerung: links laufen, rechts springen, sonst fast nichts
Es bleibt bei **einem Daumen links, einem rechts**. Neu ist nur „runter“ (`down`); alles andere ergibt sich aus der Lage.

| Eingabe | am Boden | in der Luft |
|---|---|---|
| links / rechts | laufen | lenken; an einer Wand langsam rutschen |
| Springen | springen | an der Wand: Wandsprung; mit Sprungstiefeln: zweiter Sprung; mit Schirm gehalten: gleiten |
| runter | auf Brettern: durchfallen; auf einer Luke: hinein | Stampfer |
| Aktion | Kürbis aufheben oder werfen, sonst Wasser spritzen | werfen oder spritzen |

- **Nie mehr als drei Tasten im linken Feld und zwei im rechten.** „Aktion“ ist nur zu sehen, wenn sie etwas bewirkt (Kanne, Kürbis in Reichweite
  oder in der Hand) und trägt das passende Zeichen. Ihr Platz ist immer reserviert, damit nichts springt. Reihenfolge: werfen, aufheben, spritzen.
- **Linkes Feld neu angeordnet:** links und rechts wie bisher nebeneinander, „runter“ liegt unten in der Mitte darunter und wird durch Abrollen des
  Daumens erreicht, ohne ihn abzusetzen. Beim Rutschen von links nach rechts darf „runter“ nie auslösen. Im niedrigen Querformat
  (ab 568 × 320) zählt der Platz: dort darf die Taste flacher sein, mindestens 56 × 44 px, und Dieter bleibt über den Tasten sichtbar.
- **Wahl in den Optionen** (`settings.steering`): `keys` (Vorgabe) oder `slide`: Das Pad entsteht, wo der linke Daumen aufsetzt; seitlich ziehen läuft,
  kräftig nach unten ziehen ist „runter“. Der Mittelpunkt wandert mit, damit der Daumen nie den Rand sucht. Größe und Seitentausch gelten für beide.
- Tastatur: Pfeil runter oder S.

### Neue Bewegungen (Werte: `MOVES`)
- **Wandrutschen und Wandsprung:** In der Luft gegen eine senkrechte Wand drücken bremst den Fall. Springen stößt ihn schräg weg, `lock` Sekunden lang lenkt er
  selbst. An derselben Wandseite geht der nächste Wandsprung erst nach Boden, Gegner, Trampolin oder der gegenüberliegenden Wand: Schächte kann man
  hinaufklettern, eine einzelne Wand nicht. Nicht am Kartenrand und nicht mit Kürbis. Sprung vom Boden hat Vorrang vor Wandsprung vor Luftsprung.
- **Stampfer:** kurzes Schweben, dann senkrecht mit `poundSpeed` nach unten. Zerbricht Kisten, Truhen und Platten `Q` unter ihm (durch alle in einer Säule, bis fester
  Boden kommt) und besiegt, was Draufspringen oder `pound` erlaubt; danach Abprall wie sonst. Während des Schwebens bricht ein Wandsprung ihn ab, sonst nichts.
  Auf dem Trampolin gibt er denselben Sprung wie sonst.
- **Durchfallen:** auf `=`, `-` und fahrenden Brettern; „runter“ muss dafür neu gedrückt werden, damit ein Stampfer nicht gleich weiterfällt.

### Neues in den Karten (Zeichen: `TILES`, `OBJECTS`)
- `Q` Platte: bricht nur unter einem Stampfer oder Kürbis, kommt in `taken`. `-` morsches Brett: fällt `ROTTEN.hold` nach dem Betreten, kommt nach `back` wieder, aber nie in Dieter hinein.
- `I` Eis, `(` `)` Förderbänder nach links und rechts, beide auch für Gegner und Kürbisse.
- `H` Wasserhahn schaltet beim Anspringen von unten, durch Stampfer, Wasser oder Kürbis `A` und `B` um. Er ist fest wie Stein. Wird ein Feld fest, in dem jemand
  steckt, wartet genau dieses Feld, bis es frei ist. Der Zustand (`valve`) steht im Haltepunkt;
  nach Sturz oder Teich gilt wieder der vom letzten Halt (ohne Halt: aus).
- `1` `2` `3` Kellerluken, je Ziffer genau zwei auf der Karte: „runter“ auf der einen führt zur anderen (kurze Blende, nicht verletzbar, Uhr läuft). Beide stehen auf festem
  Boden. So entstehen geheime Räume in derselben Karte.
  Ein getragener Kürbis kommt mit.
- `P` Kürbis: tragen, werfen, abstellen („runter“ und Aktion). Er trifft Gegner, Kisten, Platten und Hähne und zerplatzt dabei. Nach 5 Sekunden wächst er am
  alten Platz nach, also kann sich niemand den Weg verbauen. Ein Treffer lässt ihn fallen. Nie im Spielstand.
- `r` Düngerrausch (`RUSH`): acht Sekunden unverwundbar, Berührung besiegt Gegner außer Endgegnern. Auch Dornen schaden dann nicht, Teich und Abgrund bleiben gefährlich. Kommt nach einem Neustart am Halt wieder.
- **Hilfsmittel** wie bisher eines zur Zeit: `boots` (ein zweiter Sprung je Flug) und `magnet` (Radieschen im Umkreis fliegen zu, auch durch Wände).
- **Gegner:** `hopper` springt in Dieters Richtung, sobald er in Sicht ist. `drone` hängt oben, stürzt herab, wenn Dieter darunter ist, und steigt wieder auf; am Boden ist sie
  leicht zu treffen. `hedger` läuft, oben gepanzert: Draufspringen prallt nur ab. `plough` ist der zweite Endgegner: rollt, wirft Schnee und stampft; nur Stampfer im benommenen Zustand oder Kürbisse schaden ihr.
  `goal` bleibt zu, solange irgendein Endgegner lebt.

### Medaillen
Je Level drei: alle Zwerge, Zielzeit (`level.par`, legt Paket 3 fest), ohne Treffer und Sturz. `medalsOf(state, level)` liefert sie. Jeder Treffer, auch einer, der nur ein
Hilfsmittel kostet, und jeder Sturz zählt in `game.hits`. Medaillen schalten nichts frei, sie sind Ansporn zum Wiederspielen.

### Paket 1 – Daten und Spielstand
`config.js`, `state.js`, Spielstand 2: `settings.steering` und `settings.graphics`, `levels[id].clean`, `run.hits`, `run.valve`. Geschaffte Level, Radieschen, Mützen und
offene Läufe bleiben; ein offener alter Lauf zählt nicht als „ohne Kratzer“. In screens.js eine Zeile: Welten ohne Level erscheinen nicht.

### Paket 2 – Mechanik (`engine.js`)
- Eingabe `{ left, right, down, jump, action }`. Neu zum Zeichnen und für die Tasten: `hero.wall` (−1, 0, 1), `hero.pound`, `hero.carry`, `game.rush` (Restzeit), `game.valve`,
  `game.hits`, `game.pumpkins`, `game.canAct` (`'throw' | 'lift' | 'water' | null`).
- Ereignisse neu: `wallJump`, `airJump`, `pound`, `poundLand`, `slab`, `rotten`, `valve`, `hatch` (`{ from, to }`), `lift`, `toss`, `splat`, `rush`, `rushEnd`, `clank` (Abprall an Panzer). `boss` und `defeat` nennen den Gegner.
- `progress()` und `result()` liefern zusätzlich `hits`, `progress()` auch `valve`. Der Zusammenstoß beachtet `phase`.
- Ohne „runter“ und ohne Druck gegen eine Wand verlaufen die zwölf alten Level wie bisher.
- Bestimmen und hier eintragen: Reichweiten der neuen Bewegungen (Tabelle wie oben), Mindestbreite eines Schachts für Wandsprünge.

**Gemessen in der Engine, für Paket 3** (Felder, `node`-Prüfläufe mit genauem Timing; auf dem Hauptweg Luft lassen):

| | Reichweite |
|---|---|
| Schacht für Wandsprünge | 1 bis 5 breit geht, ab 6 nicht; bequem 2 bis 4 |
| einzelne Wand, Boden + Wandsprung | weiter höchstens 3 hoch, 4 geht nicht; mit Sprungstiefeln 7 |
| Sprungstiefel | breiteste Lücke 10 statt 6 |
| Kürbis im Stehen geworfen | gut 3 weit, trifft auf Bodenhöhe alles davor |
| Eis | gut 2,5 Rutschweg aus vollem Lauf |
| Band | 3 Felder je Sekunde dazu oder ab; gegen das Band läuft Dieter noch mit 4 |

**Festgelegt in Paket 2** (Felder und Regeln am Kopf von `engine.js`):
- Der Wandsprung zählt auch noch 0,1 s nach dem Loslassen der Wand, und in den 0,16 s, in denen er selbst lenkt, auch ohne Druck. Als Wand gilt nur, was auf Höhe
  der Körpermitte fest ist. Drückt man kurz vor der Landung, wird daraus ein voller Sprung vom Boden, kein Wand- oder Luftsprung.
- Ein Stampfer, der bis 0,25 Felder neben einer Kiste oder Platte aufkommt, rutscht darauf. Eine Platte gibt nichts, eine Truhe wie sonst ihr Hilfsmittel.
- Stampfer und Kürbis besiegen alle außer Endgegnern sofort (Laubbläser: nur Kürbis). Endgegner verlieren je Treffer 1. Während des Rauschs schadet auch ein Endgegner nicht.
- Ein geworfener Kürbis zerplatzt an allem, auch am Boden. Ein abgestellter rutscht aus, folgt Eis und Band, fällt durch fahrende Bretter und zerplatzt nach 15 Sekunden
  von selbst; so kommt er immer an seinen Platz zurück. Aufheben geht nur am Boden.
- `drone` hängt an der Oberkante ihres Feldes und sieht Dieter bis 9 Felder tief. `hopper` springt ab 9 Feldern Abstand, vor Teich und Abgrund nur auf der Stelle.
- Ein Band trägt Gegner auch rückwärts über Kanten; laufende Gegner nur aufs Band setzen, wenn das gewollt ist. `mole` und `wasp` bleiben unberührt.
- Hahn: `run.valve` gilt nur zusammen mit einem Haltepunkt. `persistRun` in Paket 5b soll daher `hits` mitspeichern, `valve` aber beim Wert vom Halt lassen, sonst
  passt der Hahn nach dem Wiederkommen nicht zum Ort.
- Für Paket 4b: `item.active` heißt bei `rush` verbraucht (nicht zeichnen, kommt nach einem Sturz wieder), bei `hatch` „Dieter steht darauf“ (Hinweis auf „runter“); `item.time > 0`
  am Hahn nach dem Schalten. Fehlende morsche Bretter liefert `tileAt()` als Luft, wackelnde stehen in `game.rotten`. Ob `A` oder `B` fest ist, sagt `game.isSolid(x, y)`.
  `clod.kind` ist `earth` oder `snow`. Die Luke versetzt Dieter in der Mitte der Blende; die Kamera sollte dort springen, nicht fahren.

### Paket 3 – Level (`levels.js`)
- **Zehn neue Level:** je eins als Seitenweg in den vier alten Welten (`garden-4`, `woods-4`, `roofs-4`, `factory-4`), offen nach dem **ersten** Level der Welt, damit
  das Neue sofort zu erleben ist; dazu die Welten `glass` und `frost` mit je drei Leveln nach `factory-3`, am Ende die Frostfräse.
- Seitenwege: `side: true` und `after: 'garden-1'`. `nextLevel` und die Freischaltung der Hauptstrecke übergehen sie, `upcomingLevel` auch; sie heißen „Extra“ statt eine
  Nummer zu tragen. Die zwölf alten Karten, ihre ids und `rev` bleiben unverändert: So gelten Bestzeiten und offene Läufe weiter.
- Jedes neue Element wird erst gefahrlos gezeigt, dann geprüft, dann kombiniert: `garden-4` Stampfer und Luke, `woods-4` Wandsprung und Kürbis, `roofs-4` morsche Bretter und Sprungstiefel,
  `factory-4` Förderband und Hahn; `glass` verbindet Hähne, Luken und Heckenscheren; `frost` bringt Eis und Drohnen.
- `par` für alle 22 Level: etwa das 1,25-Fache dessen, was ein sauberer Testlauf braucht.
- Beweisen wie bisher: Jedes Level ist auf „Knackig“ ohne Hilfsmittel und ohne Treffer zu schaffen, niemand sitzt fest, auch in keiner Stellung des Hahns und in keinem Kellerraum; alle Zwerge sind
  erreichbar; Wandsprung und Stampfer brechen keines der alten Level auf (Tor nicht zu umgehen, nichts zum Festsitzen).

**Festgelegt in Paket 3** (Karten und Reihenfolge in `levels.js`, Werte der Frostfräse in `config.js`):
- `LEVELS` steht in der Reihenfolge der Auswahl: je Welt die Hauptstrecke, dahinter der Seitenweg. Neu sind `MAIN_LEVELS` (18 Level ohne Seitenwege), `levelLabel(level)`
  („1“ bis „18“ oder „Extra“) und die Felder `par`, `side`, `after`. Für die Hauptstrecke immer `MAIN_LEVELS` nehmen, nie den Platz in `LEVELS`.
- `nextLevel` nach einem Seitenweg führt zum zweiten Level der Welt zurück, auch wenn das schon geschafft ist. Wer die zwölf alten Level geschafft hat, findet sofort
  `glass-1` und alle vier Seitenwege offen.
- `par` = 1,25 × Zeit eines sauberen Laufs mit allen drei Zwergen, Gegnern und Tempo von „Knackig“, dazu 10 s für Blitzblank 3000 und 13 s für die Frostfräse. Es zählt für
  jede Schwierigkeit. Die Läufe sind Rechnerläufe: Finden Menschen die Zielzeiten zu streng, zuerst den Faktor anheben.
- Frostfräse: Leben 8 → 5, Tempo 3 → 2,6, benommen 1,6 → 2,4 s, Schnee 1,4 → 2,6 s, Breite 2,4 → 2. Vorher gewann ein ungenauer Spieler (0,2 s verzögert, jede vierte
  Entscheidung verpasst) 2 von 12 Kämpfen auf „Gemütlich“ und keinen auf „Normal“. Jetzt 11 von 24 und 10 von 24, mit Sprungstiefeln 24 und 17 von 24, „Knackig“ 4 und 8 von 24. Bei
  Blitzblank 3000 gewinnt derselbe Spieler 12 von 12 (Gemütlich, Normal) und 6 von 12 (Knackig). Zu schwer oder zu leicht: zuerst `health`, dann `dizzy` ändern.
- Die Truhe mit den Sprungstiefeln steht in `frost-3` hinter der letzten Regentonne. So liegt sie nach jedem verlorenen Kampf wieder bereit. Die Arena hat keine Wände
  und keine Stufen, zwei Kürbisse liegen an den Rändern.
- `woods-4`: Die Wand aus `Q` auf dem Hauptweg öffnet nur ein geworfener Kürbis; er kommt immer an seinen Platz zurück.
- Geprüft, nur mit Programmen: alle 22 Level auf „Knackig“ ohne Hilfsmittel und ohne Treffer mit allen Zwergen, beide Endkämpfe ebenso; kein Ort zum Festsitzen, in jeder Stellung
  des Hahns, mit heilen, einzeln und ganz zerbrochenen Kisten und Platten; das Tor ist in keinem alten Level zu umgehen. Sprungstiefel gibt es nur in vier neuen Leveln, dort extra geprüft.
- Ungenauer Spieler auf „Normal“ (bis 0,06 s verzögert, jede zehnte Eingabe falsch, ohne Endgegner), je drei bis fünf Läufe: Alle zehn Level geschafft. Danach leichter gebaut: der Anfang von
  `frost-2` (Band und Eis erst über festem Boden) und `roofs-4` (erste morsche Bretter mit Boden darunter, breitere Bretter vor dem Ziel); es liegt jetzt unter dem alten `roofs-2`.
- Bis Paket 4b fehlen `glass` und `frost` in `LOOKS` und die neuen Zeichen in den Kacheln. Die Levelauswahl nimmt so lange die Farbe von `garden`; das `?? LOOKS.garden` in
  `screens.js` kann danach weg.

### Paket 4a – Moderner Look
Der Kern: **dieselben Pixelbilder, aber als Körper im Raum.** WebGL 2, neues Modul `js/render3d.js` (gern mit `js/shaders.js`), mit denselben Aufrufen wie `render.js`.
- **Kacheln** werden Quader mit Tiefe: vorn das Pixelbild, oben und an den Seiten passende Pixelflächen. Eine leichte Perspektive zeigt Oberseiten und Tiefe, Kanten werfen Schatten.
- **Figuren und Dinge** bekommen Dicke: jedes Pixel ein kleiner Würfel, aus denselben Daten in `sprites.js`. Drehen beim Umkehren in wenigen Bildern statt hartem Spiegeln.
- **Licht je Welt:** Sonne mit weichen Schatten im Garten, Dunst im Moor, Abend über den Dächern, warme Lampen und Glut im Werk. Leuchtendes strahlt (Radieschen, Kaffee, Lampen).
  Hintergrund in echten Ebenen mit Unschärfe in der Ferne; vorn ab und zu unscharfe Halme, nie vor Dieter oder Gefahren.
- **Wasser** mit Spiegelung, Teilchen für Staub, Splitter, Tropfen, Blätter.
- **Spielbarkeit geht vor:** Was fest ist, sieht genau dort fest aus, wo es fest ist: Die Vorderseiten liegen in der Spielebene, die Kamera neigt sich höchstens so weit, dass keine Oberseite wie begehbarer Boden
  an falscher Stelle wirkt. Sichtbar ist derselbe Ausschnitt wie bisher, Dieter hebt sich überall ab, Dornen und Teiche sind sofort zu erkennen. Texturen ohne Glättung, Pixel gleich groß.
- **Flüssig vor schön:** 60 Bilder je Sekunde auf dem iPhone sind das Ziel. Nur Sichtbares zeichnen, feste Netze je Kartenabschnitt, höchstens eine Schattenkarte, Auflösung und Unschärfe sinken von selbst, wenn es stockt.
- **Rückfall:** `settings.graphics: 'classic'` und Geräte ohne WebGL 2 zeigen weiter `render.js`. Wechsel in den Optionen ohne Neuladen; dazu bekommt jede Darstellung ihre eigene Leinwand.
- Bei „weniger Bewegung“ keine Kamerafahrten und kein Wackeln. Bildschirmfotos aller vier Welten in beiden Formaten für Q ablegen.

#### Festgelegt in Paket 4a
- Neu: `render3d.js` (Bild), `voxels.js` (Netze aus den Pixelbildern), `shaders.js`, `scene.js` (Bildgröße, Kamera, Splitter, Bewegungsbilder für beide Darstellungen). `render.js` nutzt jetzt `scene.js` und zeichnet
  genau wie vorher (364 Vergleichsbilder gegen 5779d57, alle gleich).
- Raum: 1 Einheit = 1 Bildpunkt, z = 0 ist die Spielebene mit allen Vorderseiten; Blöcke reichen 16 nach hinten, Figuren stehen bei −7,5. Bei gleicher Kamera liegen die Vorderseiten auf denselben Pixeln wie im
  klassischen Bild. Der Umriss gehört nur aufs Vorderbild, Seiten nehmen die Farbe daneben an.
- Fünf Stufen (`LEVELS`), Start bei 3: Auflösung, Schattenkarte, Spiegelung, Halme. `pace()` senkt nach zwei schlechten Sekunden und versucht es später wieder; ein Gerät, das selbst auf 30 Bilder bremst, behält die schöne Stufe.
- Neben der Karte geht die Randspalte weiter, weil die Perspektive dort ein Stück zeigt. Das Titelbild rückt auf kleinen Handys im Querformat zur Seite, damit das Menü den Schriftzug nicht verdeckt.
- Kleine Blumen, Pilze und Lampen (`DECOR` in `voxels.js`) stehen nur auf ebenem Boden hinter den Figuren und haben keinen Einfluss auf das Spiel.

**Anschluss für 5a**
1. Zwei Leinwände in `#stage`: `render.js` und `render3d.js` brauchen je eine eigene (eine Leinwand kann nur einen Kontext). Die unbenutzte bekommt `hidden`; `.stage canvas` setzt `display: block`, also braucht `[hidden]` eine Regel dagegen.
2. `createRenderer3d(canvas)` erst aufrufen, wenn `settings.graphics` auf `modern` steht. Liefert es `null` oder wirft es, klassisch zeichnen (und die Option „Bild“ ausblenden oder erklären).
3. Beim Umschalten: neue Darstellung merken, `layout(view)`, bei laufendem Spiel `view.enter(game)`. Beide Darstellungen lesen nur, das Spiel läuft weiter.
4. `view.pace?.(echteSekunden)` je Bild mit der ungekürzten Zeit seit dem letzten, nur wenn nicht `frozen()` und nicht im ersten Bild nach einer Pause oder einem verdeckten Tab.
5. Im Test `?stufe=0` bis `4` an `view.setLevel` geben (ohne Angabe nicht aufrufen).
6. Import-Map: Die vier neuen Module stehen schon drin, nur noch alle `?v=` auf 4. Neues Bild in `covers/`.

**Anschluss für 4b:** Neue Kacheln brauchen in `voxels.js` einen Eintrag in `SHAPES` (Block oder Dicke), neue Figuren einen in `BODY` und eigenes Zeichnen in `addItem`/`addEnemy`, neue Welten je einen in `LIGHTS` und `DECOR`. Ändert sich eine Kachel im Spiel, baut sich der Abschnitt von selbst neu.

Geprüft nur mit Software-WebGL in Chromium: alle zwölf Level auf allen Stufen ohne WebGL-Fehler, Kontextverlust, fehlendes WebGL 2, fünf Bildschirmgrößen. Offen: iPhone, Safari, echte Bildrate.

### Paket 4b – Bilder, Tasten, Klänge für das Neue
Bilder für beide Darstellungen: Bewegungen (Wand, Stampfer, Tragen), Kacheln, Gegner, Hilfsmittel, zwei Welten, Medaillen. Tastenfeld wie oben, Zeichen der Aktionstaste, Levelauswahl mit „Extra“ und Medaillen,
Hilfe mit den neuen Bewegungen. Eigene Musik für zwei Welten. „Kühlhaus Nord“ und „Gewächshaus“ brauchen eigene Farben, in denen die gelbe Jacke auffällt.

#### Festgelegt in Paket 4b
- **Kacheln:** `tileOf()` in scene.js liefert beiden Darstellungen das Zeichen für `LOOKS`: `a`, `b` sind leere Hahn-Blöcke (gestrichelter Umriss mit Tropfen), `q` ist eine Platte in
  einer Wand (mit Kürbisbild, anders als Kisten). Was die neuen Regeln trägt, sieht in allen Welten gleich aus (`COMMON` in sprites.js). Eis, Band und Platte liegen wie ein
  Deckel auf dem Boden, darunter geht die Erde weiter.
- **Modern:** Hahn-Blöcke und morsche Bretter stehen nicht in den Kartenabschnitten, sondern einzeln (`addSwitching`): Umschalten baut nichts neu. Das Förderband läuft im Shader.
  Dornen im Garten haben nur hier rötliche Spitzen.
- **Alte Level:** Im klassischen Bild ist nur die Haltung beim Wandrutschen neu, sonst jeder Bildpunkt gleich (364 Bilder verglichen).
- **Tasten:** `#controls` hat neu `[data-key="down"]` und `#slide`. `.has-act` und das Zeichen der Aktionstaste setzt `fillHud()` aus `game.canAct` (ersetzt `.has-can`). Im Querformat bis
  420 px Höhe sind links und rechts 66 px groß, „runter“ 66 × 44; `layout()` rechnet die Höhe des Feldes mit, Dieter bleibt darüber.
- **Wischen:** `applyControls()` setzt `.is-slide`, dann sind die festen Lauftasten weg (`display: none`, für `keyAt()` wichtig) und das Pad liegt blass im linken Feld.
- **Medaillen:** in Levelauswahl und Siegbild aus `medalsOf()`. Seitenlevel heißen „Extra“ und haben einen gestrichelten Rand.
- **Klänge** für alle neuen Ereignisse, Lieder `glass` und `frost`.

**Anschluss für 5b:** `input.read()` um `down` ergänzen (Pfeil runter, S; die Taste liegt im selben `.pad` wie links und rechts). Beim Rutschen von links nach rechts darf sie nicht
auslösen: am besten erst, wenn der Finger unter der Unterkante der Lauftasten ist. Beim Wischen `movePad({ x, y, dx, dy })` aus screens.js aufrufen, x und y in CSS-Pixeln ab `#controls`,
beim Loslassen `movePad(null)`. Musik des Endgegners auch bei der Frostfräse: `BOSSES` aus scene.js statt `'boss'`. Den Kameraschnitt in Luken macht `cam.follow()` selbst.
Hilfe und Optionen beschreiben schon die fertige Steuerung.

Geprüft nur in Chromium mit Software-WebGL: alle 22 Level auf allen Stufen, Zufallseingaben in den zehn neuen Leveln, acht Bildschirmgrößen von 320 bis 1280 px. Offen: iPhone, Safari, Klang nach Gehör.

### Paket 5a und 5b – Anschluss
- 5a: Auswahl der Darstellung, Option „Bild“, `?v=4`, Import-Map, neues Bild in `covers/`.
- 5b: `down` und `slide` in `input.js`; Aktionstaste nach `game.canAct`; `persistRun` speichert auch `hits` (sonst gilt der Lauf nicht als sauber), aber nicht `valve`: Der Hahn kommt nur mit `progress()` am Halt, weil es dort weitergeht; Meldungen (auch `locked` ohne festen Namen des Endgegners); kurze Hinweise beim ersten Mal, wenn eine neue
  Bewegung gebraucht wird; `?v=5`.

#### Festgelegt in Paket 5a
- `chooseView()` in main.js wählt die Darstellung beim Start, nach jeder Einstellung und wenn der Grafikkontext geht oder zurückkommt. Beide entstehen erst bei Bedarf und
  bleiben dann erhalten; Leinwände `#game3d` (modern) und `#game` (klassisch).
- Ohne WebGL 2 oder bei einem Fehler beim Aufbau bleibt es klassisch, die Optionen sagen das statt der Knöpfe. `settings.graphics` wird dabei nie geändert.
- Geht der Kontext im Spiel verloren, springt sofort das klassische Bild ein, das Spiel läuft weiter. Kommt er zurück, erscheint wieder das moderne.
- `pace()` bekommt nur Zeiten zwischen zwei laufenden Bildern: nicht nach Pause, verdecktem Tab oder Umschalten.
- `globalThis.dieter = { state, view, game }` ist nur für Tests da, ebenso `?stufe=0` bis `4`.
- Geprüft mit Software-WebGL in Chromium. Offen: iPhone, Safari, echte Bildrate.

#### Festgelegt in Paket 5b
- **„Runter“ als Taste:** Ein rutschender Finger löst sie erst aus, wenn er 8 px tief in der Taste liegt; wer von links oder rechts gerade nach unten abdriftet, läuft weiter. Direkt daneben
  getippt gehen links und rechts um 12 px vor. Werte am Kopf von `input.js`.
- **Wischen:** Der erste Finger auf der Laufseite setzt das Pad, egal in welcher Höhe. Die Mitte folgt seitlich ab 70 % Ausschlag und wandert senkrecht in etwa einer halben Sekunde mit:
  Nur ein kräftiger Zug ist „runter“, langsames Abdriften nie. Laufen und „runter“ gehen zugleich.
- **Aktionstaste:** Verschwindet sie unter dem Finger (Kürbis geworfen), bleibt der Finger bei ihr und springt nicht.
- **Hinweise** (`js/hints.js`, Texte in `HINTS`): Platte, Luke, hohe Wand, Kürbis heben und werfen, Hahn, Panzer. Je Lauf höchstens einmal und nie wieder, sobald Dieter die Bewegung selbst
  gemacht hat (`state.hints`, neues Feld, fehlt es, ist die Liste leer; `SAVE_VERSION` bleibt 2). Andere Meldungen gehen vor.
- `persistRun` speichert `hits`, nie `valve`. `locked` nennt den Endgegner, der noch lebt; die Frostfräse sagt beim Aufwachen, was ihr schadet.
- Geprüft in Chromium mit Software-WebGL und echten Touch-Ereignissen. Offen: iPhone, Safari, Gefühl der Wisch-Steuerung in der Hand.

### Zusätzliche Prüfpunkte für Thread Q
- Alte Stände: nichts verloren, `new Game` mit alten Läufen startet am Halt; keine Medaille „ohne Kratzer“ durch Neustart, Neuladen oder Weitermachen am Halt.
- „runter“ löst beim normalen Laufen und Springen nie versehentlich aus; mit zwei Daumen ist alles spielbar, ohne umzugreifen.
- Modern und Klassisch zeigen dieselben Gefahren an derselben Stelle.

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
