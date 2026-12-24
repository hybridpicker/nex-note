import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import { isOneOf, namedPart, readBars, wordsOf, type RequestLanguage } from '@/src/nex-note/intent/request-words';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { documentConcertKey } from '@/src/score-core/part-key';
import { partTransposition } from '@/src/score-core/query/clipboard';

/*
 * Questions the score answers itself: its key, meter, tempo, length, the chords of a bar, the range of a part.
 * The answer is a fact and never changes the score. Any word that is not understood leaves the question to the
 * assistant.
 */

type Topic = 'key' | 'meter' | 'tempo' | 'length' | 'chord' | 'range';

const TOPICS: Record<Topic, string[]> = {
  key: ['tonart', 'key', 'tonalite', 'tonalidad', 'vorzeichen'],
  meter: ['taktart', 'meter', 'metre', 'signature', 'mesure', 'compas'],
  tempo: ['tempo', 'bpm', 'speed', 'schnell', 'fast', 'vitesse', 'velocidad'],
  length: ['takte', 'bars', 'measures', 'mesures', 'compases'],
  chord: ['akkord', 'akkorde', 'chord', 'chords', 'accord', 'accords', 'acorde', 'acordes', 'harmonie', 'harmony'],
  range: ['umfang', 'tonumfang', 'stimmumfang', 'range', 'compass', 'ambitus', 'ambito', 'etendue', 'tessitura', 'rango', 'registro'],
};
const ASKS: Array<[Exclude<RequestLanguage, 'zh'>, string[]]> = [
  ['de', ['welche', 'welcher', 'welches', 'welchen', 'welchem', 'was', 'wie', 'wieviel', 'wieviele']],
  ['en', ['what', 'whats', 'which', 'how', 'tell']],
  ['fr', ['quel', 'quelle', 'quels', 'quelles', 'combien']],
  ['es', ['cual', 'que', 'cuantos', 'cuales', 'cuanto']],
];
const FILLER = new Set((
  'in ist das die der den dem des es ein eine fur von vom hat steht stehen sind da hier eigentlich denn viel viele heisst stuck lied partitur stimme part und im geschrieben gerade mir bitte '
  + 's is the this a an of for does do has have are there it in piece song score many me please written time i '
  + 'est la le les du de des cette ce morceau partition y a t il dans l un une partie '
  + 'es el los las en esta este pieza partitura hay tiene parte un una del'
).split(' '));

const MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
const GERMAN_NOTES: Record<string, string> = { Cb: 'Ces', Gb: 'Ges', Db: 'Des', Ab: 'As', Eb: 'Es', Bb: 'B', B: 'H', 'F#': 'Fis', 'C#': 'Cis', 'G#': 'Gis', 'D#': 'Dis', 'A#': 'Ais' };

const semitone = (pitch: { step: string; alter: number; octave: number }) => ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[pitch.step] ?? 0) + pitch.alter + pitch.octave * 12;
const noteName = (pitch: { step: string; alter: number; octave: number }) => `${pitch.step}${pitch.alter > 0 ? '♯'.repeat(pitch.alter) : '♭'.repeat(-pitch.alter)}${pitch.octave}`;

function keyText(document: ScoreDocumentModel, language: RequestLanguage) {
  const fifths = documentConcertKey(document);
  const major = MAJOR[fifths + 7]!;
  const minor = MINOR[fifths + 7]!;
  // The last bass note tells the two keys of a signature apart; anything else leaves both open.
  const lastBar = document.score.parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.at(-1)?.voices.flatMap((voice) => voice.events.map((event) => ({ event, part }))) ?? []));
  const bass = lastBar.flatMap(({ event, part }) => (event.kind === 'note' ? [{ name: semitone(event.pitch) + partTransposition(part).chromatic, pitch: event.pitch }] : []))
    .sort((left, right) => left.name - right.name)[0];
  const pitchClass = (name: string) => (({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[name[0]!] ?? 0) + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0) + 12) % 12;
  const end = bass ? ((bass.name % 12) + 12) % 12 : -1;
  const name = (tonic: string, minorKey: boolean) => {
    const local = language === 'de' ? GERMAN_NOTES[tonic] ?? tonic : tonic.replace('b', '♭').replace('#', '♯');
    if (language === 'de') return `${minorKey ? local.toLowerCase() : local}-${minorKey ? 'Moll' : 'Dur'}`;
    return `${local}${{ en: minorKey ? ' minor' : ' major', fr: minorKey ? ' mineur' : ' majeur', es: minorKey ? ' menor' : ' mayor', zh: minorKey ? ' 小调' : ' 大调' }[language]}`;
  };
  const or = { de: ' oder ', en: ' or ', fr: ' ou ', es: ' o ', zh: '或' }[language];
  if (end === pitchClass(major)) return name(major, false);
  if (end === pitchClass(minor)) return name(minor, true);
  return `${name(major, false)}${or}${name(minor, true)}`;
}

export function readLocalScoreQuestion(message: string, document: ScoreDocumentModel | null): ParsedIntentJson | null {
  const parts = document?.score.parts ?? [];
  if (!document || parts.length === 0 || message.length > 120) return null;
  const { from, to, text } = readBars(message);
  let language: Exclude<RequestLanguage, 'zh'> | null = null;
  const topics = new Set<Topic>();
  const unknown: string[] = [];
  for (const word of wordsOf(text)) {
    const asks: (typeof ASKS)[number] | undefined = language ? undefined : ASKS.find(([, words]) => words.includes(word));
    if (asks) { language = asks[0]; continue; }
    const topic = (Object.keys(TOPICS) as Topic[]).find((key) => isOneOf(word, TOPICS[key]));
    if (topic) { topics.add(topic); continue; }
    if (!FILLER.has(word)) unknown.push(word);
  }
  // "Time signature" and "key signature" are one topic each.
  if (topics.has('key')) topics.delete('meter');
  if (!language || topics.size !== 1) return null;
  const topic = [...topics][0]!;
  // "Wie schnell ist …" asks for the tempo; "how do I make it fast" says more than that.
  const part = unknown.length > 0 ? namedPart(unknown, document) : null;
  if (unknown.length > 0 && (!part || topic !== 'range')) return null;
  const answer = (explanation: string): ParsedIntentJson => ({ commands: [], explanation, confidence: 'high', ambiguities: [], plan: [] });
  const measures = parts[0]!.staves[0]?.measures ?? [];

  if (topic === 'key' && from === null) {
    const key = keyText(document, language);
    return answer({ de: `Das Stück steht in ${key}.`, en: `The piece is in ${key}.`, fr: `Le morceau est en ${key}.`, es: `La pieza está en ${key}.` }[language]);
  }
  if (topic === 'length' && from === null) {
    const count = measures.length;
    return answer({ de: `Das Stück hat ${count} Takte.`, en: `The piece has ${count} bars.`, fr: `Le morceau a ${count} mesures.`, es: `La pieza tiene ${count} compases.` }[language]);
  }
  if (topic === 'meter' && from === null) {
    const changes = measures.flatMap((measure) => measure.attributes.flatMap((entry) => (entry.time ? [{ bar: measure.measureNumber, time: `${entry.time.beats}/${entry.time.beatType}` }] : [])))
      .filter((entry, index, all) => index === 0 || entry.time !== all[index - 1]!.time);
    if (changes.length === 0) return null;
    const [first, ...later] = changes;
    const bar = { de: 'ab Takt', en: 'from bar', fr: 'à partir de la mesure', es: 'desde el compás' }[language];
    const list = [first!.time, ...later.map((entry) => `${bar} ${entry.bar} ${entry.time}`)].join(', ');
    return answer({ de: `Taktart: ${list}.`, en: `Time signature: ${list}.`, fr: `Mesure : ${list}.`, es: `Compás: ${list}.` }[language]);
  }
  if (topic === 'tempo' && from === null) {
    const marks = measures.flatMap((measure) => measure.directions.filter((entry) => entry.kind === 'metronome' && Number(entry.value) > 0).map((entry) => ({ bar: measure.measureNumber, value: `${entry.text ? `${entry.text}, ` : ''}${entry.value}` })));
    if (marks.length === 0) return null;
    const at = { de: 'ab Takt', en: 'from bar', fr: 'à partir de la mesure', es: 'desde el compás' }[language];
    const list = marks.map((entry) => (entry.bar === measures[0]!.measureNumber ? entry.value : `${at} ${entry.bar} ${entry.value}`)).join('; ');
    return answer({ de: `Tempo: ${list} Schläge pro Minute.`, en: `Tempo: ${list} beats a minute.`, fr: `Tempo : ${list} à la minute.`, es: `Tempo: ${list} por minuto.` }[language]);
  }
  if (topic === 'range') {
    const wanted = part ? [part] : parts;
    const lines = wanted.flatMap((entry) => {
      const notes = entry.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.flatMap((event) => (event.kind === 'note' ? [event] : [])))))
        .sort((left, right) => semitone(left.pitch) - semitone(right.pitch));
      const low = notes[0];
      const high = notes.at(-1);
      if (!low || !high) return [];
      const [bar, upTo] = { de: ['Takt', 'bis'], en: ['bar', 'to'], fr: ['mesure', 'à'], es: ['compás', 'a'] }[language!] as [string, string];
      return [`${entry.name ?? ''}: ${noteName(low.pitch)} (${bar} ${low.measureNumber}) ${upTo} ${noteName(high.pitch)} (${bar} ${high.measureNumber})`];
    });
    return lines.length > 0 ? answer(`${lines.join('; ')}.`) : null;
  }
  if (topic === 'chord' && from !== null && to !== null && Number.isFinite(to)) {
    const inside = parts.flatMap((entry) => entry.staves.flatMap((staff) => staff.measures.filter((measure) => measure.measureNumber >= from && measure.measureNumber <= to)));
    const symbols = new Map<number, Map<number, string>>();
    for (const measure of inside) {
      for (const direction of measure.directions) {
        if (direction.kind !== 'harmony' || !direction.value) continue;
        const bar = symbols.get(measure.measureNumber) ?? new Map<number, string>();
        bar.set((direction.timestampNum ?? 0) / (direction.timestampDen ?? 1), direction.value);
        symbols.set(measure.measureNumber, bar);
      }
    }
    const [bar, stands] = { de: ['In Takt', 'steht'], en: ['Bar', 'has'], fr: ['Mesure', 'porte'], es: ['Compás', 'lleva'] }[language] as [string, string];
    if (symbols.size > 0) {
      return answer(`${[...symbols].sort(([left], [right]) => left - right).map(([number, entries], index) => (
        `${index === 0 ? bar : bar.toLowerCase().replace('takt', 'Takt')} ${number} ${stands} ${[...entries].sort(([left], [right]) => left - right).map(([, value]) => value.replace(/^([A-G][#b]?)min/, '$1m')).join(', ')}`
      )).join('; ')}.`);
    }
    // Without a symbol the notes themselves have to be judged; that is the assistant's work.
    return null;
  }
  return null;
}
