'use client';

import { chordSymbolProblem } from '@/src/musicxml-adapter/chord-symbol';
import { renameBars, shownBar } from '@/src/score-core/bar-numbers';
import { atOneOnset } from '@/src/score-input/selection-onset';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import InlineEntryPopover, { type InlineEntryAdvance } from '@/components/InlineEntryPopover';
import { firstOfEachStaff, type SelectedNote } from '@/hooks/useNoteEditor';
import { useI18n, type TranslationKey } from '@/lib/i18n';
import { findEventReference } from '@/src/score-core/query/note-editor';
import { pitchToMidi } from '@/src/shared/music/accidentals';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import type { ScoreMark } from '@/src/render-bridge/osmd/drawn-marks';
import { capoFret } from '@/src/score-core/capo';
import { lyricSyllabic, parseInlineEntry, type InlineEntryKind } from '@/src/score-input/inline-entry';
import {
  chordNeighbour, endOfEvent, firstFreeVerse, lyricAt, lyricNeighbour, type EntryPosition,
} from '@/src/score-input/inline-entry-navigation';
import { describePosition } from '@/src/score-input/position-label';
import type { ScoreCommand } from '@/src/shared/schemas/score-command';

/*
 * Host of the inline-entry popover (K4 to K6 in docs/note-entry-mastery-ledger.md): it knows where the
 * popover stands in the score, what a commit writes and where the popover goes next. The score editor
 * supplies the geometry (`place`) and the two ways into the document.
 */

export type InlineEntryFlowKind = 'chord' | 'lyrics' | InlineEntryKind;

export interface InlineEntryRequest {
  kind: InlineEntryFlowKind;
  /** A new number for every request, also for the same kind. */
  serial: number;
  /** Open at this position instead of the selection (a click on an existing chord symbol). */
  at?: { note: SelectedNote; left: number; top: number; value: string; verse?: number; mark?: ScoreMark };
}

interface InlineEntryHostProps {
  request: InlineEntryRequest | null;
  coreDocument: ScoreDocumentModel | null;
  selectedNote: SelectedNote | null;
  selectedNotes: SelectedNote[];
  /** Left and top of the popover for a position, in the overlay layer; null when it is not rendered. */
  place: (position: EntryPosition, below: boolean) => { left: number; top: number } | null;
  onSetChordSymbol?: (value: string, targetNote?: SelectedNote | null) => void | boolean;
  onApplyInlineEntry?: (commands: ScoreCommand[]) => { ok: boolean; message?: string };
  onClose: (reason?: 'key' | 'outside') => void;
}

interface OpenEntry {
  kind: InlineEntryFlowKind;
  position: EntryPosition;
  left: number;
  top: number;
  value: string;
  rangeEnd: EntryPosition | null;
  /** The text of the score that is changed; without it a new one is written. */
  mark?: ScoreMark;
  /** The first selected event of every other staff. */
  otherStaves?: EntryPosition[];
  verse: number;
  /** The syllable before ended with a hyphen. */
  lyricContinues: boolean;
  /** The syllable before was made to end or to go on, so that this one has another place in the word. */
  wordChanged?: boolean;
  /** A melisma line is open: where it started and the last note the entry passed with `_`. */
  melisma: { start: EntryPosition; startText: string; startSyllabic: 'single' | 'begin' | 'middle' | 'end'; last: EntryPosition | null } | null;
  /** The syllable under the last note is written: there is nowhere to go on to. */
  ended?: boolean;
  step: number;
}

const BELOW: ReadonlySet<InlineEntryFlowKind> = new Set<InlineEntryFlowKind>(['lyrics', 'dynamic', 'expression']);

function toPosition(note: SelectedNote): EntryPosition {
  return {
    corePartId: note.corePartId ?? null,
    staffIndex: note.staffIndex,
    voiceId: note.voiceId,
    measureNumber: note.measureNumber,
    coreMeasureId: note.coreMeasureId ?? null,
    timestampNum: note.timestampNum,
    timestampDen: note.timestampDen,
    coreEntityId: note.coreEntityId ?? null,
    isRest: note.isRest,
  };
}

function toLocator(position: EntryPosition) {
  return {
    coreEntityId: position.coreEntityId ?? undefined,
    coreMeasureId: position.coreMeasureId ?? undefined,
    corePartId: position.corePartId ?? undefined,
    measureNumber: position.measureNumber,
    staffIndex: position.staffIndex,
    voiceId: position.voiceId,
    timestampNum: position.timestampNum,
    timestampDen: position.timestampDen,
  };
}

function toSelectedNote(position: EntryPosition): SelectedNote {
  return {
    coreEntityId: position.coreEntityId ?? null,
    coreMeasureId: position.coreMeasureId ?? null,
    corePartId: position.corePartId ?? null,
    measureNumber: position.measureNumber,
    staffIndex: position.staffIndex,
    voiceId: position.voiceId,
    timestampNum: position.timestampNum,
    timestampDen: position.timestampDen,
    step: 'C',
    octave: 4,
    alter: 0,
    isRest: position.isRest ?? true,
    graphicalNote: null,
  };
}

function harmonyDirectionAt(document: ScoreDocumentModel | null, position: EntryPosition) {
  if (!document) return null;
  for (const part of document.score.parts) {
    const wanted = position.corePartId?.replace(/^part:/, '') ?? null;
    if (wanted && part.id.replace(/^part:/, '') !== wanted && part.sourcePartId !== wanted) continue;
    for (const staff of part.staves) {
      const measure = staff.measures.find((entry) => entry.measureNumber === position.measureNumber);
      const harmony = measure?.directions.find((direction) => (
        direction.kind === 'harmony'
        && (direction.timestampNum ?? 0) * position.timestampDen === position.timestampNum * Math.max(direction.timestampDen ?? 1, 1)
      ));
      if (harmony?.value) return { harmony, corePartId: part.id };
    }
  }
  return null;
}

const harmonyAt = (document: ScoreDocumentModel | null, position: EntryPosition) => harmonyDirectionAt(document, position)?.harmony.value ?? '';

/** The fingers written at a note or chord, from its lowest note up. */
function fingeringAt(document: ScoreDocumentModel | null, position: EntryPosition) {
  const found = document && position.coreEntityId ? findEventReference(document, position as never) : null;
  if (!found) return '';
  const { event, voice } = found;
  const fingers = voice.events.filter((entry) => entry.kind === 'note' && entry.durationDivisions > 0 && entry.timestampNum * event.timestampDen === event.timestampNum * entry.timestampDen)
    .sort((left, right) => (left.kind === 'note' && right.kind === 'note' ? pitchToMidi(left.pitch) - pitchToMidi(right.pitch) : 0))
    .map((entry) => /<fingering[^>]*>([^<]*)</.exec(entry.preservedXml?.notationChildren?.join('') ?? '')?.[1] ?? '');
  return fingers.some(Boolean) ? fingers.join(',').replace(/,+$/, '') : '';
}

/** The syllable of a verse on a note belongs to the word of the one before it. */
interface SungBefore { at: EntryPosition; text: string; syllabic: 'single' | 'begin' | 'middle' | 'end'; /** Ends of an older line between it and the place of the entry. */ ends: EntryPosition[] }

/** The last syllable before a place, for a line that is drawn from it after the fact. */
function sungBefore(document: ScoreDocumentModel | null, position: EntryPosition, verse: number): SungBefore | null {
  const ends: EntryPosition[] = [];
  for (let at = lyricNeighbour(document, position, -1); at; at = lyricNeighbour(document, at, -1)) {
    const lyric = lyricAt(document, at.coreEntityId, verse);
    if (lyric?.text) return { at, text: lyric.text, syllabic: lyric.syllabic ?? 'single', ends };
    if (lyric) ends.push(at);
  }
  return null;
}

function goesOnFromBefore(document: ScoreDocumentModel | null, position: EntryPosition, verse: number) {
  const syllabic = lyricAt(document, position.coreEntityId, verse)?.syllabic;
  return syllabic === 'middle' || syllabic === 'end';
}

/**
 * What a syllable (or the end of a line) at the place of the entry writes, and the state it leaves behind. A syllable
 * that stands there and is left as it is writes nothing: Space goes through a text that is finished, as in MuseScore.
 */
function lyricStep(entry: OpenEntry, text: string, advance: InlineEntryAdvance | null, document: ScoreDocumentModel | null, lastNote = false) {
  const { position } = entry;
  const here = toLocator(position);
  const commands: ScoreCommand[] = [];
  const given = entry.value.trim();
  const standing = lyricAt(document, position.coreEntityId, entry.verse);
  const before = given ? standing : null;
  /** An older line ends under this note: longer, shorter or written over, its end moves. */
  const endsHere = Boolean(standing && !standing.text && standing.extend);
  let melisma = entry.melisma;
  let lyricContinues = entry.lyricContinues;
  let wordChanged = false;
  const sung = !text && !melisma && advance === 'melisma' ? sungBefore(document, position, entry.verse) : null;
  if (text) {
    if (melisma) {
      // A new syllable ends the melisma on the note before it; a line that reached no further
      // note is taken back.
      if (melisma.last) commands.push({ type: 'setLyricLine', verseNumber: entry.verse, text: '', extend: 'stop', ...toLocator(melisma.last) } as ScoreCommand);
      else commands.push({ type: 'setLyricLine', verseNumber: entry.verse, text: melisma.startText, syllabic: melisma.startSyllabic, ...toLocator(melisma.start) } as ScoreCommand);
      melisma = null;
    }
    if (!entry.melisma && endsHere) {
      // Written over the end of a line: it ends on the note before, or was only the syllable itself.
      const from = sungBefore(document, position, entry.verse);
      const last = lyricNeighbour(document, position, -1);
      if (from && last) commands.push((last.coreEntityId === from.at.coreEntityId
        ? { type: 'setLyricLine', verseNumber: entry.verse, text: from.text, syllabic: from.syllabic, ...toLocator(from.at) }
        : { type: 'setLyricLine', verseNumber: entry.verse, text: '', extend: 'stop', ...toLocator(last) }) as ScoreCommand);
    }
    // A syllable that is left as it is, or corrected and not written on from, keeps its place in the word and its line.
    const wentOn = before?.syllabic === 'begin' || before?.syllabic === 'middle';
    const writtenOn = advance === 'hyphen' || advance === 'melisma' || (advance === 'next' && text !== given);
    const goesOn = advance === 'hyphen' || (!writtenOn && wentOn);
    const syllabic = lyricSyllabic(lyricContinues, goesOn);
    const extend = advance === 'melisma' ? 'start' : writtenOn ? undefined : before?.extend;
    const asItWas = before !== null && text === given && !entry.wordChanged && (!writtenOn || (goesOn === wentOn && extend === before.extend));
    if (!asItWas) commands.push({ type: 'setLyricLine', verseNumber: entry.verse, text, syllabic, ...(extend ? { extend: extend === 'plain' ? 'start' : extend } : {}), ...here } as ScoreCommand);
    wordChanged = !asItWas && goesOn !== wentOn;
    lyricContinues = goesOn;
    if (advance === 'melisma') melisma = { start: position, startText: text, startSyllabic: syllabic, last: null };
  } else if (melisma) {
    if (advance === 'melisma') {
      melisma = { ...melisma, last: position };
      // The line goes on under this note: a syllable emptied here goes.
      if (given || endsHere) commands.push({ type: 'removeLyricLine', verseNumber: entry.verse, ...here } as ScoreCommand);
    } else if (advance == null || advance === 'next') {
      // The line ends on this note.
      commands.push({ type: 'setLyricLine', verseNumber: entry.verse, text: '', extend: 'stop', ...here } as ScoreCommand);
      melisma = null;
    }
  } else if (advance === 'melisma' && !given && sung) {
    // `_` under a note without a syllable: the last one sounds on up to here, as if `_` had followed it.
    commands.push({ type: 'setLyricLine', verseNumber: entry.verse, text: sung.text, syllabic: sung.syllabic, extend: 'start', ...toLocator(sung.at) } as ScoreCommand);
    commands.push(...sung.ends.map((end) => ({ type: 'removeLyricLine', verseNumber: entry.verse, ...toLocator(end) }) as ScoreCommand));
    if (endsHere && !lastNote) commands.push({ type: 'removeLyricLine', verseNumber: entry.verse, ...here } as ScoreCommand);
    if (lastNote) commands.push({ type: 'setLyricLine', verseNumber: entry.verse, text: '', extend: 'stop', ...here } as ScoreCommand);
    melisma = lastNote ? null : { start: sung.at, startText: sung.text, startSyllabic: sung.syllabic, last: position };
  } else if (given) {
    // An emptied field takes the syllable away.
    commands.push({ type: 'removeLyricLine', verseNumber: entry.verse, ...here } as ScoreCommand);
  }
  return { commands, melisma, lyricContinues, wordChanged };
}

const byTime = (left: SelectedNote, right: SelectedNote) => (
  left.measureNumber - right.measureNumber
  || (left.timestampNum / Math.max(left.timestampDen, 1)) - (right.timestampNum / Math.max(right.timestampDen, 1))
);

export default function InlineEntryHost(props: InlineEntryHostProps) {
  const { request, coreDocument, selectedNote, selectedNotes, place, onSetChordSymbol, onApplyInlineEntry, onClose } = props;
  const { t, say } = useI18n();
  const [entry, setEntry] = useState<OpenEntry | null>(null);
  const handledSerial = useRef(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const placed = useCallback((kind: InlineEntryFlowKind, position: EntryPosition) => (
    place(position, BELOW.has(kind)) ?? { left: 24, top: 24 }
  ), [place]);

  // A new request opens the popover at the selection (or at the place the request names). In the
  // layout phase, so that the field exists and has the focus before the next key event.
  useLayoutEffect(() => {
    if (!request) { setEntry(null); return; }
    if (request.serial === handledSerial.current) return;
    handledSerial.current = request.serial;
    if (request.at) {
      setEntry({
        kind: request.kind, position: toPosition(request.at.note), left: request.at.left, top: request.at.top,
        value: request.at.value, rangeEnd: null, verse: request.at.verse ?? 1, lyricContinues: goesOnFromBefore(coreDocument, toPosition(request.at.note), request.at.verse ?? 1), melisma: null, step: 0, mark: request.at.mark,
      });
      return;
    }
    const range = selectedNotes.length > 1 && !atOneOnset(selectedNotes) ? [...selectedNotes].sort(byTime) : [];
    const anchorNote = range[0] ?? selectedNote;
    if (!anchorNote) { onClose(); return; }
    let position = toPosition(anchorNote);
    let verse = 1;
    let value = '';
    if (request.kind === 'lyrics' || request.kind === 'fingering') {
      // Lyrics stand under notes: from a rest the entry starts at the next note.
      if (position.isRest) {
        const next = lyricNeighbour(coreDocument, position, 1);
        if (!next) { onClose(); return; }
        position = next;
      }
      if (request.kind === 'lyrics') verse = firstFreeVerse(coreDocument, position.coreEntityId);
      else value = fingeringAt(coreDocument, position);
    } else if (request.kind === 'chord') {
      value = harmonyAt(coreDocument, position);
    }
    setEntry({
      kind: request.kind, position, ...placed(request.kind, position), value,
      rangeEnd: range.length > 1 ? toPosition(range[range.length - 1]!) : null,
      otherStaves: selectedNotes.length > 1
        ? firstOfEachStaff([...selectedNotes].sort(byTime)).filter((note) => note.staffIndex !== anchorNote.staffIndex || note.corePartId !== anchorNote.corePartId).map(toPosition)
        : [],
      verse, lyricContinues: false, melisma: null, step: 0,
    });
    // The selection at the moment of the request is what counts; later changes do not reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  // Keep the popover inside the visible part of the score.
  useLayoutEffect(() => {
    containerRef.current?.querySelector('[data-testid="inline-entry-popover"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [entry?.step, entry?.kind]);

  const close = useCallback(() => { setEntry(null); onClose('key'); }, [onClose]);

  /** Enter hands a chord symbol to the score with its note; an emptied field takes the symbol away. */
  const writeChord = (at: OpenEntry, value: string, keepSelection: boolean) => {
    if (!value) {
      const found = at.value.trim() ? harmonyDirectionAt(coreDocument, at.position) : null;
      if (!found) return;
      onApplyInlineEntry?.([{
        type: 'removeDirection', kind: 'harmony', directionId: found.harmony.id, text: found.harmony.value ?? 'harmony',
        corePartId: found.corePartId, measureNumber: at.position.measureNumber,
      }]);
    } else if (keepSelection && onApplyInlineEntry) {
      const { corePartId, measureNumber, staffIndex, timestampNum, timestampDen } = at.position;
      onApplyInlineEntry([{ type: 'setHarmonyAt', value, corePartId, measureNumber, staffIndex, timestampNum, timestampDen }]);
    } else {
      onSetChordSymbol?.(value, toSelectedNote(at.position));
    }
  };
  /** A text that stands there gets other words, or goes when nothing is left of it. */
  const parseMark = (mark: ScoreMark, value: string): ReturnType<typeof parseInlineEntry> => {
    const { directionId, corePartId, measureNumber, kind, text } = mark;
    if (!value) return { ok: true, summary: '', commands: [{ type: 'removeDirection', directionId, text: text || kind, kind, corePartId, measureNumber }] };
    const [before, after] = [capoFret(text), capoFret(value)];
    return {
      ok: true, summary: `"${value}"`,
      commands: value === text ? [] : [
        { type: 'setDirectionText', directionId, text: value, corePartId, measureNumber },
        ...(after != null || before != null ? [{ type: 'setCapo' as const, partId: corePartId, fret: after ?? 0 }] : []),
      ],
    };
  };
  const parse = (at: OpenEntry, text: string) => at.mark && (at.mark.kind !== 'metronome' || !text.trim()) ? parseMark(at.mark, text.trim()) : parseInlineEntry(at.kind as InlineEntryKind, text, {
    anchor: toLocator(at.position),
    rangeEnd: at.rangeEnd ? toLocator(at.rangeEnd) : null,
    rangeStop: endOfEvent(coreDocument, at.rangeEnd ?? at.position),
    otherStaves: at.otherStaves?.map(toLocator),
  });
  /** After a press elsewhere (FB15): what was changed and is accepted counts, the selection of the press stays. */
  const leave = (at: OpenEntry, text: string) => {
    // The press itself may have opened the field at another place.
    if (entry === at) { setEntry(null); onClose('outside'); }
    const value = text.trim();
    if (value === at.value.trim() && !at.melisma) return;
    if (at.kind === 'chord') { if (!value || !chordSymbolProblem(value)) writeChord(at, value, true); return; }
    const parsed = at.kind === 'lyrics' ? { ok: true as const, commands: lyricStep(at, value, null, coreDocument).commands } : parse(at, value);
    if (parsed.ok && parsed.commands.length > 0) onApplyInlineEntry?.(parsed.commands);
  };
  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  if (!entry) return null;
  const { kind, position } = entry;
  const flow = kind === 'chord' ? 'chord' : kind === 'lyrics' || kind === 'fingering' ? 'lyrics' : 'single';
  const where = t('status.position', describePosition(coreDocument, position));
  const positionLabel = kind === 'lyrics' ? `${where} · ${t('entry.verse', { verse: entry.verse })}` : where;

  const preview = (text: string) => {
    const problem = kind === 'chord' ? chordSymbolProblem(text) : null;
    if (problem) return { ok: false, text: say(problem) };
    if (kind === 'chord') return { ok: true, text: t('entry.preview.chord', { value: text.trim() }) };
    if (kind === 'lyrics') return { ok: true, text: t('entry.preview.lyrics', { value: text.trim() }) };
    const result = parse(entry, text);
    return result.ok ? { ok: true, text: renameBars(say(result.summary), (bar) => shownBar(coreDocument, bar)) } : { ok: false, text: say(result.message) };
  };

  const moveTo = (next: EntryPosition, patch: Partial<OpenEntry>, value: string) => {
    setEntry({ ...entry, ...patch, position: next, ...placed(kind, next), value, step: entry.step + 1 });
  };

  const commit = (text: string, advance: InlineEntryAdvance | null): boolean => {
    if (kind === 'chord') {
      const value = text.trim();
      if (value && chordSymbolProblem(value)) return false;
      if (value || entry.value.trim()) writeChord(entry, value, false);
      if (advance == null) { close(); return true; }
      if (advance === 'hyphen' || advance === 'melisma' || advance === 'verseDown' || advance === 'verseUp') return true;
      const next = chordNeighbour(coreDocument, position, advance);
      if (next) moveTo(next, {}, harmonyAt(coreDocument, next));
      return true;
    }

    if (kind === 'lyrics') {
      const direction = advance === 'previous' || advance === 'previousBar' || advance === 'previousBeat' ? -1 : 1;
      const inLine = advance != null && advance !== 'verseDown' && advance !== 'verseUp';
      const next = inLine ? lyricNeighbour(coreDocument, position, direction) : null;
      const atTheEnd = inLine && !next;
      // Behind the last note there is nothing a line could go on to: it ends here.
      const taken = atTheEnd && advance === 'melisma' && !text.trim() && entry.melisma ? 'next' : advance;
      const { commands, melisma, lyricContinues, wordChanged } = lyricStep(entry, text.trim(), taken, coreDocument, atTheEnd);
      if (commands.length > 0) {
        const applied = onApplyInlineEntry?.(commands) ?? { ok: false };
        if (!applied.ok) return false;
      }
      if (advance == null) { close(); return true; }
      if (advance === 'verseDown' || advance === 'verseUp') {
        const verse = Math.max(1, entry.verse + (advance === 'verseDown' ? 1 : -1));
        setEntry({ ...entry, verse, lyricContinues: goesOnFromBefore(coreDocument, position, verse), wordChanged: false, melisma: null, value: lyricAt(coreDocument, position.coreEntityId, verse)?.text ?? '', step: entry.step + 1 });
        return true;
      }
      // The field stays: letters typed on would be keys of the score.
      if (!next) { setEntry({ ...entry, value: text.trim(), melisma: null, wordChanged: false, ended: direction > 0 && Boolean(text.trim()) }); return true; }
      // What stands under the next note is shown, so that nobody writes over it unawares.
      moveTo(next, {
        lyricContinues: direction < 0 ? goesOnFromBefore(coreDocument, next, entry.verse) : lyricContinues,
        wordChanged: direction > 0 && wordChanged, melisma,
      }, lyricAt(coreDocument, next.coreEntityId, entry.verse)?.text ?? '');
      return true;
    }

    if (kind === 'fingering') {
      const value = text.trim();
      if (value !== entry.value.trim()) {
        const result = value ? parse(entry, value) : { ok: true as const, commands: [{ type: 'addFingering', fingering: '', ...toLocator(position) } as ScoreCommand] };
        if (!result.ok || !(onApplyInlineEntry?.(result.commands) ?? { ok: false }).ok) return false;
      }
      const next = advance == null ? null : lyricNeighbour(coreDocument, position, String(advance).startsWith('previous') ? -1 : 1);
      if (next) moveTo(next, {}, fingeringAt(coreDocument, next));
      else if (advance == null) close();
      else setEntry({ ...entry, value });
      return true;
    }

    const result = parse(entry, text);
    if (!result.ok) return false;
    const applied = result.commands.length ? onApplyInlineEntry?.(result.commands) ?? { ok: false } : { ok: true };
    if (!applied.ok) return false;
    close();
    return true;
  };

  return (
    <div ref={containerRef}>
      <InlineEntryPopover
        flow={flow}
        kind={kind}
        label={t(`entry.label.${kind}` as TranslationKey)}
        ariaLabel={kind === 'chord' ? t('entry.inlineChord') : undefined}
        hint={t(`entry.hint.${kind}` as TranslationKey)}
        placeholder={kind === 'chord' ? 'Cmaj7' : undefined}
        left={entry.left}
        top={entry.top}
        positionKey={`${kind}:${position.measureNumber}:${position.timestampNum}/${position.timestampDen}:${entry.verse}:${entry.step}`}
        initialValue={entry.value}
        positionLabel={positionLabel}
        ended={kind === 'lyrics' && entry.ended ? say('This is the last note. Enter closes the field.') : null}
        preview={preview}
        onCommit={commit}
        onCancel={close}
        onOutside={(text) => () => leaveRef.current(entry, text)}
      />
    </div>
  );
}
