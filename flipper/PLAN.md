# Flipper – Bauplan

Ein vollständiger Flipperautomat im Arcade-Look, zuerst für das Handy. Tisch, Figuren,
Grafik, Klänge und Musik sind selbst erfunden. Kein bestehender Automat, keine Marke,
kein Film und keine bekannte Melodie dient als Vorlage. Texte auf Deutsch.

Teil der Spielesammlung: Ordner `flipper/`, Regeln im `README.md` ganz oben (eigener
Speicher-Schlüssel, kein `"id"` im Manifest, Rückweg „Alle Spiele“ auf `../`).

## Der erste Tisch: „Mitternachtskirmes“
Um Mitternacht erwacht ein verlassener Rummelplatz. Die Kugel schaltet Bude für Bude das
Licht wieder ein: Geisterbahn, Riesenrad, Schießbude, Autoscooter, Losbude. Sind alle
fünf Aufgaben geschafft, beginnt das Finale im Lichtermeer.

**Was „Vollversion“ hier heißt:** zwei Flipper unten und ein dritter weiter oben,
Abschuss mit einstellbarer Kraft, Bumper, Schleudern, Fallziele, Drehtor, zwei Rampen,
Fanglöcher, Kugelretter, fünf Aufgaben, Multiball mit Jackpot, Kombos, Bonus mit
Multiplikator, Zusatzkugeln, Stoßen mit Tilt, Finale, Bestenlisten und
Erfolge, für eine Person. Ein zweiter Tisch ist als Daten vorgesehen und kommt erst, wenn
der erste sich gut spielt.

## Aussehen: Arcade
- Spielhalle der Achtziger: fast schwarzes Violett, Neonlinien in Pink, Cyan und Gelb,
  Chromkugel, blinkende Lampen, Rasterzeilen nur dezent. Der Weg der Kugel bleibt immer
  gut sichtbar: Leuchten gehört an Bauteile, nicht über die Kugel.
- Oben eine Punktanzeige aus einzelnen Leuchtpunkten mit kleinen eigenen Animationen
  (Jackpot, Multiball, Aufgabe geschafft).
- Hochformat zeigt den ganzen Tisch ohne Scrollen. Im Querformat folgt das Bild der Kugel
  weich, Anzeige und Aufgaben stehen daneben.
- Blitze höchstens dreimal je Sekunde; `settings.effects` schaltet Blitze und Wackeln ab.

## Pakete (jedes geht durch Thread Q, danach auf `main`)
Bis zum Eintrag im Startmenü (Paket 5) ist das Spiel dort nicht sichtbar.

1. **Daten und Spielstand:** `manifest.json`, `js/config.js` (Maße, Physik, Bauteile,
   Schwierigkeit), `js/state.js` (Bestenlisten, Erfolge, offenes Spiel zwischen den Kugeln).
2. **Physik:** `js/engine.js`, rein rechnend, ohne DOM. Bekommt Tisch und Schwierigkeit;
   Eingabe `{ left, right, plunger, nudge }` (genau im Dateikopf). Feste Rechenschritte, Kugel gegen alle
   Bauteile aus `PARTS`, schwingende Flipper mit echtem Schwung (fangen, zielen,
   weiterreichen möglich), mehrere Kugeln auch gegeneinander, zwei Ebenen. Meldet Treffer
   als Ereignisse mit Bauteil-id. Kugeln verlassen nie das Feld; eine festhängende Kugel
   wird nach einigen Sekunden angestoßen. Gleiche Eingaben ergeben denselben Verlauf.
   Dazu ein schlichter Prüftisch nur für Tests. Liefert auch Tilt und Kugelverlust.
3. **Tisch und Regeln:** `js/tables.js` (`TABLES`, je Tisch `{ id, rev, name, parts,
   missions }`; bei Änderungen `rev` erhöhen) und `js/rules.js` (Punkte, Aufgaben,
   Multiball, Jackpot, Kombos, Bonus, Kugelretter, Zusatzkugeln, Finale, Erfolge). Regeln
   lesen Ereignisse der Physik und melden eigene für Anzeige und Ton. Dauerhafter
   Fortschritt steckt nur in Zählern (`progress` in state.js). Mit simulierten Spielen
   belegen: jede Rampe und jedes Ziel ist vom Flipper aus erreichbar, keine Stelle hält die
   Kugel fest, kein Dauerpunkte-Trick, eine Kugel dauert im Mittel 40 bis 90 Sekunden auf
   „Normal“ bei mittelmäßigem Spiel.
4. **Grafik, Oberfläche, Ton:** `index.html`, `style.css`, `js/render.js` (ruhende
   Teile vorgezeichnet, je Bild nur Bewegtes), `js/display.js` (Punktanzeige), `js/icons.js`,
   `js/sound.js` (Klänge und Musik selbst erzeugt, WebAudio, erst nach der ersten
   Berührung). Titelbild, Anleitung mit Tischplan, Pause, Kugel-Abrechnung,
   Namenseingabe, Bestenlisten, Erfolge, Einstellungen.
5. **Zusammenbau und Steuerung:** `js/input.js`, `js/ui.js`, `js/main.js`. Linke und rechte
   Bildschirmhälfte sind die Flipper, sofort beim Aufsetzen und mit beiden Daumen
   gleichzeitig; Abschuss durch Ziehen nach unten; Stoßen über eine eigene Taste; dazu
   Tastatur. Pause beim Verlassen, Weiterspielen ab der letzten Kugel, Import-Map mit
   `?v=1`. Zuletzt der Eintrag im Startmenü: Karte in `index.html`, Bild in `covers/`, Zeile
   in `README.md`.

## Vereinbarte Formate
- **Ereignisse der Physik (Paket 2):** `{ type, id?, group?, ball, x, y, speed }` mit `type`
  aus `hit` (Bumper, Schleuder, Ziel, Fallziel, Rollbahn, Klappe), `bank` (Fallziel-Gruppe
  fertig), `spin`, `ramp` (ganz durchfahren), `caught`, `ejected`, `launched`, `flip`, `nudge`,
  `warning`, `tilt`, `wall` (nur für den Ton), `drain` (eine Kugel weg, `left` = noch im
  Spiel), `unstuck`. Befehle der Regeln an die Physik:
  Kugel nachlegen, Fangloch festhalten oder freigeben, Fallziele aufstellen.
- **Aufgabe (Paket 3):** `{ id, name, text, start: { group, hits }, goal: { group, hits },
  time?, score }`; `time` in Sekunden, abgelaufen heißt: Aufgabe wieder offen.
- **Ereignisse der Regeln (Paket 3):** `{ type, text?, points?, id? }` mit `type` aus `score`,
  `missionStart`, `missionDone`, `missionFailed`, `multiball`, `jackpot`, `combo`, `ballSaved`,
  `extraBall`, `bonus`, `finale`, `finaleWon`, `trophy`, `ballOver`.

## Festgelegt in Paket 2 (`js/engine.js`, Nutzung im Dateikopf)
- **Rampen** bestehen aus zwei Linien mit Rollrichtung `dir`: Auffahrt `from: 0, to: 1` und
  Ausgang `from: 1, to: 0`. Nur der Ausgang meldet `ramp` und gibt Punkte. Rollt die Kugel an
  der Auffahrt zurück, ist sie wieder auf dem Spielfeld, ohne Ereignis. Ein Ausgang ist
  rückwärts nicht befahrbar, und Kugeln auf dem Spielfeld rollen unter ihm hindurch.
- **Fallziele** bleiben unten, bis die Regeln `resetDrops(group)` aufrufen; die Physik stellt
  nie von selbst auf. Das letzte einer Gruppe meldet `bank`.
- **Winkel:** 0 zeigt nach rechts und wächst im Uhrzeigersinn (90 unten, 180 links, 270 oben).
  Ein Bogen läuft von `from` im Uhrzeigersinn bis `to`; der obere Halbkreis ist 180 bis 360.
  Flipper: `rest` Grad unter der Waagerechten, `swing` Ausschlag nach oben, für `right`
  gespiegelt; beide je Flipper änderbar.
- **Stoßen** hat eine Richtung: `nudge` ist -1 (links), 0 oder 1 (rechts). Es zählt der
  Wechsel, Dauerdrücken ist ein Stoß. Folgen zwei Stöße in weniger als `nudgeCalm` Sekunden
  aufeinander, gibt es eine Verwarnung, nach `tiltWarnings` Verwarnungen Tilt. Die
  Oberfläche teilt die Stoßtaste in eine linke und eine rechte Hälfte.
- **Festhängen:** Wer `stuckTime` Sekunden kaum vom Fleck kommt, wird angestoßen, immer
  kräftiger; nach vier Versuchen liegt die Kugel wieder am Abschuss. Eine Kugel auf einem
  gehobenen Flipper, oder an eine solche gelehnt, hängt nicht fest.

**Für Paket 3**
- `checkTable(table)` nennt Fehler eines Tisches; `new Machine()` wirft bei Fehlern.
- Nach `tilt` selbst merken, dass getiltet ist: Mit dem Verlust der letzten Kugel hebt die
  Physik die Sperre auf. `left` im Ereignis `drain` zählt Kugeln in Fanglöchern mit (`held`).
- Kugelretter und Multiball: `addBall({ auto: true })`. Höchstens `maxBallsInPlay` Kugeln.
- Eine zu schwach geschossene Kugel rollt zurück an den Abschuss; dann kommt `launched` noch
  einmal. Der Retter beginnt deshalb wie geplant erst mit dem ersten Treffer.
- Klappe und Rollbahn melden auch `hit`; am Ende der Abschussbahn darf das nicht als erster
  Treffer zählen.
- Bumper, Schleudern und Fanglöcher streuen leicht (4 Grad, 8 % Tempo). Ohne das lief die
  Kugel auf dem Prüftisch in simulierten Spielen endlos dieselbe Runde. Den echten Tisch mit
  vielen Startwerten auf solche Runden prüfen.
- Gemessen auf Stufe „Normal“ (Prüftisch nur mit Wänden und Flippern): Aus dem gefangenen
  Zustand, Flipper lösen und wieder drücken, schießt der linke Flipper je nach Zeitpunkt etwa
  45 bis 85 Grad über der Waagerechten nach rechts, die besten Schüsse bis an den oberen Rand. Eine Rampe,
  die 37 cm hoch führt, braucht an der Auffahrt gut 110 cm/s. Der Abschuss kommt ab
  etwa 30 % Kraft aus der Bahn.

**Für Paket 4 und 5**
- Kurze Berührungen zwischen zwei Bildern muss die Eingabe mindestens ein Bild lang melden.
- `plunger` als Zahl 0 bis 1 (gezogener Weg), beim Loslassen 0. `charge` zeigt die Kraft.
- `machine.balls` mit `layer: 1` über die Rampe zeichnen, sonst darunter.

## Festgelegt in Paket 3 (`js/tables.js`, `js/rules.js`, Nutzung in den Dateiköpfen)
- Je Kugel ein neues `Rules(table, machine, run)`; `rules.result` geht an `saveBall`. Punkte und
  Zeiten stehen in `SCORING` (config.js). `group` in Aufgaben meint eine Gruppe oder eine id.
- **Losbude** (Loch in der Mitte): Alle drei Enten umwerfen öffnet sie, zwei gefangene Kugeln
  starten den Multiball. Gefangene Kugeln werden nur gezählt und bleiben nicht im Automaten
  liegen, damit jede Kugel gleich beginnt. Sonst gibt es ein Los mit Punkten.
- **Multiball:** Jede Rampe einmal Jackpot, danach die Losbude Super-Jackpot, dann von vorn.
- **Aufgaben:** immer eine zur Zeit; ist die Zeit um, zählt der Start von vorn. Sind alle fünf
  geschafft, startet die Losbude das Finale: drei Kugeln, sechs Buden, 75 Sekunden. Misslingt
  es, darf man es wieder starten; nach einem Sieg beginnen die Aufgaben neu.
- **Zusatzkugeln:** nach zwei und fünf Aufgaben und nach dem Finale, höchstens
  `extraBallsPerGame` je Spiel, danach Punkte. Auf „Turnier“ immer Punkte.
- Neue Ereignisse: `light` (etwas ist offen), `lock` (Kugel gefangen), `finaleFailed`.

**Für Paket 4 und 5**
- `rules.lamps()` nennt die leuchtenden Bauteile, `missionState(id)` den Stand jeder Bude.
- Flipper schieben die Lichterbahnen oben weiter; die blinkende ist beim Abschuss der
  Meisterschuss.
- Rampen (Ebene 1) führen über Inseln und Innenbahnen hinweg: als offene Schienen zeichnen,
  die Kugel darunter muss sichtbar bleiben. Die Klappe der Abschussbahn meldet keine Punkte.
- `trophy` kann mehrmals kommen; `unlockTrophy` gibt nur beim ersten Mal `true` zurück.

## Festgelegt in Paket 4 (Nutzung in den Dateiköpfen)
- **Aufbau:** `index.html` mit allen Bildschirmen und Knöpfen (`data-action`, Liste ganz oben),
  `js/screens.js` füllt sie und hört auf nichts. Dazu `js/font.js`, die eigene Leuchtschrift.
- **Maße** liest `render.js` nur aus dem Tisch: Schürze, Lampen, Farben und Tischplan folgen
  Änderungen in `tables.js`. Fest ist nur die Bemalung in `ART` (Riesenrad mit den fünf
  Aufgaben-Lampen, Flächen, zwei Schriftzüge); ein Tisch ohne Eintrag bekommt eine schlichte.
- **Ebenen:** drei Leinwände übereinander, zwei davon ruhen. Kamera und Wackeln verschieben nur
  `#world`. Kugeln auf der Rampe sind eigene Elemente über den Schienen.
- **Blitze:** Bildschirm höchstens zweimal, ein Bauteil höchstens dreimal je Sekunde; bei
  schnellen Treffern bleibt es an. `effects = false` gibt es an `view` und an `display`.

**Für Paket 5**
- Start: `createRenderer(world, table)`, `createDisplay(canvas)`, `createSound(table)`, dann
  `await loadFont()`, `showScreen('title')`, `layout(view, display)`. `layout()` auch nach
  jedem `showScreen()` und bei `resize`. Kein eigenes `view.resize()` daneben.
- Je Bild: beide Ereignislisten an `sound.handle`, die der Physik an `view.handle`, die der
  Regeln an `view.handleRules`, an `display.handle` die der Regeln und `tilt`, `warning` der
  Physik. Dann `view.draw(dt, machine, rules)`, `display.draw(dt, { run, rules, machine })`,
  `fillSide(rules, state.run)`, `sound.music(songFor(rules))`.
- Pause: `advance()` auslassen und `view.draw(0, …)`; Titelbild: ohne `machine` und `rules`.
  Bei jeder neuen Kugel `view.reset()` und `display.clear()`.
- `run` zeigt nach `saveBall` schon auf die nächste Kugel. Bis die Abrechnung zu ist, deshalb
  `display.draw` und `fillSide` nicht mit den alten `rules` aufrufen.
- Neue Erfolge meldet nichts von selbst: gibt `unlockTrophy` `true` zurück, `showNotice()` und
  `sound.play('trophy')` aufrufen.
- Stoßtaste: `[data-nudge]`, `.is-down` für gedrückt. Sie liegt im Hochformat auf der Schürze
  und darf keinen Flipper auslösen, ebenso die Pause-Taste.
- `typeName`, `eraseName`, `enteredName` gelten auch für die Tastatur.

## Festgelegt in Paket 5 (`js/input.js`, `js/ui.js`, `js/main.js`)
- **Ablauf** steht allein in `main.js`; ein neuer Knopf braucht `data-action` in `index.html`
  und eine gleichnamige Aktion dort. „Zurück“ führt nach `home` (Titel, Pause oder Endstand).
- **Flipper** bewegen sich sofort beim Aufsetzen. Nur wenn allein die Kugel am Abschuss liegt,
  erst beim Loslassen: So verschiebt ein Zug nach unten die Lichter nicht.
- **Speichern:** beim Abschuss, nach jeder Kugel (vor der Abrechnung, die letzte gleich mit
  Bestenliste) und nach jeder Einstellung. Beim Verlassen ist deshalb nichts mehr zu tun.
- **Pause** kommt auch, wenn das Fenster den Fokus verliert. Danach steht das Spiel noch
  1,5 Sekunden still, damit die Daumen wieder liegen.
- **Eine Person:** Nick wollte kein Wechselspiel. Der Spielstand behält sein Format mit der
  Liste `players`, `RULES.maxPlayers` ist 1.

## Ablauf eines Spiels
- `startRun` → je Kugel `launchBall` beim Abschuss → Spiel → Bonus zählen → `saveBall`.
  Nach `extra` und `next` liegt die nächste Kugel bereit, nach `over` folgt `finishRun`, dann
  erst die Namenseingabe. Nach jedem dieser Schritte speichern.
- Eine Kugel endet, wenn keine mehr im Spiel ist und der Kugelretter nicht greift. Der
  Retter gilt ab dem ersten Treffer `saveTime` Sekunden lang und rettet einmal. Jede geschaffte
  Aufgabe schaltet ihn für `missionSaveTime` Sekunden neu ein, auch wenn er schon verbraucht ist.
- **Tilt:** Flipper aus, keine Punkte mehr, der Bonus dieser Kugel verfällt, kein Retter.
  Punkte von vorher bleiben.
- Bonus und Multiplikator beginnen mit jeder Kugel neu, der Aufgabenfortschritt bleibt je
  Spieler das ganze Spiel. Eine laufende Aufgabe und ein Multiball enden mit der Kugel.
- Pause friert alles ein. Wird die Seite mitten in einer Kugel geschlossen, verfallen die
  Punkte dieser Kugel. Beim Weiterspielen `resumeBall` aufrufen: einmal je Spiel wird sie
  wiederholt, danach zählt sie als verloren. Das sagt die Oberfläche in einem Satz.
- Passt `runFor` nicht zum Tisch (neue Fassung), das offene Spiel mit Hinweis verwerfen.

## Prüfpunkte für Thread Q
- Läuft ohne Build-Step; alle Importe relativ mit `.js`.
- Nur eigene Grafiken, Klänge und Namen; nichts erinnert an einen bekannten Automaten.
- Die Kugel geht bei Höchsttempo und bei schwingenden Flippern durch nichts hindurch;
  große Zeitsprünge, vier Kugeln und Dauerdrücken ergeben keine Fehler.
- Flipper reagieren im nächsten Bild nach der Berührung; 60 Bilder je Sekunde mit vier Kugeln.
- Brauchbar von 360 × 640 bis 932 × 430 px, übrige Touch-Ziele mindestens 44 × 44 px, kein
  ungewolltes Zoomen, Scrollen oder Markieren.
- Kein Ton vor der ersten Berührung und keiner bei Stummschaltung.
- Leerer oder kaputter Spielstand wird abgefangen; die anderen Spiele bleiben unberührt.
