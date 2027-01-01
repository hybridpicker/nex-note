import commandFields from '@/src/nex-note/agent/command-fields.json';
import { ARTICULATION_WORDS, MusicTextProblem, WRITE_MUSIC, countFraction, musicToCommands } from '@/src/nex-note/agent/write-music';
import { isTabStaff } from '@/src/score-core/guitar-octave';
import { chordSymbolProblem } from '@/src/musicxml-adapter/chord-symbol';
import { executeCoreCommands, supportsCoreExecution } from '@/src/score-core/commands/core-command-executor';
import { getEffectiveMeasureTimingFromStaff } from '@/src/score-core/measure-timing';
import type { PartNode, ScoreDocumentModel, StaffNode } from '@/src/score-core/model/types';
import { normalizeScoreDocument } from '@/src/score-core/normalize/normalize-score-document';
import { CommandValidationError } from '@/src/shared/errors/command-errors';
import { normalizeScoreCommand, type ValidatedScoreCommand } from '@/src/shared/schemas/score-command';

/**
 * The editor sends commands it has made itself, and the executor passes over what does not fit. An agent writes them by
 * hand: each is checked here against the score as the ones before leave it, and the agent hears what is wrong, where, and
 * what to do. Nothing of a list goes on while one of its commands is wrong.
 */

/** Trying a command copies the score. In a long score with many commands the rest is read, but not tried one by one. */
const TRIAL_MS = 6_000;
const MOST_PROBLEMS = 12;

const WRITE_MUSIC_FIELDS = ['corePartId', 'measureNumber', 'music', 'staffIndex', 'voiceId'];
const FIELDS: Record<string, string[]> = { ...commandFields, [WRITE_MUSIC]: WRITE_MUSIC_FIELDS };
const ENVELOPE = new Set(['type', 'schemaVersion', 'category', 'target', 'payload']);
const LENGTHS = ['breve', 'whole', 'half', 'quarter', 'eighth', '16th', '32nd', '64th', '128th'];
const DYNAMICS = ['pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'ffff', 'sf', 'sfz', 'sffz', 'fz', 'fp', 'sfp', 'rf', 'rfz', 'n'];
/** These make music at a place where no note need begin. */
const NEEDS_NO_NOTE = new Set(['insertNoteAt', 'insertRestAt', 'insertNote', 'insertRest', 'addDynamic', 'replaceMidiPassage', 'clearMeasureVoice', 'editRhythm', 'fillSlashMeasure', WRITE_MUSIC]);
/** These may name a voice that has nothing in the bar so far. */
const MAKES_VOICE = new Set(['insertNoteAt', 'insertRestAt', 'replaceMidiPassage', 'fillSlashMeasure', WRITE_MUSIC]);

export interface CommandProblem { command: number; type: string; problem: string }
export interface CheckedCommands {
  commands: ValidatedScoreCommand[];
  problems: CommandProblem[];
  /** Commands that leave the score as it is. */
  withoutEffect: CommandProblem[];
}

type Plain = Record<string, unknown>;

function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}

/** Names other programs and models use for what a command here does. */
const ALSO_CALLED: Record<string, string[]> = {
  addnote: [WRITE_MUSIC, 'insertNoteAt'], addnotes: [WRITE_MUSIC], insertnotes: [WRITE_MUSIC], writenotes: [WRITE_MUSIC], replacenotes: [WRITE_MUSIC], replacemeasure: [WRITE_MUSIC], setmeasure: [WRITE_MUSIC], writemeasure: [WRITE_MUSIC], addchord: ['setHarmonyAt', 'addChords', WRITE_MUSIC],
  addrest: [WRITE_MUSIC, 'insertRestAt'], transpose: ['transposeByInterval', 'transposeRangeChromatic'], addmeasure: ['insertMeasureAfter'], addmeasures: ['insertMeasureAfter'], removemeasure: ['deleteMeasure'], removenote: ['deleteNote'],
  addinstrument: ['arrangeParts'], addpart: ['arrangeParts'], removepart: ['arrangeParts'], deletepart: ['arrangeParts'], addlyrics: [WRITE_MUSIC, 'setLyricLine'], addarticulation: ['toggleArticulation'], addslur: ['toggleSlur'], addtie: ['toggleTie'],
  addtext: ['addWords'], addcrescendo: ['addWedge'], addhairpin: ['addWedge'], settempotext: ['addTempoText'], setkeysignature: ['setKey'], addrepeat: ['addStartRepeat', 'addEndRepeat'], setdynamic: ['addDynamic'], adddynamics: ['addDynamic'],
};

/** The names an agent may have meant, the likeliest first. */
function closest(wanted: string, names: readonly string[], most = 3) {
  const wordsOf = (name: string) => name.replace(/([A-Z])/g, ' $1').toLowerCase().split(/[\s_-]+/).filter(Boolean);
  const words = wordsOf(wanted);
  return names
    .map((name) => {
      const own = wordsOf(name);
      const shared = words.filter((word) => own.includes(word)).length;
      const far = distance(wanted.toLowerCase(), name.toLowerCase());
      return { name, shared, far, near: far <= Math.max(2, Math.floor(name.length / 4)) };
    })
    .filter((entry) => entry.near || entry.shared > 0)
    .sort((a, b) => Number(b.near) - Number(a.near) || b.shared - a.shared || a.far - b.far)
    .slice(0, most)
    .map((entry) => entry.name);
}
const orOf = (names: string[]) => names.map((name) => `"${name}"`).join(' or ');

class Problem extends Error {}
const describePart = (part: PartNode) => `"${part.id}" (${part.name || part.instrumentName || 'no name'})`;

/** By its id in the document or in the file, or by a name that only one part has. */
function findPart(document: ScoreDocumentModel, wanted: unknown) {
  const { parts } = document.score;
  const text = String(wanted);
  const named = parts.filter((part) => part.name?.trim().toLowerCase() === text.trim().toLowerCase());
  const part = parts.find((entry) => entry.id === text || entry.sourcePartId === text) ?? (named.length === 1 ? named[0] : undefined);
  if (!part) throw new Problem(`The score has no part "${text.slice(0, 60)}". Its parts: ${parts.map(describePart).join(', ')}.`);
  return part;
}

function checkFields(type: string, command: Plain) {
  const known = FIELDS[type]!;
  for (const field of Object.keys(command)) {
    if (ENVELOPE.has(field) || known.includes(field)) continue;
    const meant = closest(field, known, 2);
    throw new Problem(`${type} has no field "${field}".${meant.length ? ` Meant: ${orOf(meant)}?` : ''} ${known.length ? `It takes: ${known.filter((name) => !['coreMeasureId', 'isRest'].includes(name)).join(', ')}.` : 'It takes none.'}`);
  }
}

function checkWord(command: Plain, field: string, words: readonly string[]) {
  const value = command[field];
  if (value === undefined || value === null || words.includes(String(value))) return;
  const meant = closest(String(value), words, 1);
  throw new Problem(`${field} "${String(value).slice(0, 40)}" is not known.${meant.length ? ` Meant: ${orOf(meant)}?` : ''} Possible: ${words.join(', ')}.`);
}

function onsetsOf(staff: StaffNode, measureNumber: number, voiceId: number) {
  const voice = staff.measures.find((measure) => measure.measureNumber === measureNumber)?.voices.find((entry) => entry.voiceId === voiceId);
  return [...new Set((voice?.events ?? []).filter((event) => !event.gap).map((event) => countFraction(event.timestampNum, event.timestampDen)))];
}

/** One note position: the part, the bar, the staff, the voice, and what begins there. */
function checkPlace(document: ScoreDocumentModel, type: string, place: Plain, fallbackPart?: PartNode) {
  const { parts } = document.score;
  const part = place.corePartId != null ? findPart(document, place.corePartId) : fallbackPart ?? parts[0]!;
  if (place.corePartId != null) place.corePartId = part.id;
  const staff = place.staffIndex == null ? part.staves[0]! : part.staves.find((entry) => entry.staffIndex === place.staffIndex);
  if (!staff) throw new Problem(`${describePart(part)} has no staff ${String(place.staffIndex)}. It has: ${part.staves.map((entry) => entry.staffIndex).join(', ')}.`);
  const measure = staff.measures.find((entry) => entry.measureNumber === place.measureNumber);
  if (!measure || typeof place.voiceId !== 'number') return;
  if (!measure.voices.some((voice) => voice.voiceId === place.voiceId) && !MAKES_VOICE.has(type)) {
    throw new Problem(`Bar ${measure.measureNumber} has no voice ${place.voiceId} on staff ${staff.staffIndex} of ${describePart(part)}. It has: ${measure.voices.map((voice) => voice.voiceId).join(', ')}.`);
  }
  const num = place.timestampNum ?? place.startTimestampNum;
  const den = place.timestampDen ?? place.startTimestampDen;
  const timing = getEffectiveMeasureTimingFromStaff(staff, { measureNumber: measure.measureNumber });
  if (timing && typeof num === 'number' && typeof den === 'number' && den > 0 && num / den > timing.durationDivisions / (timing.divisions * 4) - 1e-9) {
    throw new Problem(`Bar ${measure.measureNumber} is ${countFraction(timing.durationDivisions, timing.divisions * 4)} long, so nothing can begin at ${countFraction(num, den)}. Beat 1 is 0/4, beat 2 is 1/4.`);
  }
  if (NEEDS_NO_NOTE.has(type) || place.coreEntityId != null || typeof num !== 'number' || typeof den !== 'number' || den <= 0) return;
  const onsets = onsetsOf(staff, measure.measureNumber, place.voiceId);
  if (!onsets.includes(countFraction(num, den))) {
    throw new Problem(`Nothing begins at ${countFraction(num, den)} in bar ${measure.measureNumber}, staff ${staff.staffIndex}, voice ${place.voiceId} of ${describePart(part)}. Notes and rests begin at: ${onsets.join(', ')}.`);
  }
}

const NUMBERS = /(^|[a-z])(MeasureNumber|measureNumber|staffIndex|voiceId|imestampNum|imestampDen|octave|alter|semitones|fifths|bpm|beats|beatType|verseNumber|chromatic|diatonic|fret|ratio|repeatCount)$/;
const MEASURE_FIELDS = ['measureNumber', 'startMeasureNumber', 'endMeasureNumber', 'stopMeasureNumber'];

function checkBars(document: ScoreDocumentModel, place: Plain) {
  const measures = document.score.parts[0]?.staves[0]?.measures ?? [];
  for (const field of MEASURE_FIELDS) {
    const value = place[field];
    if (typeof value !== 'number' || measures.some((measure) => measure.measureNumber === value)) continue;
    throw new Problem(`The score has no bar ${value} (${field}). Its bars are ${measures[0]?.measureNumber} to ${measures.at(-1)?.measureNumber}.`);
  }
}

/** "1:G,2:D": the bars stand inside the text. */
function checkChordBars(document: ScoreDocumentModel, chords: string) {
  for (const segment of chords.split(',').map((entry) => entry.trim()).filter(Boolean)) {
    const [, bar, chord] = /^(\d+)\s*:\s*(\S.*)$/.exec(segment) ?? [];
    if (!bar || !chord) throw new Problem(`"${segment.slice(0, 40)}" is no chord with its bar. Write "1:G,2:D"; two in one bar are "1:G,1:C".`);
    checkBars(document, { measureNumber: Number(bar) });
    const problem = chordSymbolProblem(chord);
    if (problem) throw new Problem(problem);
  }
}

const isPlain = (value: unknown): value is Plain => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Smaller models write "measureNumber":"5". Only for fields that are numbers, and nothing else is guessed. */
function numbersFromText(place: Plain) {
  for (const [field, value] of Object.entries(place)) {
    if (isPlain(value)) numbersFromText(value);
    else if (NUMBERS.test(field) && typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) place[field] = Number(value);
  }
}

/** The command as the executor wants it, or a `Problem`. The ids of parts may be given in either form. */
function readCommand(document: ScoreDocumentModel, input: unknown): ValidatedScoreCommand[] {
  if (!isPlain(input) || typeof input.type !== 'string') throw new Problem('A command is an object with a "type", for example {"type":"setTitle","title":"Waltz"}.');
  const command = structuredClone(input);
  numbersFromText(command);
  const type = input.type;
  if (!Object.hasOwn(FIELDS, type)) {
    const meant = ALSO_CALLED[type.replace(/[^a-z]/gi, '').toLowerCase()] ?? closest(type, Object.keys(FIELDS));
    throw new Problem(`There is no command "${type.slice(0, 60)}".${meant.length ? ` Meant: ${orOf(meant)}?` : ''} describe_score_commands lists them all.`);
  }
  const fields = FIELDS[type]!;
  const { parts } = document.score;
  // One name for both: an agent should not have to know which command says partId and which corePartId.
  if (command.partId != null && !fields.includes('partId') && fields.includes('corePartId')) { command.corePartId ??= command.partId; delete command.partId; }
  if (command.corePartId != null && !fields.includes('corePartId') && fields.includes('partId')) { command.partId ??= command.corePartId; delete command.corePartId; }
  checkFields(type, command);

  if (typeof command.step === 'string') {
    command.step = command.step.toUpperCase();
    if (!/^[A-G]$/.test(command.step as string)) throw new Problem(`step is a letter from A to G, not "${String(input.step).slice(0, 20)}". A sharp is "alter":1, a flat "alter":-1.`);
  }
  if (command.articulation === 'marcato') command.articulation = 'strong-accent';
  checkWord(command, 'articulation', [...ARTICULATION_WORDS, 'fermata']);
  checkWord(command, 'dynamic', DYNAMICS);
  checkWord(command, 'durationType', LENGTHS);

  if (type === 'addChords' && typeof command.chords === 'string') checkChordBars(document, command.chords);

  const places = [command, command.stopLocator, command.start, command.stop, isPlain(command.range) ? command.range.start : null, isPlain(command.range) ? command.range.end : null].filter(isPlain);
  places.forEach((place) => checkBars(document, place));
  // partId is the id in the file: some commands know no other.
  if (command.partId != null) command.partId = findPart(document, command.partId).sourcePartId;
  for (const list of [command.parts, command.staves]) {
    if (Array.isArray(list)) for (const entry of list) if (isPlain(entry) && entry.partId != null) entry.partId = findPart(document, entry.partId).sourcePartId;
  }
  // Without a part this command would write the symbol into every part; addChords has the better rule: once in the score.
  if (type === 'setHarmonyAt' && command.corePartId == null && parts.length > 1) {
    const hosts = parts.filter((part) => part.staves.some((staff) => staff.measures.some((measure) => measure.directions.some((direction) => direction.kind === 'harmony'))));
    if (hosts.length < 2) command.corePartId = (hosts[0] ?? parts[0]!).id;
  }
  const own = command.corePartId != null ? findPart(document, command.corePartId) : undefined;
  const atNote = typeof command.voiceId === 'number' || (typeof command.startTimestampNum === 'number' && command.system !== true);
  if (parts.length > 1 && !own && fields.includes('corePartId') && atNote) {
    throw new Problem(`The score has ${parts.length} parts. Say which with "corePartId": ${parts.map(describePart).join(', ')}.`);
  }
  if (type === WRITE_MUSIC) {
    for (const field of ['measureNumber', 'staffIndex', 'voiceId']) if (!Number.isInteger(command[field])) throw new Problem(`${field} must be a whole number.`);
    if (typeof command.music !== 'string' || !command.music.trim()) throw new Problem('music must be a text such as "quarter C5, quarter D5, half E5 | whole-bar rest".');
  }
  places.forEach((place) => checkPlace(document, type, place, own));
  if (Array.isArray(command.eventIds)) {
    const known = new Set(parts.flatMap((part) => part.staves.flatMap((staff) => staff.measures.flatMap((measure) => measure.voices.flatMap((voice) => voice.events.map((event) => event.id))))));
    const unknown = command.eventIds.filter((id) => !known.has(String(id)));
    if (unknown.length || !command.eventIds.length) throw new Problem(`${unknown.length ? `The score has no note with the id ${unknown.slice(0, 3).map(String).join(', ')}` : 'eventIds is empty'}. Take the ids in [ ] from get_measures with "withIds":true; a change can give new ids.`);
  }

  if (type === WRITE_MUSIC) {
    const part = own ?? parts[0]!;
    const notation = part.staves.find((entry) => !isTabStaff(part, entry.staffIndex));
    if (notation && isTabStaff(part, command.staffIndex as number)) {
      throw new Problem(`Staff ${String(command.staffIndex)} is the tablature of staff ${notation.staffIndex} and follows it. Write staff ${notation.staffIndex}; "string/fret 2/3" behind a note there chooses its place on the neck.`);
    }
    const staff = part.staves.find((entry) => entry.staffIndex === command.staffIndex)!;
    try {
      return musicToCommands(command.music as string, { document, part, staff, measureNumber: command.measureNumber as number, voiceId: command.voiceId as number }).map(normalizeScoreCommand);
    } catch (error) {
      if (error instanceof MusicTextProblem) throw new Problem(error.message);
      throw error;
    }
  }
  try {
    return [normalizeScoreCommand(command)];
  } catch (error) {
    if (error instanceof CommandValidationError) throw new Problem(`${[...new Set(error.issues)].join('; ') || error.message}.`);
    throw error;
  }
}

/** The music and everything about it. What only numbers it, or changes with every run, is left out. */
function contentOf(document: ScoreDocumentModel) {
  return JSON.stringify({ ...document, index: null, revision: 0, fermataEventIds: [...document.fermataEventIds] });
}

/** Reads every command and tries them one after the other, so that a number can be put to what goes wrong. */
export function checkCommands(baseline: ScoreDocumentModel, inputs: unknown[]): CheckedCommands {
  const checked: CheckedCommands = { commands: [], problems: [], withoutEffect: [] };
  const began = performance.now();
  let document = baseline;
  let before = contentOf(document);
  let trying = true;
  // Parts and bars that a wrong command did not make: what stumbles over them later says nothing new.
  let missing: string | null = null;
  let followers = 0;
  const type = (input: unknown) => (isPlain(input) ? input.type : undefined);
  const noteMissing = (input: unknown) => { if (['arrangeParts', 'insertMeasureAfter', 'splitMeasure'].includes(String(type(input)))) missing ??= String(type(input)); };
  inputs.forEach((input, index) => {
    const says = (problem: string): CommandProblem => ({ command: index + 1, type: isPlain(input) && typeof input.type === 'string' ? input.type.slice(0, 60) : 'unknown', problem });
    if (checked.problems.length >= MOST_PROBLEMS) return;
    let commands: ValidatedScoreCommand[];
    try {
      commands = readCommand(document, input);
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      if (missing && /^The score has no (part|bar) /.test(error.message)) { followers += 1; return; }
      checked.problems.push(says(error.message));
      noteMissing(input);
      return;
    }
    checked.commands.push(...commands);
    if (!trying || !commands.every(supportsCoreExecution)) return;
    const tried = executeCoreCommands(document, commands);
    const refused = tried.diagnostics.filter((finding) => finding.code.endsWith('_rejected'));
    if (refused.length) {
      const way = type(input) === 'arrangeParts' && refused.some((finding) => finding.message.includes('music on the others'))
        ? ' Empty that staff with clearMeasureVoice before, or leave partId out: {"instrumentId":"violin"} alone is a new, empty part, and writeMusic fills it.' : '';
      checked.problems.push(says(refused.map((finding) => finding.message).join(' ') + way));
      noteMissing(input);
      return;
    }
    document = normalizeScoreDocument(tried.coreDocument);
    const after = contentOf(document);
    if (after === before) checked.withoutEffect.push(says('It changes nothing: the score is like this already, or has nothing of the kind there.'));
    before = after;
    trying = performance.now() - began < TRIAL_MS;
  });
  if (followers) checked.problems.at(-1)!.problem += ` (${followers} more of the commands need the parts or bars that ${missing} would have made; they were not checked.)`;
  return checked;
}
