# nex-note Manual

Stand: 2027-01-02. Dieses Manual beschreibt die aktuell verfügbaren Nutzerfunktionen in nex-note. Tastaturkuerzel sind separat in [keyboard-shortcuts.de.md](./keyboard-shortcuts.de.md) dokumentiert.

Sprachen: [Deutsch](./user-manual.md), [English](./user-manual.en.md), [Français](./user-manual.fr.md), [Español](./user-manual.es.md), [中文](./user-manual.zh.md).

## Was nex-note ist

nex-note ist ein MusicXML-Editor fuer MuseScore-nahe Workflows. Du kannst Partituren importieren, direkt im Browser bearbeiten, per AI-Chat veraendern, abspielen und wieder als MusicXML/MXL oder andere Formate exportieren.

Die App arbeitet mit einem gerenderten Notenbild, einer semantischen Score-Struktur und einem Command-Verlauf fuer Undo/Redo. Viele Bearbeitungen laufen daher nicht als reine XML-Textaenderung, sondern als strukturierte musikalische Operation.

## Start und Dateien

Auf dem Willkommensscreen stehen diese Einstiege zur Verfuegung:

| Funktion | Beschreibung |
| --- | --- |
| Neue Partitur | Erstellt direkt eine neue leere Partitur. |
| Datei oeffnen | Importiert eine lokale Datei. Dateien lassen sich auch ueberall auf dem Startbildschirm ablegen. |
| Zuletzt geoeffnet | Die letzten zwei Partituren mit Notenbild, Instrumenten und Zeit, darunter Vorlagen und aeltere Partituren. |
| Alle Partituren | Die ganze Bibliothek. Der Stern merkt einen Favoriten, `…` oeffnet weitere Aktionen. |
| Favoriten | Nur Partituren mit Stern. |
| Vorlagen | Klavier, Gitarre mit TAB, Streichquartett, Leadsheet und der volle Vorlagenkatalog. |
| Papierkorb | Geloeschte Partituren wiederherstellen oder endgueltig loeschen. |
| Befehle suchen, Zahnrad | Befehlssuche und Einstellungen, auch ohne offene Partitur. |

Unterstuetzte Importformate:

| Format | Hinweis |
| --- | --- |
| `.musicxml`, `.xml` | Direkter MusicXML-Import. |
| `.mxl` | Komprimierter MusicXML-Import. |
| `.pdf`, `.png`, `.jpg`, `.jpeg`, `.tif`, `.tiff`, `.webp`, `.bmp`, `.heic`, `.heif` | Werden lokal ueber Audiveris/OMR konvertiert, falls installiert. Nur gedruckte Noten, keine Handschrift. |
| `.mscz` | Wird ueber MuseScore CLI konvertiert, falls installiert. |
| GuitarPro-Dateien | `.gp`, `.gp3`, `.gp4`, `.gp5`, `.gp6`, `.gpx`, `.gtp` ueber MuseScore CLI, falls installiert. |
| Weitere Notationsformate | `.mscx`, Capella (`.cap`, `.capx`), Power Tab (`.ptb`), MEI, Overture (`.ove`) ueber MuseScore CLI. Sibelius-, Finale- und Dorico-Dateien zuerst dort als MusicXML exportieren. |
| `.nxn` | nex-note Projektdatei fuer editierbare Projektzustande. |

Beim Import zeigt nex-note den Speicherort fuer editierbare `.nxn` Projektdateien an. Du bestaetigst den vorgeschlagenen Ordner oder waehlst bewusst einen anderen Ort. Die App legt dort den Unterordner `nex-note-projects` an und speichert jede geoeffnete oder konvertierte Datei zusaetzlich als `.nxn` Arbeitskopie. Die Originaldateien bleiben unveraendert und werden in Recent Files und Library weiter mit ihrem urspruenglichen Format angezeigt.

## Neue Partitur erstellen

Im New-Score-Dialog gibt es drei Bereiche:

| Bereich | Funktionen |
| --- | --- |
| Choose instruments | Instrumente suchen, nach Familie filtern, hinzufuegen, entfernen und umsortieren. |
| Create from template | Vordefinierte Besetzungen auswaehlen. |
| Score information | Titel, Untertitel, Komponist, Textautor, Copyright, Tonart, Taktart und Beat Unit setzen. |

Die Reihenfolge der ausgewaehlten Instrumente bestimmt die Reihenfolge der Systeme in der Partitur.

Ohne Maus: Namen tippen und `Enter` druecken, einmal je Instrument. `Enter` im leeren Feld geht weiter zum Titel, `Tab` von Feld zu Feld, und `Cmd/Ctrl+Enter` erstellt die Partitur. Im Fenster `Bearbeiten > Instrumente…` waehlen die Pfeiltasten eine Zeile, `Enter` ersetzt sie, ein getippter Name fuegt danach ein Instrument hinzu, `Alt` mit einer Pfeiltaste verschiebt, `Cmd/Ctrl+Enter` uebernimmt.

Die Liste hat Tasteninstrumente, Streicher, Holzblaeser vom Piccolo bis zum Kontrafagott, vier Saxophone, Blech, Stimmen, Gitarren und Baesse mit und ohne Tabulatur, Zupfinstrumente und Schlagwerk, darunter Cembalo, Celesta, Harfe, Englischhorn, Bassklarinette, Fluegelhorn, Euphonium, Pauken, Vibraphon und Marimba. **Gesang** ist eine Singstimme ohne Stimmlage; das Lead Sheet verwendet sie. Transponierende Instrumente klingen von der ersten Note an richtig, und eine neue Partitur endet mit einem Schlussstrich.

Ein Auftakt ist Takt 0: Er hat auf der Seite keine Zahl, und der erste volle Takt ist Takt 1, auf der Seite, in der Statusleiste, in den Dialogen, bei `Suchen/Gehe zu` und fuer den KI-Assistenten.

Die Zeile **Copyright** aus dem Dialog steht am Fuss der ersten Seite, in der Seitenansicht, im Druck und im PDF. Spaeter laesst sie sich im Modus **Layout** unter **Titel und Kopfzeile** oder im Inspector bei den Angaben zur Partitur aendern. Sie steht auch in der MusicXML-Datei.

## Hauptoberflaeche

Nach dem Laden einer Partitur besteht der Arbeitsbereich aus:

| Bereich | Zweck |
| --- | --- |
| Score View | Gerenderte Partitur mit Auswahl, Navigation, Ghost-Note-Zielen und Playback-Cursor. |
| Header-Menüs | `File`, `Bearbeiten` und `Ansicht` bündeln Datei-, Undo/Redo-, Clipboard-, Zoom-, Navigator-, Find/Go to- und Print-View-Aktionen mit Shortcut-Hinweisen und Disabled-Hinweisen. |
| Obere Notation Toolbar | Undo/Redo, Playback, Tempo, Metronom, Note Input, Lead Mode, Layout Cleanup. |
| Note Input Toolbar | Dauern, Vorzeichen, Artikulationen, Stimmen, Standard/Ersetzen, Akkordsymbole, Rest, Copy/Paste/Delete. |
| Edit Palette | Linke Werkzeugpalette fuer Auswahl, Transposition, Artikulationen, Dynamics, Ties/Slurs und Barlines. |
| Workspace Panel | Rechter Bereich mit AI, Library und Inspector; kann eingeklappt werden. |
| Modi | **Schreiben** zeigt die Paletten, **Layout** die Seiten mit Navigator und Seiteneinrichtung, **Wiedergabe** den Mixer. |
| Footer Controls | Navigator, Find/Go to, Zoom und View Mode. Zwei Finger auf dem Touchpad oder `Cmd/Ctrl` und das Mausrad zoomen am Mauszeiger. Bei 100 % hat die Partitur die Groesse des Drucks, wie in MuseScore. `Cmd/Ctrl` mit `+`, `-` und `0` zoomt ueberall, wo nichts getippt wird. |

## Sprache und Hilfe

Das Zahnrad in der Kopfzeile oeffnet die Einstellungen: **Allgemein** (Sprache, Tastaturbelegung), **Noteneingabe** (Noten hoeren, MIDI-Tastatur, Mikrofon), **Wiedergabe** (Mitlaufen, Metronom, Schleife, Gesamtlautstaerke), **Tastenkuerzel** (Belegung und Liste aller Tasten) und **KI-Assistent** (Verbindung, Anbieter, Schluessel, Modelle). Aenderungen gelten sofort. nex-note unterstuetzt Deutsch, English, Francais, Espanol und 中文. Die Auswahl wird lokal im Browser gespeichert, beim naechsten Start wiederhergestellt und aktualisiert die App-Oberflaeche ohne Neuladen. Der Link **Handbuch/Manual** oeffnet automatisch die Manual-Version der aktuell gewaehlten Sprache.

Alle Fenster, Hinweise und Meldungen des Editors erscheinen in der gewaehlten Sprache. Das gilt auch fuer die Menueleiste der Desktop-App und fuer die Namen der Stimmen in einer neuen Partitur. Eine geoeffnete Partitur behaelt ihre Namen.

Unter **Allgemein** steht auch die **Tastaturbelegung** fuer Umsteiger: `Nex Note` (Standard, nahe an MuseScore), `MuseScore 4`, `Sibelius (Keypad)`, `Sibelius (Laptop)`, `Finale (Simple Entry)` und `Finale (Speedy Entry)`. Ein Preset gibt den Tasten der Noteneingabe und den haeufigen Befehlen die Bedeutung aus dem anderen Programm; alle uebrigen Kuerzel bleiben. Mit den Sibelius-Presets schalten `F8` bis `F12` den Ziffernblock auf weitere Zeichen um, `F7` schaltet zurueck; in Finale setzt nach `Alt/Option+A` ein Buchstabe die Artikulation. Ein kleines Fenster unten rechts zeigt dann, was jede Taste tut. `MuseScore 4` gibt `I` (Instrumente), `Cmd/Ctrl+D` (Dynamik), `Shift+ArrowUp/ArrowDown` (Auswahl auf die naechste Notenzeile) und `F10` (Mixer) die Bedeutung von dort. Die Wahl wird pro Geraet gespeichert, die Tooltips nennen die Tasten des gewaehlten Presets. Die genaue Belegung steht in [keyboard-shortcuts.de.md](./keyboard-shortcuts.de.md).
Das Command Center (`Cmd/Ctrl+K`) findet nicht nur Datei-, Text- und Bearbeitungsbefehle, sondern jetzt auch Navigator-, Find/Go to-, Zoom- und View-Mode-Aktionen ueber Suchbegriffe wie `navigator`, `find`, `zoom` oder `page view`.
Strukturaktionen aus dem Inspector wie `insert measure`, `repeat`, `ending`, `system break` oder `page break` sind ebenfalls direkt ueber das Command Center such- und ausfuehrbar, ohne erst den Inspector manuell zu oeffnen.
Die Inspector-Sektionen selbst sind jetzt als Gruppe `Inspector` auffindbar. Suchbegriffe wie `inspector score setup`, `inspector key signature`, `inspector measure tools`, `inspector lyrics` oder `inspector parts instruments` oeffnen direkt den passenden Inspector-Bereich und setzen den Fokus auf das erste relevante Feld oder Preset.

Auch die linke `Palette` ist ueber das Command Center direkt anspringbar. Begriffe wie `palette transpose`, `palette dynamics`, `palette barlines` oder `palette selection tools` oeffnen die entsprechende Palette-Sektion und fokussieren das erste verfuegbare Werkzeug.
Die Header-Menues `Bearbeiten` und `Ansicht` bieten dieselben Kernaktionen zusaetzlich als klassische Desktop-Wege an, damit Undo/Redo, Cut/Copy/Paste, Find/Go to, Navigator, Zoom und View-Wechsel nicht nur ueber Footer, Sidebar oder Command Center erreichbar sind.
Bereits aktive Ansichtsmodi werden im Command Center und im `Ansicht`-Menue als nicht erneut ausfuehrbare Aktionen markiert. Das vermeidet tote `Page`-, `Continuous vertical`- und `Continuous horizontal`-Wege beim schnellen Umschalten.
Die Menueleiste laesst sich jetzt auch wie in klassischen Notations-Apps komplett per Tastatur bedienen: `ArrowDown` oder `ArrowUp` oeffnen das fokussierte Menue, `ArrowLeft` oder `ArrowRight` wechseln zwischen `File`, `Bearbeiten` und `Ansicht`, `Home` und `End` springen direkt zum ersten oder letzten Menue.

Im Footer bleiben `Navigator` und `Find/Go to` sichtbar hervorgehoben, solange das jeweilige Hilfswerkzeug offen ist.

Eigene Tasten: `Tastenkürzel` zeigt die Befehle mit ihren Tasten, die Suche findet auch alle anderen. Taste anklicken und die neue druecken. Ist sie schon vergeben, wird der bisherige Befehl genannt, bevor sie wechselt. Die Tasten lassen sich zuruecksetzen, als Datei speichern und auf einem anderen Rechner laden.

## Auswahl und Navigation

Du kannst Noten direkt im Score anklicken. Die aktive Note wird markiert und in der Toolbar angezeigt. Mehrfachauswahl ist moeglich:

| Aktion | Ergebnis |
| --- | --- |
| Click auf Note | Note auswaehlen und kurz vorhoeren. |
| Click auf leere Flaeche | Auswahl loeschen. |
| Klick auf einen Ton | Waehlt alle Toene, die dort im System beginnen, auch die der anderen Stimme, und spielt sie zusammen. Ein weiterer Klick auf einen Ton waehlt nur diesen. |
| Doppelklick | Auf ein Akkordsymbol, eine Silbe, den Titel, den Untertitel oder den Komponisten: oeffnet dort ein Textfeld. Ebenso auf einen Text, einen Ausdruck, ein Studierzeichen oder eine Tempoangabe; `Enter` tut dasselbe, solange das Zeichen gewaehlt ist. Ein geleertes Feld nimmt es weg. |
| Klick auf ein Zeichen | Ein Text, eine Silbe, ein Fingersatz, ein Studierzeichen, eine Tempoangabe, ein Segno, eine Coda, ein Schluessel, eine Tonart, eine Taktart, ein Wiederholungsstrich oder eine Klammer (1., 2.) wird allein gewaehlt; `Entf` nimmt es weg. Ohne den Schluessel, die Tonart oder die Taktart geht die Musik in der vorigen weiter. Ein Schluessel oder eine Tonart, die am Zeilenanfang nur wiederholt wird, verschwindet dort, wo sie wechselt. |
| Hoehe einer Pause | `Pfeil hoch` und `Pfeil runter` verschieben eine ausgewaehlte Pause um einen Zwischenraum, etwa bei zwei Stimmen in einem System. Im Inspektor geht es unter **Hoehe** mit Knoepfen, **Auto** ueberlaesst den Platz wieder der Seite. Die Hoehe bleibt in der Datei. Eine ausgeblendete Pause (**Sichtbar** aus) bleibt am Bildschirm blass, auch wenn sie ausgewaehlt ist, und wird nicht gedruckt. |
| Pausen hintereinander | Pausen vor einer Note werden als ein Wert geschrieben, wenn das die uebliche Schreibweise ist: Zwei getippte Viertelpausen am Taktanfang werden eine halbe. Zum Teilen die Pause auswaehlen und den kuerzeren Wert waehlen. |
| Duplizieren | `Cmd/Ctrl+D` wiederholt die Auswahl direkt dahinter, ueber die folgende Musik, wie `R`. |
| Linie ueber beide Systeme | Pfeiltasten, Kopien, Tonhoehen, Liedtext und `Entf` behandeln sie als eine Stimme. |
| Slashes | Mit `Cmd/Ctrl+/` gefuellte Takte sind stumm, nur die Akkordsymbole klingen. |
| Eine Luecke schliessen | `Shift+Entf` nimmt die Auswahl heraus und zieht das Folgende nach. In einer N-Tole geht das nicht, nur mit der ganzen N-Tole. |
| Der erste Takt | Ein Takt vor dem ersten, oder der Takt nach einem geloeschten ersten, beginnt im Tempo, mit dem die Partitur begann. |
| Klammern fuer mehrere Male | Eine Klammer `1.2.` vor `3.` wird entsprechend oft gespielt. |
| Einen Bereich loeschen | `Entf` und `Cmd/Ctrl+X` auf einem Bereich oder auf ganzen Takten nehmen Akkordsymbole, Dynamik und Texte der Notenzeile dort mit, ebenso Linien, die darin beginnen und enden. Tempo, Studierzeichen und Spruenge bleiben. Eine einzelne Note laesst ihre Dynamik und ihr Akkordsymbol stehen. |
| Shift+Click | Markiert alles vom letzten Ton bis zu diesem, beide eingeschlossen. |
| Klick zwischen die Noten | Waehlt den Takt, auch auf einer Notenlinie. |
| Note ziehen | Nach oben oder unten auf eine andere Linie; es gilt das Vorzeichen, das dort im Takt gilt. |
| Auswaehlen bis… | `Bearbeiten > Auswaehlen bis…`, auch im Kontextmenue und auf dem iPad neben der gewaehlten Note: danach die letzte Note oder den letzten Takt anklicken. Derselbe Bereich ohne Taste; `Escape` bricht ab. |
| Cmd/Ctrl+Click | Additive Auswahl. |
| Arrow Left/Right | Zum vorherigen oder naechsten Akkord springen. |
| Shift+Arrow Left/Right | Auswahl per Tastatur erweitern. |
| Cmd/Ctrl+Arrow Left/Right | Zur Taktgrenze springen. |
| Alt/Option+Arrow Up/Down | Durch die Toene eines Akkords, dann zur naechsten Stimme oder Notenzeile am gleichen Zeitpunkt. |

Find/Go to kann per Button oder `Cmd/Ctrl+F` geoeffnet werden. Typische Eingaben sind Taktzahlen, Seitenziele wie `p2`, oder Rehearsal-/Textziele, soweit im Score aufloesbar.

**Updates** (Mac und Linux): Wenn du der Suche nach Updates zustimmst, zeigt eine Leiste unten im Fenster, dass es eine neue Version gibt. Sie bleibt, bis du aktualisierst oder **Später** waehlst; dann ist sie einen Tag oder bis zum naechsten Start weg. Ohne deinen Klick wird nichts geladen.

## Note Input

### Touchscreen und iPad

Ohne Stift fuehren zwei Wege zur Note; beide verwenden den Notenwert, der ueber den Tasten gewaehlt ist:

- **Tasten**: Die Klaviatur unter der Partitur schreibt an der Einfuegemarke und klingt sofort. Finger, die zusammen aufsetzen, spielen einen Akkord; **Akkord** haengt jede weitere Taste an die letzte Note. `♭`, `♮` und `♯` gelten fuer die naechste Taste: Sie benennen eine schwarze Taste und veraendern eine weisse. Die Pfeile neben den Tasten wechseln die Oktave, die darueber bewegen die Marke, und **Letzte Note** nimmt die letzte Eingabe zurueck.
- **Finger im System**: Kurz halten, dann zeigt eine Lupe ueber dem Finger die Note. Auf Tonhoehe und Schlag schieben und loslassen: Erst dann wird geschrieben. Ein zweiter Finger laesst die Note fallen.

**Handschrift** in derselben Leiste (am Computer im Command Center: **Mit der Hand schreiben**) oeffnet unter der Partitur ein Schreibfenster mit grossen Takten, die beim Schreiben so bleiben, wie sie sind. Takte mit Musik zeigen sie, die anderen sind leer.

- Es schreibt der Stift, die Maus oder ein Finger, solange kein Stift benutzt wird. Nach einer kurzen Pause stehen die gelesenen Noten auf deiner Tinte. Jeder Takt wird immer als Ganzes gelesen: Hals, Punkt oder Balken kannst du spaeter ergaenzen. Rote Striche wurden nicht erkannt.
- **In einem Takt mit Musik** aendern ein Punkt, ein Strich durch eine Note oder eine geschriebene Note, was dort steht, so wie unten fuer die Seite beschrieben. Ein Punkt nimmt seine Zeit von der naechsten Note oder Pause.
- **Tippe auf eine Note**, geschrieben oder schon vorhanden, um Wert, Tonhoehe oder Vorzeichen zu aendern, sie zum Slash oder zur Pause zu machen oder zu loeschen. Tippe auf ein Akkordsymbol, um es zu tippen.
- **Automatisch**, **Noten** und **Slashes** sagen, was du schreibst. Mit **Slashes** ist alles mit einem Kopf ein Rhythmus-Slash.
- Der Pfeil nimmt den letzten Strich oder die letzte Aenderung zurueck, ein langes Zickzack ueber die Tinte radiert.
- **Einfügen** schreibt deine Aenderungen als einen Schritt in die Partitur. Ein zu langer Takt wird genannt und muss erst korrigiert werden; ein kurzer wird mit Pausen gefuellt, Takte ohne Tinte bleiben. Der letzte Takt bleibt sichtbar, dahinter geht es weiter, und am Ende der Partitur kommen neue Takte dazu.

**Auf der Seite schreiben** in diesem Fenster schreibt direkt in die Partitur und ist fuer Korrekturen gedacht. Die Noten werden dafuer groesser gezeigt, ein Finger blaettert, zwei Finger zoomen. Eine kurze Pause beendet die Eingabe, und sie ist ein Schritt beim Rueckgaengigmachen.

- **In einen leeren Takt** schreibst du Noten mit Hals, Faehnchen oder Balken, Pausen, Vorzeichen, Punkte und Rhythmus-Slashes; Akkordsymbole wie `Bb7` stehen ueber dem System, `(#11)` dahinter ergaenzt sie, und `C△7` oder `Cj7` wird zu `Cmaj7`. Koepfe zuerst und Haelse, Faehnchen oder Balken danach geht auch. Was du nacheinander schreibst, folgt aufeinander, auch nach einer Pause, die du selbst schreibst. Bleib dabei zwischen den Taktstrichen.
- **In vorhandener Musik** loescht ein Strich oder Kritzeln durch eine Note, ein Vorzeichen oder ein Akkordsymbol. Ein Notenkopf auf anderer Hoehe verschiebt die Note, eine geschriebene Note oder Gruppe ersetzt, was dort steht, ein Balken zwischen zwei Haelsen verkuerzt.
- **Ein Punkt** nimmt seine Zeit von der naechsten Note, die kuerzer wird und bleibt. Am Taktende geht der Wert mit einem Haltebogen in den naechsten Takt und ersetzt dort die Musik auf den ersten Schlaegen.

`Escape` verwirft, was noch nicht gelesen ist, und beendet sonst die Handschrift. In Tabulatur- und Schlagzeugsystemen und fuer den Rhythmus von Triolen geht sie noch nicht. Alles wird auf dem Geraet gelesen, nichts wird verschickt.

Tippen setzt die Marke auf die naechste Note oder Pause, Wischen blaettert, zwei Finger zoomen oder verschieben die Seite; nichts davon schreibt. Sobald ein Stift benutzt wird, schreibt nur noch der Stift und die Finger blaettern, damit eine aufliegende Hand nichts eingibt; **Mit Fingern schreiben** schaltet zurueck. **Zeichen** beendet die Noteneingabe und oeffnet die Paletten.

Die iPad-App arbeitet ohne den Computer. Jeder Export oeffnet das Teilen-Menue: **In Dateien sichern**, AirDrop, Mail. **Drucken oder als PDF sichern** oeffnet den Druckdialog mit dem Papier der Partitur. Sie oeffnet `.musicxml`, `.xml`, `.mxl`, `.abc` und `.nxn`; PDF, Bilder, MuseScore- und andere Dateien wandelt nex-note am Computer um. Der Assistent fuehrt klare Anweisungen aus, zum Beispiel "nach G-Dur transponieren", "alle Dynamikzeichen entfernen" oder "Tempo 90"; was einen KI-Anbieter braucht, braucht den Computer.

### Tastatur und Maus

Note Input wird mit dem Button `Note Input` oder `N` aktiviert. Die Eingabe ist an MuseScore angelehnt:

| Funktion | Beschreibung |
| --- | --- |
| Dauern | `1` bis `9` waehlen 64tel bis Longa; `8` ist Breve/Doppelganze, `9` ist Longa. |
| Punktierung | `.` toggelt die punktierte Dauer. |
| Tonhoehen | `A` bis `G` geben Noten ein oder aendern die aktive Tonhoehe. |
| Zeichen an der Einfuegemarke tippen | Mit einer gewaehlten Note oder in der Noteneingabe oeffnet sich ein kleines Feld an der Einfuegemarke: `Cmd/Ctrl+L` Liedtext (`Space` naechste Note, `-` Trennstrich, `_` Melisma, auch unter einer spaeteren Note ohne Silbe: die letzte klingt bis dorthin, `Pfeil ab` naechste Strophe), `Cmd/Ctrl+K` Akkordsymbole (`Space` naechster Schlag, `Tab` naechster Takt, `Cmd/Ctrl+6` eine Halbe weiter), `Alt/Option+Shift+D` Dynamik (`mf`, oder `<` und `>` fuer eine Gabel ueber der Auswahl), `Cmd/Ctrl+T` Notenzeilentext, `Cmd/Ctrl+Shift+T` Systemtext, `Cmd/Ctrl+E` Vortragsbezeichnung, `Cmd/Ctrl+M` Studierzeichen, `Alt/Option+Shift+T` Tempo (`Allegro q=96`), `Alt/Option+Shift+K` Tonart (`D`, `Bb`, `f#m`, `2#`), `Alt/Option+Shift+M` Taktart (`3/4`), `Alt/Option+Shift+C` Schluessel (`bass`), `Alt/Option+Shift+R` Wiederholungen, Taktstriche und Voltenklammern (`|:`, `:|`, `1.`), `Alt/Option+Shift+O` Linien (`8va`, `ped`). Das Feld zeigt, was es verstanden hat, bevor etwas geschrieben wird; `Enter` schreibt als ein Undo-Schritt, `Esc` schliesst ohne Aenderung. Dieselben Eingaben stehen im Command Center unter "An der Eingabestelle tippen". |
| Korrigieren per Tastatur | Ausserhalb der Noteneingabe aendern die Werttasten `1`–`9`, der Punkt `.` sowie `Q`/`W` die gewaehlte Note oder Pause: ein kuerzerer Wert hinterlaesst eine Pause, ein laengerer ueberschreibt die folgende Musik. `Alt/Option+Shift+Pfeil auf/ab` versetzt die gewaehlte Note um eine Stufe der Tonart. In der Noteneingabe nimmt `Backspace` die gerade eingegebene Note zurueck und setzt den Cursor an ihre Stelle; erneut druecken geht weiter zurueck. |
| Takte und Stimmen per Tastatur | `Insert` fuegt einen leeren Takt vor dem Takt der Auswahl ein, `Cmd/Ctrl+B` haengt einen Takt am Ende an, `Cmd/Ctrl+Delete` (Mac-Laptop: `Fn+Cmd+Backspace`) loescht die Takte der Auswahl; Schluessel, Tonart und Taktart bleiben bei der Musik, der Schlussstrich steht danach am neuen letzten Takt. Ausserhalb der Noteneingabe verschiebt `Cmd/Ctrl+Alt/Option+1`–`4` die gewaehlten Noten in diese Stimme und laesst Pausen zurueck; steht in der Zielstimme dort andere Musik, wird nichts verschoben und ein Satz sagt, wo. |
| Auswaehlen und zwischen Parts kopieren | `Cmd/Ctrl+Shift+Pfeil links/rechts` erweitert die Auswahl taktweise, mit allen Stimmen dieser Takte, `Alt/Option+Pfeil auf/ab` geht ins System darueber oder darunter, auch in einen anderen Part. In einen anders transponierenden Part eingefuegte Musik behaelt ihren Klang: die notierte Tonhoehe aendert sich um die Differenz. Nach `Delete` oder `Cmd/Ctrl+X` ist die verbleibende Pause ausgewaehlt. |
| Was kopiert wird | Die Auswahl eines oder mehrerer Instrumente (`Shift`+Klick reicht ueber die Notenzeilen dazwischen), mit Akkordsymbolen, Texten, Dynamik, Gabeln, Oktav- und Pedallinien, Liedtext und den Zeichen der Noten. Eine einzelne Note geht ohne Akkordsymbol und Silbe mit; Tempo, Probenzeichen und Spruenge bleiben, wo sie sind. Eingefuegt wird ab der ausgewaehlten Note und in den Instrumenten darunter. Bei Gitarre mit Tabulatur fuellt das Einfuegen beide Zeilen und behaelt Saite und Bund, wo es geht; Musik ausserhalb des Umfangs der Saiten wird abgelehnt. Wird eine Kopie von zwei Zeilen auf der unteren Zeile eines Klaviers eingefuegt, hat ihre untere Zeile keinen Platz: sie entfaellt, und die Statuszeile sagt es. |
| Gabeln und Artikulationen per Tastatur | `<` schreibt eine Crescendo-Gabel, `>` eine Decrescendo-Gabel ueber die gewaehlten Noten (bei einer Note bis zu deren Ende). `Shift+S` Staccato, `Shift+V` Akzent, `Shift+N` Tenuto, `Shift+O` Marcato, wie in MuseScore; in der Noteneingabe wirken sie auf die gerade eingegebene Note. |
| Statuszeile und Inspector | Die Statuszeile neben dem Transport nennt die Auswahl in Musikersprache: `Takt 3, Schlag 2.5 · Fis5 · Achtelnote · Floete · Stimme 1`. Der Inspector (`F8`) zeigt Tonhoehe, Notenwert, Position und Stimme der gewaehlten Note oder Pause, mit Bedienelementen fuer Halsrichtung und Sichtbarkeit. Die Modus-Buttons der Notationswerkzeuge heissen `Standard`/`Replace` (Eingabemodus), `Akkord`, `Tasten` (Computertastatur als Klavier), `Tonhoehe zuerst` (erst Toene, dann Wert) und `Leadsheet`. |
| Mauseingabe | In der Noteneingabe schreibt ein Klick auf eine Pause eine Note mit dem aktiven Wert. Ein Klick genau auf einen Notenkopf gibt der Note, bei einem Akkord allen Toenen, den aktiven Wert; die Tonhoehe bleibt, Pausen fuellen die freie Zeit. Ein Klick ueber oder unter einer Note mit demselben Wert fuegt einen Akkordton hinzu; bei einem anderen Wert ersetzt er sie. Ein Klick schiebt nie die folgende Musik nach hinten. `Shift`+Klick ersetzt, was dort steht, `Alt/Option`+Klick fuegt immer einen Akkordton hinzu, `Cmd/Ctrl+Shift`+Klick fuegt ein und schiebt den Rest des Takts nach hinten. Im Eingabemodus Replace ersetzt jeder Klick. |
| Caret und Eingabeleiste | Solange Note Input aktiv ist, zeigt ein senkrechter Caret in der Farbe der Eingabestimme (Stimme 1 blau, 2 gruen, 3 orange, 4 violett), wo die naechste Note landet, bei Tastatur-, Maus- und MIDI-Eingabe; die Ansicht scrollt mit. Eine getippte oder gespielte Note erscheint sofort an der Stelle des Carets, vom Editor gezeichnet; die gestochene Note ersetzt sie, sobald die Partitur neu gezeichnet ist, was in einer langen Partitur merklich laenger dauert. Wird der Takt dabei neu verteilt, rueckt die Note in diesem Moment etwas zur Seite; ihre Linie oder ihr Zwischenraum aendert sich nicht. Eine Leiste rechts in der Zeile unter der Toolbar zeigt, was gewaehlt ist: Notenwert, Punktierung, Vorzeichen, Stimme, Eingabemodus (`Standard` oder `Ersetzen`) und die N-Tole, in der der Cursor steht. Jedes Feld ist anklickbar. |
| Rest | `0` fuegt einen Rest mit aktiver Dauer ein (in Note Input vor der ersten Note auch `R`). Ausserhalb von Note Input startet `0` die Noteneingabe an der gewaehlten Note und schreibt die Pause darueber; nichts wird nach hinten geschoben. |
| Laengere Werte ueber vorhandenen Noten | Ein Wert, der laenger ist als die Note am Cursor, ueberschreibt die folgende Musik im Takt. Eine angeschnittene Note hinterlaesst eine Pause; eine erreichte N-Tole wird als Ganzes entfernt. |
| Wiederholen | `R` wiederholt in Note Input die zuletzt eingegebene Note. |
| Auswahl wiederholen | Ausserhalb von Note Input wiederholt `R` die Auswahl direkt hinter sich selbst, ueberschreibt die folgende Musik und waehlt die Kopie aus (wie MuseScores Repeat selection); die Zwischenablage bleibt unveraendert. |
| Stimmen | Stimme 1 bis 4 ueber Toolbar oder `Cmd/Ctrl+Alt/Option+1...4`. |
| Standard/Ersetzen | `I` oder der Knopf in der Toolbar wechselt den Eingabemodus; `Cmd/Ctrl+I` waehlt Standard, `Cmd/Ctrl+Shift+I` waehlt Ersetzen. Einfuegen aus der Zwischenablage ueberschreibt immer die folgende Musik wie in MuseScore und schiebt nie Noten in den naechsten Takt. |
| Akkorde | `Cmd/Ctrl+Shift+H` toggelt Chord Input Mode; Chord Input Mode oder `Shift+A...G` fuegt Akkordtoene am aktuellen Einsatz hinzu. |
| Am Cursor einfuegen | `Cmd/Ctrl+Shift+A...G` fuegt eine Note am Cursor ein; die folgende Musik rueckt nach hinten, Akkordsymbole und Zeichen mit ihr. `Shift+Delete` nimmt eine Note heraus und schliesst die Luecke auf dieselbe Weise. |
| Oktaven | `Shift+Arrow Up/Down` oder `Cmd/Ctrl+Arrow Up/Down`. |
| Step Keyboard | `P` blendet ein kompaktes QWERTY-Step-Keyboard ein oder aus und aktiviert bei Bedarf Note Input. |
| Microphone Instrument Record | `MIC REC` aktiviert die Mikrofon-Tonhoehenerkennung. Waehle zuerst mit `1` bis `9` den Notenwert und spiele danach einen Ton oder mehrere Toene als Akkord. |
| Live MIDI | `MIDI` unter Entry Modes verwendet alternativ ein angeschlossenes MIDI-Instrument. |

Bei Maus-Eingabe zeigt der Ghost-Note-Cursor an, wo die naechste Note landen wird. `Shift` bevorzugt Insert-Platzierung, `Alt/Option` bevorzugt Chord-Platzierung.
Wenn das Step Keyboard aktiv ist, laufen `Z S X D C V G B H N J M` als `C4` bis `B4` und `Q 2 W 3 E R 5 T 6 Y 7 U` als `C5` bis `B5` durch denselben semantischen Note-Insert-Pfad wie die normale A-G-Eingabe. `P` oder `Escape` verlassen diesen Modus wieder.

Microphone Instrument Record verwendet den gewaehlten Notenwert, die aktive Stimme und den rhythmischen Cursor. Der Start schaltet die Noteneingabe ein; wird die Aufnahme beendet, endet auch die Noteneingabe wieder, sofern sie erst durch die Aufnahme eingeschaltet wurde. Beim Start werden Duration-first-, QWERTY-Step- und Gitarrenbund-Eingabe deaktiviert, damit `1` bis `9` eindeutig den Notenwert waehlen. `Single notes` ist der Standard und schaltet nach jedem angenommenen Ton automatisch zum naechsten rhythmischen Platz. `Build chord` sammelt einzeln gespielte Toene am selben Einsatz; erst die rechte Pfeiltaste wechselt zum naechsten rhythmischen Platz. Mit `Alt/Option+C` kann waehrend der Aufnahme direkt zwischen beiden Erkennungsmodi gewechselt werden. Beide Modi erkennen den Grundton ueber die Periodendauer, damit Instrumentobertoene nicht als zusaetzliche Noten erscheinen. `Guitar · written +8va` notiert jeden klingenden Gitarrenton eine Oktave hoeher und entspricht damit der ueblichen Gitarrennotation. Waerend der Aufnahme meldet die Werkzeugleiste `No input signal`, `Input too low`, `Signal good` oder `Input too high` zusammen mit dem Live-Pegel in dB und zeigt danach den notierten Ton; im Gitarrenmodus wird zusaetzlich der klingende Ton genannt. Sind mehrere Audioeingaenge vorhanden, kann das gewuenschte Mikrofon direkt neben `MIC REC` ausgewaehlt werden. Gehaltene Toene werden nur einmal geschrieben; ein stabiler anderer Ton wird sofort ohne stille Pause angenommen, waehrend eine kurze Stille denselben Ton erneut freigibt.

Gitarrenverstaerker ueber USB: Ein per USB angeschlossener Verstaerker wie der Positive Grid Spark MINI oder REACTOR 50 erscheint als gewoehnlicher Audioeingang. Waehrend `MIC REC` laeuft, wird daneben das Eingangsprofil `Gitarrenverstärker · USB` gewaehlt. Das Profil schaltet die automatische Pegelregelung fuer das Line-Signal ab, waehlt `Guitar · written +8va` und hoert bis hinunter zu B1, damit Drop-Stimmungen und siebensaitige Gitarren erkannt werden. Hat genau ein Eingang "Spark" im Namen, wird er automatisch gewaehlt und die Werkzeugleiste meldet `Verstärker gefunden`; sonst wird der Verstaerker einmal in der Eingangsliste gewaehlt. Diese Wahl und das Profil werden gemerkt. In diesem Profil schreibt jeder Anschlag eine Note: Derselbe Ton erneut angeschlagen wird ohne Pause noch einmal geschrieben, Hammer-on, Pull-off und Slide zu einem anderen Ton werden ebenfalls geschrieben, ein gehaltener Ton nur einmal. Toene im Abstand einer Oktave, Duodezime oder Quinte zum klingenden Ton gelten bis zum naechsten Anschlag als dessen Obertoene; ein Legato-Schritt um genau eine Quinte oder Oktave muss daher angeschlagen werden. Ein weicher erneuter Anschlag, der den Pegel nicht mindestens verdoppelt, was bei stark komprimierten oder verzerrten Presets am ehesten vorkommt, und Toene, die ohne Anschlag einblenden (Volume Swells), werden nicht geschrieben. Die Pegelhinweise beurteilen den lautesten Ton der letzten anderthalb Sekunden: `Input too low` heisst, die Noten bleiben unter −60 dBFS, `Input too high` heisst, das USB-Signal erreicht Vollaussteuerung. `Concert pitch` bleibt in der Transpositionsauswahl verfuegbar, und `Guitar · written +8va` funktioniert auch mit dem Mikrofonprofil.

Akkorde ueber den Verstaerker: Im Profil `Gitarrenverstärker · USB` bietet die Erkennungsauswahl neben `Single notes` und `Build chord` den Modus `Strummed chord`; `Alt/Option+C` schaltet der Reihe nach durch alle drei. In diesem Modus wird ein angeschlagener Akkord mit bis zu sechs Toenen auf einmal geschrieben, danach rueckt der Cursor weiter. Einzelne Toene werden weiterhin einzeln geschrieben. Die Erkennung wartet nach dem Anschlag etwa eine Viertelsekunde auf den ausklingenden Akkord, eine Note erscheint in diesem Modus also spaeter als in `Single notes`. Zuverlaessig erkannt werden der Basston und jeder Ton, der kein Oberton einer tieferen Saite ist. Eine Verdopplung in der Oktave oder Duodezime laesst sich von einem lauten Oberton nicht sicher unterscheiden: Sie kann fehlen, und in einem vollen Akkord kann ein Oberton als zusaetzlicher Akkordton in hoeherer Oktave erscheinen. Ein sauberer, unverzerrter Sound liest sich am besten; Verzerrung erzeugt Mischtoene, die als Noten erscheinen koennen. Sehr kurze Akkorde unter etwa einer Fuenftelsekunde und sehr schnelles Durchschlagen werden nicht als Akkord gelesen. Die Akkorderkennung ist bisher nur mit kuenstlichen Signalen geprueft, nicht am echten Verstaerker.

Der separate MIDI-Button zeigt verbundene Geraete oder wartet auf einen Controller. Ein spaeter angestecktes Keyboard wird nach wenigen Sekunden gefunden; **Geräte neu suchen** im Feld **MIDI-Keyboard** sucht sofort. MIDI-Toene innerhalb von 35 ms werden als ein Akkord notiert. Eine durchgehende rhythmische Echtzeit-Transkription ist in beiden Modi noch nicht enthalten.

### Schlagzeug

Waehle das Instrument **Drum Set**. Auf seinem System ist jede Stelle eine Trommel mit dem Notenkopf, der dazugehoert. Steht der Cursor oder die Auswahl auf dem System, erscheinen unter den Noten Pads fuer 18 Trommeln; auf dem Touchscreen ersetzen sie das Klavier.

| Funktion | Beschreibung |
| --- | --- |
| Buchstaben | `F` grosse Trommel, `C` kleine Trommel, `G` geschlossene Hi-Hat, `A` Crash-Becken, `B` `D` `E` tiefes, mittleres und hohes Tom, wie in MuseScore. Mit `Shift` kommt die Trommel zur gerade eingegebenen dazu. |
| Pads | Ein Klick schreibt die Trommel am Cursor, `Shift`+Klick setzt sie auf denselben Schlag. Ausserhalb der Noteneingabe aendert ein Pad die Trommel der ausgewaehlten Noten. |
| Maus | Die Vorschau nennt die Trommel der Stelle unter dem Zeiger, der Klick schreibt sie. |
| Pfeiltasten | `ArrowUp/Down` gehen zur naechsten Trommel des Sets. |
| Haende und Fuesse | Noten in Stimme 1 haben die Haelse nach oben, in Stimme 2 nach unten. |
| MIDI | Eine Taste oder das Pad eines elektronischen Schlagzeugs schreibt die Trommel mit dieser General-MIDI-Nummer. |

Dateien, deren Schlagzeugstimme ihre Instrumente nennt, oeffnen mit diesen Trommeln. Noten mit gewoehnlicher Tonhoehe unter einem Schlagzeugschluessel, wie manche Programme sie schreiben, bleiben, wie sie sind, und werden nicht so eingegeben.

Bei eingeschalteter Noteneingabe steht rechts oben im Inspektor das Feld **Noteneingabe**: Stimme, Tonhoehe (die Pfeile aendern sie um einen Halbton), Notenwert, Artikulation und Triller der Note am Cursor. Die Zeile **MIDI** zeigt, ob eine Tastatur verbunden ist, und oeffnet ihre Einstellungen und die Aufnahme. **Klaviatur** am Fuss des Fensters (auch im Menue `Ansicht`) blendet Klaviertasten unter der Partitur ein. Die Tasten der ausgewaehlten Noten sind farbig; ein Klick schreibt die Note, ausserhalb der Noteneingabe ist sie nur zu hoeren.

## Guitar TAB Input

Die Gitarrenansicht sitzt in der Note Input Toolbar. Aktiviere `Note Input` oder `N`, waehle eine Note oder Cursorposition, und klicke dann `TAB`.

| Funktion | Beschreibung |
| --- | --- |
| Tuning | Es gelten die Saiten der Partitur: Bass und Ukulele mit Tabulatur werden mit ihren eigenen eingegeben. Fuer sechs Saiten sind Standard, Drop D, DADGAD und Open G direkt waehlbar; die Wahl steht danach in der Partitur, die Noten behalten ihre Tonhoehe und bekommen neue Buende. |
| Saiten | Saitenbuttons oder `Alt/Option+1...6` waehlen die aktive Saite. |
| Buende | Bundbuttons oder Zifferntasten setzen den Bund; zwei Ziffern werden als zweistelliger Bund uebernommen. |
| Mini-TAB | Zeigt die gespeicherten String/Fret-Daten der aktiven Note als TAB-Grid an. |
| Techniken | Hammer-on, Pull-off, Slide, Bend, Vibrato, Palm Mute, Let Ring, Dead Note, Harmonic und Pick-Richtung koennen getoggelt werden. Bis auf Harmonic und Pick-Richtung hört man sie in der Wiedergabe und in der exportierten Audiodatei, nicht über einen MIDI-Ausgang. Hammer-on, Pull-off und Slide führen zur nächsten Note auf derselben Saite. |

String, Bund, Tuning und Gitarrentechniken werden als semantische Notendaten gespeichert. Beim MusicXML-Import und -Export werden sie ueber technische Notation erhalten, damit GuitarPro- und MuseScore-Workflows nicht auf reine Pitch-Daten reduziert werden.

Fingersatz: `Alt/Option+Shift+F` nimmt einen Finger (`3`, `p` oder `1,3,5` fuer einen Akkord), `Space` geht zur naechsten Note. Ein Notenzeilentext, der mit `Capo 2` beginnt, laesst das Instrument um so viele Halbtoene hoeher klingen. Das Command Center legt die Weite eines Bends fest, vom halben Ton bis zu zwei Toenen.

## Tonhoehe, Vorzeichen und Dauer

Direkte Bearbeitung ist ueber Toolbar, Tastatur und Palette moeglich:

| Funktion | Bedienung |
| --- | --- |
| Tonhoehe setzen | Note auswaehlen, dann `A` bis `G` oder Pitch-Buttons in der Toolbar. Bei aktivem Input Audition hoert man nach jeder solchen Aenderung den resultierenden Ton. |
| Chromatisch transponieren | `Arrow Up/Down` oder Palette `+/-1 semitone`. |
| Transponieren mit Intervall | **Bearbeiten > Transponieren…**: in eine Tonart, um ein Intervall oder innerhalb der Tonart. Ohne Auswahl die ganze Partitur samt Vorzeichen und Akkordsymbolen, sonst nur die ausgewaehlten Noten. Der Dialog nennt die klingende Tonart, auch wenn der erste Part transponiert. Die Notennamen folgen dem Intervall (grosse Terz ueber E ist Gis, nie As). |
| Ausblenden | `V` nimmt Noten oder Pausen vom Papier. Im Editor bleiben sie grau, im Druck und PDF fehlen sie, zu hoeren sind sie weiter. Nochmals `V` blendet sie ein. |
| Triller mit Linie | Noten markieren, dann **Triller mit Linie** in der Palette **Verzierungen** oder im Command Center. Die Linie geht bis zur letzten markierten Note; ein zweiter Klick nimmt sie weg. Verzierungen, Arpeggios und Glissandi sind in der Wiedergabe zu hören, mit und ohne MuseScore. |
| Langer Vorschlag | **Langer Vorschlag** im Command Center setzt eine Vorschlagsnote ohne Strich; `/` setzt eine mit Strich. |
| Takt auswaehlen | Klick auf eine freie Stelle im Takt waehlt dessen Noten in dieser Notenzeile aus; `Shift`+Klick erweitert bis zu einem anderen Takt, `Cmd/Ctrl`+Klick nimmt einen dazu. |
| Faulenzer (%) | **Takt davor wiederholen (%)**, auch fuer zwei oder vier Takte, im Command Center, oder `%1`, `%2`, `%4` im Feld fuer Wiederholungen (`Alt/Option+Shift+R`). Der Inhalt des Takts wird entfernt. Derselbe Befehl noch einmal oder `Entf` nimmt das Zeichen weg, ebenso eine Note, die in den Takt geschrieben wird. Das Zeichen wird abgespielt. |
| Taktarten C und ¢ | In der Palette unter Taktarten oder als `c` und `c\|` getippt. |
| Mehrere Takte einfuegen | **Bearbeiten > Takte einfuegen…**: Anzahl und Stelle (vor oder nach der Auswahl, am Ende). |
| Takt teilen und verbinden | **Takt vor der Auswahl teilen** im Command Center macht zwei kurze Takte, zum Beispiel fuer eine Wiederholung mitten im Takt. **Takt mit dem naechsten verbinden** macht wieder einen daraus; zusammen duerfen sie nicht laenger sein als die Taktart. |
| Oktavieren | `Shift+Arrow Up/Down`, `Cmd/Ctrl+Arrow Up/Down`, Toolbar `8va+/-`, Palette `+/-1 octave`. |
| Cross-Staff verschieben | `Cmd/Ctrl+Shift+Arrow Up/Down` setzt die ausgewählten Noten auf die andere Notenzeile des Klaviers. Sie bleiben in ihrer Stimme und unter ihrem Balken, der dann über beide Zeilen geht. Auch in der Befehlssuche: **Auf die Notenzeile darunter setzen**. Eine Note mit Haltebogen geht erst, wenn der Bogen weg ist. |
| N-Tolen: Klammer und Zahl | Eine Note der N-Tole auswählen. Im Inspektor unter **N-Tole** die Klammer (automatisch, sichtbar, verborgen) und die Zahl (3, 3:2, keine) wählen. |
| Farbe | Noten auswählen und im Inspektor unter **Farbe** eine wählen. Sie wird gedruckt und in der Datei gespeichert; Schwarz nimmt sie weg. |
| Ganzton / Quinte | Edit Palette `+/-M2` und `+/-P5`. |
| Dauer halbieren/verdoppeln | `Q` / `W`; in Note Input aendern sie die gerade eingegebene Note, der Cursor springt hinter sie. Ein kuerzerer Wert laesst Pausen hinter der Note, die folgenden Noten bleiben an ihrem Platz (wie MuseScore). |
| Punktierte Dauer halbieren/verdoppeln | `Shift+Q` / `Shift+W`. |
| Vorzeichen | Toolbar oder `-` Flat, `=` Natural, `+` Sharp, `Alt/Option+-` Double-flat, `Alt/Option+=` Double-sharp. In Note Input gilt die Wahl fuer genau die naechste erfolgreiche Note. |
| Enharmonische Schreibweise | `J` durchlaeuft fuer die Auswahl die ueblichen Schreibweisen (Kreuz, B, Stammton, auf Stammtoenen auch Doppelkreuz und Doppel-B), ohne klingende Tonhoehe, Rhythmus oder Entity-Identitaet zu aendern. |

Double-flat und double-sharp sind in der Toolbar und per Tastatur erreichbar. Nach der expliziten Note erlischt der aktive Vorzeichen-Button. Weitere Noten desselben Namens in derselben Oktave und auf demselben Staff behalten den klingenden Alter-Wert bis zum Taktstrich, auch wenn sie in einer anderen Stimme stehen; im naechsten Takt oder in einer anderen Oktave gilt wieder der dortige Kontext beziehungsweise die Tonart. Explizite Natural-, Flat-, Sharp- und Doppelvorzeichen bleiben als geschriebene MusicXML-Accidentals erhalten und werden bei Undo/Redo sowie Copy/Paste semantisch mitgefuehrt. Wiederholtes `J` schaltet eine einzelne Note, Akkordtoene oder eine Bereichsauswahl deterministisch durch enharmonische Schreibweisen. Zusammenhaengende Tie-Fragmente und gepaarte Notation/TAB-Darstellungen werden atomar mitgefuehrt; bei unveraenderter MIDI-Tonhoehe bleibt die vorhandene TAB-Saite samt Bund erhalten. Fuer ein explizit geschriebenes Vorzeichen bieten Edit Palette → Accidentals und Inspector pitch-neutrale Cautionary-Metadaten sowie keine, runde oder eckige Klammern. MusicXML, Copy/Paste, gepaarte Notation/TAB und Undo/Redo erhalten diese Darstellung. Automatische Courtesy-Erkennung und das ansichtsabhaengige `Cmd/Ctrl+J` bleiben offen.

## Artikulationen, Dynamics, Ties und Slurs

Die Note Input Toolbar bietet schnelle Artikulationen fuer die aktive Note. Die Edit Palette enthaelt den volleren Satz.

| Bereich | Funktionen |
| --- | --- |
| Artikulationen | Staccato, Staccatissimo, Accent, Marcato, Tenuto, Fermata. |
| Dynamics | Aus der Palette `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`; getippt auch `pppp`, `ppp`, `ffff`, `sf`, `sffz`, `fz`, `fp`, `sfp`, `rf`, `rfz` und `n`. |
| Tie | Verbindet eine Note mit der naechsten gleichhoehen Note. Shortcut: `T`. |
| Slur | Span ueber Auswahl oder zur naechsten Note. Shortcut: `S`. In einem Bereich mit mehreren Stimmen bekommt jede Stimme ihren Bogen. |
| Enden von Linien | Gabel, Bindebogen, Oktav-, Pedal- oder Textlinie auswaehlen. An den Enden erscheinen Griffe: auf eine andere Note ziehen, oder das Ende mit `Shift+Links/Rechts` verschieben. `Entf` nimmt die ganze Linie weg, die Noten bleiben. Eine neue Oktav- oder Pedallinie auf demselben Schlag ersetzt die alte. |
| Linien mit Text | `Alt/Option+Shift+O` mit `rit.`, `cresc.` oder beliebigem Text und `--` zeichnet den Text mit gestrichelter Linie ueber die Auswahl. Ein Tempowort veraendert das Playback bis zum Ende der Linie; eine solche Linie und ein Tempowort ohne Zahl gelten fuer alle Instrumente und stehen in jeder Stimme. |
| Atem und Spieltechnik | Atemzeichen, Zaesur, Scoop, Plop, Doit, Fall, Glissando, Bogenstriche, Bartok-Pizzicato, gestopft und leere Saite: in der Palette oder mit ihrem Namen im Command Center. |
| Doppelpunkt, Swing | Mit ihrem Namen im Command Center. Swing veraendert die Wiedergabe und die MIDI-Datei, nicht die Notation. **Straight** nimmt ihn wieder weg. |
| Taktgrenzen | Ein Wert, der laenger ist als der Rest des Takts, wird mit Taste, MIDI, Finger und Maus geteilt und ueber den Taktstrich gebunden; die Vorschau am Zeiger zeigt die gebundenen Noten. |
| Werte neben dem Schlag | Eine Note oder Pause behaelt den getippten Wert, egal wo sie beginnt, wie in MuseScore: Eine Viertel nach einer Achtel bleibt eine Viertel, eine Viertelpause bleibt eine Viertelpause. Geteilt wird nur am Taktstrich oder am Ende eines Tuplets; Noten werden dort gebunden. `Entf` hinterlaesst eine Pause mit demselben Wert. Die Pausen, die den Takt auffuellen, folgen den Schlaegen. |
| Stichnoten | **Stichnoten** im Command Center macht die ausgewaehlten Noten klein. Sie werden nicht gespielt und stehen in der Partitur ebenso wie in der Stimme: Beide zeigen dieselbe Musik. Eine Note, die ueber eine Stichnote geschrieben wird, ist eine gewoehnliche Note. Auch die Pausen zwischen Stichnoten sind klein. |
| Grace Note | `/` fuegt eine eigene zeitlose Vorschlagsnote vor dem Anker ein, ohne Dauer oder Identitaet der Hauptnote zu aendern; ausserhalb der Noteneingabe ist die neue Note ausgewaehlt, die naechste Pfeiltaste oder der naechste Buchstabe setzt ihre Tonhoehe; mehrere kurze Vorschlagsnoten vor einer Note bekommen einen gemeinsamen Balken, und `Pfeil links/rechts` erreicht sie in der Reihenfolge, in der sie klingen; Taktanfang und gepaarte Notation/TAB werden unterstuetzt. |
| Tuplets | Genau eine Note, einen Akkord oder eine Pause waehlen und mit den Tuplet-Buttons 2:3 bis 9:8 bzw. `Cmd/Ctrl+2...9` deren Dauer teilen; die zusaetzlichen Einheiten sind direkt eingebbare Pausen. In der Noteneingabe zaehlt auch ein anderer Wert in der Zeit der N-Tole: `5` und `4` ergeben eine Triole aus Viertel und Achtel, und ein Wert, der laenger ist als der Rest der N-Tole, geht danach mit Haltebogen weiter. |
| Stem direction | `X` flippt die Halsrichtung der ausgewaehlten Note und speichert sie als MusicXML-Stem. |
| Slash notehead | `Shift+X` toggelt den Slash-Notehead der ausgewaehlten Note ueber die semantische Notenstil-Operation. |

Hinweis: Einige visuelle Notationszeichen koennen je nach Playback-Engine nur visuell wirken und nicht hoerbar interpretiert werden.
Richtungs-/Placement-Bearbeitung bleibt bewusst konservativ: Der Inspector bietet jetzt semantisches Placement fuer Staff Text, Expression Text, Dynamics, vorhandene Artikulationen/Fermaten, bereits vorhandene Tie-Starts und bereits vorhandene Slur-Spans, waehrend Direction-Placement fuer Wedges oder Ottavas im Core/Import/Export weiterhin roundtrip-sicher erhalten bleibt.

**Auf Notenzeilen verteilen** im Command Center gibt jeder Stimme oder jedem Akkordton eine eigene Notenzeile, von der ausgewaehlten abwaerts. **Notenzeilen als Stimmen zusammenlegen** und **Notenzeilen als Akkorde zusammenlegen** bringen die ausgewaehlten Takte mehrerer Notenzeilen auf die erste davon. **Stimmen 1 und 2 tauschen** (und jedes andere Paar) vertauscht zwei Stimmen in den ausgewaehlten Takten.

**Bearbeiten > Mehr auswaehlen…**, auch im Menue der rechten Maustaste, sucht Noten, die der ausgewaehlten gleichen: Tonhoehe, Notenname, Notenwert, Zaehlzeit, Stimme und Notenzeile lassen sich verbinden. Sind mehrere Noten ausgewaehlt, sucht der Dialog zuerst nur darin; so bleibt zum Beispiel von Akkorden nur die Oberstimme ausgewaehlt.

Ein Schluessel, der mit `Alt/Option+Shift+C` auf einer Note im Takt eingegeben wird, beginnt bei dieser Note. Das Feld nimmt `treble` (auch `violin`), `bass`, `alto`, `tenor`, `soprano`, `mezzo`, `baritone` und die Kurzformen `G2`, `F4`, `C3`, jeweils mit `8va`, `8vb`, `15ma` oder `15mb` dahinter, zum Beispiel `treble 8vb`. Die Palette **Schluessel** hat die neun, die MuseScore zeigt. Schlagzeugsysteme und Tabulaturen behalten ihr eigenes Zeichen.

Eine Dynamik fuer einen ausgewaehlten Bereich wird in jeder Notenzeile einmal gesetzt, bei der ersten Note, ob getippt, aus der Palette oder mit einer Taste; eine Gabel wird in jeder Notenzeile einmal gezeichnet. Eine Artikulation bekommt jede ausgewaehlte Note, Pausen bleiben frei; nur die Fermate steht auch auf Pausen.

Eine Oktavlinie aendert den Klang nicht. Unter `8va` sind die Noten eine Oktave tiefer geschrieben, als sie klingen; sie ruecken also nach unten, wenn die Linie gesetzt wird, und wieder nach oben, wenn sie geloescht wird. `8vb` und die Linien ueber zwei Oktaven (`15ma`, `15mb`) wirken ebenso.

Noten, die ein Instrument nicht spielen kann, sind auf dem Bildschirm rot, solche, die nur gute Spieler erreichen, oliv, mit den Tonumfaengen und Farben von MuseScore. Die Statusleiste sagt neben der Tonhoehe der ausgewaehlten Note `zu tief` oder `zu hoch`. Druck und PDF bleiben schwarz. Beurteilt werden nur Stimmen, deren Name der eines Instruments aus der Liste ist; die leeren Saiten einer Tabulatur zaehlen zum Umfang. **Noten außerhalb des Tonumfangs einfärben** in den Einstellungen unter **Noteneingabe** schaltet die Farben ab.

## Klingende Notation

Transponiert ein Instrument der Partitur, steht in der Statusleiste der Knopf **Klingende Notation**. Er schreibt alle Stimmen so, wie sie klingen, zum Lesen und zum Eingeben; ein zweiter Klick bringt die Notation der Spieler zurueck. Gedruckte Stimmen und Stimmendateien bleiben immer so, wie die Spieler sie lesen.

## Barlines, Repeats und Slashes

Die Edit Palette setzt Barlines am Ende des ausgewaehlten Takts:

| Barline | Zweck |
| --- | --- |
| Regular | Normale Taktlinie. |
| Double | Doppelte Taktlinie. |
| Final | Schlussstrich. |
| Start repeat | Wiederholungsanfang. |
| End repeat | Wiederholungsende. Ein Text wie `x4` oder `4x` im letzten Takt sagt, wie oft gespielt wird; ohne ihn zweimal. |

Segno, Coda, To Coda, Fine, D.C. und D.S. werden mit `Alt/Option+Shift+R` getippt. Die Wiedergabe folgt ihnen: Nach einem Sprung wird keine Wiederholung mehr genommen und nur die letzte Klammer gespielt; `al Fine` uebergeht das Coda-Zeichen, `al Coda` uebergeht Fine. Die Woerter `rit.`, `rall.` und `accel.` veraendern das Tempo bis zur naechsten Tempoangabe, `a tempo` oder `Tempo I`.

Zusaetzliche Funktionen:

| Funktion | Beschreibung |
| --- | --- |
| Insert rhythmic slash | Fuegt einen Slash an der Auswahl ein. |
| Takte mit Slashes füllen | Fuellt die ausgewaehlten Takte mit rhythmischen Slashes. Shortcut: `Cmd/Ctrl+/`. |
| Repeats & Endings im Inspector | Start repeat, End repeat, 1st ending und 2nd ending setzen. |

## Akkordsymbole, Lyrics und Text

Griffbilder einer geoeffneten MusicXML-Datei stehen unter ihrem Akkordnamen, auf dem Bildschirm, im Druck und im PDF, und bleiben in der Datei. Wer einen Akkord umbenennt oder transponiert, entfernt sein Griffbild: Es gehoerte zum alten Akkord. In der Tabulatur steht ueber einem natuerlichen Flageolett ein kleiner Kreis.

| Funktion | Ort |
| --- | --- |
| Akkordsymbol setzen | Note auswaehlen und `Cmd/Ctrl+K` druecken; der Akkordcursor erscheint direkt an der Note. |
| Rehearsal Mark | Inspector, Bereich Text & Rehearsal. |
| Staff Text / Expression | Inspector, Bereich Text & Rehearsal. |
| Lyrics | Inspector, Note auswaehlen, Text und Versnummer setzen, dann Attach lyric line. |

`Cmd/Ctrl+K` oeffnet bei ausgewaehlter Note den Inline-Harmony-Editor direkt an der Partiturposition. Der Cursor laedt ein vorhandenes Akkordsymbol der selektierten Note zum direkten Ueberschreiben; `Enter` uebernimmt, `Escape` bricht ab. Ohne Notenauswahl bleibt `Cmd/Ctrl+K` der Einstieg ins Command Center. Im Inspector laden Lyrics-Felder sowie Dynamics bei aktiver Note vorhandene semantische Werte vor; bei Dynamics wird jetzt auch das vorhandene Placement uebernommen. Staff Text und Expression Text koennen ober- oder unterhalb des Staffs gesetzt werden, eine bestehende Artikulation oder Fermate der selektierten Note kann ober- oder unterhalb gesetzt werden, eine ausgewaehlte Tie-Start-Note kann den Tie ober- oder unterhalb setzen, und eine bereits vorhandene Slur ueber der aktuellen semantischen Auswahl kann dort ebenfalls auf ober- oder unterhalb gestellt werden. `Enter` uebernimmt Rehearsal Mark, Staff Text, Lyrics oder Dynamics direkt ueber den Command-Pfad.

Der AI-Chat kann ebenfalls Akkordsymbole und Texte erzeugen, wenn der Prompt klar genug ist.

## Inspector

Der Inspector ist der strukturierte Editor fuer scoreweite und taktbezogene Operationen.
Die Bereiche sind als ein- und ausklappbare Sektionen organisiert. Die Chips direkt unter der Inspector-Ueberschrift blenden einzelne Bereiche schneller ein oder aus, damit du bei Text-, Struktur- oder Part-Workflows nicht durch die komplette Seitenleiste scrollen musst. Befehle aus dem Command Center und die Text-Shortcuts oeffnen bei Bedarf automatisch die passende Inspector-Sektion.

| Abschnitt | Funktionen |
| --- | --- |
| Selection | Ausgewaehlte Range transponieren, Artikulationen loeschen, Staccato/Accent toggeln, `mf` setzen, Slur ueber Auswahl toggeln sowie bestehende Artikulationen, Fermaten, Tie-Starts und Slur-Spans ober-/unterhalb platzieren. |
| Score Setup | Titel, Untertitel, Komponist, Arrangeur, Textautor setzen. |
| Key | Presets fuer C, G, D, A, F und Bb major. |
| Repeats & Endings | Start repeat, End repeat, 1st ending, 2nd ending. |
| Time & Clef | Taktarten 4/4, 3/4, 6/8, 2/2; Clefs Treble, Bass, Alto. |
| Measure | Takt einfuegen/loeschen, System Break, Page Break, Staff Spacing sowie Balanced/Relaxed/Open Collision Spacing. |
| Text & Rehearsal | Rehearsal Marks, Staff Text vs. Expression Text sowie Above/Below-Placement fuer Text und Dynamics. |
| Lyrics | Lyrics an selektierte Noten haengen. |
| Parts & Instruments | Part Name, Abbreviation, Instrument Name, Transposition, Part Extraction und Layout-Presets. |

Um die Taktart eines Takts zu aendern, eine Note oder Pause in diesem Takt auswaehlen, **Inspector → Time & Clef** oeffnen und die Ziel-Taktart waehlen. Bereits geschriebene Musik wird in die neue Taktart umgebrochen statt verworfen; bei einer kuerzeren Taktart kann deshalb ein weiterer Takt entstehen. Die Aenderung reicht bis zur naechsten Taktart; die Musik dahinter bleibt in ihren Takten, und der letzte Takt davor wird mit Pausen gefuellt. Tonarten, Wiederholungen, Klammern und Spruenge gehen mit ihrer Musik oder an den naechsten Taktstrich.

Ein Buchstabe auf einer ausgewaehlten Note nimmt die Oktave, die dieser Note am naechsten liegt. Eine neue Tonhoehe gilt fuer alle Noten, die mit der ausgewaehlten durch Haltebogen verbunden sind. `Delete` auf den Pausen von Stimme 2, 3 oder 4 nimmt diese Stimme aus dem Takt, wenn sie dort keine Noten hat. `/` auf einer Vorschlagsnote setzt eine weitere vor dieselbe Hauptnote.

Eine Note oder Pause auswaehlen und `Delete` oder `Backspace` druecken, um sie durch eine gleich lange Pause zu ersetzen. Im Note Input ersetzt oder teilt eine an einer ausgewaehlten Pause eingegebene Note diese Pause entsprechend der gewaehlten Dauer; zwei Achtelnoten an einer Viertelpause fuellen genau diese Viertelposition.

Part Extraction oeffnet eine ausgezogene Stimme als eigene Arbeitsfassung.

## Edit Palette

Die linke Palette kann ausgeklappt, eingeklappt oder im Icon-Rail-Modus genutzt werden.
Das Command Center indexiert haeufige Palette-Edits wie Transposition, Cut/Copy/Paste, Duplicate, Tie/Slur, Staccato/Accent/Tenuto, Dynamics, Final-/Repeat-Barlines und Note-Input-Stimmenwechsel mit denselben Disabled-Gruenden wie die Palette. Inspector-Feldaktionen fuer Staff Text, Rehearsal Mark, Lyrics und Dynamic Marking sind zusaetzlich als gemeinsamer Abschnitt gruppiert, damit Text-Workflows schneller auffindbar bleiben. Fuer Akkordsymbole oeffnet `Cmd/Ctrl+K` bei aktiver Notenauswahl direkt den Inline-Harmony-Editor; ohne Auswahl oeffnet derselbe Shortcut weiter das Command Center.
Inspector-Workflows fuer Taktstruktur und Wiederholungen sind als eigene Gruppe `Structure` organisiert, damit Einfuegen/Loeschen von Takten, Endings sowie System- und Seitenumbrueche schneller auffindbar bleiben.
Score-Metadaten, Tonart, Takt/Clef, Lyrics sowie Part-/Instrument-Workflows sind zusaetzlich als Gruppe `Inspector` organisiert, damit dieselben Bereiche direkt aus dem Command Center geoeffnet werden koennen, ohne zuerst die Sidebar-Chips manuell zu durchsuchen.
In der Palette zeigen Selection- sowie Tie/Slur-Aktionen beim Hover dieselben Shortcut-Hinweise wie die zugehoerigen Tastaturbefehle.

| Sektion | Funktionen |
| --- | --- |
| Selection | Copy, Paste, Duplicate, Delete, Clear selection. |
| Transpose | Oktave, Halbton, Ganzton, perfekte Quinte nach oben/unten. |
| Articulations | Staccato, Staccatissimo, Accent, Marcato, Tenuto, Fermata, Clear articulations; Placement fuer bestehende selektierte Zeichen liegt im Inspector. |
| Dynamics | pp bis fff und sfz. |
| Ties / Slurs | Tie und Slur toggeln. |
| Barlines | Regular, double, final, repeat start, repeat end. |

Viele Werkzeuge sind deaktiviert, bis eine Note oder ein Bereich ausgewaehlt ist.

## Playback

Der Modus **Wiedergabe** zeigt neben der Partitur den Mixer: Stumm, Solo, Lautstaerke in dB und Klang fuer jede Stimme, einen Pegel, der zeigt, was die Stimme gerade klingt, und die Gesamtlautstaerke. Die Schleife in der Werkzeugleiste wiederholt die ausgewaehlten Takte, ohne Auswahl die ganze Partitur.

Oben im Mixer waehlst du die **Spielweise**. **Interpretiert** spielt wie ein Mensch: Phrasen mit Hoehepunkt, betonte und leichte Zaehlzeiten, kleine Unterschiede im Timing und Vibrato auf langen Toenen von Gitarre, Bass, Trompete und Posaune. Das Tempo bleibt gleich, die Noten aendern sich nicht. **Wie geschrieben** spielt jeden Ton genau so, wie er dasteht. Die Wahl gilt auf diesem Geraet fuer alle Partituren, auch fuer den Audio-Export, und steht auch in den Einstellungen unter **Wiedergabe**.

**MIDI-Ausgabe** am Ende des Mixers laesst eine DAW oder einen Synthesizer die Stimmen spielen. Nach **MIDI-Ausgabe verbinden** waehlst du je Stimme, wo sie spielt, den MIDI-Kanal und eine Expression Map. Die Map entscheidet nach den Zeichen in den Noten, welche Artikulation einer Sample-Library spielt. Unter **Expression Maps…** importierst du Maps aus Cubase, aenderst die eingebaute fuer Spitfire Audio (UACC) oder schreibst eigene, mit einem Versatz in Millisekunden fuer Artikulationen, die spaet ansprechen. Einrichtung Schritt fuer Schritt: [midi-output.de.md](./midi-output.de.md). Die iPad-App und Safari koennen kein MIDI senden.

Die Playback-Leiste bietet:

| Funktion | Beschreibung |
| --- | --- |
| Play/Pause | Startet oder pausiert die Wiedergabe. Shortcut: `Space`. |
| Start from selected note | Wenn Playback gestoppt ist und eine Note aktiv ist, startet Play ab dieser Note. |
| Stop | Setzt die Wiedergabe zurueck. |
| Tempo | Slider fuer BPM. |
| Metronome | Klick waehrend Playback ein-/ausschalten. |
| Progress bar | Zeigt Fortschritt und erlaubt Seek per Klick. |
| Cursor | Der Score zeigt waehrend Playback die aktuelle Position. |

Die Wiedergabe beginnt sofort, auch gleich nach einer Aenderung; nur die Klaenge eines zum ersten Mal benutzten Instruments brauchen einen Moment, und der Play-Knopf zeigt das an. Ist MuseScore installiert, uebernimmt dessen Fassung beim naechsten Start. Akkordsymbole klingen mit, der Bass tief und der Akkord ab dem mittleren C.

Klang: Jede Stimme hat ihren eigenen Platz im Stereobild und einen Anteil an einem gemeinsamen Raumhall. Die Lautstaerke folgt den notierten Dynamikzeichen; Akzent, Staccato, Marcato und Sforzato werden gespielt, ebenso das Haltepedal. Lange Toene von Streichern, Blaesern und Orgel klingen ueber ihre notierte Laenge. Schlagzeugsysteme klingen mit einem eingebauten Drumset (General-MIDI-Noten 35 bis 81), der Metronomklick ist ein Holzblock. Eine angeklickte Note klingt sofort, in transponierenden Stimmen in klingender Tonhoehe. Es gibt 22 Instrumentenklaenge; ein Instrument ohne eigenen Klang bekommt den naechstverwandten. Die E-Gitarre spielt Aufnahmen einer echten Gretsch in drei Anschlagstaerken; eine angeklickte Note klingt noch mit dem einfacheren Klang.

## AI Assistant

Der AI-Tab oeffnet den Chat fuer natuerliche Score-Arbeit. Du kannst Aenderungen frei beschreiben oder Slash-Workflows wie `/arrange`, `/analyze`, `/practice`, `/layout`, `/repair` und MIDI-/Import-Cleanup-Prompts verwenden. Wenn eine Note, ein Bereich, ein Takt oder eine Stimme ausgewaehlt ist, bekommt der Assistant diesen Kontext und kann den Vorschlag auf die aktuelle Musik begrenzen.

Arrangement-Anfragen laufen ueber den Arrangement Assistant. Provider-gestuetzte Plaene werden vom Critic geprueft und danach, wenn der Score-Kontext es erlaubt, als ausgeschriebene Stimmen mit Akkordsymbolen materialisiert. Die Vorschau zeigt vorbereitete Operationen wie das Leeren des Zielstimmenbereichs, das Einfuegen der realisierten Noten und das Setzen von Akkorden; gekoppelte Gitarren-TAB-Systeme werden gespiegelt, soweit die Toene spielbar sind.

Ueber dem Eingabefeld stehen Arrangier-Schnellaktionen, sobald eine Partitur offen ist: **Vierstimmiger Satz**, **Jazz-Voicing**, **Generalbass**, **Reharmonisieren**, **Klavierbegleitung**, **Akkordsymbole** und **Umfang pruefen**. Ein Klick sendet die Anfrage (bei aktiver Auswahl fuer die Auswahl), `Alt/Option`+Klick legt den Text zum Anpassen ins Eingabefeld. Anfragen wie "zweite Stimme", "Gegenstimme", "Chorsatz" oder "SATB" gehen auch ohne `/arrange` in den Arrangement Assistant. Grenze: Der Assistant schreibt in vorhandene Stimmen und Systeme; neue Parts oder Systeme legt er noch nicht an.

Score-aendernde Arrangements, Layout-Aenderungen und andere riskante Batches bleiben preview-gated. Die Partitur aendert sich nicht, wenn die Vorschau erscheint. Klicke **Apply** oder tippe `apply`, um die Operationen in die Partitur zu schreiben; klicke **Cancel** oder tippe `cancel`, um sie zu verwerfen. Die Preview listet betroffene Takte, Risiken, Validator-Hinweise und eine Zusammenfassung der vorbereiteten Commands.

Provider richtest du unter **Einstellungen → KI-Assistent** ein. Claude und Gemini benoetigen dort ihre API-Keys; Ollama nutzt deinen lokalen Ollama-Server und kann erkannte Modelle oder ein eigenes `model:tag` verwenden. Provider und Modell stehen in den Assistant-Antworten.

Mit einem Ollama-Schluessel gehen Anfragen an ollama.com, ohne Schluessel an das Ollama auf diesem Computer. Lehnt ollama.com den Schluessel ab, sagt der Assistent das. Ein einfacher Auftrag fuer die ganze Partitur wie „Transponiere nach B“ oder „transponiere um einen Ganzton nach oben“ braucht gar keinen Provider: Noten, Akkordsymbole, Vorzeichen und Buende gehen mit, und ein Undo nimmt alles zurueck. Dasselbe gilt fuer das Loeschen von Akkordsymbolen, Dynamik oder Liedtext: "Loesche alle Akkorde", "Entferne die Dynamik in Takt 5 bis 8". Ebenso schreibt er genannte Akkorde ("Akkorde: F Dm Gm C7", "G7 in Takt 2"), eine zweite Stimme ("zweite Stimme eine Terz tiefer") und zu einer Melodie mit Akkordsymbolen eine Klavierbegleitung ("mach eine Klavierbegleitung dazu"). Fragen zur Partitur selbst, etwa nach Tonart, Tempo, Laenge, den Akkorden eines Taktes, dem Umfang eines Instruments oder den Noten eines Taktes ("was spielt die Violine in Takt 1?"), beantwortet er aus der Partitur. Auch die kleinen Auftraege des Alltags erledigt er selbst, mehrere in einem Satz: Tempo, Titel, Komponist, Dynamik, Gabeln, Artikulation, Fermaten, Studierzeichen, Wiederholungen, "rit." oder "pizz." an einer Stelle, Takte einfuegen oder loeschen, eine Stimme oder Hand um eine Oktave versetzen ("Tempo 92 und Fermate auf die letzte Note", "linke Hand Takt 1-2 Oktave runter"). Sind Noten markiert, gilt "staccato" oder "binde das" fuer die Markierung. "Mach das rueckgaengig" nimmt den letzten Schritt zurueck.

Wenn kein Provider eingerichtet ist, ein Provider-Aufruf fehlschlaegt oder die Anfrage zu einem deterministischen lokalen Workflow passt, nutzt nex-note lokale Helfer. Diese koennen die Partitur analysieren, Practice-Versionen vorschlagen, Akkord-/Ausdrucks-Previews erzeugen, einfache Arrangements behandeln und Layout Cleanup ausfuehren, ohne die Partitur an einen Cloud-Provider zu senden. Score-aendernde lokale Fallbacks verwenden dasselbe Preview/Apply/Cancel-Modell.

Lokale Chat-Kommandos:

| Eingabe | Aktion |
| --- | --- |
| `undo` | Letzte Aenderung rueckgaengig. |
| `redo` | Rueckgaengig gemachte Aenderung wiederherstellen. |
| `apply`, `confirm`, `yes`, `ja`, `anwenden` | Preview anwenden. |
| `cancel`, `no`, `nein`, `abbrechen` | Preview verwerfen. |

## Claude Desktop

Die Claude-App auf deinem Computer kann fuer dich in Nex Note arbeiten, mit deinem Claude-Konto und ohne API-Key: Partituren finden, oeffnen und anlegen, Noten schreiben und aendern, die fertigen Seiten ansehen, abspielen und exportieren.

1. `nex-note.mcpb` mit einem Doppelklick oeffnen und die Erweiterung in Claude Desktop installieren.
2. In der Desktop-App von Nex Note unter **Einstellungen > KI-Assistent** den Schalter **KI-Agenten dürfen in Nex Note arbeiten** einschalten. Am Anfang ist er aus.
3. Claude einen Auftrag geben, zum Beispiel: "Oeffne meinen Walzer, mach eine Kopie einen Ton hoeher fuer Klarinette, pruefe die Seiten und gib mir ein PDF."

| Claude kann | Gut zu wissen |
| --- | --- |
| In der Library suchen, eine Partitur oeffnen, eine neue anlegen, an einer Kopie arbeiten | Claude oeffnet nur Partituren der Library, keine anderen Dateien. Die offene Partitur wird vorher in der Library gespeichert. |
| Eine mit AmpBench aufgenommene Melodie aufschreiben | Claude sieht Datum, Laenge, Tempo und Taktart der Aufnahmen, nicht ihre Namen oder Notizen, und nie den Klang selbst. |
| Die Partitur lesen und aendern | Jede Aenderung steht sofort im offenen Fenster, und ein **Rueckgaengig** nimmt sie zurueck. Auch Claude kann seine letzten Aenderungen zuruecknehmen, solange du danach nichts geaendert hast. |
| Eine Seite ansehen | Claude bekommt ein Bild der Seite, wie sie gedruckt wird, und findet so gedraengte Takte oder Zeichen, die sich beruehren. |
| Abspielen, anhalten, stoppen, Takte wiederholen, das Tempo beim Abspielen setzen | Claude selbst hoert nichts. |
| Zu einem Takt gehen, ihn auswaehlen, Ansicht und Zoom aendern, eine Stimme zeigen | |
| PDF, MusicXML, MIDI, Audio, ABC oder Stimmen exportieren | Die Datei liegt danach im Ordner Downloads und ersetzt nie eine vorhandene. |
| Speichern | Jede Aenderung steht ohnehin in der Library. Die Datei, die du mit Speichern unter gewaehlt hast, ueberschreibt Claude nur, wenn du es verlangst. |

Was Claude aus einer Partitur liest, die Bilder der Seiten und die Namen in deiner Library gehen als Teil deines Gespraechs mit Claude an Anthropic. macOS fragt eventuell einmal, ob Nex Note den Ordner Downloads benutzen darf. Mit **Hilfe > Claude fragen…** (`Cmd/Ctrl+Alt+C`) springst du von der Partitur in ein neues Gespraech in Claude Desktop. Die markierten Takte stehen schon im Text; du schreibst weiter und schickst ihn selbst ab.

Nex Note muss laufen; ist nur sein Fenster geschlossen, oeffnet es sich wieder, sobald Claude es braucht. Ist der Schalter aus, bekommt Claude nichts mehr aus Nex Note. Im Browser und auf dem iPad gibt es den Schalter nicht.

## Andere KI-Agenten

Codex, Gemini CLI, Kimi CLI, Claude Code, opencode und jedes andere Programm, das MCP spricht, koennen in Nex Note dasselbe wie Claude Desktop. Auch ein Modell ohne so ein Programm kann mitarbeiten, ob in Ollama auf diesem Computer oder bei DeepSeek, Kimi, Google oder einem anderen Dienst mit OpenAI-kompatibler Schnittstelle.

1. **Einstellungen > KI-Assistent > KI-Agenten dürfen in Nex Note arbeiten** einschalten.
2. Unter **Programm verbinden** dein Programm waehlen und den Text kopieren. Dort steht auch, ob er in eine Einstellungsdatei oder ins Terminal gehoert. Sonst muss nichts installiert werden.

Ohne so ein Programm **Nur ein Modell** waehlen: Die kopierte Zeile mit `ask --model <Name> "…"` laesst ein Modell in Ollama auf diesem Computer die Aufgabe erledigen. Fuer einen Dienst kommt `--url` dazu, zum Beispiel `https://api.deepseek.com`, `https://api.moonshot.ai/v1` oder `https://generativelanguage.googleapis.com/v1beta/openai`, und der Schluessel in die Umgebungsvariable `NEX_NOTE_MODEL_KEY`. Das Modell muss Werkzeuge aufrufen koennen. Unter Windows gibt es diesen Abschnitt noch nicht.

Was ein Agent aus einer Partitur liest, geht an den Anbieter seines Modells. Nur bei einem Modell, das auf diesem Computer laeuft, bleibt es hier; bei den Cloud-Modellen von Ollama nicht.

## AI Provider und Benchmarks

Provider-Auswahl:

| Provider | Zweck |
| --- | --- |
| Ollama | Lokale oder remote Ollama-Modelle; Standardpfad fuer lokale Arbeit. |
| Claude | Externer Provider, falls API-Key konfiguriert ist. |
| Gemini | Externer Provider, falls API-Key konfiguriert ist. |
| Benchmark | Fuehrt denselben Prompt gegen mehrere Provider aus. |

Ollama-Modelle koennen aus der geladenen Modellliste gewaehlt oder als Custom Model `model:tag` hinzugefuegt werden.

Benchmark-Funktionen:

| Funktion | Beschreibung |
| --- | --- |
| In-app Benchmark | Vergleicht Provider fuer denselben Prompt und zeigt Ergebnis, Latenz, XML-Validitaet und Operationen. |
| Ollama Model Suite | Testet mehrere Ollama-Modelle gegen eine kuratierte Suite. |
| CLI Benchmark | `npm run benchmark` und `npm run benchmark:quick` fuer Headless-Auswertung. |

## Library und Recent Files

Die Library speichert geladene Partituren lokal im Browser.

| Funktion | Beschreibung |
| --- | --- |
| Open | Partitur aus der Library oeffnen. |
| Favorites | Partituren markieren und filtern. |
| Search | Nach Titel oder Format filtern. |
| Stats | Anzahl Scores, Favoriten, Takte und Parts. |
| Remove | Einzelne Partitur entfernen. |
| Clear all | Lokale Library leeren. |

Recent Files zeigt zuletzt geoeffnete Dateien fuer schnellen Zugriff. Browser-Speicher ist lokal; ein anderer Browser oder geloeschter Storage hat eine andere Library.

Nex-note verwendet fuer schnelles Wiedereroeffnen eine `.nxn` Arbeitskopie im gewaehlten Projektordner `nex-note-projects`. Die Library speichert nur Metadaten und den Dateinamen dieser Arbeitskopie; der eigentliche `.nxn` Projektzustand liegt als Datei im gewaehlten Ordner. Wenn du den Projektordner verschiebst oder loeschst, bleiben Originaldateien unveraendert; nex-note muss sie dann beim naechsten Oeffnen wieder importieren oder konvertieren.

## Gleiche Noten auf allen Geraeten

Die iPad-App und die Apps fuer Mac, Windows und Linux koennen ihre Bibliotheken ueber einen gemeinsamen Ordner abgleichen. Im Browser geht das nicht.

1. Auf dem ersten Geraet in der Bibliothek oder auf dem Startbildschirm **Gleiche Noten auf allen Geraeten …** antippen und einen Ordner waehlen, zum Beispiel einen neuen Ordner in iCloud Drive.
2. Auf jedem weiteren Geraet dasselbe tun und **denselben Ordner** waehlen.

Danach gleicht Nex Note von selbst ab: beim Oeffnen der App, kurz nach jeder Aenderung und alle zehn Sekunden. Wie schnell es ankommt, haengt vom Anbieter des Ordners ab. Auch eine offene Partitur wird aktualisiert, aber nicht, waehrend du schreibst oder abspielst.

- Aenderst du eine Partitur auf zwei Geraeten gleichzeitig, bleiben **beide Fassungen**. Die aeltere bekommt den Namen ihres Geraets, zum Beispiel `Walzer (iPad)`.
- Papierkorb und Favoriten gelten ueberall. Endgueltig geloescht wird nur, was du selbst endgueltig loeschst.
- Die Partituren liegen im Ordner `Nex Note Sync` und damit auch beim Anbieter des Ordners. **Beenden** laesst alles, wo es ist.

## Export und Speichern

| Funktion | Ergebnis |
| --- | --- |
| Save as library score | Speichert die aktuelle Partitur in der lokalen Library. |
| Save project `.nxn` | Exportiert ein editierbares nex-note Projekt. |
| Exportieren → Als PDF sichern | Desktop-App: schreibt eine PDF-Datei. Im Browser und auf dem iPad sichert der Druckdialog das PDF (**Drucken oder als PDF sichern**). |
| Exportieren → MusicXML | Laedt eine `.mxl` Datei herunter. Mit einer Stimme auf der Seite hat das Menue zwei Eintraege: die Stimme allein als eigene Datei und die ganze Partitur. |
| Exportieren → MIDI | Sichert den Klang der Partitur als `.mid`, Wiederholungen ausgespielt; nutzt MuseScore CLI oder den eigenen Klang. Mit einer gezeigten Stimme gibt es auch die MIDI-Datei dieser Stimme allein. |
| Exportieren → Audio | Schreibt die Partitur, wie sie abgespielt wird, als `.wav`: gleiche Instrumente, Lautstaerke, Stumm und Solo aus dem Mixer, notiertes Tempo. Hoechstens 40 Minuten. |
| Exportieren → ABC-Notation | Laedt `.abc` mit allen Instrumenten und Stimmen, Akkordsymbolen und Liedtext. Tabulatur bleibt weg. |
| ABC-Text oeffnen | Macht aus einer als Text geschriebenen Melodie, zum Beispiel aus einem Chat, eine Partitur. Auf der Startseite genuegt Einfuegen. Der Text rund um die Noten wird weggelassen; Takte, die nicht zur Taktart passen, werden genannt. |
| Aufnahme aufschreiben | Nur im Command Center, nicht im Menue. Macht aus einer aufgenommenen Melodie eine Partitur fuer Gitarre. Am Mac stehen die Aufnahmen aus AmpBench zur Wahl, die zum Metronom gespielt wurden; jede andere WAV-Datei geht auch, wenn du Tempo, Schlaege pro Takt und den Zeitpunkt des ersten Schlags angibst. Nur einstimmig, keine Akkorde. **Mit Tabulatur** ergaenzt Saite und Bund: so wie gespielt, wenn neben AmpBench eine Kamera die Hand gesehen hat, sonst als gut spielbaren Vorschlag. Takte mit schlecht hoerbaren Noten werden genannt. |
| Exportieren → Uebungspaket | Erstellt ein JSON Practice Pack. |
| Print view / Print score | Wechselt in Druckansicht bzw. startet Browser-Print. `Cmd/Ctrl+P` druckt die Seiten; `Escape` oder **Zurück zur Bearbeitung** verlaesst die Druckansicht. |

Eine Halbe auf Schlag 2 im 4/4-Takt bleibt eine Halbe, wie in MuseScore. Im Liedtext ist jede Silbe ein eigener Undo-Schritt; ein geleertes Feld entfernt die Silbe. Systemtext steht einmal ueber der obersten Zeile und in jeder Stimme. Passt ein Wert am Ende der Partitur nicht mehr in den letzten Takt, kommt ein Takt dazu, und die Note geht mit einem Haltebogen weiter. Steht unter der naechsten Note schon eine Silbe, zeigt das Feld sie an: `Space`, `-` und `_` gehen weiter und lassen sie stehen, Tippen ersetzt sie.

Wird ein Takt geloescht, mit dem eine Klammer oder eine Wiederholung beginnt oder endet, uebernimmt der Nachbartakt Klammer und Zeichen. Akkordsymbole nehmen auch deutsche Namen an (`H7`, `Es7`, `Fis/Cis`) und stehen mit englischen auf der Seite (`B7`, `Eb7`, `F#/C#`). Uhr und Tempofeld der Wiedergabe folgen den Tempoangaben; der Regler macht alle im selben Verhaeltnis schneller oder langsamer.

Die fortlaufende Ansicht fuellt das Fenster und bricht deshalb an anderen Takten um als die Seite. Seitenansicht und Modus Layout zeigen die Zeilen des Drucks.

MXL ist der wichtigste Rueckweg nach MuseScore, Finale, Dorico oder Sibelius. Fuer Entwickler- und Release-Pruefungen gibt es zusaetzlich `npm run smoke:musescore-roundtrip`; dieser Harness prueft MusicXML, app-style MXL und MSCZ ueber MuseScore CLI und schreibt Diagnose-Artefakte unter `.nex/musescore-roundtrip-smoke-*`.

## Layout und Ansicht

**Auftrittsmodus** im Menue `Ansicht` oder im Command Center zeigt nur die Noten auf dem ganzen Bildschirm, mit einer eigenen Groesse und der Stimme, die gerade gezeigt wird. Pfeil- und Bildtasten, ein Fusspedal oder ein Klick blaettern um ganze Systeme (linkes Drittel: zurueck), die Leertaste spielt ab, `+` und `-` aendern die Groesse, `Escape` beendet. Aendern laesst sich dort nichts, und der Bildschirm bleibt an.

Der Modus **Layout** zeigt die Seiten in passender Groesse. Links steht der **Navigator** mit einem Bild jeder Seite; ein Klick springt dorthin. In der Werkzeugleiste lassen sich die Raender und die in der Partitur gesetzten Umbrueche einblenden. Bevor eine neue Seite beginnt, ruecken die Systeme enger zusammen; wo Platz ist, stehen sie weiter auseinander. Ab der zweiten Seite steht die Seitenzahl unten aussen. `Alle Umbrüche entfernen` (auch im Command Center) nimmt alle Zeilen- und Seitenumbrueche aus der Partitur, sodass die Takte die Zeilen wieder fuellen; ein Undo holt sie zurueck. Rechts stehen Papierformat, Ausrichtung, Raender (die Kette aendert alle vier gemeinsam), Notengroesse, der Abstand der Notenzeilen in der ganzen Partitur sowie Titel, Untertitel, Komponist und Arrangeur. **Seite einrichten** hat neben Papier, Rändern und Notengröße auch die **Taktzahlen**: am Anfang jedes Systems, über jedem Takt oder keine.

`Zwei Seiten nebeneinander` in der Werkzeugleiste des Modus Layout stellt je zwei Seiten in eine Reihe. **Systemabstand** (rechts und unter `Datei > Seite einrichten…`) legt fest, wie weit die letzte Linie eines Systems von der ersten Linie des naechsten entfernt ist, in Millimetern; Zeichen dazwischen koennen mehr Platz brauchen. `Automatisch` ueberlaesst den Abstand der Seite. Er steht in der MusicXML-Datei, und auch der Abstand aus Dateien anderer Programme gilt.

| Funktion | Beschreibung |
| --- | --- |
| Zoom | Buttons, Prozentfeld, Presets und Shortcuts. Das Prozentfeld wirkt beim Tippen; `Enter` oder `Escape` gibt die Tasten der Partitur zurueck. |
| View Mode | Wechsel zwischen verfuegbaren Score-Ansichten. |
| Navigator | Bilder aller Seiten; die aktuelle ist umrandet. |
| Find/Go to | Direkt zu Takt, Seite oder Ziel springen. |
| Layout Cleanup | AI-gestuetzte Layout-Bereinigung mit Preview/Confirm. |
| System/Page Breaks | Inspector setzt Breaks fuer aktuellen Takt oder Part. |
| Staff Spacing | Inspector setzt Abstand pro Takt oder Part. |
| Collision Spacing | Inspector setzt ab dem aktuellen Takt `Balanced`, `Relaxed` oder `Open`; spaetere Policies ersetzen fruehere und gelten fuer den ausgewaehlten Staff. |
| Print Layout Presets | Compact, Balanced, Roomy, Choir fuer Parts. |

Eine Stimme hat die uebliche Notengroesse von 7 mm, auch wenn die Partitur eine kleine hat. Papier, Raender, Notengroesse und Umbrueche, die gesetzt werden, waehrend eine Stimme gezeigt wird, gelten nur fuer diese Stimme.

## Undo, Redo und Verlauf

Undo/Redo funktioniert ueber den semantischen Command-Verlauf:

| Aktion | Shortcut |
| --- | --- |
| Undo | `Cmd/Ctrl+Z` |
| Redo | `Cmd/Ctrl+Shift+Z` oder `Cmd/Ctrl+Y` |

Der Verlauf behaelt bis zu 1000 Schritte, bei sehr langen Partituren mindestens 100. Aeltere Schritte fallen heraus.

In Note Input setzt Undo den Eingabecursor an die Stelle zurueck, an der die rueckgaengig gemachte Note oder Pause eingegeben wurde, und die Eingabe geht dort weiter; die Note vor dem Cursor bestimmt die Oktave des naechsten Buchstabens. Redo setzt den Cursor hinter die wiederhergestellte Eingabe.

## Debug und Bug Reports

Im Debug-Modus erscheint ein `Report bug` Button. Der Bug Report exportiert ein Bundle mit:

| Inhalt | Zweck |
| --- | --- |
| aktuelle Score-Daten | Reproduktion mit demselben Material. |
| Runtime State | UI- und App-Zustand zum Zeitpunkt des Fehlers. |
| Action Trace | Letzte Nutzeraktionen. |
| Markdown und JSON Report | Menschlich lesbar und toolfreundlich. |

Doctor Mode und Visual Debug helfen bei Note-Input-, Rhythmus-, Layout- und Semantikproblemen. Details stehen im README und in den Debug-Dokumenten.

## Bekannte Grenzen

| Bereich | Aktuelle Grenze |
| --- | --- |
| AI | Qualitaet haengt vom Provider/Modell ab; riskante Aenderungen sollten ueber Preview geprueft werden. |
| PDF/Bild-Import | Benoetigt Audiveris und kann bei komplexen Scans oder Fotos fehlschlagen. Mehrseitige PDFs werden komplett gelesen; gelingt das nicht, wird Seite 1 importiert und ein Hinweis angezeigt. Seiten ohne Notensysteme, etwa ein Titelblatt, werden uebersprungen und im Hinweis genannt. Passwortgeschuetzte PDFs werden mit Begruendung abgelehnt. Titel und Liedtext werden nur gelesen, wenn in Audiveris unter Tools > Languages eine Sprache installiert ist. |
| Sibelius/Finale/Dorico-Dateien | `.sib`, `.musx` und `.dorico` lassen sich nicht direkt oeffnen; dort als MusicXML exportieren. |
| MSCZ/GuitarPro/MIDI | Benoetigt MuseScore CLI fuer beste Ergebnisse. |
| MuseScore CLI Roundtrip | Der Harness unterscheidet nex-note Exportfehler von lokalen MuseScore-Abstuerzen. Auf der aktuellen macOS-Testmaschine stuerzt MuseScore 4.7.3 teils auch bei Source-Baseline-Konvertierungen mit `mutex lock failed` ab; MSCZ-Paritaet bleibt deshalb ein akzeptiertes Alpha-Limit bis zur Pruefung auf einer stabilen MuseScore-Installation. |
| Playback | Manche Notationszeichen sind je nach Engine visuell, aber nicht zwingend hoerbar. |
| Keyboard | Die Sibelius- und Finale-Presets decken nicht jede Taste dieser Programme ab, zum Beispiel nicht die fuer Filter und Notenkoepfe; siehe [keyboard-shortcuts.de.md](./keyboard-shortcuts.de.md). |
| Text- und Layoutfeinheiten | Nicht alle Desktop-Notation-Feinheiten aus MuseScore/Finale sind bereits als direkte UI-Funktion vorhanden. |

## Schnelle Workflows

### Datei importieren und als MXL exportieren

1. Datei auf die Upload-Zone ziehen oder `Datei öffnen` klicken.
2. Warten, bis die Partitur gerendert ist.
3. Optional bearbeiten oder abspielen.
4. `Export compressed MusicXML` aus Command Center oder Export UI ausfuehren.

### Note direkt eingeben

1. Note oder Taktposition anklicken.
2. `N` druecken.
3. Dauer mit `1` bis `9` waehlen.
4. Tonhoehe mit `A` bis `G` eingeben.
5. Optional `.` fuer Punktierung, `0` fuer Rest, `Shift+A...G` fuer Akkordton.

### Bereich bearbeiten

1. Erste Note anklicken.
2. Mit `Shift+Click` oder `Shift+ArrowRight` Bereich erweitern.
3. Edit Palette oder Inspector verwenden, z. B. Transpose, Articulation, Dynamic, Slur.
4. Ergebnis pruefen und bei Bedarf `Cmd/Ctrl+Z`.

### AI-Aenderung sicher anwenden

1. Relevante Noten oder Takte auswaehlen, wenn die AI nur dort arbeiten soll.
2. Im AI-Tab Prompt eingeben.
3. Preview, betroffene Takte und Validator-Hinweise lesen.
4. `apply` zum Anwenden oder `cancel` zum Verwerfen.

### Stimme extrahieren und layouten

1. Inspector oeffnen.
2. Unter `Parts & Instruments` den Part suchen.
3. `Open extracted part` klicken.
4. Print Layout Preset oder Breaks/Spacing setzen.
5. Als MXL oder Projekt exportieren.
