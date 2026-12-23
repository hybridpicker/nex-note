import { buildEffectiveMeasureTimingsFromStaff } from './measure-timing';
import { defaultBeamGroups, type BeamMeter } from './default-beams';
import type { BeamGroup, MeasureNode, ScoreDocumentModel, StaffNode, TimedEvent, VoiceNode } from './model/types';

/*
 * The document owns the beams: files without any get the default groups when they are opened, and an edit
 * regroups only the beats whose rhythm it changed. Everything else keeps the beams it had.
 */

const LEVELS: Record<string, number> = { eighth: 1, '16th': 2, '32nd': 3, '64th': 4, '128th': 5 };

interface VoiceMeter {
  divisions: number;
  meter: BeamMeter | null;
}

interface BeamContext {
  graces: Set<string>;
  tupletOf: Map<string, string>;
}

function beamContext(document: Pick<ScoreDocumentModel, 'graceNotes' | 'tuplets'>): BeamContext {
  const tupletOf = new Map<string, string>();
  for (const tuplet of document.tuplets ?? []) for (const id of tuplet.eventIds) tupletOf.set(id, tuplet.id);
  return { graces: new Set((document.graceNotes ?? []).map((link) => link.eventId)), tupletOf };
}

function mainEvents(voice: VoiceNode, graces: Set<string>) {
  return voice.events
    .filter((event) => !event.isChord && !graces.has(event.id))
    .sort((left, right) => left.timestampNum - right.timestampNum || left.id.localeCompare(right.id));
}

function defaultGroups(events: TimedEvent[], { divisions, meter }: VoiceMeter, tupletOf: Map<string, string>) {
  return defaultBeamGroups(events.map((event) => ({
    onset: event.timestampNum / divisions,
    duration: event.durationDivisions / divisions,
    level: event.kind === 'note' ? LEVELS[event.durationType ?? ''] ?? 0 : 0,
    tuplet: tupletOf.get(event.id),
  })), meter).map((group) => group.map((index) => events[index]!));
}

/** A group with its further beams: 16ths side by side share one, a lone 16th gets a hook. */
function beamsOfGroup(group: TimedEvent[], prefix: string): BeamGroup[] {
  const levels = group.map((event) => LEVELS[event.durationType ?? ''] ?? 0);
  const beams: BeamGroup[] = [];
  for (let level = 1; level <= Math.max(...levels); level += 1) {
    for (let start = 0; start < group.length; start += 1) {
      if (levels[start]! < level) continue;
      let end = start;
      while (end + 1 < group.length && levels[end + 1]! >= level) end += 1;
      const id = `${prefix}:${level}:${group[start]!.id}`;
      if (end > start) beams.push({ id, number: level, eventIds: group.slice(start, end + 1).map((event) => event.id) });
      // Alone at this level: the hook points into its own beat, that is to the note it follows.
      else if (level > 1) beams.push({ id: `${id}:hook`, number: level, eventIds: [group[start]!.id], hook: start === 0 ? 'forward' : 'backward' });
      start = end;
    }
  }
  return beams;
}

function voicePrefix(partId: string, staff: StaffNode, measure: MeasureNode, voice: VoiceNode) {
  return `beam:${partId}:${staff.staffIndex}:${measure.measureNumber}:${voice.voiceId}`;
}

/** Default beams for the whole document. */
export function addDefaultBeams(document: ScoreDocumentModel) {
  const context = beamContext(document);
  document.beams = document.score.parts.flatMap((part) => part.staves.flatMap((staff) => (
    buildEffectiveMeasureTimingsFromStaff(staff).flatMap(({ measure, divisions, timeSignature }) => measure.voices.flatMap((voice) => (
      defaultGroups(mainEvents(voice, context.graces), { divisions, meter: timeSignature }, context.tupletOf)
        .flatMap((group) => beamsOfGroup(group, voicePrefix(part.id, staff, measure, voice)))
    )))
  )));
}

/** What a note has to keep for its beams to stay: its pitch does not matter. */
function rhythmOf(event: TimedEvent, { divisions }: VoiceMeter, tupletOf: Map<string, string>) {
  return `${event.id} ${event.kind} ${event.timestampNum / divisions} ${event.durationDivisions / divisions} ${event.durationType} ${tupletOf.has(event.id)}`;
}

/** Beams after an edit: `baseline` is the document before it. */
export function rebuildBeams(document: ScoreDocumentModel, baseline: ScoreDocumentModel) {
  const context = beamContext(document);
  const former = beamContext(baseline);
  const formerBeamsOf = new Map<string, BeamGroup[]>();
  for (const beam of baseline.beams) {
    // A beam belongs to the voice of its first note; one without notes belongs to nobody.
    const first = beam.eventIds[0];
    if (first) formerBeamsOf.set(first, [...(formerBeamsOf.get(first) ?? []), beam]);
  }

  document.beams = document.score.parts.flatMap((part) => {
    const formerPart = baseline.score.parts.find((entry) => entry.id === part.id);
    return part.staves.flatMap((staff) => {
      const formerStaff = formerPart?.staves.find((entry) => entry.staffIndex === staff.staffIndex);
      const formerTimings = new Map((formerStaff ? buildEffectiveMeasureTimingsFromStaff(formerStaff) : []).map((timing) => [timing.measure.measureNumber, timing]));
      return buildEffectiveMeasureTimingsFromStaff(staff).flatMap(({ measure, divisions, timeSignature }) => {
        const formerTiming = formerTimings.get(measure.measureNumber);
        const now: VoiceMeter = { divisions, meter: timeSignature };
        const sameMeter = formerTiming && JSON.stringify(formerTiming.timeSignature) === JSON.stringify(timeSignature);
        return measure.voices.flatMap((voice) => {
          const prefix = voicePrefix(part.id, staff, measure, voice);
          const events = mainEvents(voice, context.graces);
          const groups = defaultGroups(events, now, context.tupletOf);
          const formerVoice = sameMeter ? formerTiming.measure.voices.find((entry) => entry.voiceId === voice.voiceId) : undefined;
          if (!formerVoice || !formerTiming) return groups.flatMap((group) => beamsOfGroup(group, prefix));

          const then: VoiceMeter = { divisions: formerTiming.divisions, meter: formerTiming.timeSignature };
          const formerEvents = mainEvents(formerVoice, former.graces);
          const formerBeams = formerEvents.flatMap((event) => formerBeamsOf.get(event.id) ?? []);
          const before = new Set(formerEvents.map((event) => rhythmOf(event, then, former.tupletOf)));
          const after = new Set(events.map((event) => rhythmOf(event, now, context.tupletOf)));
          const touched = [
            ...events.filter((event) => !before.has(rhythmOf(event, now, context.tupletOf))).map((event) => [event.timestampNum / divisions, (event.timestampNum + event.durationDivisions) / divisions] as const),
            ...formerEvents.filter((event) => !after.has(rhythmOf(event, then, former.tupletOf))).map((event) => [event.timestampNum / then.divisions, (event.timestampNum + event.durationDivisions) / then.divisions] as const),
          ];
          if (touched.length === 0) return formerBeams;

          // An old group and a new one can overlap: whatever shares a note with a changed group changes too.
          const span = (group: TimedEvent[], { divisions: unit }: VoiceMeter) => [group[0]!.timestampNum / unit, (group.at(-1)!.timestampNum + group.at(-1)!.durationDivisions) / unit] as const;
          const meets = ([start, end]: readonly [number, number]) => touched.some(([from, to]) => start < to - 0.001 && end > from + 0.001);
          const formerById = new Map(formerEvents.map((event) => [event.id, event]));
          const formerGroups = formerBeams.filter((beam) => beam.number === 1 && !beam.hook)
            .map((beam) => beam.eventIds.flatMap((id) => formerById.get(id) ?? [])).filter((group) => group.length > 0);
          const spans = [...groups.map((group) => span(group, now)), ...formerGroups.map((group) => span(group, then))];
          for (let grew = true; grew;) {
            grew = false;
            for (const entry of spans) {
              if (!meets(entry) || touched.some(([from, to]) => from <= entry[0] && to >= entry[1])) continue;
              touched.push(entry);
              grew = true;
            }
          }
          const keptBeams = formerBeams.filter((beam) => beam.eventIds.every((id) => {
            const event = formerById.get(id);
            return event && !meets([event.timestampNum / then.divisions, (event.timestampNum + event.durationDivisions) / then.divisions]);
          }));
          return [...keptBeams, ...groups.filter((group) => meets(span(group, now))).flatMap((group) => beamsOfGroup(group, prefix))];
        });
      });
    });
  });
}
