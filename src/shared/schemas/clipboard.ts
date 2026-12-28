import type { ArpeggioMark, DirectionNode, GlissandoLine, GraceNoteLink, LyricLine, SlurSpan, TimedEvent, TremoloSpan, TupletSpan } from '@/src/score-core/model/types';

export interface ClipboardLaneIdentifier {
  sourceStaffIndex: number;
  sourceVoiceId: number;
}

export interface ClipboardTargetOffset {
  measureNumber: number;
  timestampNum: number;
  timestampDen: number;
}

export interface ClipboardAbsoluteEvent extends ClipboardLaneIdentifier {
  absStart: number;
  event: TimedEvent;
}

export interface ClipboardTimedDirection {
  sourceStaffIndex: number;
  absStart: number;
  direction: DirectionNode;
}

export interface ScoreClipboardPayload {
  kind: 'score-content';
  version: 1;
  sourceDivisions?: number;
  /** Written-to-sounding transposition of the part the content was copied from (MusicXML `<transpose>`). */
  sourceTranspose?: { chromatic: number; diatonic: number };
  /** The written key the music was copied from, in fifths. */
  sourceKey?: number;
  /** The meter the music was copied from. */
  sourceTime?: { beats: number; beatType: number };
  tuplets?: TupletSpan[];
  graceNotes?: GraceNoteLink[];
  durationDivisions: number;
  lanes: ClipboardLaneIdentifier[];
  timeline: ClipboardAbsoluteEvent[];
  noteSpanners: SlurSpan[];
  timedDirections: ClipboardTimedDirection[];
  /** What else hangs on the copied notes. */
  marks?: {
    lyricLines: LyricLine[];
    glissandos: GlissandoLine[];
    tremolos: TremoloSpan[];
    arpeggios: ArpeggioMark[];
    fermataEventIds: string[];
  };
  /** Strings and frets of music copied from a tablature, by the id of the note. */
  fingerings?: Record<string, NonNullable<Extract<TimedEvent, { kind: 'note' }>['guitar']>>;
  /** The same stretch of the instruments below, by their distance from the first one. */
  below?: Array<{ distance: number; content: ScoreClipboardPayload }>;
}
