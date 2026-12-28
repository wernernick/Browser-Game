# Rennspiel „Abendrennen“ – Bauplan

Ein Arcade-Rennspiel in 3D für das Handy: Ansicht von hinten, tiefe Abendsonne, nasser
Asphalt, Lackspiegelungen. Gewünscht ist eine scharfe Grafik wie in Rennspielen um 2005.
Übernommen wird nur diese Stimmung: Autos, Strecken, Namen, Zeichen, Klänge und Musik sind
selbst entworfen, nichts ahmt eine Automarke oder ein bestehendes Spiel nach.

Grundlage ist der Prototyp in diesem Ordner. Aussehen und flüssiger Lauf sind auf dem
iPhone bestätigt und bleiben der Maßstab. „Abendrennen“ ist ein Arbeitstitel.

## Umfang der Vollversion
- **Fahren:** acht Autos je Rennen, Drift lädt den Turbo, Windschatten, Gas von selbst.
- **6 Strecken** in Hafen, Innenstadt, Stadtautobahn und an der Küste, bei Abendsonne, Nacht
  oder Regen. Die Teststrecke wird zur „Kairunde“.
- **Meisterschaft** mit 4 Pokalen, **Einzelrennen**, **Zeitfahren** gegen den eigenen Geist.
- **Garage:** 6 Autos, 4 Tuningteile mit je 3 Stufen, 8 Lacke, alles für erspieltes Preisgeld.
- 3 Schwierigkeitsgrade, Lenkung weich bis direkt, Lenkhilfe, Erfolge, Hoch- und Querformat.

## Arbeitsweise
Jedes Paket geht durch Thread Q und danach auf `main`. **Der Prototyp unter `rennspiel/`
bleibt dabei immer fahrbar**, bis Paket 5 ihn ablöst. Wer eine geladene Datei ändert, zählt
in `index.html` alle `?v=` gemeinsam hoch; neu geladene Module kommen in die Import-Map.

1. **Daten und Spielstand:** `manifest.json`, `js/config.js`, `js/state.js`.
2. **Fahren und Rennen:** nur Rechnung, ohne DOM und WebGL.
   - `track.js`: `createTrack(shape)` statt der festen Strecke (Format unten).
   - `car.js`: nimmt Autowerte (`carStats`), Haftung des Wetters, `STEERING`-Faktor und
     Lenkhilfe. Lenken muss sich lohnen: ohne Eingabe schafft der Prototyp die Runde in 55 s,
     sauber gefahren in 45 s; der Abstand soll deutlich wachsen, auch mit Lenkhilfe. Die
     sanftere Lenkung (v=2) ist die Mitte für „Normal“.
   - `ai.js`: sieben Gegner mit eigener Fahrweise (`style`), sie überholen, weichen aus und
     nutzen den Turbo. Tempo aus `race.strength` und `DIFFICULTIES.speed`. Höchstens ein
     leichtes Gummiband, das ein guter Fahrer nicht bemerkt.
   - `race.js`: Startaufstellung (du als Letzter), Countdown, Berührungen zwischen Autos,
     Windschatten, Plätze, Runden, falsche Richtung, Zurücksetzen auf die Straße, Ziel,
     Aufnahme und Wiedergabe des Geistes. Gleiche Eingaben ergeben denselben Verlauf.
3. **Strecken und Balance:** `js/tracks.js` mit allen sechs Verläufen und Streckenrand;
   Abstimmung von Autos, Preisen, Preisgeld, Pokalen. Mit simulierten Fahrern belegen: jede
   Strecke ist rund und kreuzungsfrei, eine Runde dauert 45 bis 80 s; der Hafenpokal ist mit
   dem ersten Auto ohne Tuning zu gewinnen; jeder Pokal ist mit dem bis dahin verdienten
   Geld schaffbar; ein neues Auto lohnt sich etwa alle 20 bis 30 Minuten; das Wiederholen
   einer kurzen Strecke bringt je Minute nicht mehr als ein Pokal.
4. **Grafik, Oberfläche, Ton:** `world.js` für vier Gegenden und drei Lichter, `model.js`
   für sechs eigene Karosserien, acht Autos im Bild, Geist durchscheinend, Regen,
   Scheinwerfer. Die Grafikstufen bleiben; auch mit acht Autos ist der flüssige Lauf
   wichtiger als Details. `screens.js` und `style.css` für Startbild, Garage, Pokale,
   Streckenwahl, Rennanzeige, Ergebnis, Einstellungen, Pause; `sound.js` mit Motor, Reifen,
   Turbo, Wind und eigener Musik (WebAudio, alles selbst erzeugt). Entsteht in `neu.html`
   neben dem Prototyp.
5. **Zusammenbau:** `ui.js`, `main.js`, `input.js`; `neu.html` wird `index.html`. Pause beim
   Verlassen, Speicherwarnungen, Neuladen nach dem Einfrieren (README ganz oben). Zuletzt
   Karte im Startmenü (`data-save="rennspiel-save"`), Bild in `covers/`, Zeile in `README.md`.

**Was aus dem Prototyp wird** (nichts entsteht doppelt): `track.js` und `car.js` baut
Paket 2 aus; `render.js`, `world.js`, `model.js`, `mesh.js`, `textures.js` und `shaders.js`
baut Paket 4 aus; `input.js` und die Bildraten-Regelung aus `main.js` übernimmt Paket 5. Bis dahin
passt jedes Paket die Aufrufe im Prototyp an, wo es eine Schnittstelle ändert.

**Zeichenbudget:** Das Auto des Prototyps hat rund 18.500 Dreiecke mit Rädern, zu viel für acht.
Je Karosserie gibt es drei Netze: voll (eigenes Auto und Garage), mittel mit höchstens 5.000
(unter 40 m), fern mit höchstens 800, Räder inklusive. Spiegelbild und Schatten nehmen für
Gegner immer eine Stufe weniger; auf den Grafikstufen 0 und 1 entfällt „mittel“ für alle bis auf die zwei
nächsten. Zusammen höchstens 60.000 Dreiecke für Autos im Hauptbild. Gegner außerhalb des
Bildes werden nicht gezeichnet. Die Rechenzeit von `race.js` bleibt unter 2 ms je Bild am PC.

## Vereinbarte Formate
- **Streckenverlauf (Paket 3):** `SHAPES[id] = { points: [[x, z, y], …], start?, zones: [{ to, name }] }`.
  Punkte in Metern, geschlossen, eine glatte Kurve führt hindurch; `y` ist die Höhe; `to` ist
  der Anteil der Runde (0 bis 1), bis zu dem die Umgebung `name` reicht. Straßenbreite bleibt
  `ROAD`. Name, Gegend, Licht und `rev` stehen in `TRACKS` (config.js).
- **Rennen:** `createSingleRace`, `createCupRace` oder `createTrial` aus state.js liefern das
  `race`, das `createRun(race, { shape, stats, steering, assist, ghost })` in race.js startet.
- **Zustand im Rennen (Paket 2), für Bild und Anzeige:** `{ phase: 'countdown' | 'racing' |
  'finished', countdown, time, cars: [{ id, …Werte wie im Prototyp, place, lap, draft }], order }`,
  `cars[0]` bist du.
- **Ereignisse:** `{ type, car, … }` mit `type` aus `count`, `go`, `lap`, `place`, `hit` (Planke),
  `bump` (Auto), `drift`, `turbo`, `draft`, `wrongWay`, `reset`, `finish`.
- **Geist:** Format am Kopf von `saveGhost` in state.js; höchstens 180 s mit 5 Aufnahmen je
  Sekunde, das sind etwa 16 KB, bei üblichen Runden rund 5 KB. Je Strecke nur einer.

## Ablauf und Regeln
- Fährst du ins Ziel, ist das Rennen vorbei; wer noch unterwegs ist, wird nach Position
  gewertet. `order` enthält immer alle acht. Sofort `finishRace`, dann speichern, dann erst
  das Ergebnis zeigen.
- Neustart ist jederzeit frei, auch im Pokal, und kostet nichts. Ein abgebrochenes oder durch
  Schließen beendetes Rennen zählt nicht, der Pokal wartet beim selben Rennen.
- Gefahrene Meter über `addDistance` bei Ziel, Abbruch und nach jeder Runde im Zeitfahren.
- Zeitfahren: fliegende Runden ohne Gegner, Turbo startet leer. Neue Bestzeit: `recordLap`,
  `saveState`, `saveGhost`. Die Lenkhilfe ist erlaubt.
- Autos und Tuning lassen sich auch zwischen zwei Pokalrennen ändern.
- Beim Neubeginnen eines Pokals nachfragen, wenn einer offen ist.
- Die Bestzeit des Prototyps wird nicht übernommen, weil sich das Fahrverhalten ändert.

## Hinweise aus der Prüfung von Paket 1
- **Paket 2:** `order` hat auch dann alle acht ids, wenn Autos noch unterwegs sind. Die Erfolge
  `cleanRace` und `comeback` meldet race.js.
- **Paket 3:** Das erste Auto hat Stärke 0,935, der Hafenpokal 0,96. Belegen, dass er auf
  „Schwer“ ohne Tuning schaffbar ist, oder ihn bewusst schwer lassen und das hier festhalten.
  Voll getunt (1,016) liegt der Falter über Dachs und Kiebitz ab Werk; ein neues Auto muss
  sich trotzdem lohnen.
- **Paket 5:** Kein Autowechsel, während im Zeitfahren eine Runde läuft, denn `recordLap` trägt
  das gewählte Auto ein. Nach „Noch einmal“ ein neues `race` anlegen, wenn `done` true ist.

## Festgelegt in Paket 2 (track.js, car.js, ai.js, race.js)
Aufrufe und alle Ereignisse mit ihren Feldern stehen am Kopf von `race.js`.

**Für Paket 3 (Strecken, Balancing)**
- `start` ist der Anteil der Runde ab dem ersten Punkt, an dem die Startlinie liegt; `to` zählt
  ab der Startlinie. Die Aufstellung reicht `GRID_LENGTH` (60 m) hinter die Linie: dort gerade.
  Im Zeitfahren sind es 120 m Anlauf. `TEST_SHAPE` in track.js ist die Teststrecke.
- Gemessen mit Kurven bis 25 m Radius (Straßenmitte). Enger nicht, sonst wird die Innenseite spitz.
  Teile derselben Strecke brauchen mindestens 30 m Abstand; Brücken sind nicht vorgesehen.
- Teststrecke mit Werten 1,0: sauber 45 s je Runde, ganz ohne Lenken 59 s.
- Stellschrauben: `HANDLING` (car.js); `EVEN` in race.js gleicht die Fahrstile an, `FORM` ist die
  Tagesform (je Rennen fest); `BAND` ist das Gummiband (höchstens 2,5 %);
  `drift` und der Abstand zum Rand in ai.js bestimmen, wie sauber die Gegner fahren.
- Driften und Turbo, Teststrecke, Werte 1,0, derselbe Testfahrer: ohne beide Tasten 45,5 s, nur
  Turbo 44,7 s, Drift in engen Kurven und Turbo 43,1 bis 43,9 s. Dauerndes Driften ist langsamer
  als gezieltes. Ein Drift lädt nur in Kurven unter etwa 200 m Radius und in deren Richtung, voll
  ab 100 m; sonst bremst er. Eine enge Kurve füllt meist ein Viertel bis die Hälfte des Balkens.
  Jede Strecke braucht deshalb einige enge Kurven und danach eine Gerade.
- `strength` wirkt auf alle vier Werte der Gegner, `DIFFICULTIES.speed` auf Höchsttempo und Kurventempo.

**Für Paket 4 (Bild, Ton)**
- Immer mit `shownCar(run, i)` und `shownGhost(run)` zeichnen, nicht mit `run.cars[i]`: Gerechnet
  wird mit 120 Schritten je Sekunde, dazwischen wird überblendet.
- Gegner tragen `carId` und `paint`; dein eigenes Auto kommt aus dem Spielstand.
- `world.js` liest die Umgebung jetzt aus `track.zones`. `scrape` (−1, 0, 1) sagt, an welcher Seite
  ein Auto gerade die Planke berührt: für Funken und Geräusch.
- Berührungen unter Gegnern melden ebenfalls `bump` und `hit`: nur in der Nähe hörbar machen.

**Für Paket 5 (Zusammenbau)**
- In der Pause `advance` nicht aufrufen. Lange Pausen zählen höchstens 0,1 s.
- `finish` mit `car: 'player'` bringt `order` für `finishRace` und `trophies` für `unlockTrophy`;
  `takeDistance()` liefert `{ meters, driftMeters }` für `addDistance`. Danach `advance` weiter
  aufrufen, dann rollen alle aus, und dein Auto lenkt von selbst.
- Zeitfahren: Bei `lap` mit neuer Bestzeit `recordLap`, `saveState`, `saveGhost(state, track,
  e.frames)`, dann `run.setGhost(loadGhost(…))`. `frames` ist null bei Runden über 180 s.
- `best` in `lap` ist die beste Runde dieses Laufs, nicht die gespeicherte.
- Hängt dein Auto 3 Sekunden fest, setzt es sich selbst zurück; `run.reset()` ist die Taste dafür.

## Festgelegt in Paket 3 (tracks.js, Werte in config.js, Gegner in ai.js und race.js)
- `SHAPES[race.track]` aus tracks.js geht als `shape` an `createRun`. Verlauf geändert: `rev` in
  `TRACKS` erhöhen.
- **Gegner** fahren eine Ideallinie (außen, innen, außen). `DIFFICULTIES.speed` bremst sie auch in
  Kurven, dort stärker (`CARE` in ai.js), sonst wären enge Strecken viel schwerer als schnelle.
  `TRACKS.pace` gleicht den Rest aus. `FORM` in race.js zieht das Feld auseinander: Der letzte
  Gegner fährt 6 % langsamer als der erste, wer das ist, wechselt je Rennen.
- **Schwierigkeit**, gemessen mit Testfahrern (nur Tastendrücke, verzögert, ungenau) im gleich
  starken Auto, Mittel aller Strecken: schwacher Fahrer auf „Leicht“ Platz 3,2; mittlerer auf
  „Leicht“ immer Erster, auf „Normal“ 3,9; guter auf „Schwer“ 3,3. Zu schwer oder zu leicht für
  echte Fahrer? Zuerst `DIFFICULTIES.speed`: 0,03 sind etwa zwei Plätze.
- **Pokale:** Der Hafenpokal ist mit dem Falter ohne Tuning auf jeder Stufe zu gewinnen. Seine
  Stärke liegt knapp unter dem Falter, die der anderen nahe am Auto, das man bis dahin hat.
- **Geld:** Ein neues Auto kommt etwa alle 15 bis 45 Minuten, alle sechs nach rund zweieinhalb
  Stunden, ein guter Fahrer braucht etwa die Hälfte. Tuning gibt je Stufe weniger als in Paket 1
  geplant: Voll getunt liegt ein Auto etwa beim nächsten ab Werk.
- **Rundenzeit** 45 bis 80 s gilt mit den Autos, mit denen man die Strecke zuerst fährt. Die
  Kairunde dauert mit dem Nordwind nur gut 40 s.

**Für Paket 4:** `zones[].name` ist `harbour`, `works`, `city`, `park` wie im Prototyp, neu sind
`oldtown`, `avenue`, `highway`, `hills`, `coast`, `village`. `sea` (1 links, −1 rechts) nennt die Seite,
auf der bis zum Horizont Wasser liegen darf; 200 m weit ist dort keine Straße.

## Festgelegt in Paket 4 (neu.html, Bild, Oberfläche, Ton)
Aufrufe stehen am Kopf von `stage.js`, `hud.js`, `screens.js`, `sound.js`, `light.js`, die Liste
aller `data-action` am Kopf von `neu.html`.

- **Gemessen** in den ersten 50 s eines Rennens mit acht Autos, je Strecke: Autos im Hauptbild
  höchstens 30.000 Dreiecke, Umgebung höchstens 81.000 (Klippenstraße am Start, sonst 42.000 bis
  60.000), rund 100 Zeichenaufrufe. Eine Strecke lädt am PC in 0,2 bis 0,5 s. Auf dem iPhone und in
  Safari ist nichts gemessen. Ruckelt es: zuerst `LEVELS` in render.js, dann `CHUNK` und die
  Dichte je Gegend (`ZONES`) in world.js.
- `createRenderer(canvas)` und `draw({ car, … })` gehen für den alten Prototyp weiter; Paket 5
  darf `car` und den Nachbau der Bildraten-Regelung im alten main.js streichen.
- Lieder und Klänge sind nur technisch geprüft: Nick sollte sie anhören.

**Für Paket 5**
1. `neu.html` wird `index.html`, `neu.css` wird `style.css`; alte Fassungen weg. `main.js` und
   `ui.js` in die Import-Map, alle `?v=` gemeinsam hoch.
2. Reihenfolge: `showScreen('load')`, zwei Bilder abwarten, dann `loadTrack` (hält kurz an), dann
   `startRace` und `hud.start`, erst danach `showScreen(null)`. Ohne WebGL 2 wirft
   `createStage`: `fillBroken` und `showScreen('broken')`.
3. Je Bild: `run.advance(dt, input)`, `run.drainEvents()` einmal holen und an `hud.handle(events)`
   und `sound.handle(events, run)` geben, dann `stage.drawRace(run, dt)`, `hud.draw(run)`,
   `sound.drive(run, { carId, light })` und `stage.pace(echteZeit)`.
4. Pause: `sound.pause(true)`, `drawRace` mit `dt = 0`, kein `pace`. Vor Menüs und Ergebnis
   `sound.park()`. Bei `finish` läuft das Rennen im Hintergrund weiter.
5. `sound.unlock()` in der ersten Berührung und noch einmal, wenn Musik oder Klänge eingeschaltet
   werden, jeweils nach `sound.set(…)`. Musik: `'menu'` in den Menüs, `songFor(race)` im Rennen.
6. Garage: je Bild `showCar` mit `panel: panelOf(name)`; Ziehen auf dem Bild ruft `turnCar`.
   Titel und Garage brauchen eine geladene Strecke, zum Beispiel die zuletzt gefahrene.
7. `resize()` auch bei Drehung und nach `pageshow`. Die Fahrtasten sitzen in `#drive`; gelenkt
   wird mit dem Rest der linken und rechten Hälfte.

## Festgelegt in Paket 5 (`index.html`, `main.js`, `ui.js`, `input.js`)
Die Vollversion hat den Prototyp ersetzt; `neu.html` und `neu.css` heißen jetzt `index.html` und
`style.css`. **Veröffentlichen:** in `index.html` alle `?v=` gemeinsam hochzählen, neue Module in
die Import-Map.

- `main.js` führt `way`, den Weg durch die Menüs: „Zurück“ geht genau eine Stufe zurück. Die
  Garage ist auch aus Pokal und Streckenwahl erreichbar, nie während einer Fahrt.
- Im Ziel wird im selben Bild gewertet und gespeichert, das Ergebnis folgt 2,6 s später. Wird die
  Seite in dieser Zeit verdeckt, erscheint es sofort.
- Beim Verlassen der Seite hält das Rennen an, auch wenn die Strecke gerade noch lädt. Nichts
  läuft von selbst weiter: Musik kommt nach der Rückkehr erst mit der ersten Berührung, das Rennen
  mit „Weiterfahren“ und 1,2 s Vorlauf.
- Lenkung und Lenkhilfe wirken aus der Pause heraus sofort (`run.setControls`).
- Geht Speichern nicht, fährt der Geist dieser Sitzung aus dem Arbeitsspeicher mit.
- Der Hintergrund am Anfang ist die Strecke des nächsten Rennens im offenen Pokal, sonst die
  Kairunde; danach bleibt die zuletzt gefahrene.
- `globalThis.rennspiel` gibt es nur für Tests.

## Leistung (nach Paket 5, Thread 4)
Ziel: weniger Arbeit je Bild bei gleichem Bild. 64 Augenblicke auf sechs Strecken, alt gegen neu:
höchstens 0,005 % der Bildpunkte weichen sichtbar ab.

- **Löcher getrennt:** Shader mit `discard` verhindern auf Handy-Grafikchips das Überspringen von
  Verdecktem. `splitHoles` in render.js legt Laub und angeschnittene Radkästen ans Ende des Netzes;
  gezeichnet wird erst alles Dichte, dann die Löcher, dann Durchscheinendes. Neue Ebenen mit
  Löchern gehören in `isLeafy` und in die Abfrage `leaf` in shaders.js, neue Ausschnitte am Auto in `nearArch`.
- **Nur Nötiges:** Schatten werfen nur Netze, deren Schatten ins Bild oder Spiegelbild fallen kann;
  das Spiegelbild endet an der Straße (`mirrorTop`). Wer in `ROAD_FS` die Wellen oder die 190 m
  ändert, passt `mirrorTop` an.
- **Grafikstufe:** Runter nach zwei langsamen Sekunden nacheinander, wieder hoch nach `CALM` ruhigen
  Sekunden; nach vier Fehlversuchen bleibt eine Stufe gesperrt.
- **`warmUp`** zeichnet vor dem ersten Rennen einmal alles, was sonst erst mittendrin entstünde.
- Gemessen am PC ohne Grafikkarte: 3 bis 6 % weniger Zeit je Bild. Der Gewinn auf dem iPhone ist offen.

## Ausbau: Optisches Tuning
Gewünscht: Jedes Auto lässt sich auch optisch tunen, mit Spoilern, Felgen, getönten Scheiben und mehr. Alles steht in
`LOOKS` (config.js): 10 Teile, dazu die drei freien Farben für Felgen, Streifen und Unterbodenlicht (`colorOf`).

**Regeln**
- Reine Optik: kein Teil ändert Fahrwerte, Stärke der Gegner oder Kollisionen.
- Jedes Teil gibt es für alle sechs Autos. Gekauft wird je Auto, danach ist Wechseln und Zurückbauen gratis. Farben sind immer gratis.
- `stock` (bei Farben der erste Eintrag) ist genau das heutige Aussehen des Autos, auch sein eigener Flügel, seine Rohre und Streifen.
  `none` beim Spoiler entfernt nur den Flügel, nicht Dachreling oder Lüftungsschlitze.
- Einzige gewollte Änderung an `stock`: Die Scheiben sind heute fast schwarz. „Klar“ darf heller werden, damit Tönung sichtbar ist.
- **Anprobieren vor dem Kauf:** Antippen zeigt das Teil sofort am Auto, gekauft wird erst mit einem eigenen Knopf samt Preis. Wer die
  Garage verlässt, Auto oder Teil wechselt, sieht wieder das Montierte. Das Anprobierte steht nie im Spielstand.
- Alle Formen, Namen und Muster sind selbst entworfen. ids nie umbenennen und keine Einträge streichen (sie sind gekauft).

**Daten:** `garage[auto] = { paint, upgrades, look, bought }`. Aufrufe in state.js: `lookPrice` (0 heißt: gehört dir), `buyLook` (kauft und
montiert), `setLook` (montiert Vorhandenes), `createLook(teilweise)` (füllt Fehlendes mit Werkszustand). Spielstand 2: Autos aus Stand 1
bleiben, wie sie sind. Geister tragen `look`; alte Geister fahren wie ab Werk weiter. Gegner dürfen in `DRIVERS` ein `look` haben.
`run.cars[i].look` und `run.ghost.look` reichen es durch und können fehlen: beim Zeichnen immer `createLook(look)`.

**Pakete** (jedes durch Thread Q; `main` erst nach Paket 5, gemeinsam als `?v=7`)
1. **Daten und Spielstand:** config.js, state.js und das Durchreichen von `look` in race.js (drei Zeilen, keine Rechnung). Die Simulation
   ist damit fertig, Paket 2 entfällt.
3. **Preise und Gegner:** Preise in `LOOKS` gegen das Preisgeld abstimmen: das erste Teil nach ein bis zwei Rennen, ein ganzes Auto in etwa
   dem Preis des nächsten Autos am Anfang; Optik darf niemanden zwingen, auf Motor oder Auto zu verzichten. Den sieben Gegnern in `DRIVERS`
   je ein passendes, unterscheidbares `look` geben. Die Pokale bleiben ohne Änderung an Tempo und Stärke.
4. **Bild und Oberfläche:**
   - `buildCar(carId, detail, look)`: Form ändern Spoiler, Felgen, Karosserie, Haube und Auspuff; der Zwischenspeicher in render.js braucht
     sie im Schlüssel. Beim Anprobieren entstehen viele Netze: nicht mehr Benötigtes freigeben. Der Rest geht über Werte an den Shader.
   - Teile sitzen an jeder der sechs Karosserien richtig (Heckform, Radstand, Spur), schweben nicht und stecken nicht ineinander; Räder
     schleifen beim tiefen Fahrwerk nicht durch den Kotflügel, Breitbau passt zu den Radkästen. Mittlere und ferne Netze zeigen
     Spoiler, Farben und Karosserie vereinfacht; das Zeichenbudget oben gilt weiter.
   - Unterbodenlicht: weicher Schein auf der Straße, nur beim eigenen Auto, bei Abendsonne schwächer; Pulsieren langsam (höchstens einmal je Sekunde), ruhig, wenn
     „Wackeln und Unschärfe“ aus ist. Auf den Grafikstufen 0 und 1 darf es einfacher sein.
   - Kein Teil verdeckt die Sicht auf die Straße, auch nicht der hohe Flügel in der Rennkamera. Bremslichter und Kennzeichen bleiben sichtbar.
   - Garage: Lack und Optik zusammen unter einem Reiter „Optik“, daneben „Tuning“. Darin eine wischbare Reihe der Teile mit Zeichen,
     darunter die Einträge mit Name und Preis, Haken oder „Montiert“, die Farben direkt beim Teil. Das Auto bleibt beim Auswählen sichtbar,
     auch bei 568 × 320; die Kamera zeigt das gewählte Teil (Heck beim Spoiler und Auspuff, Seite bei Felgen).
   - Schnittstelle: `look` in `stage.startRace` und `stage.showCar`, `fillGarage(state, carId, tab, { part, tried })`.
   - Hat ein Auto ein Teil fast schon ab Werk (Bussard vier Rohre, Kiebitz Doppelstreifen), muss das gekaufte dort sichtbar anders aussehen.
   - `colorOf()` in render.js rechnet mal 0,45, das gilt nur für Lack. Felgen (0,62) und Streifen (0,72) stehen im Shader ohne diesen Faktor:
     Silber und Creme müssen genau das heutige Aussehen ergeben.
   - Die Streifenfarbe gilt auch für Streifen ab Werk. Hat das Auto keine Streifen oder kein Unterbodenlicht, entfällt die Farbwahl dazu.
   - Offen aus der letzten Prüfung: `warmUp()` stellt `scenery.light` in `finally` zurück; `pace()` sperrt ein Handy, das nur auf Stufe 0
     oder 1 schnell genug ist, nicht auf Stufe 4.
5. **Zusammenbau:** `garage.tried = { part, option }` in main.js, neue Aktionen, Klänge, `look` an `startRace` und an den Geist im
   Arbeitsspeicher (`trialLap`, dort als Kopie mit `createLook(look)`, sonst wechselt der Geist beim Umbauen mit), Speichern nach jedem Kauf, `?v=7`.

**Festgelegt in Paket 3** (nur config.js; mit Testfahrern simuliert, niemand hat es von Hand gespielt)
- **Preise** kosten für alle Autos gleich: 250 bis 2.000 je Teil. Ein Satz aus allen zehn Teilen kostet 4.400 bis 10.200, im Mittel 7.200, der Dachs 7.000.
  Alles für ein Auto zusammen: 21.950.
- **Tempo der Karriere**, 12 Läufe (schwacher Fahrer auf „Leicht“, mittlerer auf „Normal“): Das erste Teil gibt es nach dem ersten Rennen. Wer zuerst den Falter für
  6.300 ausbaut, hat den Dachs 12 bis 22 Minuten später, alle sechs Autos aber etwa zur gleichen Zeit (26 Minuten früher bis 20 später, also Zufall).
  Wer jedes Auto vor allem anderen ausbaut, hat alle sechs 20 bis 66 Minuten später. Jeder Lauf bekam alle Autos.
- **Gegner:** Alle sieben haben ein eigenes `look`, Oda und Jonte schlicht, Salka und Tarek auffällig. Kein Unterbodenlicht, das gibt es nur am eigenen Auto.
  Die beiden Dachse (Jonte, Bruno) brauchen nun getrennte Netze: sieben Gegnerformen statt sechs. Rennen verlaufen genau wie vorher.
- **Für Paket 4:** Die Zusammenstellungen hat noch niemand im Bild gesehen. Passt eine nicht zur Karosserie, darf Paket 4 sie in `DRIVERS` ändern.

**Festgelegt in Paket 4** (js/parts.js neu; model.js, render.js, shaders.js, stage.js, screens.js, icons.js, index.html, style.css)
- **Teile** stehen in js/parts.js und richten sich nach den Kurven aus `SPECS`; ein neues Auto braucht dort nichts. `stock` liefert Punkt für Punkt das alte
  Netz. Grenzen eingehalten: mittleres Netz höchstens 4.946 Dreiecke, fernes höchstens 790, mit jeder Zusammenstellung.
- **Zwischenspeicher:** Schlüssel ist `shapeKey(detail, look)`; Farben, Lackart, Scheiben, Streifen und die schwarze Haube sind Werte für den Shader (`styleOf`).
  Es bleiben höchstens 24 Netze liegen, das am längsten nicht benutzte fällt heraus. Ein Rennen braucht 15.
- **Fahrwerk:** Die Karosserie sinkt um 3,5 oder 7 cm, die Räder bleiben. Der Radkasten wandert zu 58 % mit hoch, damit nichts schleift; tiefer heißt auch
  weniger Nicken und Neigen. Der Breitbau stellt die Räder 5 cm weiter außen, nur im Bild.
- **Scheiben:** „Klar“ ist heller und zeigt die Sitze angedeutet. Sonst gleicht jedes Auto ab Werk dem alten Bild.
- **Unterbodenlicht:** beim eigenen Auto, nachts voll, im Regen etwas schwächer, bei Abendsonne 42 %. Ein Puls dauert 1,8 Sekunden; ohne Effekte leuchtet es ruhig.
  Es kostet so wenig, dass es auf allen Stufen gleich ist.
- **Bussard:** Gekaufte Luftschlitze ersetzen seine eigenen, sonst lägen sie übereinander. Vier Rohre sind dort dicker, sitzen anders und haben eine Blende.
- **Stufenwahl:** Bringen zwei Stufen weniger nichts, wird erst Stufe 0 probiert. Nur wenn auch das nichts ändert (Stromsparmodus), geht es fest zurück.
- **Tempo:** acht Autos kosten im Software-WebGL etwa 2 % mehr Zeit je Bild als v=6. Die `look` der Gegner bleiben, wie Paket 3 sie gesetzt hat.
- **Garage:** Ein Tipp auf einen Eintrag meldet immer `look`; ob montiert oder nur anprobiert wird, entscheidet main.js über `lookPrice`.
- Nicht geprüft: echtes iPhone, Safari.

**Für Paket 5 zu verdrahten** (main.js)
- `garage = { car, tab: 'look', part: 'finish', tried: null }`, `fillGarage(state, garage.car, garage.tab, garage)`. Der Reiter heißt jetzt `look` statt `paint`.
- `part` (id): `garage.part = id`, `tried = null`. `look` (id = Eintrag, value = Teil als JSON): kostet er etwas (`lookPrice > 0`), nur `tried = { part, option }`;
  sonst `setLook`, speichern und `tried = null`. **Farben kommen auf demselben Weg** (value ist dann z. B. `rimColor`): dort `tried` stehen lassen, damit man
  die Farbe an der anprobierten Felge sieht. `look-buy`: `buyLook` mit `tried`, dann `tried = null` und speichern.
- `tried = null` auch bei `car-prev`, `car-next`, `tab`, `car-buy` und beim Verlassen der Garage.
- Bild: `showCar({ …, look: triedLook(state, carId, tried), part })`; `part` nur im Reiter `look` und bei eigenem Auto, sonst null. `triedLook` steht in screens.js.
- `startRace(run, { carId, paint, look })`; Geist im Arbeitsspeicher mit `look: createLook(look)`.

**Festgelegt in Paket 5** (nur main.js, `?v=7`)
- `garage.tried` lebt nur in main.js und wird bei jedem Wechsel von Teil, Auto, Reiter oder Bildschirm geleert (`go()`). Lack und Farben lassen das Anprobierte stehen.
- Ein Autowechsel behält das gewählte Teil, so lassen sich alle Autos am selben Teil vergleichen.
- Klang: anprobieren `tap`, kaufen `buy`, montieren `tune`, Lackart, Scheiben, Streifen und Farben `paint`.
- Geister im Speicher und im Arbeitsspeicher behalten das Aussehen der Bestzeit, auch wenn das Auto danach umgebaut wird.

**Prüfpunkte für Thread Q:** alte Stände behalten Geld, Autos, Lacke, Tuning, Pokale, Bestzeiten und Geister; ohne Zutun sieht jedes Auto aus wie vorher (außer
Glas) und jedes Rennen verläuft gleich; kein Teil ohne Kauf montiert, nichts doppelt bezahlt; jede Kombination an jedem Auto ohne Fehler; flüssig wie v=6.

## Bedienung und Bild
Linke und rechte Bildschirmhälfte lenken, Tasten für Drift und Turbo liegen in beiden Ecken
wie im Prototyp, dazu Tastatur. Im Hochformat stehen Platz und Runde oben, das Tempo unten in
der Mitte; im Querformat rücken die Anzeigen an die Ränder, die Straße bleibt frei.

## Prüfpunkte für Thread Q
- Läuft ohne Build-Step; alle Importe relativ mit `.js`; keine fremden Dateien.
- Eigene Autos, Namen, Zeichen und Klänge, nichts erinnert an eine Marke.
- Kein Auto verlässt die Strecke, fährt durch andere hindurch oder bleibt dauerhaft hängen;
  lange Pausen und große Zeitsprünge ergeben keine Fehler.
- Flüssig mit acht Autos, sonst senkt sich die Grafikstufe von selbst.
- Brauchbar von 360 × 640 bis 932 × 430 px, im Querformat ab 568 × 320, Touch-Ziele mindestens 44 × 44 px, kein
  ungewolltes Zoomen, Scrollen oder Markieren.
- Kein Ton vor der ersten Berührung und keiner bei Stummschaltung.
- Kein Rennen wird doppelt gewertet; leerer, voller oder kaputter Speicher wird abgefangen;
  die anderen Spiele bleiben unberührt.
