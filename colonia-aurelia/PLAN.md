# Colonia Aurelia – Bauplan

Ein eigenes, vereinfachtes Römer-Aufbauspiel für den Handy-Browser (iPhone,
Hoch- und Querformat). Eigener Name, eigene Grafiken, Texte und Missionen; nichts wird aus
bestehenden Spielen übernommen. Oberfläche auf Deutsch.

Technik: statische Dateien ohne Build-Step, ES-Module mit relativen Pfaden und
`.js`-Endung, Speichern in `localStorage`, GitHub Pages.

## Spiel in Kürze
Auf einer Karte mit Wiesen, Ackerland, Wasser, Wald und Fels legt man Straßen und
Gebäude an. Wohnhäuser steigen auf, wenn sie Wasser, Nahrung, Tempel und Waren
bekommen. Einwohner arbeiten in Betrieben und zahlen Steuern. Jede Mission hat
Ziele (z. B. Einwohnerzahl). Die Zeit läuft in Monaten, mit Pause und Vorlauf.

Vereinfachungen: Versorgung wirkt im Umkreis und braucht Straßenanschluss (die
sichtbaren Figuren sind reine Anzeige), kein Militär, kein Offline-Fortschritt.

## Pakete (jedes geht vor `main` durch Thread Q)
1. **Daten & Speicherstand:** `manifest.json`, `js/config.js`, `js/state.js`.
2. **Simulation:** `js/engine.js` – Monatstakt, Straßenanschluss, Versorgung im
   Umkreis, Arbeitskräfte, Nahrung und Waren, Aufstieg und Abstieg der Häuser,
   Steuern und Unterhalt. Rein rechnend, ohne DOM.
3. **Inhalt & Balancing:** `js/levels.js` – Missionen mit Karten und Zielen
   (Format für `startLevel()` in state.js), Abstimmung der Werte in `config.js`.
4. **Oberfläche & Grafik:** `index.html`, `style.css`, `js/render.js` (Karte mit
   eigenen Vektorgrafiken), `js/icons.js`.
5. **Zusammenbau & Steuerung:** `js/ui.js`, `js/main.js` – Tippen zum Bauen,
   Straßen ziehen, Karte verschieben und zoomen, Speichern, Versionsnummern
   gegen alten Browser-Cache.

## Hinweise aus der Prüfung von Paket 1
- Engine: Beim Laden bleiben nur `id, type, x, y, level, residents, progress`
  erhalten, `residents` wird abgerundet. Weitere Felder in `sanitizeBuildings()`
  (state.js) ergänzen, sonst gehen sie verloren.
- Engine: Ein beschädigter Stand kann Gebäude auf Wasser, Wald oder Fels
  enthalten; das muss die Engine aushalten.
- Engine und Oberfläche: `buildingAt()` durchsucht die ganze Liste. Je Takt oder
  Frame einen Feld-Index aufbauen.
- Inhalt: `startLevel()` füllt fehlendes Gelände still mit Wiese. Für `levels.js`
  prüfen, dass jede Karte genau size² gültige Zeichen hat.

## Prüfpunkte für Thread Q
- Läuft ohne Build-Step; alle Importe relativ mit `.js`.
- Nur eigene Grafiken (HTML/CSS/SVG/Canvas).
- Simulation übersteht leere Karte, fehlende Straßen, Abriss mitten im Betrieb
  und lange Pausen.
- Touch-Ziele mindestens 44 × 44 px, nichts bricht bei 360 px Breite um.
- Leerer oder kaputter Speicherstand wird abgefangen.

## Veröffentlichen
Bei jeder Veröffentlichung in `index.html` alle `?v=…` gemeinsam hochzählen
(CSS, `main.js`, Import-Map) und neue Module in die Import-Map eintragen.

## Ausbau: isometrische Ansicht mit Bewohnern
Eigener Stil; nichts wird von bestehenden Spielen abgezeichnet oder nachgebaut.

- **Paket 4:** `js/render.js` zeichnet isometrisch (Kacheln und Gebäude als
  zwischengespeicherte Bilder, nach Tiefe sortiert). `js/walkers.js` bewegt
  Bürger, Träger und Arbeiter. Reine Anzeige: liest `city` und `analyze()`,
  ändert nichts und wird nicht gespeichert.
- **Paket 2:** nichts zu tun. Simulation und Speicherstand bleiben unverändert.
- **Paket 5:** in `main.js` je Frame
  `if (view.tick(ui.blocked() ? 0 : dt * state.speed)) dirty = true;`
  (sonst stehen die Figuren still). In `ui.js` beim Ansehen und Abreißen
  `view.pick()` statt `view.cellAt()` nehmen, damit auch Dächer antippbar sind.
  Gesten auf der schrägen Karte nachprüfen. `?v=` gemeinsam hochzählen.

## Ausbau 2: Komfort, Ereignisse, neue Gebäude, freies Spiel, Rundgang
Gewünscht: 1 Rückgängig, 2 Problemzeichen über Gebäuden, 3 Beraterzeile und geführte
erste Mission, 5 Ereignisse (abschaltbar), 6 Therme, Theater und Hafen mit Handel,
7 freies Spiel und weitere Missionen mit einstellbaren Reglern, 8 Ton mit
Stummschalter, 9 nur Bewegtes neu zeichnen, dazu Querformat und ein 3D-Rundgang.

**Reihenfolge: 1 → 2 → 3 → 4 → 5, danach der Rundgang (6).** Jedes Paket baut auf dem
Zweig des vorigen auf und geht durch Thread Q. Auf `main` kommt der Ausbau in zwei
Ausgaben, weil `main` sofort das laufende Spiel ist und die Teile einander brauchen
(ohne Paket 4 hätte die Therme kein Bild):
- **Ausgabe A (v=4):** Pakete 1 bis 5 gemeinsam nach der Freigabe von Paket 5.
- **Ausgabe B (v=5):** der Rundgang.

Alte Spielstände laufen unverändert weiter: Bei ihnen sind Ereignisse aus, alle Regler
stehen auf den bisherigen Werten, die Stufen Zelt bis Villa behalten ihre Bedürfnisse.

### Paket 1 – Daten und Speichern (`config.js`, `state.js`, `manifest.json`)
Fertig, Stand 2 des Speicherformats. Neu, Einzelheiten stehen in den Dateien:
- `undo(city)`, `undoInfo(city)`; `placeBuilding`/`demolish` nehmen ein `stroke`-Objekt,
  damit ein ganzer Straßenzug ein Schritt ist.
- `city.settings` mit `SETTINGS`, `DIFFICULTIES`, `changeSetting`, `difficultySettings`,
  `difficultyOf`; `state.prefs` (Ton, Berater, zuletzt gewählte Regler).
- `city.trade` mit `TRADE`, `setTrade`; `city.events` mit `EVENTS`, `EVENT_PACE`.
- Eigener Platz für das freie Spiel: `state.parked`, `cityOf`, `switchCity`, `isFree`.
- Gebäude `baths`, `theatre`, `harbour`; Hausstufen „Domus“ und „Palast“.

### Paket 2 – Simulation (`engine.js`)
- Regler anwenden: `patience` statt `RULES.graceMonths`, `growth` statt
  `settlersPerMonth`, `appetite` auf den Verbrauch, `taxes` und `upkeep` als Faktor.
  Mit Standardwerten muss exakt das bisherige Ergebnis herauskommen.
- Dienste `bath` und `culture` wirken wie `faith`.
- Hafen: monatlich nach `city.trade` und `TRADE` kaufen und verkaufen, gekauft wird nur
  mit vorhandenem Geld. Einnahmen und Ausgaben in `analyze()` und im Bericht ausweisen.
- Ereignisse nach `EVENT_PACE` auslosen, Wirkung nach `EVENTS`. Zufall nur aus
  `city.seed` und dem Monat, damit Speichern und Laden denselben Verlauf ergibt. Bei
  `events: 'off'` startet nichts Neues, Laufendes endet normal; `nextEvent` beim
  Wiedereinschalten neu setzen. Beginn und Ende im Monatsbericht melden. Ein
  getroffenes Gebäude steht still (`problem: 'event'`); gibt es das Ziel
  nicht mehr (Abriss oder `undo()`), endet das Ereignis.

Fertig. Für die nächsten Pakete:
- `analyze()` liefert zusätzlich `trade` (Handel des nächsten Monats), `events` (laufende
  Ereignisse, daraus anzeigen statt aus `city.events`) und `farmFactor`.
- Monatsberichte melden `trade`, `started` und `ended`; `advance()` gibt sie zurück.
- `RULES.graceMonths` und `RULES.settlersPerMonth` sind entfallen, es gelten die Standards
  von `patience` und `growth` in `SETTINGS`.
- Verkauft wird bis auf die halbe Lagerreserve, stillstehende Speicher zählen dabei mit.
  Geschenke entstehen am Monatsende und hängen an der Einwohnerzahl.
- Ereignisse, die nichts bewirken könnten (Dürre ohne Hof, alles geschützt), fallen aus.

### Paket 3 – Inhalt und Balancing (`levels.js`, neu `advisor.js`, Werte in `config.js`)
- Mission 1: Ziel so ändern, dass Brunnen nötig sind (z. B. 8 Hütten).
- Drei bis vier weitere Missionen mit Hafen, Therme und Theater, mit eigener Lage und
  eigenem Ziel statt nur größerer Zahlen.
- Freies Spiel: `freeLevel({ size, landscape, seed })` erzeugt eine spielbare Karte mit
  `id: FREE_LEVEL_ID`, ohne Ziele. `levelById(FREE_LEVEL_ID)` muss Name und Text
  liefern, sonst verwirft `main.js` die Stadt beim Laden.
- `advisor.js`, reine Funktion: `advice(city, info, level)` gibt genau einen nächsten
  Rat `{ id, text, tool?, building? }`, Wichtigstes zuerst (keine Straße, kein Wasser,
  Hunger, Schulden, nächste Stufe, Ziel). Die geführte erste Mission folgt aus dem
  Zustand der Stadt, es wird kein Schritt gespeichert.
- Regler, Schwierigkeitsgrade, Preise und Ereignisse mit simulierten Partien prüfen:
  Jede Mission ist auf „Schwer“ mit häufigen Ereignissen schaffbar, Handel ist keine
  Gelddruckmaschine (auch Kaufen und sofort Verkaufen nicht).

Fertig. Für die nächsten Pakete:
- `levels.js`: vier neue Missionen am Ende der Liste, `freeLevel()`, Auswahl für das
  Startfenster in `FREE` (config.js). Neue Zielarten `trade` und `grain`; `goalStatus()`
  liefert Namen und Zahlen wie bisher. Der Startwert `seed` kommt von Paket 5.
- `advice()` gibt immer genau einen Rat. `tool` kann auch `'demolish'` sein. Ohne `tool`
  gibt es nichts zu bauen: warten, sparen, Platz schaffen (`hungry`) oder im Hafen
  umstellen (`buy-grain`, `buy-pottery`, `stop-pottery`, `sell-pottery`, `sell-clay`;
  `building` ist dann der Hafen). Nach
  Umbau und Monatswechsel aufrufen, nicht je Frame (große Stadt: um 10 ms).
- Neues Ereignis `storm` (Unwetter): Es braucht ein eigenes Zeichen. Es gleicht die
  erfreulichen Ereignisse aus.
- Handel: 40 statt 20 Einheiten je Hafen; Ton kaufen und Geschirr verkaufen bringt
  nichts, mit Unterhalt sogar Verlust.

### Paket 4 – Oberfläche und Grafik (`index.html`, `style.css`, `render.js`, `sprites.js`, `icons.js`, `texts.js`, neu `sound.js`)
- Bilder für Therme, Theater, Hafen, Domus und Palast; Werkzeugknöpfe; Höhen in
  `HEIGHT` für `pick()`; Namen für `bath` und `culture` in `NEED_NAMES`.
- Problemzeichen über Gebäuden: je Mangel ein eigenes, auch ohne Farbe
  unterscheidbares Zeichen; bei Häusern, was gerade fehlt. Weit herausgezoomt bündeln.
- `texts.js` liest noch `RULES`: Wo es um Geduld oder Verbrauch geht, gilt `city.settings`.
- Beraterzeile, Rückgängig-Knopf, Tonknopf, Ereignis-Anzeige, Handelsfenster,
  Startfenster mit Schwierigkeitsgrad und Reglern, Eintrag „Freies Spiel“.
- Querformat: Werkzeuge an der Seite, Karte in voller Höhe, ab 568 × 320 px.
- Nur Bewegtes neu zeichnen: Ruhendes in Ebenen zwischenspeichern, je Bild nur Figuren
  und Belebtes erneuern. Vorher und nachher die Zeit je Bild messen und nennen.
- `sound.js`: kurze, selbst erzeugte Klänge (WebAudio, keine Dateien): bauen, abreißen,
  Aufstieg, Ereignis, Sieg. Erst nach der ersten Berührung starten (iPhone).

Fertig. Für Paket 5 (neue Module `panels.js`, `signs.js`, `sound.js`; alles ist gebaut, aber
noch nicht angeschlossen):
- `render.js`: Nach jeder Änderung an der Stadt (auch Handel und Regler) `game.changed()`
  aufrufen; `draw()` erkennt Neues nur am neuen `info`-Objekt. `view.tick()` weiter je Frame
  aufrufen, auch mit 0: Nach dem Zoomen wird das Bild erst dadurch wieder scharf.
- Karte: `#undo-button` (`disabled` nach `undoInfo()`), `#sound-button` (`setIcon()` mit
  `sound-on`/`sound-off`, `aria-pressed`), `#events` mit `renderEvents()` und
  `eventsRunning()`, `#advisor` mit `#advisor-text`, `#advisor-go` (`disabled` ohne
  `tool` und `building`) und `#advisor-close`. Der Berater weicht dem Infofeld von selbst.
- `#info-trade` nur bei einem gewählten Hafen zeigen. `#stat-trade` ist Erlös minus Kosten.
- Fenster `#start-modal`, `#settings-modal`, `#trade-modal` in `modals` aufnehmen, sonst läuft
  die Zeit weiter. Inhalt aus `createSettingsForm()` und `createTradeForm()`; für den Start eine
  Kopie von `state.prefs.city` übergeben. Knöpfe: `#settings-button`, `#trade-button`,
  `#free-button` mit `#free-status`, `#start-confirm`, `#start-cancel`, `#sound-switch`,
  `#guide-switch` (`setSwitch()`).
- Ohne Ziele (freies Spiel) steht am Zielknopf „0/0“, und „Mission neu starten“ passt nicht.
- `sound.js`: `createSound(state.prefs.sound)` beim Start; `setEnabled()` direkt im Klick.
- Querformat: Infofeld und Berater liegen links unten, `reveal()` muss dort auch seitlich
  ausweichen.
- Zeit je Bild mit Figuren, Handy-Auflösung (DPR 3), Chromium ohne Grafikkarte: Stadt mit
  762 Gebäuden 61 → 10 ms, mit 370 Gebäuden 55 → 16 ms.

### Paket 5 – Zusammenbau (`ui.js`, `main.js`)
- Rückgängig (Geste als `stroke` übergeben), Berater mit Sprung zum Gebäude oder
  Werkzeug, Regler auch im laufenden Spiel, Ereignisse mit einem Tipp aus- und
  einschaltbar, Handel, Ton, freies Spiel und Wechsel zwischen den Städten.
- Die Warnung „Stadt geht verloren“ nur, wenn `cityOf()` dieselbe Art schon belegt.
- `main.js` prüft beim Laden nur `state.city` gegen `levelById()`; `state.parked` ebenso
  prüfen, sonst öffnet ein Wechsel eine Stadt ohne Mission.
- Alte Städte haben Ereignisse aus, neue starten nach `state.prefs.city` mit „normal“.
  Das Startfenster muss diese Wahl deutlich zeigen.
- Drehen des Geräts mitten im Bauen, Gesten und alte Spielstände prüfen. Danach
  Ausgabe A: `?v=4`, neue Module in die Import-Map.

Fertig. Für den Rundgang (Paket 6):
- Jedes Fenster in `modals` (ui.js) hält die Stadt an; ein Vollbild gehört dort hinein.
- `game.switchCity()` und `game.openMission(level, settings)` wechseln die Stadt, `ui.reset()`
  räumt danach auf.
- Regler im laufenden Spiel werden auch zur Vorgabe für die nächste Stadt (`prefs.city`).

### Paket 6 – 3D-Rundgang (neu `tour.js` von Thread 4, Anschluss von Thread 5)
- Geführte Kamerafahrt in Augenhöhe entlang der Straßen, vorbei an den wichtigsten
  Gebäuden; Ziehen schaut sich um, dazu Pause und Schließen.
- WebGL ohne fremde Bibliothek, einfache eigene Körper aus Quadern, Dächern und Säulen.
  Erst beim Öffnen laden (`import()`). Liest die Stadt nur, die Zeit steht still.
- Fehlt WebGL oder gibt es keine Straße, erscheint ein Hinweis statt eines Fehlers.

Fertig (`tour.js`, dazu `tour-path.js` mit dem Weg und `tour-models.js` mit den Körpern).
`index.html` steht auf v=5. Für den Anschluss (Thread 5, nur `ui.js`):
- `$('tour-modal')` in `modals` aufnehmen, dann steht die Stadt währenddessen still.
- `#tour-button` (im Zielfenster): Zielfenster schließen, dann
  `const { openTour } = await import('./tour.js'); openTour(modals.tour, state.city, game.info);`
  Schlägt das Laden fehl (kein Netz), einen Toast zeigen. Mehr ist nicht nötig: Öffnen,
  Schließen und Hinweise ohne Straße oder WebGL 2 erledigt `openTour()`.
- Angeschlossen in `ui.js`; während des Ladens steht die Stadt schon still.
- Ist die Darstellung zu langsam, verringert der Rundgang selbst die Auflösung.

**Frei gehen (v=6, Wunsch von Nick):** Oben im Rundgang „Geführt“ oder „Frei gehen“ wählen; frei
übernimmt man dort, wo die Führung gerade steht. Gehen kann man nur auf Straßen
(`createRoam()` in `tour-path.js`). Steuerknopf unten links: hoch und runter geht, seitlich lenkt;
Ziehen im Bild dreht den Blick, am Rechner gehen Pfeiltasten und WASD. Um Kurven ohne Abzweig
geht es von selbst, an Abzweigen entscheidet der Spieler. Kein Anschluss in `ui.js` nötig.

### Zusätzliche Prüfpunkte für Thread Q
- Spielstände des bisherigen `main` ergeben dieselbe Stadt und denselben Verlauf.
- Ereignisse aus heißt: keine neuen Ereignisse, in jeder Kombination der Regler.
- Hoch- und Querformat ohne Umbruch, Touch-Ziele mindestens 44 × 44 px.
- Kein Ton vor der ersten Berührung und keiner bei Stummschaltung.

## Ausbau 3: die fertige Version
Gewünscht: mehr Gebäude, zum Beispiel eine Feuerwehr, falls es brennt. Fest steht die
**Feuerwache mit echten Bränden**. Weitere Ideen liegen Nick zur Auswahl vor (Tabelle unten);
davon wird nichts gebaut, bevor die Antwort da ist. Das Datenmodell nimmt sie ohne Umbau auf.

**Reihenfolge 1 → 2 → 3 → 4 → 5**, jedes Paket durch Thread Q, jedes auf dem Zweig des vorigen.
Auf `main` kommt alles gemeinsam nach Paket 5 (`?v=8`), weil neue Gebäude vorher kein Bild haben.
**Paket 2 beginnt mit der Feuerwache; die Auswahl kommt als Ergänzung von Paket 1 dazu.**

**Alte Spielstände** (Stand 2 → 3) laufen unverändert weiter: Bei ihnen steht der neue Regler
„Gefahren“ auf „aus“. Dann gilt wie bisher das Ereignis „Feuer“ mit Schutz durch Brunnen.

### Brände: Regeln
Sie gelten nur, wenn `city.settings.hazards` nicht `'off'` ist. Zahlen in `HAZARDS.fire`.
Eine Feuerwache **erreicht** ein Gebäude, wenn sie tätig ist, es in ihrem Umkreis liegt und beide am selben
Straßennetz hängen. Das gilt gleich fürs Verhüten, Löschen und für `guarded`; ein Gebäude ohne Straße ist also
ungeschützt. Beim Brunnen genügt der Umkreis. **Angrenzend** heißt: gemeinsame Kante, nicht über Eck.
Am Monatsende, nach den Ereignissen, in dieser Reihenfolge:
1. **Laufende Brände** (nur die, die schon zu Monatsbeginn brannten): Erreicht eine Feuerwache das Gebäude, ist der
   Brand gelöscht (`burning = 0`), ohne Schaden. Sonst greift er mit der Chance `spread` auf ein zufälliges
   angrenzendes brennbares Gebäude über und `burning` steigt um 1; über `burnMonths` wird es
   mit `burnDown()` zur Ruine. Ob eine Wache es erreicht, zählt nach dem Stand am Monatsbeginn (`analyze()`).
2. **Neue Brände:** Jedes Gebäude hat die Chance `rate` × `HAZARD_PACE` × Schutzfaktoren (`guards`, sie multiplizieren
   sich). Höchstens `maxStarts` je Monat, bei mehreren Treffern entscheidet der Zufall. Vor `graceMonths`
   geschieht nichts.
3. Jeder Brand beginnt mit `ignite()` (state.js), auch beim Übergreifen; es lehnt leere Wohnplätze und
   schon brennende Gebäude ab und löscht den Rückgängig-Verlauf. Neue und übergegriffene Brände zählen erst ab dem Folgemonat.

Ein brennendes Gebäude steht still wie bei `problem: 'event'` (neues `problem: 'fire'`). **Brennende Häuser:** Die
Bewohner zählen weiter als Einwohner, auch für Missionsziele, arbeiten aber nicht, zahlen keine Steuern und
verbrauchen nichts. Zuzug, Wegzug, Stufe und `progress` ruhen. Erst mit der Ruine sind sie fort.
Aller Zufall hängt wie bei Ereignissen nur von `city.seed`, Monat und Gebäude-id ab.
So bleiben etwa 30 Sekunden, um noch eine Feuerwache zu bauen oder eine Schneise zu reißen.

- Ruinen reißt man kostenlos ab. Ein brennendes Gebäude bringt beim Abriss nichts zurück.
- Das Ereignis `fire` fällt aus, solange Gefahren an sind. Sind sie aus, schützt
   neben dem Brunnen auch die Feuerwache davor. Beim Ausschalten gehen laufende Brände aus.

### Paket 1 – Daten und Speichern
Fertig: `HAZARDS`, `HAZARD_PACE`, Regler `hazards`, Gebäude `firehouse` und `ruin` (`placeable: false`),
Feld `burning`, `ignite()`, `burnDown()`, `safe` in `startLevel()`, Speicherstand 3.
`refundValue()` erwartet jetzt das Gebäude statt des Typs.

### Paket 2 – Simulation (`engine.js`)
Brände nach den Regeln oben. `analyze()` liefert zusätzlich `fires` (Zahl der Brände) und je Gebäude
`burning`, `guarded` (eine Feuerwache erreicht es) und `fireChance` (Chance je Monat, für Karte und Berater). Berichte melden `ignited`, `extinguished`
und `burned` mit id, Typ und Feld, weil es das Gebäude nach `burned` nicht mehr gibt. Mit
`hazards: 'off'` muss jeder alte Stand genau denselben Verlauf nehmen.

**Festgelegt in Paket 2** (genaue Felder am Kopf von `analyze()` und `stepMonth()`):
- `fireChance` steht schon in der Schonzeit (`graceMonths`) da, damit Karte und Berater rechtzeitig warnen
  können. 0 bei Gefahren „aus“, leeren Wohnplätzen und Gebäuden, die schon brennen.
- Mehrere Wachen oder Brunnen schützen nicht stärker als eine oder einer. `guarded` gilt für jedes Gebäude außer
  Straßen, auch bei Gefahren „aus“.
- `ignited` enthält auch übergegriffene Brände, ohne Kennzeichen. Nach `burned` stehen dort Ruinen mit neuen ids.
- Brennende Häuser haben keine `supplies` und `taxed: false`. Zeigt Paket 4 ihre Bedürfnisse an, sieht es nach
  Mangel aus: stattdessen nur den Brand melden.
- Schaltet man Gefahren aus, gilt sofort nichts mehr als brennend; das Feld `burning` selbst wird am
  Monatsende 0. Flammen also nach `info` zeichnen, nicht nach `building.burning`.
- Für Paket 3: Mit den Startwerten verloren dicht zugebaute Zufallsstädte (20 × 20) auf „Normal“ ohne Wachen
  0,7 Gebäude im Jahr, mit einigen zufällig gesetzten Wachen 0,3; im schlimmsten Fall 16 in zehn Jahren.
  (Endgültige Werte: „Festgelegt in Paket 3“.)

### Paket 3 – Inhalt und Balancing
- Mission 1 mit `safe: true`; Mission 2 führt die Feuerwache ein; eine neue Mission am Ende, in der Schutz zählt.
- Berater: brennt es, zuerst Feuerwache oder Personal; sonst rechtzeitig vor dem ersten Brand warnen; Ruinen räumen.
- Mit simulierten Partien belegen: eine geschützte Stadt verliert höchstens selten ein Gebäude, eine ungeschützte
  mittelgroße etwa eines je zwei bis drei Jahre auf „Normal“, ein Brand legt nie die ganze Stadt in Asche, alle
  Missionen bleiben auf „Schwer“ schaffbar.

**Festgelegt in Paket 3** (alles nur mit simulierten Partien geprüft, niemand hat es von Hand gespielt):
- `spread` 0,15 statt 0,25, die Raten bleiben. `spread` × `burnMonths` ist die Zahl der Folgebrände je Brand; sie muss
  deutlich unter 1 bleiben. Bei neuen Gefahren mit Ausbreitung gilt dasselbe.
- Verluste stehender Städte in zehn Jahren ohne Eingriff, „Normal“: ungeschützt mit 45 bis 60 brennbaren Gebäuden
  0,4 bis 0,6 im Jahr, mit 160 Gebäuden 1,4; mit Feuerwachen nach Rat des Beraters höchstens 0,11. Der größte einzelne
  Brand traf 10 von rund 160 Gebäuden, mit Gefahren „hoch“ 12 von rund 105.
- Alle elf Missionen mit je 24 Partien auf Leicht, Normal und Schwer: nur zwei Partien ohne Sieg (Tal der Quellen auf Schwer,
  Colonia Aurelia auf Normal), beide verbaut; mit anderer Bauweise gelingen sie. Auf Schwer dauert es mit Gefahren 10 bis 55 %
  länger als ohne.
- Neues Ziel `guarded` (bewohnte Häuser, die eine tätige Feuerwache erreicht), auch bei Gefahren „aus“ erreichbar.
  Neue Mission `trockenhuegel` am Ende der Liste. Ziele bestehender Missionen sind unverändert;
  „Brot für die Siedlung“ beginnt mit 1600 statt 1400 Denaren, damit die erste Feuerwache bezahlbar ist.
- Berater, neue ids: `fire` (Feuerwache bauen, `building` = Brand), `firebreak` (brennendes Gebäude abreißen, wenn eine Wache
  nicht möglich ist), `ruin` (Ruine abreißen), `firehouse` (vorbeugen, ab Monat 8). Erreicht eine Feuerwache den Brand,
  schweigt er dazu. `fire`, `firebreak` und `ruin` sind dringend: Die Oberfläche sollte sie ohne Verzögerung zeigen.
- Der Berater rät bei fast leerer Kasse jetzt zu Wohnplätzen statt zu endlosem Sparen. Das hilft auch ohne Gefahren.

### Paket 4 – Grafik, Oberfläche, Ton
- Bilder für Feuerwache und Brandruine, Flammen an jedem brennenden Gebäude, Löschtrupp auf der Straße;
  beides auch im 3D-Rundgang. Zeichen, Klang und Meldung mit Sprung zum Brand.
- **Baumenü nach Gruppen** (Wohnen, Versorgung, Betriebe, Dienste, Sicherheit, Schmuck), weil die Leiste sonst zu
  lang wird. Es muss die ganze Auswahl unten aufnehmen können, Touch-Ziele mindestens 44 × 44 px.
- **Karte einfärben:** Brandgefahr und Reichweite eines Dienstes, ein- und ausschaltbar.
- **Handbuch:** alle Gebäude mit Zweck, Kosten, Bedarf und Reichweite, aus `config.js` erzeugt.

**Festgelegt in Paket 4** (neue Module `catalog.js`, `layers.js`; Bilder, Baumenü und Brand-Chips laufen schon,
der Rest ist gebaut, aber noch nicht angeschlossen). Für Paket 5:
- `catalog.js`: `createBuildMenu()` füllt `#tools` und ist in `ui.js` schon angeschlossen; `menu.show(tool)` öffnet die
  Gruppe eines Werkzeugs. `#handbook-button` (im Fenster Stadt/Ziele) öffnet `#handbook-modal`; `createHandbook()`
  bei jedem Öffnen neu in `#handbook-body` setzen.
- Karte einfärben: `createLayerBar($('layers'), onPick)` (panels.js), `#layer-button` in der Ecke mit `aria-pressed`.
  Gewählte Kennung als `layer` in jedem Zweig von `overlay()` an `view.draw()` geben und die Leiste nach jeder Änderung
  mit `set(id, city, game.info)` auffrischen. Beim Öffnen das Infofeld schließen, beim Stadtwechsel `set(null)`.
- Brände: `eventsRunning()` enthält sie schon, ein Tipp auf den Chip springt hin. Neu ist `fireNews(report, city, info)`:
  Meldungen mit Klang (`alarm`, `extinguish`, `collapse`) und Gebäude; `info` ist der Stand nach dem Monat.
- `createSettingsForm(…, { safe })`: im Startfenster `level.safe` übergeben. Der Regler „Gefahren“ steht jetzt neben
  den Ereignissen. `#hazards-modal` ist das einmalige Angebot an alte Städte (`returnValue` `'on'` oder `'off'`).
- `#handbook-modal` und `#hazards-modal` gehören in `modals`. Import-Map enthält die neuen Module, `?v=` steht noch auf 7.
- Dringender Rat (`fire`, `firebreak`, `ruin`) ohne `ADVICE_DELAY`; bei Ruinen „kostenlos“ statt „0 Denare zurück“.

Neue Gebäude brauchen: Eintrag in `GROUPS` (catalog.js; ohne ihn stehen sie bei „Dienste“), Bild in `BUILD` (sprites.js)
und `BUILD` (tour-models.js), Höhe in `HEIGHT` (render.js) und, falls brennbar, `BLAZE_SPOTS` (tour-models.js). Neue Dienste erscheinen
von selbst beim Einfärben (Name und Zeichen in `layers.js`), Fakten im Handbuch kommen aus `config.js`.
`serviceReach()` in `engine.js` ist neu und rein lesend: dieselbe Regel wie in `analyze()`.

### Paket 5 – Zusammenbau
Anschluss von allem, Regler „Gefahren“ im Startfenster und im laufenden Spiel. Bei alten Städten einmal
anbieten, Gefahren einzuschalten. Im Spiel geänderte Regler werden zur Vorgabe für die nächste Stadt;
das „aus“ einer `safe`-Mission darf dabei nicht in `prefs.city` geraten. Danach `?v=8`.

**Festgelegt in Paket 5** (`?v=8`; entgegen dem Plan oben erscheint die Feuerwehr zuerst allein, die Auswahl danach):
- `city.offerHazards` merkt das Angebot je Stadt: `true` nur nach dem Anheben von Stand 2 auf 3, `false` nach der Antwort.
  Offene und abgelegte Stadt werden also je einmal gefragt, beim Öffnen; die erste Mission nie. „Einschalten“ nimmt die
  Stärke aus `prefs.city`, sonst „normal“. Schließen ohne Antwort gilt als „So lassen“.
- Der Regler „Gefahren“ wird nur dann Vorgabe für die nächste Stadt, wenn er im Spiel selbst geändert wurde (auch über den
  Schwierigkeitsgrad). In einer laufenden `safe`-Mission lässt er sich nicht einschalten.
- Alle Neuigkeiten eines Monats stehen in einer Meldung, Brände zuerst; Klang und Sprung beim Antippen gehören zur ersten.
- Der Berater antwortet sofort, sobald sich die Zahl der Brände oder Ruinen ändert, sonst nach `ADVICE_DELAY`.
- Straßen und Ruinen reißt ein Tipp ab `TAP_CELL` ohne Rückfrage ab.
- Der Knopf zum Einfärben öffnet die zuletzt gewählte Ansicht. Sie bleibt beim Bauen an und endet beim Stadtwechsel.

### Auswahl
Nick hat alles außer dem Amphitheater gewählt. Regeln und Aufteilung stehen in „Ausbau 3, Teil B“ ganz unten.

### Zusätzliche Prüfpunkte für Thread Q
- Spielstände von v=7 ergeben dieselbe Stadt und denselben Verlauf, auch die abgelegte Stadt.
- Speichern und Laden mitten im Brand ändert den Verlauf nicht.
- Kein Geld durch Abriss brennender Gebäude, Ruinen oder Rückgängig nach einem Brand.

## Ausbau 3, Teil B: Sicherheit, Warenketten, Bildung, Aquädukt, Überfälle, Senat
Gewählt: Präfektur, Baumeister, Arzt und Hospital, Öl und Wein, Schule und Bibliothek, Aquädukt, Kaserne mit Mauern
und Überfällen, Senat mit Rängen und Monument. Nicht gewählt: Amphitheater.

**Reihenfolge 1 → 2 → 3 → 4 → 5.** Teil A (Feuerwehr) erscheint vorher allein als `?v=8`, Teil B gemeinsam nach Paket 5
als `?v=9`. Paket 1 baut auf Paket 4 von Teil A auf (4b6655a); `main` mit v=8 ist seitdem eingearbeitet.

**Grundregeln:** ids nie umbenennen, Hausstufen nur hinten anfügen, Bedürfnisse alter Stufen nicht ändern. In vorhandenen
Städten stehen „Weitere Gefahren“ und „Überfälle“ auf „aus“, auch wenn Brände an sind; ohne Zutun des Spielers verlaufen sie wie in v=8. Zufall hängt nur von `city.seed`,
Monat und Gebäude-id ab, mit eigenen Fragen-Nummern je Regel. Zahlen in `config.js` sind Startwerte für Paket 3.
„Erreicht“ heißt wie bei der Feuerwache: tätig, im Umkreis, selbes Straßennetz.

### Kreuzungen: zwei Bauteile auf einem Feld
Auf jedem Feld liegt weiterhin genau **ein** Gebäude, `createIndex()` bleibt. Baut man Aquädukt oder Mauer auf eine Straße
(oder umgekehrt), ersetzt ein gemeinsames Bauteil das alte: `crossing` (Straße + Aquädukt), `gate` (Straße + Mauer),
`wallduct` (Mauer + Aquädukt). Tabelle `COMBINED`; `placeBuilding()`, `demolish()` und `undo()` können das schon. Der Abriss
entfernt nur das Aquädukt bzw. die Mauer. **Überall, wo heute `type === 'road'` steht** (engine, advisor, render, walkers,
tour, tour-path, ui), gilt jetzt `isRoad(type)` aus state.js, denn Tor und Kreuzung gehören zum Straßennetz.

### Gefahren (Regler „Weitere Gefahren“, `settings.dangers`)
Der bisherige Regler `hazards` heißt jetzt „Brände“ und gilt nur noch dafür; `HAZARDS[id].setting` nennt den zuständigen Regler.
Start wie beim Brand: Chance `rate` × `HAZARD_PACE` × `guards`, `graceMonths`, `maxStarts` je Gefahr. Beginn nur mit
`afflict(city, b, id)`. Ein Gebäude hat höchstens einen Schaden; brennende, rissige und kranke Gebäude fangen nichts Neues.
Auch beim Übergreifen werden nur Gebäude ohne jeden Schaden ausgewählt; `canIgnite()` in engine.js muss dafür `cracked` und `sick` mitprüfen.
Reihenfolge am Monatsende: Brand, Einsturz, Seuche, Diebstahl, dann Überfall.
- **Einsturz** (`cracked`, nie das Forum): Das Gebäude arbeitet mit Rissen normal weiter. Erreicht eine Bauhütte es, ist es zum nächsten Monatsende
  repariert (0). Sonst steigt `cracked`; über `months` folgt `collapse()`: Schutt, Bewohner fort.
- **Seuche** (`sick`, nur Häuser): Bewohner zählen als Einwohner, arbeiten und zahlen nicht, verbrauchen aber; Zuzug, Stufe
  und `progress` ruhen. Am Monatsende: Ein erreichendes Hospital heilt sofort. Sonst gehen `lost` Bewohner verloren (mindestens
  einer bleibt), dann springt sie mit `spread` auf ein zufälliges angrenzendes gesundes, bewohntes Haus ohne Arzt oder Hospital
  über, dann steigt `sick`; über `months` (mit Arzt über `monthsWithDoctor`) ist das Haus gesund.
- **Diebstahl:** `loot.share` der Kasse, höchstens `loot.max`, abgerundet; bei leerer Kasse oder Schulden geschieht nichts.
- Solange „Weitere Gefahren“ an sind, entfällt das Ereignis „Fieber“ (wie „Feuer“ bei Bränden). Beim Ausschalten enden Schäden sofort.

### Öl und Wein
Vier Betriebe über `PRODUCTION`, vier Waren mit je `goodsCapacity` Lagerplatz und Handel im Hafen. Der Markt verteilt Öl und Wein
wie Geschirr (`oilPerResident`, `winePerResident`), nur an Häuser, die sie verlangen (`wantsOf`).

### Neue Dienste und Hausstufen
`doctor`, `school`, `library` wirken wie `faith`. Neue Stufen: Residenz (Öl, Arzt), Stadtpalast (fließendes Wasser, Schule),
Patrizierpalast (Wein, Bibliothek). Das Hospital zählt nicht als Arzt.

### Aquädukt
Quellhaus am Wasser → Aquädukt → Brunnenhaus. `carries: ['water']` leitet über gemeinsame Kanten weiter, Gebäude hängen mit einer
Kante daran. Ein Brunnenhaus ist nur tätig, wenn es mit einem tätigen Quellhaus verbunden ist (auch direkt Kante an Kante), sonst
`problem: 'dry'`. Es liefert `water` und zusätzlich `running` (`extra`) und zählt beim Brandschutz wie ein Brunnen. Das Aquädukt darf über
Wasser und Fels; Straße und Mauer dürfen das nicht, dort ist also keine Kreuzung möglich.

### Überfälle (Regler „Überfälle“, `RAIDS`, `RAID_PACE`)
Eigener Regler, weil nicht jeder kämpfen möchte. `city.raids = { next, coming, repelled }`.
1. **Planen:** `next` wie `nextEvent` auslosen, frühestens Monat `graceMonths`. Ist er da und hat die Stadt `minPopulation`, wird
   `coming = { from, arrives: Monat + warnMonths, strength }` gesetzt, sonst neu gelost. Stärke = (`base` + Einwohner × `perResident`)
   × Zufall 1 ± `spread`, gerundet, höchstens `max`. `from` ist ein zufälliger Kartenrand mit begehbarem Feld; gibt es
   keinen, fällt der Überfall aus.
   **Einfallsort `entry`:** wird nicht gespeichert, sondern immer aus der heutigen Karte bestimmt: das begehbare Randfeld der Seite `from`, das ihrer
   Mitte am nächsten liegt. Ist die Seite inzwischen zugebaut, das der Mitte nächste Mauer- oder Torfeld dort. Bei Gleichstand gilt das Feld mit der
   kleineren Koordinate. Begehbar heißt: weder Wasser noch Fels noch `blocks`.
2. **Soldaten:** Jede tätige Kaserne bildet monatlich `recruits` aus (`residents`, bis `garrison`), jeder kostet `soldierPay`
   (im Unterhalt enthalten, vor dem Runden addiert; der Regler „Unterhalt“ gilt auch dafür). Ohne Personal oder Anschluss kommt niemand dazu, vorhandene kämpfen trotzdem. Soldaten sind keine Einwohner.
   Bei Überfällen „aus“ wird nicht ausgebildet und nicht bezahlt.
3. **Mauer:** Vom Kartenrand aus sind alle Felder erreichbar außer Wasser, Fels und Gebäuden mit `blocks` (Schritte über Kanten).
   Ein Gebäude ist **ungeschützt**, wenn eines seiner Felder erreichbar ist. Straßen, Mauern, Aquädukte, Kreuzungen, Ruinen und Schutt zählen
   nicht mit. Angriff = Stärke × (1 − (1 − `wallFactor`) × Anteil geschützter Gebäude), auf ganze Zahlen gerundet;
   Anzeige und Vergleich benutzen dieselbe Zahl. Ohne zählende Gebäude gilt der Anteil als 0. Ein halber Ring nützt also nichts, ein
   geschlossener Kern schon.
4. **Ankunft** (sobald `city.month` am Monatsende `arrives` erreicht): Verteidigung = alle Soldaten. Reicht sie an den Angriff heran, ist er abgewehrt: `repelled` + 1, Verlust
   `losses.won` der Soldaten (aufgerundet). Sonst: Verlust `losses.lost` (aufgerundet), Beute `loot.share` der
   Kasse, höchstens Angriff × `loot.perStrength`, abgerundet und nie bei Schulden, und je `perBuilding` Übermacht (aufgerundet) wird
   ein Gebäude mit `collapse()` zu Schutt, höchstens `maxDestroyed`: die ungeschützten, die dem Einfallsort am nächsten liegen; gibt es keine,
   Mauerstücke und Tore. Forum, Senat und Monument bleiben verschont.
   Sind weniger ungeschützte Gebäude da als zu zerstören wären, trifft es nur diese; Mauerstücke nur, wenn gar keines ungeschützt ist. Nähe: kleinste
   Zahl von Schritten (waagerecht plus senkrecht) vom Einfallsort zum nächsten Feld des Gebäudes, bei Gleichstand die kleinere id.
   Soldaten fallen einzeln, jeweils aus der Kaserne mit den meisten, bei Gleichstand der kleineren id. Danach `coming = null`, `next` neu.
5. Beim Ausschalten zieht ein angekündigter Überfall ab.

### Senat, Ränge, Monument
- **Ränge** (`RANKS`, `city.rank`): Bei tätigem Senat steigt der Rang am Monatsende um höchstens eins, wenn die Bedingungen des nächsten
  erfüllt sind (gleiche Zählweise wie `goalStatus()`); dazu einmalig `gift`. Er sinkt nie, auch nicht ohne Senat.
- **Monument** (ab Rang 4, `single`): `level` = fertige Abschnitte, `progress` = Anteil des laufenden aus `MONUMENT_STAGES`. Jeden Monat mit
  mindestens halber Besetzung folgt Schritt k = Runden(`progress` × `months`) + 1. Er kostet je Geld und Ware Runden(Summe × k / `months`) −
  Runden(Summe × (k − 1) / `months`), danach ist `progress` = k / `months`; bei k = `months` stattdessen `level` + 1 und `progress` 0. So stimmen die
  Summen genau, und es bleibt kein Rest. Fehlt etwas, ruht der Bau
  (`problem: 'input'`) und nimmt nichts. Fertig ist es bei `level === MONUMENT_STAGES.length`; dann braucht es keine Arbeiter mehr.
  Baumaterial wird vor dem Verbrauch der Häuser und vor dem Handel genommen.
- Das fertige Monument ist das Endziel im freien Spiel und in der letzten Mission. Danach geht es ohne Ende weiter.

### Paket 1 – Daten und Speichern
Fertig: alles Obige in `config.js` und `state.js`, Speicherstand 4 mit Migration 3 → 4, Regler `dangers` und `raids`. Neu: `isRoad()`, `afflict()`,
`collapse()`, `city.raids`, `city.rank`, Felder `cracked` und `sick`, `buildProblem()` meldet auch `'single'` und `'rank'`.

### Paket 2 – Simulation (`engine.js`)
Regeln wie oben, `isRoad()` in engine.js. `analyze()` liefert zusätzlich:
- je Gebäude `cracked`, `sick` (wie `burning`), `chances: { fire, collapse, plague, crime }` (`fireChance` bleibt) und `reachedBy` (Set der Dienste, die es
  erreichen); `problem` neu: `'sick'`, `'dry'`. Risse sind kein Stillstand, darum nur im Feld `cracked`;
- `raid`: `null` oder `{ from, arrives, strength, attack, entry: { x, y } }`; `defence`, `exposed` (Set ungeschützter Gebäude-ids);
- `rank: { index, next, goals }` mit Ist und Soll wie `goalStatus()`.

Berichte melden `cracked`, `repaired`, `collapsed`, `sickened`, `healed`, `robbed` (`{ id, money }`), `raidWarning`,
`raid` (`{ from, entry, attack, defence, won, soldiersLost, loot, destroyed: [{ id, type, x, y }] }`), `promoted` (Rang), `stageDone`.

**Festgelegt in Paket 2** (genaue Felder am Kopf von `analyze()` und `stepMonth()`):
- Reihenfolge im Monat: Baumaterial, Verbrauch, Handel, Gebäude (Häuser, Betriebe, Monument, Ausbildung), Monat + 1, Ereignisse, Gefahren, Überfall,
  Rang. Alles rechnet mit dem angezeigten Stand vor dem Monatsschritt. Ausnahme ist der Kampf: Er zählt die Soldaten und Mauern bei der Ankunft, also
  auch die eben ausgebildeten. `defence` in `analyze()` ist der heutige Stand.
- `chances` gilt wie `fireChance` schon in der Schonzeit und ist 0 bei jedem Gebäude mit einem Schaden. Beschädigte Gebäude werden auch nicht bestohlen.
- Brandschutz durch Brunnen und Brunnenhaus braucht nur den Umkreis, alle anderen Dienste auch dasselbe Straßennetz. `reachedBy` enthält nur Dienste
  nach der Regel „erreicht“; `serviceReach()` liest dieses Feld.
- Kranke Häuser behalten `supplies` und verbrauchen, sind aber nicht `taxed`; brennende Häuser haben beides nicht. Ein geheiltes Haus kann sich
  im selben Monat bei einem kranken Nachbarn neu anstecken und steht dann in `healed` und `sickened`.
- Die Seuche springt nie auf ein Haus über, das Arzt oder Hospital erreicht, und ein krankes Haus mit Arzt steckt niemanden an.
- Ein trockenes Brunnenhaus behält seine Arbeiter. Fehlt dem Monument Geld, meldet es ebenfalls `'input'`; geprüft wird die Kasse nach
  Steuern und Unterhalt, vor dem Handel. `construction` in `analyze()` und im Bericht nennt den Bauschritt, `null` = es wird nicht gebaut.
- `raid` ist `null`, wenn die Seite keinen Einfallsort mehr hat; ein solcher Überfall entfällt bei der Ankunft ohne Meldung.
- Sind nur Forum, Senat oder Monument ungeschützt, wird nichts zerstört. Mauerstücke schließen `gate` und `wallduct` ein.
- Rang: `promoted` ist der neue Index, das Geschenk ist dann schon in der Kasse. `stageDone` ist die Zahl fertiger Abschnitte.
- Für Paket 3 (Zahlen inzwischen angepasst): Eine Stadt ohne Soldaten verliert je Überfall bis zu drei Gebäude und 12 % der Kasse. Eine Kaserne ist nach zehn Monaten voll
  (20 Soldaten); die Warnung kommt nur vier Monate vorher, wer erst dann baut, hat höchstens acht. Berater und Handbuch sollten das sagen.
- Für Paket 4 und 5: `analyze()` kostet bei 40 × 40 und 870 Gebäuden am PC etwa 3 ms (vorher 1,3); nur nach Änderungen und Monatswechseln aufrufen.

### Paket 3 – Inhalt und Balancing (`levels.js`, `advisor.js`, Werte)
- Neue Missionen, die je eine Neuerung einführen: Schutz (Präfektur, Bauhütte, Arzt), Öl und Wein, Aquädukt, Kaserne und Mauer; zuletzt eine große
  Mission mit dem Monument als Ziel. Neue Zielarten `rank`, `monument`, `repelled` (abgewehrte Überfälle, `city.raids.repelled`).
- Bestehende Missionen: Ziele unverändert, keine Überfälle, bis die Kaserne eingeführt ist. Dafür gibt es
  `peaceful: true` in der Mission (nur Überfälle aus); `safe` schaltet beides ab.
- Der Berater kennt alle neuen Bedürfnisse und Gefahren, warnt nach der Ankündigung eines Überfalls, rät aber nie zu mehr, als die Stadt bezahlen kann.
- Mit simulierten Partien belegen: Alle Gefahren zusammen überfordern eine gut versorgte Stadt auf „Normal“ nicht; `spread` × `months` bleibt
  deutlich unter 1; Öl und Wein sind keine Gelddruckmaschine, auch mit Händlerflotte; ein verlorener Überfall ist aufholbar; Ränge und
  Monument sind im freien Spiel auf jeder Kartengröße erreichbar oder die Bedingungen passen sich an.

**Festgelegt in Paket 3** (alles nur mit simulierten Partien geprüft, niemand hat es von Hand gespielt):
- **Regeln geändert** (`engine.js`): Das Monument nimmt sein Material vor den Häusern, sonst verbrauchen große Städte das ganze Lager und der Bau
  steht still. Räuber verschonen auch das Forum, und es bekommt keine Risse: Ohne Steuern käme eine arme Stadt nie wieder hoch. Ränge
  verlangen auf Karten unter 28 × 28 weniger (`rankGoals(index, size)` in levels.js, benutzt von `analyze()`); Anzeigen lesen `info.rank.goals`, nicht `RANKS`.
- **Werte:** Gefahren setzen nacheinander ein (Brand 12, Diebstahl 18, Seuche 24, Einsturz 30, Überfälle 48 Monate). Präfektur, Bauhütte, Arzt
  und Kaserne sind billiger, das Forum bekommt vor ihnen Arbeiter. `spread` × `months` der Seuche ist 0,48.
- **Missionen:** 2 bis 11 sind `peaceful`, Ziele unverändert. Neu: `fieberland` (Schutz), `oelberg` (Öl, Wein), `wasserweg` (Aquädukt), `grenzland`
  (Überfälle), `wahrzeichen` (Monument). Neue Ziele: `secured` (Häuser mit Feuerwache, Präfektur, Bauhütte und Arzt oder Hospital), `wine` (Wein im
  Lager), `repelled`, `rank`, `monument`. `repelled` entfällt, solange Überfälle „aus“ sind; dann zählt nur der Rest.
- **Verluste je Jahr auf „Normal“**, zehn Jahre ohne Eingriff, 50 bis 85 Gebäude: ohne Schutz etwa 0,4 Brände, 0,15 Einstürze, 0,3 Seuchen und 0,35 Diebstähle,
  mit Schutz zusammen unter 0,2. Mit Schutz sank die Einwohnerzahl nie unter 93 %, ohne im schlimmsten Fall auf 29 %.
- **Partien:** alle 16 Missionen, je 12 Partien. Leicht und Normal immer gewonnen, Schwer 186 von 192. Mit je 36 Partien auf Schwer: `quelltal` 31,
  `handelsbucht` 27, `trockenhuegel` 34, `seenland` 36. Die angesehenen Niederlagen waren zugebaute oder hungernde Städte; über „Mission neu starten“ kommt man heraus.
- **Freies Spiel, 40 Jahre, „Normal“:** auf 20 × 20 (24 Städte) erreichten 22 mindestens Rang 4 und 19 das fertige Monument, auf 28 und 36 (16 Städte) alle beides.
  Der erste Überfall geht meist verloren (höchstens drei Gebäude je Partie), danach halten die Kasernen fast immer.
- **Freies Spiel, „Schwer“:** 20 × 20 ist sehr hart: Nur 7 von 24 Städten bekamen einen Rang, keine das Monument, und Überfälle kosteten im Mittel 30 Gebäude in
  40 Jahren. Keine ging unter (Kasse nie unter -70, mindestens 699 Einwohner). Auf 28 × 28 schafften 3 von 8 das Monument.
- **Handel:** Olivenhain mit Ölmühle bringt im Verkauf 12 Denare im Monat (mit Händlerflotte 17) für 380 Denare Baukosten, Weinberg mit Kelterei 10 (15) für 460,
  Tongrube mit Töpferei 14 (19) für 320. Rohstoffe kaufen und verarbeiten macht Verlust; nur Ton bringt während der Händlerflotte 2 Denare, weniger als der Hafen kostet.
- **Berater, neue ids:** `cracks`, `plague` (Schaden, Hilfe noch möglich; dringend wie `fire`), `aqueduct` (`building` = trockenes Brunnenhaus), `buy-…`/`stop-…` je Ware.
  Zum Abreißen (`rebuild`) rät er nur, wenn der Neubau sofort bezahlbar ist und danach noch gebraucht wird, sonst rückt endlos ein Haus nach. In 240 Partien
  über 40 Jahre traf es dasselbe Haus höchstens 11-mal, sonst höchstens 4-mal. Bei Schulden nennt er jetzt immer zuerst Entbehrliches (`cut`).
  Gebäude heißen wie ihr Typ. `ruin` meint auch Schutt. Zu Arzt, Bauhütte und Präfektur rät er nur bei gutem Überschuss. Mauern empfiehlt er
  nur im Text, wo eine zweite Kaserne nötig wäre; das Spielprogramm hat keine gebaut, ihr Nutzen ist also nicht in Partien geprüft.

### Paket 4 – Grafik, Oberfläche, Ton
Bilder für alle neuen Gebäude (Senat und Monument 3 × 3, das Monument in jedem Bauabschnitt), drei Hausstufen, Schutt, die drei Kreuzungen;
Aquädukt und Mauer je nach Nachbarn. Zeichen, Klang und Meldung für Risse, Seuche, Diebstahl, Überfall und Rang. Angreifer ziehen ab der Ankündigung vom
Einfallsort heran, Soldaten stehen vor der Kaserne; keine Darstellung von Blut oder Toten. Lagerliste aus `GOODS`, Gefahrentext aus `HAZARDS`.
Auch im 3D-Rundgang.

#### Festgelegt in Paket 4 (Teil B)
- Neue Dateien, beide schon in der Import-Map: `js/iso.js` (Grundkörper der Bilder), `js/sprites-city.js` (Bilder der neuen Bauten),
  `js/tour-mesh.js` (Grundkörper für 3D), `js/tour-models-city.js` (3D-Körper der neuen Bauten).
- Verbundene Bauten: `building()` bekommt `links` (Bitmaske 1 N, 2 O, 4 S, 8 W) und `across`. In 3D setzt `placeLinked()` in `tour.js`
  dieselben Nachbarn aus Teilen zusammen. Straße ist überall, was `isRoad()` aus `state.js` sagt.
- `cityNews()` ersetzt `fireNews()`: ein Eintrag je Meldung, `cell` statt Gebäude, wenn es nur einen Ort gibt.
- `goalsNote(level, city)` sagt in den Zielen, dass „Abgewehrte Überfälle“ bei ausgeschalteten Überfällen entfällt. Ränge kommen aus `info.rank.goals`.
- Räuber laufen bis zum Eintreffen vom Einfallsort heran und fliehen danach; das Ergebnis steht in der Meldung. Kein Kampf im Bild.
- Bei drei oder mehr Meldungen zeigen Handys nur die Namen; ist die Karte eingefärbt oder ein Infofeld offen, sind sie bei bis zu 400 px Höhe ausgeblendet.
- Einsturzgefahr: in der Stadt Risse, in 3D Stützbalken und Brocken.
- Geprüft in Chromium: alle Gebäude in 2D und in 3D von zwei Seiten, geführter Rundgang, acht Größen (360×640 bis 1280×800, Tippflächen ab 44 px),
  260 Monate Meldungen, ein Überfall von der Ankündigung bis zur Flucht. Nicht geprüft: iPhone, Safari, Klang nach Gehör.

Für Paket 5 noch anzuschließen:
- Aquädukt und Mauer ziehen wie Straßen (`paveCell`/`paveTo` in `ui.js`); Schutt schnell abreißen geht schon.
- `#dangers-modal` steht in `index.html` (Antworten `all`, `dangers`, `off`), ist aber nicht verdrahtet: in `modals` aufnehmen, `city.offerDangers`.
  Mit `offerHazards` zusammen nur ein Fenster zeigen.
- Der Hinweis nach dem Einschalten sagt noch „Gefahren sind eingeschaltet“; der Regler heißt jetzt „Brände“.
- Dringende Ratschläge (`cracks`, `plague`, Überfall) ohne Wartezeit zeigen; `planAdvice` zählt in `damage` nur Brände und `ruin`.
- Fest zum fertigen Monument (Klänge `stage` und `rank` gibt es, die Feier fehlt), `?v=9` überall.

### Paket 5 – Zusammenbau
Aquädukt und Mauer ziehen wie Straßen, alle drei Regler im Startfenster und im Spiel, `safe` und `peaceful` nicht in `prefs.city` übernehmen, Monument-Fest, `?v=9`.
Vorhandenen Städten einmal anbieten, Gefahren und Überfälle einzuschalten: `city.offerDangers` ist nach der
Migration 3 → 4 true und wird nach der Antwort false, wie `city.offerHazards` bei den Bränden. Sind beide true, ein gemeinsames Fenster zeigen.

**Festgelegt in Paket 5 (Teil B):**
- `DRAG_BUILD` in `ui.js` nennt, was man zieht (Straße, Aquädukt, Mauer), `QUICK_BUILD` und `QUICK_DEMOLISH`, was bei großer Ansicht ein Tipp sofort
  baut oder abreißt. Kreuzung, Tor und Aquädukt durch die Mauer fragen nach und sagen, was stehen bleibt. Ein Zug ist ein Rückgängig-Schritt.
- `offerRisks()` ersetzt `offerHazards()`: ein Fenster für alles, was der Stadt noch angeboten werden muss. `#dangers-modal` passt seinen Text an: mit Bränden,
  wenn beide Merker true sind, ohne Überfälle in `peaceful`-Missionen. Jede Antwort, auch Escape, löscht beide Merker. Eingeschaltet wird mit der
  Stärke aus `prefs.city`, bei „aus“ mit „normal“. In `safe`-Missionen erscheint nichts.
- Der Berater antwortet sofort, sobald sich die Liste beschädigter Gebäude, Ruinen, Schutt oder der angekündigte Überfall ändert.
- Fest zum fertigen Monument: `js/feast.js` (Feuerwerk, höchstens 24 s, bei „Bewegung reduzieren“ ein stehendes Bild) im Siegesfenster `#victory-modal`.
  Gewinnt derselbe Monat die Mission, steht beides in einem Fenster. Die übliche Meldung zum Bauabschnitt entfällt dafür.
- Das Startfenster sagt, wenn mit „Überfälle: aus“ ein Ziel entfällt (`goalsNote`).
- Geprüft in Chromium: Spielstand 2 und 3 samt Angeboten, Ziehen und Rückgängig, Seuche und Überfall, Fest in Mission und freiem Spiel, alle 16
  Startfenster, vier Größen mit Zufallstippen, 3D-Rundgang. Städte aus v=8 verlaufen 240 Monate Monat für Monat gleich (18 Fälle, auch mit Palästen).
  Nicht geprüft: iPhone, Safari, Klang nach Gehör, eine von Hand gespielte Partie.

### Zusätzliche Prüfpunkte für Thread Q
- Städte aus v=7 und v=8 verlaufen ohne Zutun gleich, auch mit eingeschalteten Bränden und auch wenn dort Paläste stehen.
- Kein Geld durch Kreuzungen, Rückgängig, Abriss beschädigter Gebäude, wiederholte Ränge oder das Monument.
- Kein Zustand, aus dem man wegen Schäden, Seuche oder Überfall nicht mehr herauskommt.
