import { INSTRUMENT_DEFINITIONS, KEY_SIGNATURE_OPTIONS, createDefaultNewScoreDraft, type NewScoreDraft } from '@/lib/new-score';
import { ActionRefused, numberArg, textArg } from '@/src/nex-note/agent/live-action';

const MOST_INSTRUMENTS = 60;
const BEAT_TYPES = [1, 2, 4, 8, 16];
const plain = (value: string) => value.toLowerCase().replace(/♯/g, '#').replace(/♭/g, 'b').replace(/[^a-z0-9#]+/g, ' ').trim();

function instrumentId(wanted: unknown) {
  const text = plain(String(wanted ?? ''));
  const found = INSTRUMENT_DEFINITIONS.find((entry) => plain(entry.id) === text || plain(entry.name) === text);
  if (!found) {
    throw new ActionRefused(`Nex Note has no instrument "${String(wanted).slice(0, 60)}". It has: ${INSTRUMENT_DEFINITIONS.map((entry) => entry.id).join(', ')}.`);
  }
  return found.id;
}

/** "Bb major", "f# minor" or the id of the dialog ("b-flat-major"). */
function keyId(wanted: string) {
  const [, step, accidental, mode] = /^([a-g])\s*(#|b| sharp| flat)?\s*(major|minor)?$/.exec(plain(wanted)) ?? [];
  const sign = accidental === '#' || accidental === ' sharp' ? '-sharp' : accidental ? '-flat' : '';
  const id = `${step}${sign}-${mode ?? 'major'}`;
  if (!step || !KEY_SIGNATURE_OPTIONS.some((option) => option.id === id)) {
    throw new ActionRefused(`Nex Note has no key "${wanted.slice(0, 40)}". Examples: "D major", "Bb major", "F# minor".`);
  }
  return id;
}

function meter(value: string, name: string) {
  const [, beats, beatType] = /^(\d{1,2})\/(\d{1,2})$/.exec(value) ?? [];
  if (!beats || Number(beats) < 1 || Number(beats) > 32 || !BEAT_TYPES.includes(Number(beatType))) {
    throw new ActionRefused(`${name} must look like "3/4", with 1, 2, 4, 8 or 16 below.`);
  }
  return { beats: Number(beats), beatType: Number(beatType) };
}

/** What an agent wants written on the first page, as the New Score dialog would have it. */
export function readNewScoreDraft(args: Record<string, unknown>): NewScoreDraft {
  const draft = createDefaultNewScoreDraft();
  const instruments = Array.isArray(args.instruments) ? args.instruments : [];
  if (instruments.length === 0 || instruments.length > MOST_INSTRUMENTS) throw new ActionRefused(`instruments needs 1 to ${MOST_INSTRUMENTS} entries.`);
  draft.instrumentIds = instruments.map(instrumentId);
  for (const field of ['title', 'subtitle', 'composer', 'lyricist', 'copyright'] as const) draft[field] = textArg(args, field);
  if (!draft.title) throw new ActionRefused('title is required.');
  const key = textArg(args, 'key');
  if (key) draft.keySignatureId = keyId(key);
  const time = textArg(args, 'timeSignature');
  if (time) {
    const { beats, beatType } = meter(time, 'timeSignature');
    draft.timeBeats = beats;
    draft.timeBeatType = beatType;
  }
  const pickup = textArg(args, 'pickup');
  if (pickup) {
    const length = meter(pickup, 'pickup');
    if (length.beats / length.beatType >= draft.timeBeats / draft.timeBeatType) throw new ActionRefused('pickup must be shorter than a bar.');
    draft.pickup = { enabled: true, ...length };
  }
  draft.measureCount = Math.round(numberArg(args, 'measures', 1, 256) ?? draft.measureCount);
  const tempo = numberArg(args, 'tempo', 20, 320);
  if (tempo !== undefined) draft.tempo = { ...draft.tempo, bpm: Math.round(tempo), showMarking: true };
  return draft;
}
