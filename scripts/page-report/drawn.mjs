// What is drawn, read from the engraver's own model and from the SVG. `readDrawn` runs in the page:
// it must not use anything from outside. Lengths are in SVG units of each page (10 = one staff space).

/* eslint-disable no-undef */
export function readDrawn(which) {
  const handle = window.__NEX_NOTE_OSMD__?.[which];
  if (!handle) return null;
  const { osmd, container } = handle;
  const svgs = [...container.querySelectorAll('svg')].filter((svg) => svg.querySelector('.vf-stavenote, .vf-stave, path'));
  const U = 10;
  const drawn = { pages: svgs.length, notes: [], beams: [], wedges: [], ottavas: [], pedals: [], slurs: [], dynamics: [], signs: [], multiRests: [], tempos: [], noteMarks: [], chords: [], barNumbers: [], systems: [], bars: [], barlines: [], endings: [], texts: [], boxes: [], curves: [] };
  const beamIds = new Map();
  osmd.GraphicSheet.MusicPages.forEach((page, pageIndex) => {
    const origin = page.PositionAndShape.AbsolutePosition;
    const box = (shape) => {
      const { x, y } = shape.AbsolutePosition;
      return { page: pageIndex, x: (x + shape.BorderLeft - origin.x) * U, y: (y + shape.BorderTop - origin.y) * U, w: (shape.BorderRight - shape.BorderLeft) * U, h: (shape.BorderBottom - shape.BorderTop) * U };
    };
    page.MusicSystems.forEach((system) => {
      const index = drawn.systems.length;
      const systemBox = box(system.PositionAndShape);
      const numbers = system.GraphicalMeasures.flatMap((row) => row.map((measure) => measure.MeasureNumber));
      drawn.systems.push({ ...systemBox, firstBar: Math.min(...numbers), lastBar: Math.max(...numbers) });
      system.MeasureNumberLabels.forEach((label) => drawn.barNumbers.push({ value: label.Label.text, system: index }));
      // Barlines and endings go through the whole score: the top staff tells them all.
      system.StaffLines[0]?.Measures.forEach((measure) => {
        const bar = osmd.Sheet.SourceMeasures.indexOf(measure.parentSourceMeasure);
        if (measure.isExtraGraphicalMeasure || bar < 0) return;
        const last = bar + Math.max(1, measure.multiRestElement?.number_of_measures ?? 1) - 1;
        const [begin, ...ends] = (measure.getVFStave?.()?.modifiers ?? []).filter((modifier) => modifier.getCategory?.() === 'barlines').map((modifier) => modifier.type);
        if (begin === 4) drawn.barlines.push({ value: 'repeat start', bar, staff: 0 });
        const names = { 2: ['double'], 3: ['final'], 5: ['repeat end'], 6: ['repeat end', 'repeat start'] };
        for (const end of ends) (names[end] ?? []).forEach((value) => drawn.barlines.push({ value, bar: value === 'repeat start' ? last + 1 : last, staff: 0 }));
        for (const modifier of measure.getVFStave?.()?.modifiers ?? []) {
          if (modifier.getCategory?.() === 'voltas' && (modifier.volta === 2 || modifier.volta === 5)) drawn.endings.push({ value: String(modifier.number ?? '').replace(/[.\s]+$/, ''), bar, staff: 0 });
        }
      });
      system.StaffLines.forEach((line) => {
        const staff = line.ParentStaff.idInMusicSheet;
        const lineBox = box(line.PositionAndShape);
        const at = (point) => ({ page: pageIndex, system: index, staff, x: lineBox.x + point.x * U, y: (line.PositionAndShape.AbsolutePosition.y - origin.y + point.y) * U });
        line.Measures.forEach((measure) => {
          const measureBox = box(measure.PositionAndShape);
          const bar = osmd.Sheet.SourceMeasures.indexOf(measure.parentSourceMeasure);
          drawn.bars.push({ bar, staff, system: index, x: measureBox.x, end: measureBox.x + measureBox.w });
          if (measure.multiRestElement) drawn.multiRests.push({ value: String(measure.multiRestElement.number_of_measures ?? ''), bar, staff });
          for (const modifier of measure.getVFStave?.()?.modifiers ?? []) {
            const type = modifier.getCategory?.() ?? modifier.attrs?.type;
            if (type === 'stavetempo' || type === 'StaveTempo') drawn.tempos.push({ value: String(modifier.tempo?.bpm ?? ''), bar, staff });
            if (modifier.symbol_type !== undefined && /repetition/i.test(String(type))) {
              const name = { 2: 'coda', 3: 'coda', 4: 'segno', 5: 'segno', 6: 'dc', 7: 'dc-al-coda', 8: 'dc-al-fine', 9: 'ds', 10: 'ds-al-coda', 11: 'ds-al-fine', 12: 'fine', 13: 'to-coda' }[modifier.symbol_type];
              drawn.signs.push({ value: name ?? String(modifier.symbol_type), bar, staff });
            }
          }
          measure.staffEntries.forEach((entry) => {
            entry.graphicalChordContainers.forEach((chord) => drawn.chords.push({ value: chord.GraphicalLabel.Label.text, bar, staff, ...box(chord.GraphicalLabel.PositionAndShape) }));
            entry.graphicalVoiceEntries.forEach((voiceEntry) => {
              const source = voiceEntry.parentVoiceEntry;
              const first = voiceEntry.notes[0]?.sourceNote;
              const vf = voiceEntry.vfStaveNote;
              if (!first || !vf) return;
              const time = (source.ParentSourceStaffEntry.AbsoluteTimestamp?.RealValue ?? measure.parentSourceMeasure.AbsoluteTimestamp.RealValue + source.Timestamp.RealValue) * 4;
              const note = {
                bar, staff, system: index, page: pageIndex, time, voice: source.ParentVoice.VoiceId, instrument: source.ParentVoice.Parent.idInMusicSheet ?? staff,
                grace: Boolean(source.IsGrace), rest: first.isRest(), hidden: first.PrintObject === false, tab: Boolean(measure.isTabMeasure),
                stem: vf.hasStem?.() ? vf.getStemDirection() : 0, x: vf.getAbsoluteX?.() ?? null, width: vf.getGlyph?.()?.head_width ?? 10,
              };
              drawn.notes.push(note);
              const beam = vf.beam;
              if (beam && !note.grace) {
                if (!beamIds.has(beam)) { beamIds.set(beam, { bar, staff, voice: note.voice, instrument: note.instrument, tab: note.tab, times: [] }); drawn.beams.push(beamIds.get(beam)); }
                beamIds.get(beam).times.push(time);
              }
              for (const modifier of vf.modifiers ?? []) {
                const type = modifier.getCategory?.() ?? '';
                if (type === 'tremolo') drawn.noteMarks.push({ value: 'tremolo', bar, staff, time });
                if (type === 'articulations' || type === 'ornaments') {
                  const names = { 'a.': 'staccato', 'a>': 'accent', 'a-': 'tenuto', 'a^': 'strong-accent', 'a@a': 'fermata', 'a@u': 'fermata', tr: 'trill-mark', mordent: 'inverted-mordent', mordent_inverted: 'mordent', turn: 'turn', turn_inverted: 'inverted-turn' };
                  drawn.noteMarks.push({ value: names[modifier.type] ?? modifier.type, bar, staff, time });
                }
              }
            });
          });
        });
        line.AbstractExpressions.forEach((expression) => {
          const name = expression.constructor.name;
          if (expression.ContinuousDynamic !== undefined) {
            const lines = expression.Lines ?? [];
            if (!lines.length) return;
            const xs = lines.flatMap((entry) => [at(entry.Start).x, at(entry.End).x]);
            const ys = lines.flatMap((entry) => [at(entry.Start).y, at(entry.End).y]);
            const segment = { page: pageIndex, system: index, staff, x: Math.min(...xs), end: Math.max(...xs), y: Math.min(...ys), bottom: Math.max(...ys) };
            // A wedge that crosses a system break is drawn in two parts with one source.
            const known = drawn.wedges.find((wedge) => wedge.source === expression.ContinuousDynamic);
            if (known) known.segments.push(segment);
            else drawn.wedges.push({ source: expression.ContinuousDynamic, kind: expression.ContinuousDynamic.DynamicType === 0 ? 'crescendo' : 'diminuendo', segments: [segment] });
          } else if (expression.InstantaneousDynamic !== undefined || /InstantaneousDynamic/.test(name)) {
            const shape = box(expression.PositionAndShape);
            drawn.dynamics.push({ value: String(expression.InstantaneousDynamic?.DynEnum ?? ''), staff, system: index, ...shape });
          }
        });
        line.OctaveShifts.forEach((shift) => {
          const segment = { page: pageIndex, system: index, staff, x: shift.startNote?.getAbsoluteX?.() ?? null, end: shift.endNote?.getAbsoluteX?.() ?? null };
          const known = drawn.ottavas.find((entry) => entry.source === shift.getOctaveShift);
          if (known) known.segments.push(segment); else drawn.ottavas.push({ source: shift.getOctaveShift, segments: [segment] });
        });
        line.Pedals.forEach((pedal) => {
          const start = pedal.startNote?.getAbsoluteX?.() ?? null;
          const end = pedal.endNote?.getAbsoluteX?.() ?? null;
          const segment = { page: pageIndex, system: index, staff, x: start, end };
          const known = drawn.pedals.find((entry) => entry.source === pedal.getPedal);
          if (known) known.segments.push(segment); else drawn.pedals.push({ source: pedal.getPedal, segments: [segment] });
        });
        line.GraphicalSlurs.forEach((slur) => {
          if (!slur.bezierStartPt) return;
          const from = at(slur.bezierStartPt); const to = at(slur.bezierEndPt);
          const segment = { page: pageIndex, system: index, staff, x: from.x, end: to.x };
          const known = drawn.slurs.find((entry) => entry.source === slur.slur);
          if (known) known.segments.push(segment); else drawn.slurs.push({ source: slur.slur, segments: [segment] });
        });
      });
    });
  });
  for (const list of [drawn.wedges, drawn.ottavas, drawn.pedals, drawn.slurs]) list.forEach((entry) => { delete entry.source; });

  // What the eye sees, from the SVG itself.
  svgs.forEach((svg, page) => {
    const inverse = svg.getScreenCTM().inverse();
    const boxOf = (element) => {
      const rect = element.getBoundingClientRect();
      const a = new DOMPoint(rect.left, rect.top).matrixTransform(inverse); const b = new DOMPoint(rect.right, rect.bottom).matrixTransform(inverse);
      return { page, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    };
    const seen = (element) => getComputedStyle(element).visibility !== 'hidden' && element.getBoundingClientRect().width > 0;
    svg.querySelectorAll('text').forEach((element) => {
      const value = element.textContent.trim();
      if (!value || !seen(element)) return;
      const box = boxOf(element);
      // The box of a line of text is higher than its letters.
      drawn.texts.push({ value, ...box, y: box.y + box.h * 0.2, h: box.h * 0.6 });
    });
    svg.querySelectorAll('.vf-notehead').forEach((element) => { if (seen(element)) drawn.boxes.push({ kind: 'notehead', ...boxOf(element) }); });
    const matrix = (element) => inverse.multiply(element.getScreenCTM());
    // A slanted beam fills only a strip of its box: its outline says where it is.
    svg.querySelectorAll('.vf-beam, .vf-beams > *').forEach((element) => {
      if (!seen(element)) return;
      const points = [...(element.getTotalLength ? [element] : element.querySelectorAll('path, rect, polygon'))].flatMap((shape) => {
        const total = shape.getTotalLength(); const m = matrix(shape); const count = Math.max(8, Math.ceil(total / 2));
        return Array.from({ length: count }, (_, i) => { const p = shape.getPointAtLength((total * i) / count).matrixTransform(m); return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; });
      });
      drawn.boxes.push({ kind: 'beam', ...boxOf(element), points });
    });
    svg.querySelectorAll('.vf-modifiers > *').forEach((element) => {
      if (element.tagName === 'text' || element.querySelector('text') || !seen(element)) return;
      drawn.boxes.push({ kind: 'mark', ...boxOf(element) });
    });
    svg.querySelectorAll('.vf-curve path, .slur path, path.slur, .vf-slur path').forEach((path) => {
      if (!path.getTotalLength) return;
      const total = path.getTotalLength(); const m = matrix(path);
      drawn.curves.push({ kind: 'slur', page, points: Array.from({ length: 24 }, (_, i) => { const p = path.getPointAtLength((total * i) / 23).matrixTransform(m); return [p.x, p.y]; }) });
    });
    const rect = svg.getBoundingClientRect();
    drawn.svg = [...(drawn.svg ?? []), { page, left: rect.left, top: rect.top + window.scrollY, width: rect.width, height: rect.height, scale: svg.getScreenCTM().a }];
  });
  return JSON.parse(JSON.stringify(drawn));
}
