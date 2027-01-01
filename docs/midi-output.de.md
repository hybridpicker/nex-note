# MIDI-Ausgabe und Expression Maps

[English](./midi-output.md)

Eine DAW mit deinen Sample-Libraries oder ein Synthesizer kann die Stimmen statt Nex Note spielen. Nex Note
gibt den Takt vor und behält Stumm und Solo. Klang, Lautstärke und Plug-ins liegen im anderen Programm.

## Einrichten

1. Schaffe eine Verbindung von Nex Note zum anderen Programm:
   - **Mac:** Öffne das Programm **Audio-MIDI-Setup**, blende das MIDI-Studio ein, öffne den **IAC-Treiber** und
     schalte ihn ein.
   - **Linux:** Starte die DAW oder den Synthesizer. Der MIDI-Eingang erscheint von selbst.
   - **Windows:** Installiere ein virtuelles MIDI-Kabel, zum Beispiel loopMIDI.
2. Öffne in Nex Note **Wiedergabe → Mixer** und klicke am Ende auf **MIDI-Ausgabe verbinden**.
3. Wähle bei jeder Stimme, wo sie spielt, den MIDI-Kanal und für eine Library die Expression Map.
4. Lege in der DAW für jede Stimme eine Spur an. Stelle als MIDI-Eingang denselben Anschluss und Kanal ein, lade
   die Library und schalte die Spur auf Aufnahmebereitschaft oder Monitoring.
5. Drücke in Nex Note auf Wiedergabe.

Die Auswahl bleibt auf diesem Gerät bei der Partitur. Ist das andere Programm nicht offen, spielt die Stimme mit
den Klängen von Nex Note.

## Expression Maps

Eine Expression Map legt fest, welche Artikulation der Library eine Note spielt. Sie richtet sich nach den
Zeichen in den Noten: Bogen, Staccato, Tremolo, *pizz.*, *con sord.* und so weiter. Den Editor öffnest du im
Mixer mit **Expression Maps…**.

| Spalte | Bedeutung |
| --- | --- |
| Artikulation | Der Name, frei wählbar. |
| Spielt Noten mit | Das Zeichen in den Noten, auf Wunsch zwei zusammen, etwa gedämpft und Tremolo. |
| Sendet | Was in der Library umschaltet: Keyswitch, Controller (CC) oder Programm. |
| Versatz (ms) | Unter 0 wird die Note früher gesendet, für Artikulationen, die spät ansprechen. |

**Dynamik und Gabeln auf** bestimmt den Controller, der der Dynamik folgt, meist CC 1. Fehlt in der Map eine
Artikulation, spielt die nächstliegende.

- **Aus Cubase:** **Aus Cubase importieren…** liest `.expressionmap`-Dateien. Die Zuordnung entsteht aus den Namen
  der Artikulationen. Sieh sie nach dem Import einmal durch.
- **Spitfire Audio:** Die Map ist eingebaut und gilt für Libraries mit dem UACC-Standard des Herstellers. Stelle
  im Instrument die Artikulationen zuerst fest auf UACC
  ([Anleitung von Spitfire, englisch](https://support.spitfireaudio.com/en/articles/11816123)).
- **Cinematic Studio Series:** Eine fertige Map gibt es nicht, weil der Hersteller keine Tabelle veröffentlicht.
  Importiere eine Map aus Cubase oder lege eine eigene an. Für das Legato ist ein Versatz von −250 ms ein guter
  Anfang.

## Wenn nichts klingt

- **Kein Ausgang in der Liste:** Der IAC-Treiber ist aus, oder das andere Programm läuft noch nicht.
- **„Nicht verbunden“ neben dem Namen:** Der Anschluss fehlt gerade. Nex Note spielt so lange selbst.
- **Die DAW empfängt nichts:** Vergleiche Anschluss und Kanal der Spur und schalte das Monitoring ein.
- **Immer dieselbe Artikulation:** Bei Spitfire ist UACC nicht festgestellt, oder die Map sendet andere Werte, als
  die Library erwartet.
- **Alle Noten kommen etwas zu spät:** Verkleinere in der DAW den Audiopuffer oder trage einen Versatz ein.

## Grenzen

- Die iPad-App und Safari können kein MIDI senden. Der Bereich ist dort ausgeblendet.
- Mit der Spielweise **Interpretiert** bekommt das andere Programm Anschlagstärke, Timing und Tonlängen der Interpretation, aber kein Vibrato.
- Der Audio-Export und die Töne beim Noteneingeben verwenden immer die Klänge von Nex Note.
- Beginnt die Wiedergabe mitten in einem Tremolo oder Triller, setzt die Stimme erst mit der nächsten Note ein.
- Plug-ins (VST) lassen sich nicht direkt in Nex Note laden, und MIDI 2.0 wird nicht unterstützt.
