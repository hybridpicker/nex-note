# Sample libraries are reached through MIDI output, not by hosting plug-ins

An arranger asked to use Spitfire and Cinematic Studio libraries with Nex Note. Hosting VST 3 and Audio Units inside the app would need a native audio engine for each desktop system beside the shared web one. We send live MIDI to the DAW instead, where these libraries are already installed and set up, and put Expression Maps on top, so that the articulations and dynamics of the score reach the library.

## Consequences

The other program has the sound of such a part: its volume, its level meter and the audio export are not Nex Note's. The Expression Maps do not depend on the transport, so hosting plug-ins later could use them unchanged.
