import { buildEffectiveMeasureTimingsFromStaff } from './measure-timing';
import { laneAcrossStaves, mergedLane } from './cross-staff';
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
    .sort((left, right) => left.timestampNum - right.timestampNum);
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

/** Whether two voices hold the same notes in the same rhythm, one by one: the usual case, for all bars but the edited one. */
function sameRhythm(now: TimedEvent[], { divisions }: VoiceMeter, tupletOf: Map<string, string>, then: TimedEvent[], { divisions: formerDivisions }: VoiceMeter, formerTupletOf: Map<string, string>) {
  return divisions === formerDivisions && now.length === then.length && now.every((event, index) => {
    const former = then[index]!;
    return event.id === former.id && event.kind === former.kind && event.timestampNum === former.timestampNum
      && event.durationDivisions === former.durationDivisions && event.durationType === former.durationType
      && tupletOf.has(event.id) === formerTupletOf.has(event.id);
  });
}

interface Placed { event: TimedEvent; staffIndex: number; partId: string; measureNumber: number; voiceId: number; rhythm: string }

function placesOf(document: ScoreDocumentModel, ids: ReadonlySet<string>, tupletOf: Map<string, string>) {
  const places = new Map<string, Placed>();
  for (const part of document.score.parts) if (part.staves.length > 1) for (const staff of part.staves) {
    if (!staff.measures.some((measure) => measure.voices.some((voice) => voice.events.some((event) => ids.has(event.id))))) continue;
    for (const { measure, divisions, timeSignature } of buildEffectiveMeasureTimingsFromStaff(staff)) for (const voice of measure.voices) for (const event of voice.events) {
      if (!ids.has(event.id)) continue;
      const rhythm = `${rhythmOf(event, { divisions, meter: timeSignature }, tupletOf)} ${measure.measureNumber} ${timeSignature?.beats}/${timeSignature?.beatType}`;
      places.set(event.id, { event, staffIndex: staff.staffIndex, partId: part.id, measureNumber: measure.measureNumber, voiceId: voice.voiceId, rhythm });
    }
  }
  return places;
}

/**
 * Beams with notes on two staves (cross-staff.ts) belong to no single staff. They stay as they were while their
 * notes keep their rhythm; the notes of one that breaks get new beams on their own staff.
 */
function beamsAcrossStaves(document: ScoreDocumentModel, baseline: ScoreDocumentModel, context: BeamContext, former: BeamContext) {
  const none = { kept: [] as BeamGroup[], held: new Set<string>(), freed: new Set<string>() };
  if (!document.score.parts.some((part) => part.staves.length > 1)) return none;
  const groups = baseline.beams.filter((beam) => beam.number === 1 && beam.eventIds.length > 1);
  const ids = new Set(groups.flatMap((beam) => beam.eventIds));
  const [now, then] = [placesOf(document, ids, context.tupletOf), placesOf(baseline, ids, former.tupletOf)];
  const spans = (beam: BeamGroup, places: Map<string, Placed>) => new Set(beam.eventIds.map((id) => places.get(id)?.staffIndex)).size > 1;
  for (const beam of groups) {
    if (!spans(beam, now) && !spans(beam, then)) continue;
    const places = beam.eventIds.flatMap((id) => now.get(id) ?? []);
    const [first] = places;
    const holds = first && places.length === beam.eventIds.length && spans(beam, now)
      && places.every((place) => place.partId === first.partId && place.measureNumber === first.measureNumber && place.voiceId === first.voiceId && place.rhythm === then.get(place.event.id)?.rhythm);
    const part = holds ? document.score.parts.find((entry) => entry.id === first.partId) : undefined;
    const lane = part && laneAcrossStaves(part, first!.measureNumber, first!.voiceId);
    // Nothing may have come between its notes.
    const line = lane ? mainEvents(mergedLane(lane), context.graces).map((event) => event.id) : [];
    const from = line.indexOf(beam.eventIds[0]!);
    if (lane && beam.eventIds.every((id, index) => line[from + index] === id)) {
      const members = new Set(beam.eventIds);
      none.kept.push(...baseline.beams.filter((entry) => entry.eventIds.every((id) => members.has(id)) && entry.eventIds.length > 0));
      beam.eventIds.forEach((id) => none.held.add(id));
    } else beam.eventIds.forEach((id) => none.freed.add(id));
  }
  return none;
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

  const across = beamsAcrossStaves(document, baseline, context, former);
  document.beams = [...across.kept, ...document.score.parts.flatMap((part) => {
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
          const own = new Set(events.map((event) => event.id));
          // A voice may have got another number, or another voice this one: its notes say which it was.
          const formerVoices = sameMeter ? formerTiming.measure.voices : [];
          const formerVoice = formerVoices.find((entry) => entry.events.some((event) => own.has(event.id) && event.kind === 'note' && !across.held.has(event.id)))
            ?? formerVoices.find((entry) => entry.voiceId === voice.voiceId);
          const defaults = () => defaultGroups(events, now, context.tupletOf).flatMap((group) => withoutHeld(group, across.held));
          if (!formerVoice || !formerTiming) return defaults().flatMap((group) => beamsOfGroup(group, prefix));

          const then: VoiceMeter = { divisions: formerTiming.divisions, meter: formerTiming.timeSignature };
          const formerEvents = mainEvents(formerVoice, former.graces);
          const formerBeams = formerEvents.flatMap((event) => formerBeamsOf.get(event.id) ?? [])
            .filter((beam) => !beam.eventIds.some((id) => across.held.has(id) || across.freed.has(id)));
          if (across.freed.size === 0 && sameRhythm(events, now, context.tupletOf, formerEvents, then, former.tupletOf)) return formerBeams;
          const before = new Set(formerEvents.map((event) => rhythmOf(event, then, former.tupletOf)));
          const after = new Set(events.map((event) => rhythmOf(event, now, context.tupletOf)));
          const touched = [
            ...events.filter((event) => !across.held.has(event.id) && (across.freed.has(event.id) || !before.has(rhythmOf(event, now, context.tupletOf)))).map((event) => [event.timestampNum / divisions, (event.timestampNum + event.durationDivisions) / divisions] as const),
            ...formerEvents.filter((event) => !across.held.has(event.id) && !after.has(rhythmOf(event, then, former.tupletOf))).map((event) => [event.timestampNum / then.divisions, (event.timestampNum + event.durationDivisions) / then.divisions] as const),
          ];
          if (touched.length === 0) return formerBeams;
          const groups = defaults();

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
  })];
}

/** What is left of a group without the notes that a beam across the staves holds. */
function withoutHeld(group: TimedEvent[], held: ReadonlySet<string>): TimedEvent[][] {
  if (!group.some((event) => held.has(event.id))) return [group];
  const pieces: TimedEvent[][] = [[]];
  for (const event of group) {
    if (held.has(event.id)) pieces.push([]);
    else pieces.at(-1)!.push(event);
  }
  return pieces.filter((piece) => piece.length > 1);
}

export type BeamMode = 'join' | 'break' | 'none' | 'auto';

/**
 * Changes the beam at one note: joined to the note before it, broken before it, taken off it, or the
 * default groups for its voice in this bar. Returns why nothing could be done, or null.
 */
export function editBeam(
  document: ScoreDocumentModel,
  target: { partId?: string; staffIndex: number; measureNumber: number; voiceId: number; position: number; mode: BeamMode },
): string | null {
  const context = beamContext(document);
  const parts = document.score.parts.filter((part) => !target.partId || part.id === target.partId || part.sourcePartId === target.partId);
  for (const part of parts) {
    const staff = part.staves.find((entry) => entry.staffIndex === target.staffIndex);
    const timing = staff && buildEffectiveMeasureTimingsFromStaff(staff).find((entry) => entry.measure.measureNumber === target.measureNumber);
    const voice = timing?.measure.voices.find((entry) => entry.voiceId === target.voiceId);
    if (!staff || !timing || !voice) continue;
    // A line on two staves is beamed as one.
    const lane = laneAcrossStaves(part, target.measureNumber, target.voiceId);
    const events = mainEvents(lane?.some((entry) => entry.staff === staff) ? mergedLane(lane) : voice, context.graces);
    const at = events.findIndex((event) => Math.abs(event.timestampNum / (timing.divisions * 4) - target.position) < 1e-6);
    if (at < 0) continue;
    const event = events[at]!;
    const beamable = (entry: TimedEvent | undefined) => entry?.kind === 'note' && Boolean(LEVELS[entry.durationType ?? '']);
    if (!beamable(event)) return 'Only eighth notes and shorter ones have beams.';

    const ids = new Set(events.map((entry) => entry.id));
    const own = document.beams.filter((beam) => beam.eventIds.some((id) => ids.has(id)));
    const byId = new Map(events.map((entry) => [entry.id, entry]));
    let groups = own.filter((beam) => beam.number === 1).map((beam) => beam.eventIds.flatMap((id) => byId.get(id) ?? []));
    const groupOf = (entry: TimedEvent) => groups.find((group) => group.includes(entry)) ?? [entry];
    const group = groupOf(event);
    const place = group.indexOf(event);
    if (target.mode === 'auto') {
      groups = defaultGroups(events, { divisions: timing.divisions, meter: timing.timeSignature }, context.tupletOf);
    } else if (target.mode === 'join') {
      const before = events[at - 1];
      if (!beamable(before) || before!.timestampNum + before!.durationDivisions < event.timestampNum) return 'There is no eighth note or shorter one right before this note in the bar.';
      if (place > 0) return 'This note is joined to the one before it already.';
      groups = [...groups.filter((entry) => entry !== group && entry !== groupOf(before!)), [...groupOf(before!), ...group]];
    } else {
      if (group.length < 2 || (target.mode === 'break' && place === 0)) return target.mode === 'break' ? 'There is no beam between this note and the one before it.' : 'This note has no beam.';
      groups = [...groups.filter((entry) => entry !== group), group.slice(0, place), group.slice(target.mode === 'break' ? place : place + 1)];
    }
    const prefix = voicePrefix(part.id, staff, timing.measure, voice);
    document.beams = [
      ...document.beams.filter((beam) => !own.includes(beam)),
      ...groups.filter((entry) => entry.length > 1).sort((left, right) => left[0]!.timestampNum - right[0]!.timestampNum).flatMap((entry) => beamsOfGroup(entry, prefix)),
    ];
    return null;
  }
  return 'The note was not found.';
}
