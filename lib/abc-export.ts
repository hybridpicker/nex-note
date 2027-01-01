import { buildDocumentState } from '@/src/score-core/commands/apply-document-commands';
import { isTabStaff } from '@/src/score-core/guitar-octave';
import { ABC_ARTICULATIONS, ABC_ORNAMENTS, abcKey, keyAlter } from '@/lib/abc-notation';
import type { DirectionNode, MeasureNode, NoteEvent, PartNode, ScoreDocumentModel, StaffNode, TimedEvent } from '@/src/score-core/model/types';

/**
 * A score as ABC (standard 2.1): every part and voice, as written, a transposing instrument with `transpose=`.
 * Fingerings, guitar techniques, colours and the layout have no place in ABC and stay behind. `lib/abc-import.ts` reads it back.
 */

const BARS_PER_LINE = 4;

interface Lane { id: string; part: PartNode; staff: StaffNode; voiceId: number; first: boolean; named: boolean }

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** A length in whole notes, in units of L:1/8: "", "2", "3/2", "/2". */
function lengthOf(num: number, den: number) {
  const shared = gcd(num * 8, den) || 1;
  const top = num * 8 / shared;
  const bottom = den / shared;
  return bottom === 1 ? (top === 1 ? '' : String(top)) : `${top === 1 ? '' : top}/${bottom}`;
}
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
const inQuotes = (text: string) => oneLine(text).replaceAll('"', "'");

function pitchOf(note: NoteEvent, octaveShift: number) {
  const octave = note.pitch.octave - octaveShift;
  const step = note.pitch.step.toUpperCase();
  return octave >= 5 ? step.toLowerCase() + "'".repeat(octave - 5) : step + ','.repeat(4 - octave);
}
const ACCIDENTAL: Record<string, string> = { '-2': '__', '-1': '_', 0: '=', 1: '^', 2: '^^' };

function clefName(measures: readonly MeasureNode[], staffIndex: number, upTo = 0) {
  const clef = measures[upTo]?.attributes.flatMap((entry) => entry.clefs).filter((entry) => entry.staffIndex === staffIndex && entry.sign).at(-1);
  if (!clef) return null;
  const names: Record<string, string> = { G2: 'treble', F4: 'bass', C3: 'alto', C4: 'tenor', C1: 'soprano', C2: 'mezzosoprano', F3: 'baritone', G1: 'treble1' };
  const name = clef.sign === 'percussion' ? 'perc' : names[`${clef.sign}${clef.line ?? ''}`] ?? 'treble';
  return { text: `${name}${clef.octaveChange ? `${clef.octaveChange > 0 ? '+' : '-'}${Math.abs(clef.octaveChange) === 1 ? 8 : 15}` : ''}`, octaveShift: clef.octaveChange ?? 0 };
}

/** What stands over or under the notes of one voice, by the event it belongs to. */
function collect(document: ScoreDocumentModel) {
  const before = new Map<string, string>();
  const after = new Map<string, string>();
  const add = (map: Map<string, string>, id: string | undefined, text: string) => { if (id) map.set(id, (map.get(id) ?? '') + text); };
  for (const slur of document.slurs) if (slur.startEventId && slur.stopEventId) { add(before, slur.startEventId, '('); add(after, slur.stopEventId, ')'); }
  const tuplets = new Map(document.tuplets.flatMap((tuplet) => tuplet.eventIds.map((id) => [id, tuplet] as const)));
  return { before, after, tuplets, graces: new Map(document.graceNotes.map((grace) => [grace.eventId, grace])) };
}

function directionText(direction: DirectionNode) {
  if (direction.kind === 'dynamics' && direction.value) return `!${direction.value}!`;
  if (direction.kind === 'words' && (direction.value || direction.text)) return `"^${inQuotes(direction.value || direction.text!)}"`;
  if (direction.kind === 'rehearsal' && (direction.value || direction.text)) return `"^${inQuotes(direction.value || direction.text!)}"`;
  if (direction.kind === 'segno' || direction.kind === 'coda') return `!${direction.kind}!`;
  return '';
}
const onsetOf = (direction: DirectionNode) => (direction.timestampDen ? (direction.timestampNum ?? 0) / direction.timestampDen : 0);

function tempoText(direction: DirectionNode | undefined) {
  if (!direction?.value || !/^\d+(\.\d+)?$/.test(direction.value)) return '';
  const unit = { whole: [1, 1], half: [1, 2], quarter: [1, 4], eighth: [1, 8], '16th': [1, 16] }[direction.beatUnit ?? 'quarter'] ?? [1, 4];
  const [num, den] = direction.beatUnitDots ? [unit[0]! * 3, unit[1]! * 2] : unit;
  return `${direction.text ? `"${inQuotes(direction.text)}" ` : ''}${num}/${den}=${direction.value}`;
}

const timeText = (time: NonNullable<MeasureNode['attributes'][number]['time']>) => (time.symbol === 'common' ? 'C' : time.symbol === 'cut' ? 'C|' : `${time.beatGroups ? `(${time.beatGroups.join('+')})` : time.beats}/${time.beatType}`);

export function musicXmlToAbc(xml: string, filename?: string) {
  const document = buildDocumentState(xml).coreDocument;
  if (!document) throw new Error('This score cannot be read.');
  return documentToAbc(document, filename);
}

export function documentToAbc(document: ScoreDocumentModel, filename?: string) {
  const marks = collect(document);
  const lanes: Lane[] = [];
  // Chord symbols that fall between the notes of the top voice need a voice of silence to stand in.
  const symbolLanes = new Set<Lane>();
  const groups: string[] = [];
  for (const part of document.score.parts) {
    const notation = part.staves.filter((staff) => !isTabStaff(part, staff.staffIndex));
    const staves = (notation.length ? notation : part.staves).map((staff, staffPlace) => {
      const voiceIds = [...new Set(staff.measures.flatMap((measure) => measure.voices.filter((voice) => voice.events.some((event) => !event.gap)).map((voice) => voice.voiceId)))].sort((a, b) => a - b);
      if (!voiceIds.length) voiceIds.push(1);
      const own = voiceIds.map((voiceId, place): Lane => ({ id: String(lanes.length + place + 1), part, staff, voiceId, first: staffPlace === 0 && place === 0, named: staffPlace === 0 && place === 0 }));
      lanes.push(...own);
      if (staffPlace === 0 && symbolsFallBetween(staff, own[0]!.voiceId)) {
        own[0]!.first = false;
        const symbols: Lane = { id: String(lanes.length + 1), part, staff, voiceId: -1, first: true, named: false };
        symbolLanes.add(symbols);
        lanes.push(symbols);
        own.push(symbols);
      }
      return own.length > 1 ? `(${own.map((lane) => lane.id).join(' ')})` : own[0]!.id;
    });
    groups.push(staves.length > 1 ? `{${staves.join(' ')}}` : staves[0]!);
  }

  const topMeasures = lanes[0]?.staff.measures ?? [];
  const keyAt = (staff: StaffNode, index: number) => staff.measures[index]?.attributes.find((entry) => entry.keyFifths !== undefined);
  const firstKey = topMeasures.length ? keyAt(lanes[0]!.staff, 0) : undefined;
  const firstTime = topMeasures[0]?.attributes.find((entry) => entry.time)?.time;
  const tempo = topMeasures[0]?.directions.find((direction) => direction.kind === 'metronome');
  const { metadata } = document;
  const several = lanes.length > 1 || Boolean(lanes[0]?.part.chromaticTranspose);
  const header = [
    'X:1',
    `T:${oneLine(metadata.title || (filename ? filename.replace(/\.[^.]+$/, '') : 'Untitled'))}`,
    metadata.subtitle ? `T:${oneLine(metadata.subtitle)}` : '',
    metadata.composer ? `C:${oneLine(metadata.composer)}` : '',
    `M:${firstTime ? timeText(firstTime) : '4/4'}`,
    'L:1/8',
    tempoText(tempo) ? `Q:${tempoText(tempo)}` : '',
    lanes.length > 1 ? `%%score ${groups.join(' ')}` : '',
    ...(several ? lanes.map((lane) => {
      const semitones = document.concertPitch ? 0 : (lane.part.chromaticTranspose ?? 0) + 12 * (lane.part.transposeOctaveChange ?? 0);
      return [`V:${lane.id}`, `clef=${clefName(lane.staff.measures, lane.staff.staffIndex)?.text ?? 'treble'}`, lane.named && lane.part.name ? `name="${inQuotes(lane.part.name)}"` : '', semitones ? `transpose=${semitones}` : ''].filter(Boolean).join(' ');
    }) : []),
    `K:${abcKey(firstKey?.keyFifths ?? 0, firstKey?.keyMode)}${!several && clefName(topMeasures, lanes[0]?.staff.staffIndex ?? 1)?.text !== 'treble' ? ` clef=${clefName(topMeasures, lanes[0]?.staff.staffIndex ?? 1)?.text ?? 'treble'}` : ''}`,
  ].filter(Boolean);

  const body = lanes.flatMap((lane) => {
    const lines = writeLane(lane, symbolLanes.has(lane), firstKey?.keyFifths ?? 0, firstKey?.keyMode);
    return several ? [`V:${lane.id}`, ...lines] : lines;
  });
  return `${header.join('\n')}\n${body.join('\n')}\n`;

  function writeLane(lane: Lane, symbolsOnly: boolean, headKey: number, headMode: string | undefined) {
    const { staff } = lane;
    const lines: string[] = [];
    let fifths = headKey;
    let mode = headMode;
    let meter: NonNullable<MeasureNode['attributes'][number]['time']> = firstTime ?? { beats: 4, beatType: 4 };
    let octaveShift = clefName(staff.measures, staff.staffIndex)?.octaveShift ?? 0;
    let line: string[] = [];
    let verses = new Map<number, string[]>();
    let notesInLine = 0;
    let openWedge = '';
    const endLine = () => {
      if (!line.length) return;
      lines.push(line.join(' '));
      for (const verse of [...verses.keys()].sort((a, b) => a - b)) lines.push(`w: ${verses.get(verse)!.join(' ')}`);
      line = [];
      verses = new Map();
      notesInLine = 0;
    };

    staff.measures.forEach((measure, index) => {
      const bar: string[] = [];
      const key = keyAt(staff, index);
      if (key && (key.keyFifths !== fifths || (key.keyMode ?? mode) !== mode)) {
        fifths = key.keyFifths!;
        mode = key.keyMode;
        bar.push(`[K:${abcKey(fifths, mode)}]`);
      }
      const time = measure.attributes.find((entry) => entry.time)?.time;
      if (time) { if (index > 0 && timeText(time) !== timeText(meter)) bar.push(`[M:${timeText(time)}]`); meter = time; }
      const clef = index > 0 ? clefName(staff.measures, staff.staffIndex, index) : null;
      if (clef) { octaveShift = clef.octaveShift; bar.push(`[K:clef=${clef.text}]`); }
      const faster = index > 0 && lane.first ? tempoText(measure.directions.find((direction) => direction.kind === 'metronome')) : '';
      if (faster) bar.push(`[Q:${faster}]`);

      const den = staff.measures[index]!.voices.flatMap((voice) => voice.events)[0]?.timestampDen ?? 8;
      const filled = Math.max(0, ...staff.measures[index]!.voices.flatMap((voice) => voice.events.map((event) => (event.timestampNum * den) / event.timestampDen + (event.durationDivisions * den) / event.timestampDen)));
      const barLength = filled || (meter.beats * den) / meter.beatType;
      const harmonies = lane.first ? measure.directions.filter((direction) => direction.kind === 'harmony' && direction.value).sort((a, b) => onsetOf(a) - onsetOf(b)) : [];
      if (symbolsOnly) bar.push(...silenceWithSymbols(harmonies, barLength, den));
      else bar.push(...writeBar(measure, harmonies, barLength, den));

      const next = staff.measures[index + 1];
      if (index === 0 && measure.leftBarline === 'repeat-start') bar.unshift('|:');
      if (measure.leftEnding?.type === 'start') bar.unshift(`[${measure.leftEnding.number.replaceAll(' ', '')}`);
      const ends = measure.rightBarline === 'repeat-end';
      const starts = next?.leftBarline === 'repeat-start' || measure.rightBarline === 'repeat-start';
      const closesEnding = measure.rightEnding && measure.rightEnding.type !== 'start' && !ends;
      bar.push(ends && starts ? '::' : ends ? ':|' : starts ? '|:' : { double: '||', final: '|]', 'light-heavy': '|]', 'light-light': '||', dashed: '.|', dotted: '.|' }[measure.rightBarline ?? ''] ?? (closesEnding ? '||' : '|'));
      line.push(bar.join(' '));
      if ((index + 1) % BARS_PER_LINE === 0) endLine();
    });
    endLine();
    return lines;

    function writeBar(measure: MeasureNode, harmonies: DirectionNode[], barLength: number, den: number) {
      const events = measure.voices.find((voice) => voice.voiceId === lane.voiceId)?.events ?? [];
      const signs = lane.voiceId === Math.min(...measure.voices.map((voice) => voice.voiceId))
        ? measure.directions.filter((direction) => (!direction.staffIndex || direction.staffIndex === staff.staffIndex || direction.forSystem) && direction.kind !== 'harmony' && direction.kind !== 'metronome') : [];
      const tokens: string[] = [];
      const touched = new Set<string>();
      let cursor = 0;
      let pendingGraces: string[] = [];
      let graceSlur = '';
      const waitingSigns = [...signs];
      const waitingHarmonies = [...harmonies];
      let openTuplet: string | null = null;

      const spelled = (note: NoteEvent) => {
        const step = note.pitch.step.toUpperCase();
        const plain = note.pitch.alter === keyAlter(step, fifths) && !touched.has(step);
        if (!plain) touched.add(step);
        return `${plain ? '' : ACCIDENTAL[note.pitch.alter] ?? '='}${pitchOf(note, octaveShift)}`;
      };
      const signsUpTo = (onset: number) => {
        let text = '';
        while (waitingHarmonies.length && onsetOf(waitingHarmonies[0]!) <= onset + 1e-9) text += `"${inQuotes(waitingHarmonies.shift()!.value!)}"`;
        for (let at = 0; at < waitingSigns.length;) {
          const sign = waitingSigns[at]!;
          if (onsetOf(sign) > onset + 1e-9) { at += 1; continue; }
          waitingSigns.splice(at, 1);
          if (sign.kind === 'wedge') {
            if (sign.value === 'stop') text += openWedge ? `!${openWedge})!` : '';
            else if (sign.value === 'crescendo' || sign.value === 'diminuendo') text += `!${sign.value === 'crescendo' ? '<' : '>'}(!`;
            openWedge = sign.value === 'crescendo' ? '<' : sign.value === 'diminuendo' ? '>' : '';
          } else text += directionText(sign);
        }
        return text;
      };

      for (let at = 0; at < events.length;) {
        const first = events[at]!;
        // The tones of a chord follow one another with the same onset.
        let end = at + 1;
        while (end < events.length && events[end]!.isChord && events[end]!.kind === 'note') end += 1;
        const tones = events.slice(at, end);
        at = end;
        if (first.gap) continue;
        const grace = marks.graces.get(first.id);
        const notes = tones.filter((event): event is NoteEvent => event.kind === 'note');
        // A tie needs the same tone right behind it; one that leads nowhere is left out.
        const isTied = (note: NoteEvent) => {
          if (!note.tieStart) return false;
          const sounding = (list: typeof events) => list.filter((event) => !event.gap && !marks.graces.has(event.id));
          const later = sounding(events.slice(at));
          const coming = later.length ? later : sounding(staff.measures[staff.measures.indexOf(measure) + 1]?.voices.find((voice) => voice.voiceId === lane.voiceId)?.events ?? []);
          const nextChord = coming.findIndex((event, place) => place > 0 && !event.isChord);
          return (nextChord < 0 ? coming : coming.slice(0, nextChord)).some((event) => event.kind === 'note'
            && event.pitch.step === note.pitch.step && event.pitch.alter === note.pitch.alter && event.pitch.octave === note.pitch.octave);
        };
        const slursOpen = tones.map((event) => marks.before.get(event.id) ?? '').join('');
        const slursClose = tones.map((event) => marks.after.get(event.id) ?? '').join('');
        if (grace) {
          const length = graceLength(first);
          const text = notes.map(spelled);
          if (!pendingGraces.length && grace.slash) pendingGraces.push('/');
          pendingGraces.push(text.length > 1 ? `[${text.join('')}]${length}` : `${text[0]}${length}`);
          graceSlur += slursOpen;
          continue;
        }
        const onset = (first.timestampNum * den) / first.timestampDen;
        if (onset > cursor + 1e-6) tokens.push(...silence(onset - cursor, den));
        const tuplet = marks.tuplets.get(first.id);
        let duration = (first.durationDivisions * den) / first.timestampDen;
        cursor = onset + duration;
        let prefix = '';
        if (tuplet?.actualNotes && tuplet.normalNotes) {
          duration = (duration * tuplet.actualNotes) / tuplet.normalNotes;
          if (openTuplet !== tuplet.id) {
            const members = new Set(tuplet.eventIds);
            prefix = `(${tuplet.actualNotes}:${tuplet.normalNotes}:${events.filter((event) => members.has(event.id) && !event.isChord && !marks.graces.has(event.id)).length}`;
          }
        }
        openTuplet = tuplet?.id ?? null;
        const length = lengthOf(Math.round(duration * 5040), den * 5040);
        const text = signsUpTo(onset / den) + decorations(tones, document);
        let sound: string;
        if (!notes.length) sound = `${first.hidden ? 'x' : 'z'}${length}`;
        else {
          const spelledTones = notes.map((note) => `${spelled(note)}${isTied(note) ? '-' : ''}`);
          sound = notes.length > 1 ? `[${spelledTones.join('')}]${length}` : `${spelledTones[0]!.replace(/-$/, '')}${length}${isTied(notes[0]!) ? '-' : ''}`;
        }
        const graces = pendingGraces.length ? `{${pendingGraces.join('')}}` : '';
        tokens.push(`${prefix}${graceSlur}${slursOpen}${text}${graces}${sound}${slursClose}`);
        pendingGraces = [];
        graceSlur = '';
        if (notes.length) sing(first);
      }
      if (barLength > cursor + 1e-6) tokens.push(...silence(barLength - cursor, den));
      // What stands at the end of the bar, such as the end of a hairpin.
      if (waitingSigns.length) {
        const text = signsUpTo(Infinity);
        if (text && tokens.length) tokens[tokens.length - 1] = `${text}${tokens.at(-1)}`;
      }
      return tokens;
    }

    function sing(event: TimedEvent) {
      for (const lyric of document.lyricLines.filter((entry) => entry.eventId === event.id)) {
        const words = verses.get(lyric.verseNumber) ?? [];
        while (words.length < notesInLine) words.push('*');
        const text = [lyric.text, ...(lyric.elisions ?? []).map((entry) => entry.text)].join('~').trim().replace(/\s+/g, '~').replaceAll('-', '\\-');
        const last = lyric.elisions?.at(-1)?.syllabic ?? lyric.syllabic;
        words.push(text ? `${text}${last === 'begin' || last === 'middle' ? '-' : ''}` : '_');
        verses.set(lyric.verseNumber, words);
      }
      notesInLine += 1;
    }
  }
}

function graceLength(event: TimedEvent) {
  return { half: '4', quarter: '2', eighth: '', '16th': '/2', '32nd': '/4' }[event.durationType ?? 'eighth'] ?? '';
}

const silence = (length: number, den: number) => [`x${lengthOf(Math.round(length * 5040), den * 5040)}`];

function silenceWithSymbols(harmonies: DirectionNode[], barLength: number, den: number) {
  const places = harmonies.map((entry) => onsetOf(entry) * den);
  const cuts = [...new Set([0, ...places])].sort((a, b) => a - b);
  return cuts.map((from, index) => `${harmonies.filter((_, at) => places[at] === from).map((entry) => `"${inQuotes(entry.value!)}"`).join('')}${silence((cuts[index + 1] ?? barLength) - from, den)[0]}`);
}

function symbolsFallBetween(staff: StaffNode, voiceId: number) {
  return staff.measures.some((measure) => {
    const onsets = (measure.voices.find((voice) => voice.voiceId === voiceId)?.events ?? []).filter((event) => !event.gap).map((event) => event.timestampNum / event.timestampDen);
    return measure.directions.some((direction) => direction.kind === 'harmony' && direction.value && !onsets.some((onset) => Math.abs(onset - onsetOf(direction)) < 1e-9));
  });
}

function decorations(tones: readonly TimedEvent[], document: ScoreDocumentModel) {
  const words = new Set(tones.flatMap((tone) => tone.articulations ?? []));
  let text = '';
  for (const [name, sign] of Object.entries(ABC_ARTICULATIONS)) if (words.has(name)) text += sign;
  if (tones.some((tone) => document.fermataEventIds.has(tone.id)) && !text.includes('!fermata!')) text += '!fermata!';
  const kept = tones.flatMap((tone) => [...(tone.preservedXml?.notationChildren ?? [])]).join('');
  for (const [name, sign] of Object.entries(ABC_ORNAMENTS)) if (kept.includes(`<${name}`)) text += sign;
  if (tones.some((tone) => document.arpeggios.some((entry) => entry.eventId === tone.id && !entry.nonArpeggiate))) text += '!arpeggio!';
  if (tones.some((tone) => tone.notehead === 'slash')) text += '!style=rhythm!';
  return text;
}
