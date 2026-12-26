import type { ParsedIntentJson } from '@/src/nex-note/intent/parse-intent-json';
import { inHands } from '@/src/nex-note/intent/local-plain-orders';
import { isOneOf, isPlayerName, keyNameIn, languageOf, namedPart, pitchNameIn, readBars, wordsOf, type RequestLanguage } from '@/src/nex-note/intent/request-words';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { documentConcertKey } from '@/src/score-core/part-key';
import { partTransposition } from '@/src/score-core/query/clipboard';

/*
 * Questions the score answers itself: its key, meter, tempo, length, the chords of a bar, the range of a part.
 * The answer is a fact and never changes the score. Any word that is not understood leaves the question to the
 * assistant.
 */

type Topic = 'key' | 'meter' | 'tempo' | 'length' | 'chord' | 'range' | 'highest' | 'lowest' | 'duration' | 'dynamics' | 'repeats' | 'notes';

const TOPICS: Record<Topic, string[]> = {
  key: ['tonart', 'key', 'tonalite', 'tonalidad', 'vorzeichen'],
  meter: ['taktart', 'meter', 'metre', 'signature', 'mesure', 'compas'],
  tempo: ['tempo', 'bpm', 'speed', 'schnell', 'fast', 'vitesse', 'velocidad'],
  length: ['takte', 'bars', 'measures', 'mesures', 'compases'],
  chord: ['akkord', 'akkorde', 'chord', 'chords', 'accord', 'accords', 'acorde', 'acordes', 'harmonie', 'harmony'],
  highest: ['hochste', 'hochster', 'hochsten', 'hoch', 'highest', 'high', 'haute', 'haut', 'alta', 'alto', 'agudo', 'aigue', 'aigu'],
  lowest: ['tiefste', 'tiefster', 'tiefsten', 'tief', 'lowest', 'low', 'grave', 'basse', 'baja', 'bajo'],
  duration: ['dauert', 'dauer', 'spieldauer', 'duration', 'last', 'take', 'dure', 'duree', 'dura', 'duracion'],
  dynamics: ['dynamikangabe', 'dynamikangaben', 'dynamik', 'dynamikzeichen', 'lautstarke', 'dynamic', 'dynamics', 'nuance', 'nuances', 'dinamica', 'matiz'],
  notes: ['noten', 'notes', 'spielt', 'spielen', 'play', 'plays', 'playing', 'joue', 'jouent', 'toca', 'tocan', 'notas'],
  repeats: ['wiederholung', 'wiederholungen', 'wiederholungszeichen', 'repeat', 'repeats', 'reprise', 'reprises', 'repeticion', 'repeticiones'],
  range: ['umfang', 'tonumfang', 'stimmumfang', 'range', 'compass', 'ambitus', 'ambito', 'etendue', 'tessitura', 'rango', 'registro'],
};
const ASKS: Array<[Exclude<RequestLanguage, 'zh'>, string[]]> = [
  ['de', ['welche', 'welcher', 'welches', 'welchen', 'welchem', 'was', 'wie', 'wieviel', 'wieviele']],
  ['en', ['what', 'whats', 'which', 'how', 'tell']],
  ['fr', ['quel', 'quelle', 'quels', 'quelles', 'combien']],
  ['es', ['cual', 'que', 'cuantos', 'cuales', 'cuanto']],
];
const FILLER = new Set((
  'sag sagen nur wissen jetzt vor kommen welchem wo erste ersten uberall wirklich grad grade derzeit beim aktuellen aktuelle singen singt muss mussen musste uberhaupt der tiefe hohe nochmal nochmals denn schon gibt gibts irgendwo walzer ganze ganzen melodie ton tone note geht gehts kommt da drin so ungefahr etwa lang lange runter rauf hinauf hinunter vorgesehen in ist das die der den dem des es ein eine fur von vom hat steht stehen sind da hier eigentlich denn viel viele heisst stuck lied partitur stimme part und im geschrieben gerade mir bitte '
  + 'just me does first where which anywhere somewhere marking markings mark sing sings has to we ve got any tune melody waltz whole roughly about long go goes going down up get gets currently s is the this a an of for does do has have are there it in piece song score many me please written time i '
  + 'c quelle note melodie plus temps valse actuellement est la le les du de des cette ce morceau partition y a t il dans l un une partie '
  + 'dime solo punto esta nota melodia mas llega tiempo vals actualmente es el los las en esta este pieza partitura hay tiene parte un una del'
).split(' '));

const MAJOR = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];
const semitone = (pitch: { step: string; alter: number; octave: number }) => ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[pitch.step] ?? 0) + pitch.alter + pitch.octave * 12;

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
  const or = { de: ' oder ', en: ' or ', fr: ' ou ', es: ' o ', zh: '或' }[language];
  if (end === pitchClass(major)) return keyNameIn(language, fifths);
  if (end === pitchClass(minor)) return keyNameIn(language, fifths, true);
  return `${keyNameIn(language, fifths)}${or}${keyNameIn(language, fifths, true)}`;
}

const hasRepeats = (document: ScoreDocumentModel) => Boolean(document.score.parts[0]?.staves[0]?.measures.some((measure) => /repeat|backward/.test(measure.rightBarline ?? '')));

/** How long the score sounds once from start to end, by its tempo marks; null without one. */
function secondsOf(document: ScoreDocumentModel): number | null {
  let [length, bpm, seconds] = [1, 0, 0];
  for (const measure of document.score.parts[0]?.staves[0]?.measures ?? []) {
    const time = measure.attributes.find((entry) => entry.time)?.time;
    if (time) length = time.beats / time.beatType;
    const marks = measure.directions.filter((entry) => entry.kind === 'metronome' && Number(entry.value) > 0);
    // Another note than the quarter counts, or the tempo changes inside a bar: more than this can tell.
    if (marks.length > 1 || marks.some((entry) => (entry.beatUnit && entry.beatUnit !== 'quarter') || entry.beatUnitDots || (entry.timestampNum ?? 0) > 0)) return null;
    if (marks[0]) bpm = Number(marks[0].value);
    if (!bpm) return null;
    seconds += (length * 4 * 60) / bpm;
  }
  return seconds > 0 ? Math.round(seconds) : null;
}

const VALUES: Record<string, Record<Exclude<RequestLanguage, 'zh'>, string>> = {
  whole: { de: 'Ganze', en: 'whole', fr: 'ronde', es: 'redonda' }, half: { de: 'Halbe', en: 'half', fr: 'blanche', es: 'blanca' }, quarter: { de: 'Viertel', en: 'quarter', fr: 'noire', es: 'negra' },
  eighth: { de: 'Achtel', en: 'eighth', fr: 'croche', es: 'corchea' }, '16th': { de: 'Sechzehntel', en: '16th', fr: 'double croche', es: 'semicorchea' }, '32nd': { de: 'Zweiunddreißigstel', en: '32nd', fr: 'triple croche', es: 'fusa' },
};

/** The notes of one bar in the order they are played, for every player that was asked for. */
function notesOfBar(document: ScoreDocumentModel, parts: ScoreDocumentModel['score']['parts'], bar: number, hand: number | null, language: Exclude<RequestLanguage, 'zh'>): ParsedIntentJson | null {
  const lines: string[] = [];
  let count = 0;
  const inTuplet = new Set(document.tuplets.flatMap((span) => (span.actualNotes === 3 && (span.normalNotes ?? 2) === 2 ? [] : span.eventIds)));
  const inTriplet = new Set(document.tuplets.flatMap((span) => (inTuplet.has(span.eventIds[0]!) ? [] : span.eventIds)));
  const grace = new Set(document.graceNotes.map((entry) => entry.eventId));
  for (const part of parts) for (const staff of part.staves) {
    if (hand !== null && staff.staffIndex !== hand) continue;
    const measure = staff.measures.find((entry) => entry.measureNumber === bar);
    if (!measure) return null;
    const voices = measure.voices.flatMap((voice) => {
      const said: string[] = [];
      for (const event of voice.events) {
        if (event.kind === 'note' && event.isChord && said.length > 0) { said[said.length - 1] = said.at(-1)!.replace(/^(\S+)/, `$1+${pitchNameIn(language, event.pitch)}`); continue; }
        const rest = { de: 'Pause', en: 'rest', fr: 'silence', es: 'silencio' }[language];
        const value = event.durationType ? VALUES[event.durationType]?.[language] : undefined;
        // A value without a name, or in a quintuplet and the like: the picture says it better.
        if (event.kind !== 'note' && !value) { said.push(rest); continue; }
        if (!value || (event.dotCount ?? 0) > 1 || inTuplet.has(event.id)) return [null];
        if (event.kind === 'note' && grace.has(event.id)) { said.push(`${pitchNameIn(language, event.pitch)} (${{ de: 'Vorschlag', en: 'grace note', fr: 'appoggiature', es: 'apoyatura' }[language]})`); continue; }
        const triplet = inTriplet.has(event.id) ? { de: ', Triole', en: ', triplet', fr: ', triolet', es: ', tresillo' }[language] : '';
        const dotted = event.isDotted ? { de: `punktierte ${value}`, en: `dotted ${value}`, fr: `${value} pointée`, es: `${value} con puntillo` }[language] : value;
        said.push(event.kind === 'note' ? `${pitchNameIn(language, event.pitch)} (${dotted}${triplet})` : `${rest} (${dotted}${triplet})`);
      }
      count += said.length;
      return voice.events.some((event) => event.kind === 'note') ? [said.join(', ')] : [];
    });
    if (voices.includes(null)) return null;
    const side = part.staves.length === 2 ? (staff.staffIndex === 1 ? { de: 'rechte Hand', en: 'right hand', fr: 'main droite', es: 'mano derecha' } : { de: 'linke Hand', en: 'left hand', fr: 'main gauche', es: 'mano izquierda' })[language] : '';
    const who = [document.score.parts.length > 1 ? part.name : '', side].filter(Boolean).join(', ');
    lines.push(`${who ? `${who}: ` : ''}${voices.length > 0 ? voices.join(' / ') : { de: 'Pause', en: 'rest', fr: 'silence', es: 'silencio' }[language]}`);
  }
  if (lines.length === 0 || count > 40) return null;
  return { commands: [], explanation: `${{ de: 'Takt', en: 'Bar', fr: 'Mesure', es: 'Compás' }[language]} ${bar} – ${lines.join('; ')}.`, confidence: 'high', ambiguities: [], plan: [] };
}

function readChinese(message: string, document: ScoreDocumentModel): ParsedIntentJson | null {
  const text = message.replace(/^(?:不要|别)移调[，,]\s*(?:我)?只(?:想知道|告诉我)/u, '').replace(/[\s？?。]|这首|这个|曲子|乐曲|作品|乐谱|的|是|现在|请问|有|呢/gu, '');
  const answer = (explanation: string): ParsedIntentJson => ({ commands: [], explanation, confidence: 'high', ambiguities: [], plan: [] });
  if (/^(?:什么调|什么调性|调性什么|哪个调)$/u.test(text)) return answer(`乐曲为${keyText(document, 'zh')}。`);
  const time = document.score.parts[0]!.staves[0]?.measures[0]?.attributes.find((entry) => entry.time)?.time;
  if (time && /^(?:几拍子|什么拍子|什么拍号|拍号什么)$/u.test(text)) return answer(`乐曲为 ${time.beats}/${time.beatType} 拍。`);
  const pitches = document.score.parts[0]!.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.flatMap((event) => (event.kind === 'note' ? [event.pitch] : []))))).sort((left, right) => semitone(left) - semitone(right));
  if (pitches.length > 0 && document.score.parts.length === 1 && /^(?:首歌|歌曲?|旋律)?音域(?:多少|多宽|什么)?$/u.test(text.replace(/^这/u, ''))) return answer(`音域为 ${pitchNameIn('zh', pitches[0]!)} 至 ${pitchNameIn('zh', pitches.at(-1)!)}。`);
  if (/^(?:多少|几个?)小节$/u.test(text)) return answer(`乐曲共 ${document.score.parts[0]!.staves[0]?.measures.length ?? 0} 小节。`);
  return null;
}

export function readLocalScoreQuestion(message: string, document: ScoreDocumentModel | null): ParsedIntentJson | null {
  const parts = document?.score.parts ?? [];
  if (!document || parts.length === 0 || message.length > 120) return null;
  if (/\p{Script=Han}/u.test(message)) return readChinese(message, document);
  const { hand, text: spoken } = inHands(message);
  const { from, to, text } = readBars(spoken);
  let language: Exclude<RequestLanguage, 'zh'> | null = null;
  const topics = new Set<Topic>();
  const unknown: string[] = [];
  for (const word of wordsOf(text)) {
    const asks: (typeof ASKS)[number] | undefined = language ? undefined : ASKS.find(([, words]) => words.includes(word));
    if (asks) { language = asks[0]; continue; }
    if (language && ASKS.some(([, words]) => words.includes(word))) continue;
    const topic = (Object.keys(TOPICS) as Topic[]).find((key) => isOneOf(word, TOPICS[key]));
    if (topic) { topics.add(topic); continue; }
    if (!FILLER.has(word)) unknown.push(word);
  }
  // "Höchster Ton?" has no word that asks, but a question mark.
  if (!language && (/\?\s*$/.test(message) || /^\s*(?:is there|are there|gibts?|steht|wo|where|il y a|hay)(?![\p{L}])/iu.test(message)) && !/\p{Script=Han}/u.test(message)) language = languageOf(message) as Exclude<RequestLanguage, 'zh'>;
  // "Time signature" and "key signature" are one topic each.
  if (topics.has('key')) topics.delete('meter');
  // The place of the highest note, the length at a tempo, the notes that are played at the top: one question each.
  if (topics.has('highest') || topics.has('lowest')) { topics.delete('meter'); topics.delete('notes'); }
  if (topics.has('duration')) topics.delete('tempo');
  if (topics.size > 1) topics.delete('notes');
  if (topics.size === 0 && from !== null && from === to && /(?<![\p{L}])(?:was steht|what['’]?s in|what is in)(?![\p{L}])/iu.test(message)) topics.add('notes');
  // "How do I play bar 3" does not ask which notes stand there.
  if (topics.has('notes') && /(?<![\p{L}])(?:wie|how|comment|c[oó]mo|warum|why|pourquoi)(?![\p{L}])/iu.test(message)) return null;
  if (!language || topics.size !== 1) return null;
  const topic = [...topics][0]!;
  // "Wie schnell ist …" asks for the tempo; "how do I make it fast" says more than that.
  const aboutPitch = topic === 'range' || topic === 'highest' || topic === 'lowest' || topic === 'notes';
  if (hand !== null && (!(aboutPitch && topic !== 'range') || !parts.some((entry) => entry.staves.length > 1))) return null;
  const part = unknown.length > 0 ? namedPart(unknown, document) : null;
  if (unknown.length === 1 && !part && aboutPitch && parts.length > 1 && isPlayerName(unknown[0]!)) {
    const names = parts.map((entry) => entry.name).filter(Boolean).join(', ');
    return { commands: [], explanation: { de: `Dieses Instrument kommt in der Partitur nicht vor. Es spielen: ${names}.`, en: `This score has no such part. Its parts: ${names}.`, fr: `Cette partition n’a pas cette partie. Parties : ${names}.`, es: `Esta partitura no tiene esa parte. Partes: ${names}.` }[language], confidence: 'high', ambiguities: [], plan: [] };
  }
  if (unknown.length > 0 && (!part || !aboutPitch)) return null;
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
  if ((topic === 'highest' || topic === 'lowest') && from === null) {
    // "The highest note of the melody" is meant for the first part, unless a player is named.
    const staves = (part ?? parts[0]!).staves;
    const notes = (hand !== null ? staves.filter((staff) => staff.staffIndex === hand) : staves.slice(0, topic === 'highest' ? 1 : undefined)).flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.flatMap((event) => (event.kind === 'note' && !event.unpitched ? [event] : [])))));
    const wanted = notes.sort((left, right) => (topic === 'highest' ? semitone(right.pitch) - semitone(left.pitch) : semitone(left.pitch) - semitone(right.pitch)) || left.measureNumber - right.measureNumber)[0];
    if (!wanted) return null;
    const who = parts.length > 1 ? ` (${(part ?? parts[0]!).name})` : '';
    const [name, bar] = [pitchNameIn(language, wanted.pitch), wanted.measureNumber];
    return answer(topic === 'highest'
      ? { de: `Der höchste Ton${who} ist ${name}, zuerst in Takt ${bar}.`, en: `The highest note${who} is ${name}, first in bar ${bar}.`, fr: `La note la plus haute${who} est ${name}, d’abord à la mesure ${bar}.`, es: `La nota más alta${who} es ${name}, primero en el compás ${bar}.` }[language]
      : { de: `Der tiefste Ton${who} ist ${name}, zuerst in Takt ${bar}.`, en: `The lowest note${who} is ${name}, first in bar ${bar}.`, fr: `La note la plus grave${who} est ${name}, d’abord à la mesure ${bar}.`, es: `La nota más grave${who} es ${name}, primero en el compás ${bar}.` }[language]);
  }
  if (topic === 'duration' && from === null) {
    const seconds = secondsOf(document);
    if (seconds === null) return null;
    const time = seconds < 60 ? { de: `${seconds} Sekunden`, en: `${seconds} seconds`, fr: `${seconds} secondes`, es: `${seconds} segundos` }[language] : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} ${language === 'de' ? 'Minuten' : 'min'}`;
    const repeats = hasRepeats(document) ? { de: ', ohne Wiederholungen', en: ', without the repeats', fr: ', sans les reprises', es: ', sin las repeticiones' }[language] : '';
    return answer({ de: `Das Stück dauert etwa ${time}${repeats}.`, en: `The piece takes about ${time}${repeats}.`, fr: `Le morceau dure environ ${time}${repeats}.`, es: `La pieza dura unos ${time}${repeats}.` }[language]);
  }
  if (topic === 'repeats' && from === null) {
    const bars = measures.filter((measure) => /repeat|backward/.test(measure.rightBarline ?? '')).map((measure) => measure.measureNumber);
    return answer(bars.length > 0
      ? { de: `Ja, Wiederholungszeichen am Ende von Takt ${bars.join(', ')}.`, en: `Yes, repeat signs at the end of bar ${bars.join(', ')}.`, fr: `Oui, reprise à la fin de la mesure ${bars.join(', ')}.`, es: `Sí, repetición al final del compás ${bars.join(', ')}.` }[language]
      : { de: 'Nein, in der Partitur steht kein Wiederholungszeichen.', en: 'No, the score has no repeat signs.', fr: 'Non, la partition n’a pas de reprise.', es: 'No, la partitura no tiene repeticiones.' }[language]);
  }
  if (topic === 'notes' && from !== null && from === to) return notesOfBar(document, part ? [part] : parts, from, hand, language) ?? null;
  if (topic === 'dynamics' && from === null && /(?<![\p{L}])(?:wo|where|erste[rns]?|first|premi[eè]re|primera?)(?![\p{L}])/iu.test(message)) {
    const first = parts.flatMap((entry) => entry.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.directions.filter((direction) => direction.kind === 'dynamics' && direction.value).map((direction) => ({ bar: measure.measureNumber, value: direction.value! })))))
      .sort((left, right) => left.bar - right.bar)[0];
    return answer(first
      ? { de: `Die erste Dynamik ist ${first.value} in Takt ${first.bar}.`, en: `The first dynamic is ${first.value} in bar ${first.bar}.`, fr: `La première nuance est ${first.value}, mesure ${first.bar}.`, es: `La primera dinámica es ${first.value}, en el compás ${first.bar}.` }[language]
      : { de: 'In der Partitur steht keine Dynamik.', en: 'The score has no dynamics.', fr: 'La partition n’a pas de nuances.', es: 'La partitura no tiene dinámica.' }[language]);
  }
  if (topic === 'dynamics' && from !== null && from === to) {
    const marks = parts.flatMap((entry) => entry.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.directions.filter((direction) => direction.kind === 'dynamics' && direction.value).map((direction) => ({ bar: measure.measureNumber, value: direction.value!, part: entry.name })))));
    const here = marks.filter((mark) => mark.bar === from);
    const list = (entries: typeof marks) => [...new Set(entries.map((mark) => (parts.length > 1 ? `${mark.value} (${mark.part})` : mark.value)))].join(', ');
    if (here.length > 0) return answer({ de: `In Takt ${from} steht ${list(here)}.`, en: `Bar ${from} has ${list(here)}.`, fr: `Mesure ${from} : ${list(here)}.`, es: `Compás ${from}: ${list(here)}.` }[language]);
    if (from > (measures.at(-1)?.measureNumber ?? 0)) return null;
    const before = marks.filter((mark) => mark.bar < from);
    const lastBar = Math.max(...before.map((mark) => mark.bar));
    const valid = before.length > 0 ? list(before.filter((mark) => mark.bar === lastBar)) : '';
    return answer({
      de: `In Takt ${from} steht keine Dynamik${valid ? `; es gilt ${valid} aus Takt ${lastBar}` : ''}.`, en: `Bar ${from} has no dynamic${valid ? `; ${valid} from bar ${lastBar} still holds` : ''}.`,
      fr: `La mesure ${from} n’a pas de nuance${valid ? ` ; ${valid} de la mesure ${lastBar} reste valable` : ''}.`, es: `El compás ${from} no tiene dinámica${valid ? `; sigue valiendo ${valid} del compás ${lastBar}` : ''}.`,
    }[language]);
  }
  if (topic === 'range') {
    const wanted = part ? [part] : parts;
    const lines = wanted.flatMap((entry) => {
      const notes = entry.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.flatMap((event) => (event.kind === 'note' && !event.unpitched ? [event] : [])))))
        .sort((left, right) => semitone(left.pitch) - semitone(right.pitch));
      const low = notes[0];
      const high = notes.at(-1);
      if (!low || !high) return [];
      const [bar, upTo] = { de: ['Takt', 'bis'], en: ['bar', 'to'], fr: ['mesure', 'à'], es: ['compás', 'a'] }[language!] as [string, string];
      return [`${entry.name ?? ''}: ${pitchNameIn(language!, low.pitch)} (${bar} ${low.measureNumber}) ${upTo} ${pitchNameIn(language!, high.pitch)} (${bar} ${high.measureNumber})`];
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
