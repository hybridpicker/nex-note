# MIDI output and Expression Maps

[Deutsch](./midi-output.de.md)

Parts can be played by another program (a DAW with sample libraries) or a synthesizer instead of the
sounds of Nex Note. Nex Note keeps the clock, the playhead and the mixer's mute and solo; the other side has
the sound, the volume and the plug-ins. Why the plug-ins stay there: [ADR 0004](adr/0004-plugins-stay-in-the-daw.md).

## Setting it up

1. Make a way from Nex Note to the other program:
   - macOS: open **Audio MIDI Setup**, show the MIDI Studio, open the **IAC Driver** and switch it on.
   - Linux: start the DAW or synthesizer. Its MIDI input is listed by itself.
   - Windows: install a virtual MIDI cable such as loopMIDI.
2. In Nex Note open **Playback → Mixer → MIDI output → Connect MIDI output**.
3. Choose for each part where it plays, its channel and, for a library, an Expression Map.
4. In the DAW make one track per part that listens to that port and channel, and arm or monitor it.

The choice is kept per score on this device. While the other program is closed, the part plays with the
sounds of Nex Note.

## Expression Maps

An Expression Map says which articulation of a library plays a note, by the signs at the note: slur,
staccato, tremolo, *pizz.*, *con sord.* and so on. Every articulation has

- the signs it plays (up to two together, such as muted and tremolo),
- what switches to it: a key switch, a controller or a program,
- an **offset** in milliseconds. Below 0 the note is sent earlier, for articulations that speak late.

A map also says which controller follows the dynamics and hairpins. When a library has no articulation for a
sign, the nearest one it has plays.

**From Cubase**: `.expressionmap` files are read, with several messages per articulation, channels, length,
velocity and transposition. The names of the articulations decide which signs they play; look over that list
once after the import.

**Spitfire Audio** is built in, for every library that follows the maker's UACC standard (controller 32). The
instrument must be locked to UACC first ([how](https://support.spitfireaudio.com/en/articles/11816123)). The
table is the one in appendix C of the
[manual of the Symphony Orchestra](https://www.spitfireaudio.com/cdn/shop/files/Spitfire_Symphony_Orchestra_Manual_v5.pdf).

**Cinematic Studio Series** has no built-in map: its maker publishes no table of the switches. Import a Cubase
map for it or write one. Its legato speaks about 100 ms late when played hard, 250 ms at medium and 333 ms at
soft velocity ([review](https://www.soundonsound.com/reviews/cinematic-studio-strings)), so an offset of
-250 ms for the legato articulation is a start.

## When nothing sounds

- **No output in the list**: the IAC Driver is off, or the other program is not running yet.
- **"Not connected" beside the name**: the port is missing. Nex Note plays the part itself until it is back.
- **The DAW receives nothing**: compare the port and channel of the track, and switch monitoring on.
- **Always the same articulation**: a Spitfire instrument is not locked to UACC, or the map sends other values
  than the library expects.
- **Every note is a little late**: make the audio buffer of the DAW smaller, or enter an offset.

## How it works

- `lib/midi-output.ts`: routes, and the player. The look-ahead scheduler of `hooks/usePlayback.ts` plans the
  notes; the player hands each message over 80 ms ahead with its time stamp, so the system sends it on time.
  The times come from the clock of the audio context, not from the time stamps of the audio
  output: on Linux those wander by up to 45 ms. Measured with a virtual device, quarters of 500 ms arrive within
  1 ms on macOS and Linux.
  An articulation is switched 10 ms before its note, and never before the previous note has begun.
- `lib/playing-marks.ts` finds the signs of each played note through the timeline, so repeats work.
- `lib/expression-map.ts`: maps, the choice of an articulation, the reader for Cubase files.
- `hooks/useMidiOutput.ts` asks for MIDI only when it is switched on or the open score uses it.
- With an offset the start of playback waits until the earliest note has left; picture, internal sounds and MIDI
  stay together.
- What comes back through a virtual cable while Nex Note plays into it is not written into the score.

## Limits

- Not on the iPad and in Safari, which cannot send MIDI. The section is hidden there.
- With the playing style **Interpreted** the other program gets the velocity, timing and length of the interpretation, but no vibrato.
- The export as audio uses the sounds of Nex Note for all parts.
- Notes heard while writing are the sounds of Nex Note.
- The delay of the DAW's own audio buffer is not known to Nex Note. Offsets can make up for it.
- Playback that starts in the middle of a held tremolo or trill is silent for this part until its next note.
- No VST hosting and no MIDI 2.0.
