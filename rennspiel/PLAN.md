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
