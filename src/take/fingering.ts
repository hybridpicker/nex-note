import { STANDARD_GUITAR_TUNING } from '@/src/score-input/guitar-fretboard';

/** Where the fretting hand was, as a camera saw it: seconds of the file and the fret of the index finger, with fractions. */
export type HandTrack = Array<[time: number, fret: number]>;
export interface Grip { string: number; fret: number }
interface Played { start: number; midi: number; legato: boolean }

const LAST_FRET = 22;

/** The fret of the index finger around the start of a note; null when the hand was not seen. */
export function handAround(track: HandTrack, time: number) {
  const seen = track.filter(([at]) => at > time - 0.04 && at < time + 0.16).map(([, fret]) => fret).sort((a, b) => a - b);
  return seen.length >= 2 ? seen[seen.length >> 1]! : null;
}

/**
 * String and fret for every note of a melody: a hand that spans four frets and moves little. Where a camera saw the hand, that
 * outweighs the guess. Null for a note the guitar does not have.
 */
export function fingerMelody(notes: Played[], hand?: HandTrack): Array<Grip | null> {
  interface Way { cost: number; position: number | null; grips: Array<Grip | null> }
  let ways: Way[] = [{ cost: 0, position: null, grips: [] }];
  notes.forEach((note, index) => {
    const grips = STANDARD_GUITAR_TUNING.map(({ string, openMidi }) => ({ string, fret: note.midi - openMidi })).filter(({ fret }) => fret >= 0 && fret <= LAST_FRET);
    if (!grips.length) { ways.forEach((way) => way.grips.push(null)); return; }
    const seen = hand ? handAround(hand, note.start) : null;
    const before = notes[index - 1];
    const pause = before ? note.start - before.start : 9;
    ways = ways.flatMap((way) => grips.map((grip): Way => {
      let position = way.position;
      let move = 0;
      if (grip.fret) {
        if (position === null) position = grip.fret;
        else if (grip.fret < position) { move = position - grip.fret; position = grip.fret; } else if (grip.fret > position + 3) { move = grip.fret - position - 3; position = grip.fret - 3; }
      }
      let cost = way.cost + move * (seen !== null ? 0.3 : pause > 0.45 ? 0.7 : 1.5) + grip.fret * 0.08;
      // Away from the nut an open string is the exception.
      if (!grip.fret && (seen ?? way.position ?? 0) >= 4) cost += 1.6;
      const last = way.grips.at(-1);
      // A hammer-on or pull-off stays on its string.
      if (note.legato && last && (last.string !== grip.string || (!grip.fret && note.midi > before!.midi))) cost += 8;
      if (seen !== null) cost += grip.fret ? 3 * Math.max(0, seen - 1 - grip.fret, grip.fret - seen - 4) + Math.max(0, grip.fret - seen - 2.5) : seen >= 4 ? 2.5 : 0;
      return { cost, position, grips: [...way.grips, grip] };
    })).sort((a, b) => a.cost - b.cost).slice(0, 60);
  });
  return ways[0]!.grips;
}

const OPEN_STRINGS = ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'];

/** Puts a tablature staff below the one staff that `notateMelody` writes. `grips` has one entry for each struck or slurred note. */
export function withTablature(xml: string, notes: Played[], grips: Array<Grip | null>) {
  const details = `<staff-details number="2"><staff-type>tab</staff-type><staff-lines>6</staff-lines>${OPEN_STRINGS.map((open, line) => `<staff-tuning line="${line + 1}"><tuning-step>${open[0]}</tuning-step><tuning-octave>${open[1]}</tuning-octave></staff-tuning>`).join('')}</staff-details>`;
  let index = -1;
  const slur = (at: number, type: 'start' | 'stop') => {
    const name = notes[at]!.midi > notes[at - 1]!.midi ? 'hammer-on' : 'pull-off';
    return `<${name} number="1" type="${type}">${type === 'start' ? (name === 'hammer-on' ? 'H' : 'P') : ''}</${name}>`;
  };
  return xml.replace(/<measure [^>]*>.*?<\/measure>/gs, (measure) => {
    const rows = measure.match(/<note>.*?<\/note>/gs) ?? [];
    const length = rows.reduce((sum, note) => sum + Number(/<duration>(\d+)/.exec(note)?.[1] ?? 0), 0);
    const onStaff = (note: string, staff: number) => note.replace(/(<notations>.*<\/notations>)?<\/note>$/s, `<staff>${staff}</staff>$1</note>`);
    const tab = rows.map((note) => {
      const row = onStaff(note.replace('<voice>1</voice>', '<voice>5</voice>'), 2).replace(/<(slur|tuplet) [^>]*\/>/g, '').replace('<notations></notations>', '');
      if (note.includes('<rest')) return row;
      if (!note.includes('<tie type="stop"/>')) index += 1;
      const grip = grips[index];
      if (!grip) return row.replace(/<pitch>.*<\/pitch>/s, '<rest/>').replace(/<tie [^>]*\/>|<tied [^>]*\/>/g, '').replace('<notations></notations>', '');
      const begins = !note.includes('<tie type="stop"/>');
      const ends = !note.includes('<tie type="start"/>');
      const technical = `<technical>${begins && notes[index]!.legato && grips[index - 1] ? slur(index, 'stop') : ''}<string>${grip.string}</string><fret>${grip.fret}</fret>${ends && notes[index + 1]?.legato && grips[index + 1] ? slur(index + 1, 'start') : ''}</technical>`;
      return row.includes('</notations>') ? row.replace('</notations>', `${technical}</notations>`) : row.replace('</note>', `<notations>${technical}</notations></note>`);
    }).join('');
    const upper = measure.replace(/<note>.*?<\/note>/gs, (note) => onStaff(note, 1))
      .replace('<clef>', `<staves>2</staves><clef number="1">`).replace(/<\/clef>/, `</clef><clef number="2"><sign>TAB</sign><line>5</line></clef>${details}`);
    const last = upper.lastIndexOf('</note>') + '</note>'.length;
    return `${upper.slice(0, last)}<backup><duration>${length}</duration></backup>${tab}${upper.slice(last)}`;
  });
}
