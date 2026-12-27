# Keyboard Shortcuts

Stand: 2026-11-11. Diese Liste dokumentiert die im Code tatsächlich verdrahteten Shortcuts. `Cmd` auf macOS entspricht `Ctrl` auf Windows/Linux, sofern nicht anders angegeben.

## Workspace

| Shortcut | Aktion | Kontext |
| --- | --- | --- |
| `Cmd/Ctrl+K` | Command Center öffnen | global |
| `Cmd+Q` (macOS) / `Ctrl+Q` (Windows/Linux) | Nex Note beenden | Desktop-App, global |
| `Cmd/Ctrl+N` | New-Score-Dialog öffnen | global, außer in Texteingabefeldern (Chat, Inspector) |
| `Cmd/Ctrl+O` | Datei öffnen | global |
| `Cmd/Ctrl+S` | aktuelle Partitur in der lokalen Library speichern | globale Partituransicht |
| `Cmd/Ctrl+Shift+S` | Save As: Datei in der Mac-/Linux-App, sonst Kopie in der lokalen Library | globale Partituransicht |
| `Cmd/Ctrl+W` | aktuelle Partitur schließen | globale Partituransicht, außer in Texteingabefeldern |
| `Cmd/Ctrl+Z` | Undo; in der Noteneingabe springt der Cursor an die Stelle der rueckgaengig gemachten Eingabe | global |
| `Cmd/Ctrl+Shift+Z` / `Cmd/Ctrl+Y` | Redo | global |
| `Cmd/Ctrl+T` | Inspector öffnen und Staff-Text/Expression-Feld fokussieren | Partitur geöffnet, außer in Texteingabefeldern |
| `Cmd/Ctrl+M` | Inspector öffnen und Rehearsal-Mark-Feld fokussieren | Partitur geöffnet, außer in Texteingabefeldern |
| `Space` | Playback starten/pausieren; bei gestoppter Wiedergabe und aktiver Note ab dieser Note starten | global, außer Eingabefelder |
| `Escape` | Noteneingabe verlassen und Auswahl löschen | Noteneditor |
| `Cmd/Ctrl+Shift+E` | PDF exportieren (A4, Vektor) | Desktop-App, Partitur geöffnet |
| `Cmd/Ctrl++` / `Cmd/Ctrl+-` / `Cmd/Ctrl+0` | Zoom vergrößern/verkleinern/zurücksetzen | Desktop-App, Partitur geöffnet |

## Linux (Omarchy)

Unter Linux ist die native Menüleiste ausgeblendet (Kachel-Fenstermanager). Deshalb sind die In-App-Menüs `File`, `Edit` und `View` sichtbar, und der Hauptprozess verarbeitet diese Kürzel selbst: `Ctrl+N`, `Ctrl+O`, `Ctrl+S`, `Ctrl+Shift+S`, `Ctrl+Shift+E`, `Ctrl+F`, `Ctrl+K`, `Ctrl++`, `Ctrl+-`, `Ctrl+0` und `Ctrl+Q`. Bearbeitungstasten (Undo, Kopieren, Einfügen, Entf.) bleiben bei der Seite. Beschriftungen zeigen `Ctrl`/`Alt` statt `Cmd`/`Option`.

## Workspace-Tasten ohne Modifier

| Shortcut | Aktion | Kontext |
| --- | --- | --- |
| `?` / `F1` | Shortcut-Übersicht öffnen: Command Center, gefiltert auf Aktionen mit Tastaturkürzel und durchsuchbar (`?` nicht in Eingabefeldern) | global |
| `F8` | Inspector ein-/ausblenden (wie MuseScore) | Partitur geöffnet |
| `F9` | linke Notationspalette ein-/ausblenden (wie MuseScore) | Partitur geöffnet, nicht in der Druckansicht |

Die Tasten sind in `lib/workspace-shortcuts.ts` definiert (Unit-Test: `test/workspace-shortcuts.test.ts`). Die Omarchy-Hyprland-Standardbelegung nutzt keine unmodifizierten F-Tasten.

## Header-Menüs

| Shortcut | Aktion | Kontext |
| --- | --- | --- |
| `ArrowDown` / `ArrowUp` | fokussiertes Header-Menü öffnen und erstes/letztes aktives Menüelement fokussieren | fokussierter `File`-, `Edit`- oder `View`-Button |
| `Enter` / `Space` | fokussiertes Header-Menü öffnen | fokussierter `File`-, `Edit`- oder `View`-Button |
| `ArrowLeft` / `ArrowRight` | zwischen `File`, `Edit` und `View` wechseln; bei geöffnetem Menü das benachbarte Menü direkt öffnen | Header-Menüleiste |
| `Home` / `End` | zum ersten/letzten Header-Menü springen | Header-Menüleiste |
| `Tab` | geöffnetes Menü schließen und normalen Fokusfluss fortsetzen | geöffnetes Header-Menü |
| `Escape` | geöffnetes Menü schließen und zum Menübutton zurückkehren | geöffnetes Header-Menü |

## Score View

| Shortcut | Aktion | Kontext |
| --- | --- | --- |
| `Cmd/Ctrl+F` | Find/Go to öffnen | Score-Viewport oder Suchfeld |
| `Enter` | Find/Go to Suche ausführen | Find/Go to Suchfeld |
| `Escape` | Find/Go to schließen; sonst Measure-/Notenauswahl löschen | Score-Viewport |
| `Cmd/Ctrl+0` | Zoom auf 100 Prozent setzen | Score-Viewport |
| `Cmd/Ctrl++` / `Cmd/Ctrl+=` | hineinzoomen | Score-Viewport |
| `Cmd/Ctrl+-` | herauszoomen | Score-Viewport |
| `Cmd/Ctrl` + Mausrad | am Mauszeiger hinein-/herauszoomen (die Stelle unter dem Zeiger bleibt dort) | Score-Viewport |
| `PageDown` / `PageUp` | ungefähr eine Bildschirmhöhe scrollen | Score-Viewport |
| `Cmd/Ctrl+PageDown` / `Cmd/Ctrl+PageUp` | ungefähr eine Viewport-Höhe scrollen | Score-Viewport |
| `Home` | zum Anfang der Ansicht scrollen | Score-Viewport |
| `End` | zum Ende der Ansicht scrollen | Score-Viewport |

## Auswahl, Navigation und Bearbeitung

| Shortcut | Aktion | Kontext |
| --- | --- | --- |
| `ArrowLeft` / `ArrowRight` | zum vorherigen/nächsten Akkord oder zur nächsten Pause, nicht durch die Töne eines Akkords (wie MuseScore); durch die Töne geht `Alt/Option+ArrowUp/ArrowDown` | Noteneditor |
| `Shift+ArrowLeft` / `Shift+ArrowRight` | Auswahl nach links/rechts erweitern | Noteneditor |
| `Cmd/Ctrl+Shift+ArrowLeft` / `Cmd/Ctrl+Shift+ArrowRight` | Auswahl taktweise erweitern bzw. zurücknehmen: zuerst bis zum Ende des Takts, dann Takt für Takt (wie MuseScore) | Noteneditor |
| `Cmd/Ctrl+ArrowLeft` / `Cmd/Ctrl+ArrowRight` | zur vorherigen/nächsten Taktgrenze springen | Noteneditor |
| `Cmd/Ctrl+Home` / `Cmd/Ctrl+End` | zum Anfang/Ende der Partitur springen | Noteneditor |
| `Cmd/Ctrl+Shift+Home` / `Cmd/Ctrl+Shift+End` | Auswahl bis zum Anfang/Ende der Stimme erweitern (wie MuseScore) | Noteneditor |
| `Shift+Home` / `Shift+End` | Auswahl bis zum Anfang/Ende der Zeile erweitern (wie MuseScore) | Noteneditor |
| `Cmd/Ctrl+Alt/Option+ArrowUp` / `Cmd/Ctrl+Alt/Option+ArrowDown` | höchster/tiefster Ton des Akkords (wie MuseScore) | Noteneditor |
| `Alt/Option+ArrowUp` / `Alt/Option+ArrowDown` | vertikal navigieren: Akkordton, Stimme, System und Stimme/Part darüber bzw. darunter (über Part-Grenzen hinweg, wie MuseScore); ohne Ereignis am selben Zeitpunkt das, was dort klingt | Noteneditor |
| `ArrowUp` / `ArrowDown` | ausgewählte Note chromatisch um einen Halbton transponieren | Noteneditor |
| `Cmd/Ctrl+Shift+ArrowUp` / `Cmd/Ctrl+Shift+ArrowDown` | ausgewählte Noten, Akkorde und Pausen auf die Notenzeile darüber/darunter setzen (wie MuseScore): Stimme, Zeichen und Balken bleiben, der Balken geht dann über beide Zeilen. Ein einzelner Akkordton geht allein; eine reine Pausen-Auswahl springt auf die passende Pause der Nachbarzeile | Noteneditor |
| `Cmd/Ctrl+ArrowUp` / `Cmd/Ctrl+ArrowDown` | ausgewählte oder zuletzt eingegebene Note eine Oktave höher/tiefer setzen | Noteneditor |
| `Shift+ArrowUp` / `Shift+ArrowDown` | ausgewählte oder zuletzt eingegebene Note eine Oktave höher/tiefer setzen | Noteneditor |
| `Alt/Option+Shift+ArrowUp` / `Alt/Option+Shift+ArrowDown` | ausgewählte oder zuletzt eingegebene Note um eine Stufe der Tonart höher/tiefer setzen (wie MuseScore) | Noteneditor |
| `Shift+ArrowLeft` / `Shift+ArrowRight` bei ausgewählter Gabel, Bindebogen oder Linie | das Ende der Linie auf die vorige/nächste Note setzen; mit dem Fokus auf einem Griff (`Tab`) bewegen `ArrowLeft`/`ArrowRight` diesen Anfang bzw. dieses Ende. Die Griffe lassen sich auch ziehen | Linie ausgewählt |
| `Cmd/Ctrl+A` | alle Noten der aktiven Stimme auswählen | Noteneditor |
| `Cmd/Ctrl+D` | Auswahl duplizieren | Noteneditor |
| `Alt/Option+.` / `Alt/Option+,` | Dynamik der gerade eingegebenen Note bzw. der Auswahl um eine Stufe lauter / leiser (`pp p mp mf f ff fff`); ohne Dynamik beginnt die Stufe bei `mf` (`.` ergibt `f`, `,` ergibt `mp`). Gilt nur im Part der Note | Noteneditor oder Noteneingabe |
| `Cmd/Ctrl+X` | Auswahl ausschneiden; schlägt das Kopieren fehl (z. B. unvollständige Tuole), bleibt die Musik stehen und die Fehlermeldung erscheint | Noteneditor |
| `Cmd/Ctrl+C` | Auswahl kopieren, auf dem gemeinsamen Raster (`<divisions>`) der kopierten Takte; andere Takte der Zeile spielen keine Rolle; auch über mehrere Instrumente, mit Akkordsymbolen, Texten, Dynamik und den Zeichen der Noten | Noteneditor |
| `Cmd/Ctrl+V` | Clipboard an aktiver Auswahl einfügen; überschreibt die folgende Musik wie in MuseScore, unabhängig vom Insert/Overwrite-Modus; mehrere kopierte Instrumente gehen in die Instrumente darunter, bei Gitarre mit Tabulatur in beide Zeilen | Noteneditor |
| `Delete` / `Backspace` | Auswahl löschen; mit der Maus ausgewählte Takte werden geleert (Pausen bleiben stehen); bei Akkorden nur den gewählten Akkordton entfernen und verbleibenden Ton als Root erhalten. In der Noteneingabe nimmt `Backspace` die gerade eingegebene Note zurück: sie wird wieder zur Pause und der Cursor steht an ihrer Stelle (wie MuseScore), jeder weitere Druck geht eine Note weiter zurück | Noteneditor oder Noteneingabe |
| `Shift+Delete` / `Shift+Backspace` | Ripple delete | Noteneditor oder Noteneingabe |
| `Cmd/Ctrl+Backspace` | Ripple delete | Noteneditor oder Noteneingabe |
| `Insert` | einen leeren Takt vor dem Takt der Auswahl einfügen; die Auswahl steht danach im neuen Takt (wie MuseScore `Ins`). Vor Takt 1 übernimmt der neue Takt Schlüssel, Tonart und Taktart; vor einem Auftakt wird nichts eingefügt | Noteneditor oder Noteneingabe |
| `Enter` / `Cmd/Ctrl+Enter` | nach dem Takt der Auswahl eine neue Zeile / eine neue Seite beginnen; noch einmal nimmt den Umbruch weg (wie MuseScore) | Noteneditor, außerhalb der Noteneingabe |
| `Cmd/Ctrl+B` | einen Takt am Ende anhängen (wie MuseScore) | Noteneditor oder Noteneingabe |
| `Cmd/Ctrl+Delete` (Mac-Laptop: `Fn+Cmd+Backspace`) | die Takte der Auswahl löschen, die folgende Musik rückt nach (wie MuseScore `Ctrl+Del`). Schlüssel, Tonart und Taktart eines gelöschten Takts bleiben bei der Musik danach; der letzte Takt einer Partitur bleibt stehen | Noteneditor oder Noteneingabe |
| `Cmd/Ctrl+Alt/Option+1` … `4` | in der Noteneingabe und ohne ausgewählte Note: Stimme für die nächste Eingabe wählen. Außerhalb der Noteneingabe mit ausgewählten Noten: diese Noten in die Stimme verschieben (wie MuseScore); in der alten Stimme bleiben Pausen. Steht in der Zielstimme dort andere Musik, wird nichts verschoben und ein Satz sagt, wo | Noteneditor |
| `Cmd/Ctrl+Shift+Delete` / `Cmd/Ctrl+Shift+Backspace` | aktive Stimme im aktuellen Takt zu einem ganzen Taktrest leeren | Noteneditor oder Noteneingabe |

## Note Input

| Shortcut | Aktion | Kontext |
| --- | --- | --- |
| `N` | Noteneingabe ein-/ausschalten | globaler Noteneditor |
| `I` | Insert/Overwrite-Modus umschalten | Noteneditor |
| `Cmd/Ctrl+I` | Insert-Modus wählen | Noteneditor |
| `Cmd/Ctrl+Shift+I` | Overwrite/Re-pitch-kompatiblen Modus wählen | Noteneditor |
| `1` … `9` (alle Dauertasten unten) | In der Noteneingabe den Wert für die nächste Note wählen; außerhalb der Noteneingabe den Wert der ausgewählten Note oder Pause ändern (wie MuseScore): kürzer hinterlässt Pausen, länger überschreibt die folgende Musik | Noteneditor |
| `1` | 64tel wählen | Noteneditor |
| `2` | 32tel wählen | Noteneditor |
| `3` | 16tel wählen | Noteneditor |
| `4` | Achtel wählen | Noteneditor |
| `5` | Viertel wählen | Noteneditor |
| `6` | Halbe wählen | Noteneditor |
| `7` | Ganze wählen | Noteneditor |
| `8` | Breve/Doppelganze wählen | Noteneditor |
| `9` | Longa wählen | Noteneditor |
| `.` | Punktierung ein-/ausschalten (außerhalb der Noteneingabe: an der ausgewählten Note oder Pause); eine neu gewählte Dauer (`1`–`9`, Toolbar) setzt den Punkt zurück (wie MuseScore), im Duration-first-Modus `M` bleibt er erhalten | Noteneditor |
| `Q` | Dauer halbieren; außerhalb der Noteneingabe die ausgewählte Note, in der Noteneingabe die gerade eingegebene Note, der Cursor springt hinter sie; die frei werdende Zeit wird zu Pausen | Noteneditor |
| `W` | Dauer verdoppeln; in der Noteneingabe die gerade eingegebene Note, der Cursor springt hinter sie | Noteneditor |
| `Shift+Q` | punktierte Dauer eine Stufe kleiner | Noteneditor |
| `Shift+W` | punktierte Dauer eine Stufe größer | Noteneditor |
| `Cmd/Ctrl+Alt/Option+1` ... `4` | Stimme 1 ... 4 wählen | Noteneditor |
| `A` ... `G`, `H` | Tonhöhe ändern oder Note eingeben (`H` und `B` geben denselben Ton, wie MuseScore); bei laufender Noteneingabe wird die zum vorherigen Ton nächste Oktave verwendet. Ohne neu gesetztes Vorzeichen gilt zuerst das letzte gleichnamige Vorzeichen derselben Staff-Position im aktuellen Takt, danach die aktive Tonart; ein bereits identischer Ton gilt als erfolgreiche Eingabe und bewegt den Cursor weiter | Noteneditor |
| `J` | Ausgewählte Note(n) enharmonisch umdeuten; wiederholtes Drücken durchläuft alle Standard-Schreibweisen bei unveränderter klingender Tonhöhe | Noteneditor oder Noteneingabe, QWERTY-Step-Keyboard inaktiv |
| `Cmd/Ctrl+Shift+H` | Chord Input Mode ein-/ausschalten | Noteneingabe |
| `P` | QWERTY-Step-Keyboard ein-/ausblenden; aktiviert bei Bedarf zugleich die Noteneingabe | Noteneditor |
| `Shift+A` ... `Shift+G` | Akkordton oberhalb des höchsten Tons zur zuletzt eingegebenen Note hinzufügen (wie MuseScore); der Eingabecursor bleibt auf dem nächsten Einsatz. Ohne vorherige Eingabe gilt die ausgewählte Note | Noteneingabe |
| `Alt/Option+Shift+1` ... `9`, `0` | dasselbe Intervall unter der aktiven Note | wie `Alt/Option+1` ... `9` |
| `Alt/Option+1` ... `9`, `0` | diatonisches Intervall (Prime bis None, `0` Dezime) über der aktiven Note als Akkordton hinzufügen; Tonart und physische Zifferntaste werden berücksichtigt | Noteneditor oder Noteneingabe, Tonhöhe ausgewählt |
| `Cmd/Ctrl+Shift+A` ... `G` | Note explizit am Cursor einfügen | Noteneingabe |
| `Z` `S` `X` `D` `C` `V` `G` `B` `H` `N` `J` `M` | QWERTY-Piano: `C4` bis `B4` eingeben | Noteneingabe, QWERTY-Step-Keyboard aktiv |
| `Q` `2` `W` `3` `E` `R` `5` `T` `6` `Y` `7` `U` | QWERTY-Piano: `C5` bis `B5` eingeben | Noteneingabe, QWERTY-Step-Keyboard aktiv |
| `R` | In der Noteneingabe: letzte Note wiederholen. Außerhalb der Noteneingabe (wie MuseScore „Repeat selection“): Auswahl direkt hinter sich selbst wiederholen, die folgende Musik wird überschrieben und die Kopie ausgewählt; die Zwischenablage bleibt unverändert, am Partiturende passiert nichts | Noteneditor |
| `0` | Pause mit dem aktiven Wert schreiben; außerhalb der Noteneingabe startet die Taste die Noteneingabe an der Auswahl und überschreibt die gewählte Note | Noteneditor |
| `-` | Flat fuer die naechste Note setzen; ausserhalb Note Input an der Auswahl toggeln | Noteneditor |
| `=` | Natural fuer die naechste Note setzen; ausserhalb Note Input an der Auswahl toggeln | Noteneditor |
| `+` | Sharp fuer die naechste Note setzen; ausserhalb Note Input an der Auswahl toggeln | Noteneditor |
| `Alt/Option+-` | Double-flat fuer die naechste Note setzen; ausserhalb Note Input an der Auswahl toggeln | Noteneditor |
| `Alt/Option+=` | Double-sharp fuer die naechste Note setzen; ausserhalb Note Input an der Auswahl toggeln | Noteneditor |
| `X` | Halsrichtung der ausgewählten Note flippen | Auswahl erforderlich |
| `V` | ausgewählte Noten und Pausen aus- oder wieder einblenden (wie MuseScore); im Editor grau, im Druck weg | Auswahl erforderlich |
| `Shift+X` | Slash-Notehead der ausgewählten Note toggeln | Auswahl erforderlich |
| `T` | In der Noteneingabe den nächsten Ton bzw. kompletten Akkord mit aktiver Dauer erzeugen, alle Tonhöhen binden und einmal weiterschalten; außerhalb der Noteneingabe Tie auf der Auswahl toggeln | Noteneingabe oder Auswahl |
| `S` | Slur toggeln | Auswahl erforderlich |
| `Shift+S` | Staccato toggeln | Auswahl erforderlich |
| `Shift+V` | Accent toggeln (wie MuseScore; bis November 2026 `Shift+.`) | Auswahl erforderlich |
| `Shift+O` / `Shift+6` | Marcato/Strong Accent toggeln (`Shift+O` wie MuseScore) | Auswahl erforderlich |
| `Shift+N` / `Shift+-` | Tenuto toggeln (`Shift+N` wie MuseScore) | Auswahl erforderlich |
| `<` / `>` | Crescendo- bzw. Decrescendo-Gabel über die Auswahl (wie MuseScore), bei einer Note bis zu deren Ende; in der Noteneingabe an der gerade eingegebenen Note bzw. dem `Shift+Arrow`-Bereich | Auswahl erforderlich |
| `Cmd/Ctrl+2` ... `9` | In der Noteneingabe (wie MuseScore): die aktive Dauer ist die Gesamtlänge des neuen Tuplets am Cursor (Viertel + `Cmd/Ctrl+3` = Achteltriole); der Cursor springt in die Gruppe, die Eingabedauer wird zur Einheit, getippte Tonhöhen füllen die Einheiten; andere Werte zählen in der Zeit des Tuplets (Viertel und Achtel in einer Achteltriole). Außerhalb der Noteneingabe: Dauer genau einer ausgewaehlten Note, eines Akkords oder einer Pause in ein Tuplet 2:3 bis 9:8 teilen; dieselben Aktionen sind als Toolbar-Buttons verfuegbar | Genau ein rhythmischer Anker; nicht darstellbare Dauern, Bereiche, Ties und bereits verschachtelte Tuplets werden sichtbar abgelehnt |
| `/` | Eigene zeitlose Grace Note vor dem ausgewaehlten Anker einfuegen | Auswahl erforderlich; Hauptnote bleibt unveraendert |
| `Cmd/Ctrl+/` | ausgewählte Takte mit rhythmischen Slashes füllen | Auswahl erforderlich |
| `Cmd/Ctrl+K` | Inline-Akkordcursor an der ausgewählten Note öffnen und vorhandenes Symbol zum Direktbearbeiten laden | Auswahl erforderlich |

Solange das QWERTY-Step-Keyboard aktiv ist, haben seine Pitch-Tasten Vorrang vor den gleichnamigen Einzelbuchstaben-Shortcuts; `P` oder `Escape` verlassen diesen Modus wieder.

Ein in Note Input gesetztes Vorzeichen ist wie in MuseScore ein Einmal-Werkzeug: Der aktive Toolbar-Button erlischt nach der naechsten erfolgreichen Note. Der klingende Alter-Wert gilt danach fuer denselben Notennamen in derselben Oktave und auf demselben Staff bis zum Taktstrich, auch ueber Stimmen hinweg. Ein anderer Oktavraum oder der naechste Takt faellt auf seinen eigenen Taktkontext beziehungsweise die Tonart zurueck. `J` deutet die aktuelle semantische Auswahl enharmonisch um, erhaelt MIDI-Tonhoehe, Entity-Identitaet, Ties und TAB-Fingering und fasst eine Mehrfachauswahl in einer Undo-Transaktion zusammen. Solange das QWERTY-Step-Keyboard aktiv ist, bleibt `J` absichtlich dessen A-Sharp-Taste.

Courtesy/Cautionary hat derzeit keinen Tastaturkurzbefehl. Fuer ein explizit geschriebenes Vorzeichen stehen in Edit Palette → Accidentals und im Inspector die pitch-neutralen Optionen Cautionary sowie keine/runde/eckige Klammer bereit; jede Aenderung ist eine Undo-Transaktion.

## Schlagzeug

Auf einem Schlagzeugsystem ist jede Stelle eine Trommel. Buchstaben, Stellen und Notenköpfe sind die von MuseScore Studio 4 (`src/score-core/drums.ts`). Vorzeichen gibt es dort nicht.

| Shortcut | Aktion | Kontext |
| --- | --- | --- |
| `F` `C` `G` `A` | große Trommel, kleine Trommel, geschlossene Hi-Hat, Crash-Becken | Noteneingabe oder ausgewählte Note |
| `B` `D` `E` | tiefes, mittleres, hohes Tom | Noteneingabe oder ausgewählte Note |
| `Shift` mit einem dieser Buchstaben | die Trommel zum selben Schlag dazu | Noteneingabe |
| `ArrowUp` / `ArrowDown` | nächste Trommel des Sets nach oben/unten | Note auf einem Schlagzeugsystem |
| Pads unter den Noten | jede der 18 Trommeln am Cursor schreiben, mit `Shift` zum selben Schlag; außerhalb der Noteneingabe die Trommel der ausgewählten Noten ändern | Cursor oder Auswahl auf einem Schlagzeugsystem |

## Guitar TAB Input

| Shortcut | Aktion | Kontext |
| --- | --- | --- |
| `TAB`-Button | gitarrenspezifische String/Fret-Eingabe ein-/ausblenden und Noteneingabe aktivieren | Toolbar |
| `Alt/Option+1` ... `6` | aktive Gitarrensaite 1 ... 6 wählen | TAB-Eingabe aktiv |
| `0` ... `9` | Bund eingeben; zwei Ziffern werden als zweistelliger Bund übernommen | TAB-Eingabe und Noteneingabe aktiv |

Die TAB-Eingabe kann Standard, Drop D, DADGAD und Open G nutzen. String, Bund, Tuning und Gitarrentechniken wie Hammer-on, Pull-off, Slide, Bend, Vibrato, Palm Mute und Let Ring werden als semantische Notendaten gespeichert und beim MusicXML-Import/-Export über technische Notation erhalten. Dauern, Punktierung, Stimmen, Insert/Overwrite und Chord Mode bleiben dieselben Werkzeuge wie bei der klassischen Noteneingabe.

## Texteingaben und Dialoge

| Shortcut | Aktion | Kontext |
| --- | --- | --- |
| `Enter` | Chat-Nachricht senden | Chat-Eingabe, ohne `Shift` |
| `Shift+Enter` | neue Zeile in Chat-Eingabe | Chat-Eingabe |
| `Enter` | erstes gefundenes Instrument hinzufügen; im leeren Feld weiter zum Titel | Dialog „Neue Partitur“, Suchfeld |
| `Cmd/Ctrl+Enter` | Partitur erstellen bzw. Änderungen übernehmen | Dialoge „Neue Partitur“ und „Instrumente“ |
| `Enter` | gewähltes Instrument ersetzen; im Suchfeld das erste gefundene nehmen | Fenster „Instrumente“ |
| Buchstabe | Instrument suchen, das nach dem gewählten hinzukommt | Fenster „Instrumente“, Liste |
| `Alt/Option+ArrowUp/ArrowDown`, `Delete` | gewählte Instrumente verschieben, entfernen | Fenster „Instrumente“, Liste |
| `ArrowUp` / `ArrowDown` | zurück in die Liste, eine Zeile höher/tiefer | Fenster „Instrumente“, Suchfeld |
| `Enter` | Akkordsymbol am selektierten Einsatz anwenden | Akkordsymbol-Feld |
| `Escape` | Akkordsymbol-Entwurf auf den aktuell selektierten Harmony-Wert zuruecksetzen und Feld verlassen | Akkordsymbol-Feld |
| `Enter` | Rehearsal Mark, Staff Text, Lyrics oder Dynamic am fokussierten Inspector-Feld anwenden | Inspector-Textfelder |
| `Enter` | Custom Provider/Model hinzufügen | Provider-Eingabe |
| `Escape` | Custom Provider/Model Eingabe schließen | Provider-Eingabe |
| `Enter` | Command-Center Aktion ausführen | Command Center |
| `ArrowUp` / `ArrowDown` | Command-Center Auswahl bewegen | Command Center |
| `Escape` | Command Center schließen | Command Center |

Command-Center-Suche akzeptiert mehrere Suchbegriffe in beliebiger Reihenfolge, z. B. `score create` fuer `Create new score`.
Textbezogene Aktionen sind als gemeinsame Gruppe `Text input` organisiert; Suchbegriffe wie `text input`, `inspector text` oder `chord symbol` finden dieselben Textbefehle.
Phase D fuegt bewusst keine neuen Shortcuts hinzu: Placement fuer Staff Text, Expression Text, Dynamics, bestehende Tie-Starts und bestehende Slur-Spans wird ueber die bestehenden Inspector-Fokuswege (`Cmd/Ctrl+T`, `Cmd/Ctrl+M`) plus die vorhandene Auswahl editiert, um Kollisionen mit Note Input, Browser-Konventionen und Command Center zu vermeiden.
Ansichts- und Navigationshilfen sind zusaetzlich als Gruppe `View` organisiert; Suchbegriffe wie `navigator`, `find`, `zoom`, `page view` oder `continuous horizontal` oeffnen dieselben Footer-Werkzeuge direkt ueber das Command Center.
Takt- und Wiederholungswerkzeuge aus dem Inspector sind zusaetzlich als Gruppe `Structure` organisiert; Suchbegriffe wie `structure`, `repeat`, `ending`, `system break`, `page break` oder `insert measure` finden dieselben Befehle direkt ueber das Command Center.
Inspector-Sektionen selbst sind zusaetzlich als Gruppe `Inspector` organisiert; Suchbegriffe wie `inspector score setup`, `inspector key signature`, `inspector measure tools`, `inspector lyrics` oder `inspector parts instruments` oeffnen direkt die passende Inspector-Sektion und fokussieren das erste relevante Steuerelement.

Die linke Werkzeugleiste ist zusaetzlich als Gruppe `Palette` im Command Center organisiert; Suchbegriffe wie `palette transpose`, `palette dynamics`, `palette barlines` oder `palette selection tools` oeffnen direkt die passende Palette-Sektion und setzen den Fokus auf das erste verfuegbare Werkzeug.

## Eingabe an der Einfügemarke (Popover, November 2026)

Ein gemeinsames Eingabefeld erscheint an der Einfügemarke bzw. an der Auswahl. Es zeigt das erkannte Ergebnis, bevor etwas geschrieben wird. `Enter` schreibt als ein Undo-Schritt und schließt, `Escape` schließt ohne Spur. Voraussetzung ist eine Auswahl oder die Noteneingabe.

| Shortcut | Eingabe | Was getippt wird |
| --- | --- | --- |
| `Cmd/Ctrl+L` | Liedtext (wie MuseScore) | Silbe; `Space` nächste Note, `-` Trennstrich und nächste Note, `_` Melisma, `Shift+Space` zurück, `ArrowDown`/`ArrowUp` nächste/vorige Strophe, `Enter` fertig. Auf einer Note mit Strophe 1 beginnt die Eingabe in Strophe 2. `Alt/Option+-` und `Alt/Option+_` tippen die Zeichen selbst |
| `Cmd/Ctrl+K` | Akkordsymbol (wie MuseScore) | `Cmaj7`, `F#dim7`, `C/E`; `Space` nächster Schlag bzw. nächste Note/Pause, `Shift+Space` zurück, `Tab` oder `Cmd/Ctrl+ArrowRight` nächster Takt, `Shift+Tab` oder `Cmd/Ctrl+ArrowLeft` voriger Takt, `;` nächster Schlag, `:` voriger Schlag, `Cmd/Ctrl+1` … `7` um einen Notenwert weiter (`6` = Halbe) |
| `Alt/Option+Shift+D` | Dynamik | `pp`, `mf`, `sfz` …; `<`, `>`, `cresc`, `dim` schreiben eine Gabel über die Auswahl (bei einer Note bis zu deren Ende) |
| `Cmd/Ctrl+T` oder `Alt/Option+Shift+X` | Notenzeilentext (wie MuseScore) | beliebiger Text an der Position. Chrome unter Linux öffnet mit `Ctrl+T` einen neuen Tab, dort gilt die zweite Taste |
| `Cmd/Ctrl+Shift+T` oder `Alt/Option+Shift+S` | Systemtext (wie MuseScore) | beliebiger Text |
| `Cmd/Ctrl+E` | Vortragsbezeichnung (wie MuseScore) | z. B. `dolce` |
| `Cmd/Ctrl+M` | Studierzeichen (wie MuseScore) | Buchstabe oder Zahl |
| `Alt/Option+Shift+T` | Tempo (wie MuseScore) | `Allegro`, `q=96`, `Allegro q.=60`; Notenwerte `w` `h` `q` `e` `s`, mit Punkt; `q=e.` schreibt ♩ = ♪. und rechnet das Tempo um; steht an der gewählten Note |
| `Shift+K` (wie MuseScore) oder `Alt/Option+Shift+K` | Tonart ab dem Takt der Auswahl | `D`, `Bb`, `f#m`, `2#`, `3b`, `0` |
| `Shift+T` (wie MuseScore) oder `Alt/Option+Shift+M` | Taktart ab dem Takt | `3/4`, `6/8`, `c`, `c\|`, `3+2/8` |
| `Alt/Option+Shift+C` | Schlüssel ab dem Takt, bei einer Note im Takt ab dieser Note; nur in dieser Notenzeile | `treble`, `bass`, `alto`, `tenor` (auch `g`, `f`, `c3`, `c4`) |
| `Alt/Option+Shift+R` | Wiederholungen, Taktstriche, Voltenklammern | `|:`, `:|`, `||`, `|]`, `1.`, `2.` (Klammern über die gewählten Takte; `2.-` bleibt am Ende offen), `segno`, `coda`, `To Coda`, `Fine`, `D.C.`, `D.S. al Coda` (auch `al Fine`), `%1`, `%2`, `%4` (die gewählten Takte wiederholen den Takt oder die zwei, vier Takte davor) |
| `Alt/Option+Shift+O` | Linien über die Auswahl | `8va`, `8vb`, `15ma`, `15mb`, `ped`; `rit.`, `accel.`, `cresc.`, `dim.` oder beliebiger Text mit `--` dahinter ergeben den Text mit gestrichelter Linie, Tempowörter wirken bis zum Ende der Linie auf das Playback |
| `Alt/Option+Shift+F` | Fingersatz | `3` oder `p`, `1,3,5` für einen Akkord von unten nach oben; `Space` nächste Note, `Enter` fertig |

MuseScore hat für Schlüssel, Wiederholungen und Linien keinen Standard-Shortcut (Palettensuche `Ctrl+F9`); nex-note folgt hier dem Muster von MuseScores Tempo-Taste `Alt+Shift+T`. Ohne Auswahl öffnen `Cmd/Ctrl+T` und `Cmd/Ctrl+M` weiterhin das Inspector-Feld. MuseScores `Ctrl+D` (Dynamik) bleibt in nex-note „Auswahl duplizieren“ (siehe „Dynamics from the keyboard“); das Dynamikfeld liegt deshalb auf `Alt/Option+Shift+D`. Mit der Tastaturbelegung „MuseScore 4“ öffnet `Cmd/Ctrl+D` es ebenfalls.

## Mouse Modifier

| Modifier | Aktion | Kontext |
| --- | --- | --- |
| Klick | Außerhalb der Noteneingabe: auswählen. In der Noteneingabe (wie MuseScore): auf einer Pause die Note mit dem aktiven Wert schreiben; auf einer Note mit demselben Wert einen Akkordton hinzufügen; auf einer Note mit anderem Wert diese durch den aktiven Wert ersetzen. Ein Klick schiebt nie die folgende Musik nach hinten. Im Modus `Replace` ersetzt jeder Klick | Score |
| `Shift+Click` | Außerhalb der Noteneingabe: Range-Auswahl. In der Noteneingabe: ersetzen, was am Einsatz steht (wie MuseScore) | Score |
| `Cmd/Ctrl+Click` | additive Auswahl; Löschen, Transponieren und Artikulationen entfernen wirken nur auf die gewählten Noten, auch über Systeme und Stimmen hinweg, als ein Undo-Schritt | Score |
| `Cmd/Ctrl+Shift+Click` | In der Noteneingabe: am Ghost-Ziel einfügen und die folgende Musik des Takts nach hinten schieben (wie `Cmd/Ctrl+Shift+A` … `G`) | Score, Noteneingabe |
| `Alt/Option+Click` | Akkordton am Ghost-Ziel, unabhängig vom Notenwert | Score |

Bis November 2026 hing die Platzierung davon ab, ob der Zeiger links, auf oder rechts vom Notenkopf stand (links fügte ein und schob den Takt), und `Shift+Click` fügte ein. Seit M4 des Note-Entry-Mastery-Programms gilt MuseScores Regel (`NoteInput::putNote`).

## Unterschiede zu den Standardtasten von MuseScore 4

Verglichen am 2026-12-24 und 2026-12-26 mit [`shortcuts.xml` von MuseScore 4.6.0](https://github.com/musescore/MuseScore/blob/v4.6.0/src/app/configs/data/shortcuts.xml). Was hier nicht steht und in der Noteneingabe vorkommt, stimmt überein. Die letzte Spalte gilt mit der Tastaturbelegung „MuseScore 4“.

| MuseScore | dort | in Nex Note (Standard) | mit „MuseScore 4“ |
| --- | --- | --- | --- |
| `I` | Instrumente | Insert/Overwrite umschalten; Instrumente über `Bearbeiten` und die Befehlssuche | wie MuseScore; Insert/Overwrite über den Knopf in der Notenleiste |
| `Cmd/Ctrl+D` | Dynamik | Auswahl duplizieren; Dynamik mit `Alt/Option+Shift+D` | wie MuseScore; Duplizieren über die Befehlssuche, `R` wiederholt die Auswahl |
| `Shift+ArrowUp` / `Shift+ArrowDown` | Auswahl auf das System darüber/darunter erweitern | Oktave höher/tiefer | wie MuseScore; Oktave mit `Cmd/Ctrl+ArrowUp` / `ArrowDown` |
| `Cmd/Ctrl+Shift+H` | Note H einfügen | Akkordeingabe | wie MuseScore; Akkordeingabe über den Knopf |
| `Cmd/Ctrl+Shift+I` | Re-pitch | Overwrite | Overwrite |
| `Alt/Option+ArrowLeft` / `ArrowRight` | nächstes Element (auch Zeichen) | keine Taste | keine Taste |
| `Cmd/Ctrl+R`, `{` / `}` | Zurücksetzen, Takt enger/weiter | keine Taste | keine Taste |
| `F7`, `F10` | Instrumente, Mixer | andere Tasten, siehe „Workspace“ | wie MuseScore; `F7` öffnet das Fenster „Instrumente“ |
| `F11`, `F12` | Vollbild, Zeitleiste | keine Taste | keine Taste |
| `Alt/Option+Shift+B`, `Cmd/Ctrl+Insert` | mehrere Takte anhängen/einfügen | keine Taste | beide öffnen „Takte einfügen“ mit der Wahl der Stelle |
| `Cmd/Ctrl+G`, `Z`, `Cmd/Ctrl+Shift+X` | Generalbass, Symbole, Tauschen mit der Zwischenablage | nicht vorhanden | nicht vorhanden |

## Eigene Tasten

`Tastenkürzel` (Zahnrad oder Command Center) zeigt alle Befehle mit Taste; die Suche findet auch die übrigen. Ein Klick auf die Taste und ein Tastendruck ändern sie. Ist die Taste schon vergeben, nennt die Zeile den bisherigen Befehl und fragt; Tasten des Systems werden abgelehnt. Eigene Tasten gelten zusätzlich zum gewählten Preset, lassen sich einzeln oder alle zurücksetzen und als Datei (`nex-note-keys.json`) speichern und laden.

## Tastatur-Presets für Umsteiger (November 2026)

Im Kopfbereich neben der Sprachauswahl steht die Auswahl `Tastaturbelegung`. Sie wird pro Gerät gespeichert (`nex-note.keyboardPreset`). Ein Preset ändert nur die unten genannten Tasten der Noteneingabe; alle übrigen Tasten dieser Datei gelten weiter. Tooltips und Kurzbefehl-Anzeigen nennen die Taste des gewählten Presets.

Technisch übersetzt ein Preset die gedrückte Taste in die Nex-Note-Taste derselben Aktion, bevor die bestehenden Handler sie sehen (`src/score-input/keyboard-preset.ts`, Test: `test/keyboard-preset.test.ts`). In Eingabefeldern und Menüs greift es nicht.

### MuseScore 4

| Taste | Aktion |
| --- | --- |
| `I`, `F7` | Instrumente |
| `Cmd/Ctrl+D` | Dynamik |
| `Shift+ArrowUp` / `Shift+ArrowDown` | Auswahl auf die Notenzeile darüber/darunter erweitern, über dieselbe Zeit |
| `F10` | Mixer |
| `Alt/Option+Shift+B`, `Cmd/Ctrl+Insert` | mehrere Takte einfügen |
| `Cmd/Ctrl+Shift+H` | Note H am Cursor einfügen |

Alle übrigen Tasten von Nex Note sind ohnehin die von MuseScore; was fehlt, steht in der Tabelle oben. Tasten, die einen Befehl der Befehlssuche öffnen (`PRESET_COMMAND_KEYS`), weichen einer eigenen Taste.

### Sibelius (Keypad)

| Taste | Aktion |
| --- | --- |
| Ziffernblock `1` … `6` | 32tel, 16tel, Achtel, Viertel, Halbe, Ganze |
| Ziffernblock `7` / `8` / `9` | Auflösungszeichen / Kreuz / B |
| Ziffernblock `0` | Pause |
| Ziffernblock `.` | Punktierung |
| Ziffernblock `Enter` | Haltebogen |
| Ziffernblock `/` `*` `-` | Akzent, Staccato, Tenuto |
| `1` … `9` (Ziffernreihe) | Intervall darüber hinzufügen |
| `Shift+1` … `9` | Intervall darunter hinzufügen |
| `T` | Taktart (der Haltebogen liegt auf dem Ziffernblock) |
| `Alt/Option+1` … `4` | Stimme 1 … 4 |
| `H` / `Shift+H` | Crescendo- / Decrescendo-Gabel |

`N`, `A`–`G`, `R` (wiederholen), `S` (Bindebogen) und `X` (Hals umdrehen) sind in Nex Note ohnehin wie in Sibelius belegt.

### Sibelius (Laptop)

Wie oben, aber die Ziffernreihe ist das Keypad: `1` … `6` Notenwerte, `7`/`8`/`9` Vorzeichen, `0` Pause. Intervalle bleiben auf `Alt/Option+5` … `9`; ein angeschlossener Ziffernblock funktioniert wie im Keypad-Preset.

### Finale (Simple Entry)

| Taste | Aktion |
| --- | --- |
| Ziffernblock `1` … `8`, `Cmd/Ctrl+Option+1` … `8` | 64tel … Doppelganze (wie die Nex-Note-Ziffern) |
| `1` … `8` (Ziffernreihe) | Intervall darüber hinzufügen |
| `Shift+1` … `8` | Intervall darunter hinzufügen |
| `Option/Alt+C` / `T` / `K` | Schlüssel / Taktart / Tonart |
| `X` | Vortragsangabe (Dynamik und Gabeln) |
| `9` | Triole |
| `=` oder `+` / `-` / `N` | Kreuz / B / Auflösungszeichen |
| `Shift+N` | Noteneingabe ein/aus (statt `N`) |
| `L` | Hals umdrehen |
| `\` | enharmonisch verwechseln |
| `Option/Alt+G` | Vorschlagsnote |
| `Shift+Option/Alt+1` … `4` | Ebene (Stimme) 1 … 4 |

Nicht abgebildet: Sibelius' weitere Keypad-Layouts (F7–F12) und Tasten für Schlüssel, Tonart, Linien, Instrumente und Text, Finales Speedy Entry und die Meta-Tools. Im Finale-Preset entfällt `Shift+N` für Tenuto (`Shift+-` bleibt).

## Aktuelle Lücken im Vergleich zu MuseScore und Finale

Referenzpunkte: MuseScore Studio 4 nutzt unter anderem `N` für Note Input, `1` bis `9` für Dauern, `Ctrl/Cmd+Alt/Option+1` bis `4` für Stimmen, `Q/W` für Dauer halbieren/verdoppeln, `T` für Tie, `Shift+Left/Right` für Auswahl und `Ctrl/Cmd+2` bis `9` für Tuplets. Finale Simple Entry ist stark auf Tastatur- und Numpad-Workflows ausgelegt, inklusive Tool-Auswahl per Shortcut, Caret-basierter Eingabe und Shortcuts für Artikulationen, Expressions, Schlüssel-, Tonart- und Taktartwechsel.

Priorisierte Vorschläge:

| Priorität | Vorschlag | Begründung |
| --- | --- | --- |
| Mittel | weitere Flip-Ziele fuer breitere Direction-Placements | Tie-, Slur- und Artikulations-Placement sind fuer bestehende selektierte Zeichen explizit im Inspector editierbar; weitere Direction-Typen brauchen weiterhin eigene semantische Properties bzw. eine bewusst groessere Inspector-Surface |
| Mittel | reale MuseScore-Paritaet weiter ueber Harness statt Shortcut-Versprechen pruefen | `npm run smoke:musescore-roundtrip` prueft MusicXML, app-style MXL und MSCZ mit Diagnose-Artefakten; lokale MuseScore-4.7.3-Abstuerze bleiben als Tool-Limit von echten nex-note Exportfehlern zu trennen |
| Mittel | weitere Text-Shortcuts prüfen: System Text, separates Expression-Popup und Dynamics-Eingabe | Phase D liefert explizite Placement-Controls fuer Staff Text, Expression Text und Dynamics im Inspector; zusaetzliche globale Shortcuts bleiben vorerst bewusst ausgesetzt |
| Mittel | Akkordsymbol näher an Standards prüfen, z. B. alternative Chord-Symbol Shortcuts fuer Command-Center-Power-User | aktuell oeffnet `Cmd/Ctrl+K` bei Notenauswahl die Inline-Harmony-Eingabe und ohne Auswahl das Command Center; MuseScore verwendet fuer Chords haeufig eigene Text-Shortcuts, hier sollte Konfliktarmut getestet werden |
| Niedrig | Hardware-MIDI oder externes Piano-Keyboard als Erweiterung zum QWERTY-Step-Keyboard | Phase C liefert bewusst nur die bounded QWERTY-/Toolbar-Surface ueber den bestehenden semantischen Command-Pfad |
| Niedrig | Dynamik-Shortcuts wie `Ctrl/Cmd+Shift+P/M/F` mit Eingabe-Popup | MuseScore bietet dynamische Texte per Shortcut; sinnvoll, sobald Dynamics-Editing UX stabil ist |
| Niedrig | Layout-/Ansichts-Shortcuts für Navigator, Print View, Continuous/Page View | gut für Power User, aber weniger kritisch als Eingabe- und Bearbeitungsfluss |

## Quellen im Code

- `app/page.tsx`: globale Shortcuts, Command Center Actions, Undo/Redo/Playback.
- `hooks/useNoteEditor.ts`: Noten-, Auswahl-, Clipboard-, Dauer-, Vorzeichen- und Navigationsshortcuts.
- `components/ScoreEditor.tsx`: Score-Viewport, Find/Go to, Zoom und Scroll-Navigation.
- `components/CommandCenter.tsx`: Navigation innerhalb des Command Centers.
- `components/NoteInputToolbar.tsx` und `components/NotationToolbar.tsx`: sichtbare Tooltip-Hinweise.

## Externe Vergleichsquellen

- MuseScore Studio Handbook: <https://handbook.musescore.org/appendix/all-keyboard-shortcuts>
- Finale Simple Entry: <https://finale.jetzt/finalehelp/FinaleWin/Content/Finale/Simple_Entry.htm>
- Finale Simple Entry Tool Beschreibung: <https://www.frista.se/Finale/Handledning/Finale25Win/Content/Finale/ID_MAINTOOL_SIMPLEENTRY.htm>


## September 2026 advanced entry controls

Open **Rhythm, tuplets and MIDI** below the notation toolbar. Select an onset
before bounded insert/delete/resize, custom tuplets, grace-sequence editing or
local duration spelling. Scope and stop bar are explicit. These controls use
one Undo action per accepted operation and display rejected-range feedback.

In Note Input (`N`), `M` enables pitch-before-duration: select/play the pitches,
then press a duration key. MIDI chords are collected until all physical keys
are released; sustain is ignored. Choose the MIDI input device in the same
panel. **Record MIDI** starts the configured count-in/metronome; **Stop take**
keeps a reviewable take without changing the score. **Apply / requantize take**
commits it. See [limitations and evidence](note-entry-quality-2026-09-13.md).
The historical Phase C hardware-MIDI limitation above no longer describes the
current implementation.


## Keyboard layouts (November 2026)

Shortcuts are resolved by `src/score-input/keyboard-layout.ts` and the resolvers in
`src/score-input/keyboard-resolver.ts`, with unit tests for US-QWERTY, UK and
German/Austrian QWERTZ on macOS and Windows/Linux, with and without a layout map
(`test/keyboard-layout.test.ts`).

| Shortcut family | Rule | QWERTZ example |
| --- | --- | --- |
| Letters (`A`–`G`, `N`, `T`, `S`, `J`, `Cmd/Ctrl+Z/Y/K/T/M`) | the printed letter; the physical key is used only when the produced character is not a Latin letter (Option glyphs, non-Latin layouts) | `Cmd/Ctrl+Y` (printed Y, physical `KeyZ`) is Redo |
| Accidentals `-` `=` `+` | the produced character | `-` flat, `Shift+0` natural, `+` (BracketRight) sharp |
| Double accidentals `Alt/Option+-`, `Alt/Option+=` | the base character of the pressed key, from the layout map, the built-in layout table or the macOS Option glyph | `Option+-`, `Option+Shift+0` |
| `Shift+6`, `Shift+-` | the physical base key | QWERTZ prints `&`, `_`; `Shift+ß` (`?`) stays the shortcut overview |
| `<`, `>` hairpins | the produced character | US `Shift+,` and `Shift+.`; QWERTZ the `<` key and `Shift+<` |
| `/` grace note, `Cmd/Ctrl+/` slash fill | the produced character | `Shift+7` |
| Durations `1`–`9`, intervals `Alt/Option+1`–`9`, tuplets `Cmd/Ctrl+2`–`9`, TAB strings `Alt/Option+1`–`6` | a produced digit, or the physical digit row when a modifier or the layout replaced the character | plain `Shift+digit` never selects a duration (`Shift+7` is `/`) |
| QWERTY piano (`P`) | physical positions, named by their US letters | bottom-left key (printed `Y`) is `C4` |

The layout map comes from `navigator.keyboard.getLayoutMap()` (Chromium, Electron) and is
refreshed when the window gains focus. WebKit (Safari, the iPad app) has no layout map: every
rule above still works there except `Option+Shift+0` (double sharp) on a QWERTZ Mac keyboard,
whose Option glyph does not identify the key. Use the toolbar double sharp in that case.

Held keys: only `ArrowLeft/Right/Up/Down`, `PageUp/PageDown` and `Home/End` auto-repeat in the
note editor. A held note name, rest, `Delete`, `T`, `N` or any other entry or mode key acts once
per physical press. Held `Space` never restarts playback.

Voice changes and chords (November 2026, MuseScore parity): changing the voice keeps the input
position, so the next note or rest in the new voice starts at the cursor. Entry continues into
the next bar even when the active voice does not exist there yet. A plain letter after a chord is
resolved nearest to the chord's lowest note.
First note of a passage: with no earlier note in the voice, `A`–`G` resolve nearest to the
middle line of the effective clef (treble B4, bass D3, alto C4, tenor A3), as MuseScore does, so
the first `C` is C5 in treble and C3 in bass clef. Only notes of the entry voice set the
register: after a voice change a letter follows that voice's previous note, or the clef's middle
line when it has none, never the note in the other voice. `M` starts from the same pitch.

Values that cross a beat: the rhythm speller writes them as tied notes or as several rests (an
off-beat quarter is eighth–tie–eighth). After such a value the cursor moves past all of its
parts, as in MuseScore, so `4 C 5 D E` gives an eighth C, a quarter D and E on beat 2½.

Past the end of the score: the next note, rest, MIDI key or `M` commit after the last position
appends one bar and writes there, in one Undo step, as in MuseScore. A click or arrow key on the
last note overwrites it instead.
`T` at the last position of the score also appends one bar and writes the tied note (every note of a
chord, in the same voice) there, in one Undo step, as MuseScore's `EditTie::cmdAddTie` does.

Selection keys during note input (MuseScore parity): after entering a note, the articulation
keys (`Shift+S`, `Shift+.`, `Shift+6`, `Shift+-`), `/` (grace note), `J` (respell), `X` (stem)
and `Shift+X` (slash notehead) act on the note just entered, as in MuseScore, while the input
cursor stays on the next position. An explicit range selection is used as selected.
`Shift+Left`/`Shift+Right` right after an entry start the range at the note just entered, so
`C D E` followed by two `Shift+Left` and `S` slurs C to E, as in MuseScore.

Slurs during note input (MuseScore parity, read from `NotationActionController::addSlur`,
`NotationInteraction::doAddSlur` and `NoteInput::addPitch`): `S` after an entry opens a slur on the
note just entered, and every note entered after it extends the slur to itself, in the same Undo step as
the note. `S` again closes it, as does leaving note input. `S` on a `Shift+Arrow` range slurs the range
and also leaves that slur open, so the next entered note extends it (MuseScore does the same). A range
selected in note input does not move the input cursor: the next entry goes after the last entered note.

## Dynamics from the keyboard

`Alt/Option+.` makes the dynamic louder and `Alt/Option+,` softer, on the note just entered in note input
or on the selection (every note of a range, one Undo entry). The levels are `pp p mp mf f ff fff`; a note
without a dynamic starts from `mf`, so `Alt+.` gives `f` and `Alt+,` gives `mp`. At `pp` or `fff` nothing
happens. The dynamic is written in the part and staff of the note only. `sfz` stays available from the Edit
Palette and the Inspector.

Choice of key and MuseScore difference: MuseScore binds `Ctrl+D` to add-dynamic (a popup) and
`Alt+.`/`Alt+,` to increase/decrease-dynamic of an existing dynamic (`src/app/configs/data/shortcuts.xml`).
nex-note keeps `Cmd/Ctrl+D` as Duplicate, and its `Alt+.`/`Alt+,` also create the first dynamic, so one
key pair covers entry and change. The keys have the same physical code (`Period`, `Comma`) on US, UK and
German/Austrian layouts; on macOS Option replaces the printed character, which the handler ignores.

## Note-entry trust fixes (November 2026)

From the note-entry mastery program ([ledger](note-entry-mastery-ledger.md)); each one follows
MuseScore Studio 4:

- **Undo and Redo in note input** keep the input cursor: Undo puts it where the undone note or rest
  was entered, Redo after the redone entry, and typing continues from there.
- **`Q`/`W` in note input** change the note just entered; the cursor moves past it. A shorter value
  leaves rests after the note, and the following notes keep their onsets (`Score::changeCRlen`).
- **`R` outside note input** is Repeat selection: the selection is written again directly after
  itself, over the following music, and the copy is selected. The clipboard does not change.
- **`Cmd/Ctrl+V`** always overwrites the music after the paste position, whatever the
  Insert/Overwrite toggle says.
