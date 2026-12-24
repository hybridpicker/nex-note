import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { createNewScoreXml } from '../lib/new-score.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';

function buildBlankPrecisionXml() {
  return createNewScoreXml({
    instrumentIds: ['piano'],
    title: 'Mouse Precision Stress',
    subtitle: 'Exact ghost-to-commit mapping',
    composer: '',
    lyricist: '',
    copyright: '',
    keySignatureId: 'c-major',
    timeBeats: 4,
    timeBeatType: 4,
    tempo: { bpm: 120, beatUnit: 'quarter', showMarking: true },
    measureCount: 4,
    pickup: { enabled: false, beats: 1, beatType: 4 },
  });
}

function buildBlankGuitarTabXml() {
  return createNewScoreXml({
    instrumentIds: ['guitar-tab'],
    title: 'Blank Guitar TAB Entry',
    subtitle: '',
    composer: '',
    lyricist: '',
    copyright: '',
    keySignatureId: 'c-major',
    timeBeats: 4,
    timeBeatType: 4,
    tempo: { bpm: 120, beatUnit: 'quarter', showMarking: true },
    measureCount: 4,
    pickup: { enabled: false, beats: 1, beatType: 4 },
  });
}

async function installPlaybackStubs(page: Page) {
  await page.addInitScript(() => {
    (window as typeof window & {
      __NEX_NOTE_E2E_INSTRUMENT_LOADER__?: () => Promise<{ start: () => void; stop: () => void }>;
    }).__NEX_NOTE_E2E_INSTRUMENT_LOADER__ = async () => ({
      start() {},
      stop() {},
    });
  });
}

async function bootWithScore(page: Page, xml: string) {
  await page.addInitScript(({ xml: bootXml }: { xml: string }) => {
    localStorage.setItem('nex-note:e2e-boot', JSON.stringify({
      xml: bootXml,
      filename: 'mouse-precision-stress.musicxml',
    }));
  }, { xml });
  await page.goto('/');
  await expect(page.locator('[data-measure-number]').first()).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('score-viewport').focus();
}

async function readCurrentCore(page: Page) {
  const xml = await page.evaluate(() => (
    (window as typeof window & {
      __NEX_NOTE_E2E_STATE__?: { xml: string };
    }).__NEX_NOTE_E2E_STATE__?.xml ?? ''
  ));
  return importMusicXmlToCore(xml);
}

async function readGhost(page: Page) {
  return page.evaluate(() => {
    const element = document.querySelector<HTMLElement>('[data-testid="ghost-note-preview"]');
    if (!element || element.offsetParent === null) return null;
    const box = element.getBoundingClientRect();
    const snapTrace = (() => {
      try {
        const parsed = JSON.parse(element.dataset.ghostSnapTrace ?? '{}') as {
          resolver?: unknown;
          reason?: unknown;
          placementIntent?: { mode?: unknown; anchor?: { timestamp?: unknown; isRest?: unknown } };
          resolvedTarget?: { mode?: unknown; timestamp?: unknown; diagnostics?: unknown };
        };
        return {
          resolver: typeof parsed.resolver === 'string' ? parsed.resolver : null,
          reason: typeof parsed.reason === 'string' ? parsed.reason : null,
          intentMode: typeof parsed.placementIntent?.mode === 'string' ? parsed.placementIntent.mode : null,
          anchorTimestamp: typeof parsed.placementIntent?.anchor?.timestamp === 'string'
            ? parsed.placementIntent.anchor.timestamp
            : null,
          anchorIsRest: typeof parsed.placementIntent?.anchor?.isRest === 'boolean'
            ? parsed.placementIntent.anchor.isRest
            : null,
          resolvedMode: typeof parsed.resolvedTarget?.mode === 'string' ? parsed.resolvedTarget.mode : null,
          resolvedTimestamp: typeof parsed.resolvedTarget?.timestamp === 'string' ? parsed.resolvedTarget.timestamp : null,
          resolvedDiagnostics: Array.isArray(parsed.resolvedTarget?.diagnostics)
            ? parsed.resolvedTarget.diagnostics.filter((entry): entry is string => typeof entry === 'string')
            : [],
        };
      } catch {
        return null;
      }
    })();
    return {
      measure: element.dataset.ghostMeasure ?? null,
      timestamp: element.dataset.ghostTimestamp ?? null,
      pitch: element.dataset.ghostPitch ?? null,
      staff: element.dataset.ghostStaff ?? null,
      voice: element.dataset.ghostVoice ?? null,
      mode: element.dataset.ghostMode ?? null,
      commitMode: element.dataset.ghostCommitMode ?? null,
      diagnostics: element.dataset.ghostDiagnostics ?? null,
      commitMeasure: element.dataset.ghostCommitMeasure ?? null,
      commitTimestamp: element.dataset.ghostCommitTimestamp ?? null,
      commitX: element.dataset.ghostCommitX ?? null,
      noteheadX: Number.parseFloat(element.dataset.ghostNoteheadCenterX ?? '0'),
      noteheadY: Number.parseFloat(element.dataset.ghostNoteheadCenterY ?? '28'),
      snapTrace,
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
    };
  });
}

async function findMeasureOneBassE2BeatOne(page: Page) {
  const boxes = await page.locator('[data-measure-number="1"]').evaluateAll((elements) => (
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    })
  ));
  if (boxes.length < 2) throw new Error('Expected treble and bass measure overlays for measure 1');
  boxes.sort((a, b) => a.y - b.y || b.height - a.height || b.width - a.width);
  const bassBox = boxes[1]!;

  const yRatios = Array.from({ length: 41 }, (_, index) => 0.20 + (index * 0.04));
  const xRatios = Array.from({ length: 18 }, (_, index) => 0.04 + (index * 0.04));

  for (const yRatio of yRatios) {
    for (const xRatio of xRatios) {
      const x = bassBox.x + (bassBox.width * xRatio);
      const y = bassBox.y + (bassBox.height * yRatio);
      await page.mouse.move(x, y);
      const ghost = await readGhost(page);
      if (
        ghost?.measure === '1'
        && (ghost.timestamp === '0/1' || ghost.timestamp === '0/32')
        && ghost.staff === '2'
        && ghost.pitch === 'E2'
      ) {
        return {
          hover: { x, y },
          click: {
            x: ghost.box.x + ghost.noteheadX,
            y: ghost.box.y + ghost.noteheadY,
          },
          ghost,
        };
      }
    }
  }

  throw new Error('Could not locate measure 1 beat 1 E2 bass ghost');
}

async function findMeasureOneTreblePitchBeatOne(page: Page, pitch: string, near?: { x: number; y: number }) {
  let otherPitch = false;
  const readCandidate = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const ghost = await readGhost(page);
    otherPitch = Boolean(ghost && ghost.staff === '1' && ghost.pitch !== pitch);
    if (
      ghost?.measure === '1'
      && (ghost.timestamp ?? '').startsWith('0/')
      && ghost.staff === '1'
      && ghost.pitch === pitch
    ) {
      return {
        hover: { x, y },
        click: {
          x: ghost.box.x + ghost.noteheadX,
          y: ghost.box.y + ghost.noteheadY,
        },
        ghost,
      };
    }
    return null;
  };

  if (near) {
    // The next step down is 3.3 px away at 100 %.
    for (const yOffset of [3, 5, 7, 9, 11, 13, 15, 18, 21, 24, 28, 32, 36, 40, 0, -5, -9]) {
      for (const xOffset of [0, -4, 4, -8, 8, -12, 12]) {
        const candidate = await readCandidate(near.x + xOffset, near.y + yOffset);
        if (candidate) return candidate;
      }
    }
  }

  const boxes = await page.locator('[data-measure-number="1"]').evaluateAll((elements) => (
    elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    })
  ));
  if (boxes.length < 2) throw new Error('Expected treble and bass measure overlays for measure 1');
  boxes.sort((a, b) => a.y - b.y || b.height - a.height || b.width - a.width);
  const trebleBox = boxes[0]!;

  const yRatios = Array.from({ length: 30 }, (_, index) => 0.18 + (index * 0.035));
  const xRatios = Array.from({ length: 25 }, (_, index) => 0.05 + (index * 0.035));

  for (const yRatio of yRatios) {
    for (const xRatio of xRatios) {
      const x = trebleBox.x + (trebleBox.width * xRatio);
      const y = trebleBox.y + (trebleBox.height * yRatio);
      const candidate = await readCandidate(x, y);
      if (candidate) return candidate;
      // The pitch depends on the height alone: the rest of this row says the same.
      if (otherPitch) break;
    }
  }

  throw new Error(`Could not locate measure 1 beat 1 ${pitch} treble ghost`);
}

test.beforeEach(async ({ page }) => {
  await installPlaybackStubs(page);
});

test('blank Guitar + TAB score accepts its first mouse-entered note', async ({ page }) => {
  await bootWithScore(page, buildBlankGuitarTabXml());
  await page.keyboard.press('Escape');
  await page.keyboard.press('N');
  await page.keyboard.press('5');

  const target = await findMeasureOneTreblePitchBeatOne(page, 'C4');
  expect(target.ghost).toMatchObject({
    measure: '1',
    staff: '1',
    pitch: 'C4',
  });

  await page.mouse.click(target.hover.x, target.hover.y);

  await expect.poll(async () => {
    const core = await readCurrentCore(page);
    return core.score.parts[0].staves[0].measures[0].voices[0].events
      .filter((event) => event.kind === 'note')
      .map((event) => event.kind === 'note' ? `${event.pitch.step}${event.pitch.octave}` : '');
  }, {
    message: 'expected the first click in a blank Guitar + TAB score to create C4',
    timeout: 2_500,
    intervals: [100, 150, 250, 500],
  }).toContain('C4');
});

test('mouse click commits the same measure, timestamp, and pitch as the visible E2 bass ghost', async ({ page }) => {
  await bootWithScore(page, buildBlankPrecisionXml());
  await page.keyboard.press('Escape');
  await page.keyboard.press('N');
  await page.keyboard.press('5');

  const target = await findMeasureOneBassE2BeatOne(page);
  expect(target.ghost).toMatchObject({
    measure: '1',
    staff: '2',
    pitch: 'E2',
  });
  expect(['0/1', '0/32']).toContain(target.ghost.timestamp);

  await page.mouse.click(target.click.x, target.click.y);

  await expect.poll(async () => {
    const core = await readCurrentCore(page);
    const events = core.score.parts[0].staves[1].measures.flatMap((measure) => (
      measure.voices.flatMap((voice) => (
        voice.events.map((event) => ({
          measure: measure.measureNumber,
          voice: voice.voiceId,
          offset: `${event.timestampNum}/${event.timestampDen}`,
          pitch: event.kind === 'note'
            ? `${event.pitch.step}${event.pitch.alter === 1 ? '#' : event.pitch.alter === -1 ? 'b' : ''}${event.pitch.octave}`
            : 'rest',
        }))
      ))
    ));
    return events.filter((event) => event.pitch === 'E2');
  }, {
    timeout: 2_500,
    intervals: [100, 150, 250, 500],
  }).toEqual([
    {
      measure: 1,
      voice: 1,
      offset: '0/32',
      pitch: 'E2',
    },
  ]);

  const core = await readCurrentCore(page);
  const wrongMeasureHit = core.score.parts[0].staves[1].measures
    .filter((measure) => measure.measureNumber !== 1)
    .some((measure) => measure.voices.some((voice) => voice.events.some((event) => (
      event.kind === 'note'
      && event.timestampNum === 0
      && event.pitch.step === 'E'
      && event.pitch.octave === 2
    ))));
  expect(wrongMeasureHit).toBe(false);
});

test('right-click and Ctrl-click on a valid shadow note create no notation transaction', async ({ page }) => {
  await bootWithScore(page, buildBlankPrecisionXml());
  await page.keyboard.press('Escape');
  await page.keyboard.press('N');
  await page.keyboard.press('5');

  const target = await findMeasureOneBassE2BeatOne(page);
  const before = await page.evaluate(() => {
    const state = (window as typeof window & {
      __NEX_NOTE_E2E_STATE__?: {
        xml?: string;
        historyDepth?: number;
        canUndo?: boolean;
      };
    }).__NEX_NOTE_E2E_STATE__;
    return {
      xml: state?.xml ?? '',
      historyDepth: state?.historyDepth ?? -1,
      canUndo: state?.canUndo ?? false,
    };
  });

  await page.mouse.click(target.click.x, target.click.y, { button: 'right' });
  await page.waitForTimeout(250);

  const after = await page.evaluate(() => {
    const state = (window as typeof window & {
      __NEX_NOTE_E2E_STATE__?: {
        xml?: string;
        historyDepth?: number;
        canUndo?: boolean;
      };
    }).__NEX_NOTE_E2E_STATE__;
    return {
      xml: state?.xml ?? '',
      historyDepth: state?.historyDepth ?? -1,
      canUndo: state?.canUndo ?? false,
    };
  });
  expect(after).toEqual(before);

  await page.keyboard.down('Control');
  await page.mouse.click(target.click.x, target.click.y, { button: 'left' });
  await page.keyboard.up('Control');
  await page.waitForTimeout(250);

  const afterControlClick = await page.evaluate(() => {
    const state = (window as typeof window & {
      __NEX_NOTE_E2E_STATE__?: {
        xml?: string;
        historyDepth?: number;
        canUndo?: boolean;
      };
    }).__NEX_NOTE_E2E_STATE__;
    return {
      xml: state?.xml ?? '',
      historyDepth: state?.historyDepth ?? -1,
      canUndo: state?.canUndo ?? false,
    };
  });
  expect(afterControlClick).toEqual(before);

  const core = await readCurrentCore(page);
  const insertedNotes = core.score.parts[0].staves.flatMap((staff) => (
    staff.measures.flatMap((measure) => (
      measure.voices.flatMap((voice) => voice.events.filter((event) => event.kind === 'note'))
    ))
  ));
  expect(insertedNotes).toHaveLength(0);
});

test('mouse note entry can build a four-note second cluster without lower notes being stolen by existing noteheads', async ({ page }) => {
  await bootWithScore(page, buildBlankPrecisionXml());
  await page.keyboard.press('Escape');
  await page.keyboard.press('N');
  await page.keyboard.press('5');

  let previousClick: { x: number; y: number } | undefined;
  for (const pitch of ['F4', 'E4', 'D4', 'C4']) {
    const target = await findMeasureOneTreblePitchBeatOne(page, pitch, previousClick);
    if (previousClick) {
      expect(target.ghost, `expected ${pitch} ghost to be chord-mode before click: ${JSON.stringify({
        hover: target.hover,
        click: target.click,
        ghost: target.ghost,
      })}`).toMatchObject({
        mode: 'chord',
        commitMode: 'chord',
      });
    }
    await page.mouse.click(target.click.x, target.click.y);
    previousClick = target.click;

    await expect.poll(async () => {
      const core = await readCurrentCore(page);
      return core.score.parts[0].staves[0].measures[0].voices[0].events
        .filter((event) => event.kind === 'note' && event.timestampNum === 0)
        .map((event) => event.kind === 'note'
          ? `${event.pitch.step}${event.pitch.alter === 1 ? '#' : event.pitch.alter === -1 ? 'b' : ''}${event.pitch.octave}`
          : '');
    }, {
      message: `expected mouse click to commit ${pitch} at beat one`,
      timeout: 2_500,
      intervals: [100, 150, 250, 500],
    }).toContain(pitch);
    // The next target must be measured from the newly engraved chord: seconds
    // alternate notehead columns, so the previous SVG has different X positions.
    await expect.poll(() => page.getByTestId('score-canvas').evaluate(element => element.dataset.documentRevision === element.dataset.renderedRevision)).toBe(true);
    await expect(page.getByText('Rendering…', { exact: true })).toHaveCount(0);
  }

  const core = await readCurrentCore(page);
  const beatOnePitches = core.score.parts[0].staves[0].measures[0].voices[0].events
    .filter((event) => event.kind === 'note' && event.timestampNum === 0)
    .map((event) => event.kind === 'note'
      ? `${event.pitch.step}${event.pitch.alter === 1 ? '#' : event.pitch.alter === -1 ? 'b' : ''}${event.pitch.octave}:${event.isChord ? 'chord' : 'root'}`
      : '')
    .sort();

  expect(beatOnePitches).toEqual(['C4:chord', 'D4:chord', 'E4:chord', 'F4:root']);
});

for (const line of [3, 4]) {
  for (const view of ['page', 'continuous-vertical']) {
    for (const zoom of [75, 100, 150]) {
      test(`C clef line ${line}, ${view}, ${zoom}% preserves active voice and history`, async ({ page }) => {
        test.setTimeout(120_000);
        const xml = buildBlankPrecisionXml()
          .replace('<sign>G</sign>', '<sign>C</sign>')
          .replace('<line>2</line>', `<line>${line}</line>`)
          .replace('<backup><duration>32</duration></backup>', '<backup><duration>32</duration></backup><note><rest measure="yes"/><duration>32</duration><voice>2</voice><type>whole</type><staff>1</staff></note><backup><duration>32</duration></backup>');
        await bootWithScore(page, xml);
        await page.getByLabel('Score view mode', { exact: true }).selectOption(view);
        await page.getByLabel('Zoom percent', { exact: true }).fill(String(zoom));
        await page.getByTestId('score-viewport').focus();
        await page.keyboard.press('N');
        await page.keyboard.press('5');
        for (const voice of [1, 2]) {
          await page.keyboard.press(`Control+Alt+${voice}`);
          await page.waitForTimeout(500); // Let the view/zoom transition and OSMD geometry settle.
          const before = await page.evaluate(() => (window as any).__NEX_NOTE_E2E_STATE__.xml as string);
          const pitch = voice === 1 ? 'C4' : 'E4';
          const target = await findMeasureOneTreblePitchBeatOne(page, pitch);
          expect(target.ghost.voice).toBe(String(voice));
          expect(await page.evaluate(() => (window as any).__NEX_NOTE_E2E_STATE__.xml)).toBe(before);
          await page.mouse.click(target.click.x, target.click.y);
          await expect.poll(async () => {
            const core = await readCurrentCore(page);
            return core.score.parts[0].staves[0].measures[0].voices.find(v => v.voiceId === voice)?.events
              .filter(e => e.kind === 'note').map(e => e.kind === 'note' ? `${e.pitch.step}${e.pitch.octave}:${e.timestampNum}` : '');
          }).toEqual([`${pitch}:0`]);
          const after = await page.evaluate(() => (window as any).__NEX_NOTE_E2E_STATE__.xml as string);
          await page.keyboard.press('Control+z');
          await expect.poll(() => page.evaluate(() => (window as any).__NEX_NOTE_E2E_STATE__.xml)).toBe(before);
          await page.keyboard.press('Control+Shift+z');
          await expect.poll(() => page.evaluate(() => (window as any).__NEX_NOTE_E2E_STATE__.xml)).toBe(after);
        }
      });
    }
  }
}

for (const auditionEnabled of [true, false]) {
  test(`mouse entry prepares audio before commit and respects audition=${auditionEnabled}`, async ({ page }) => {
    await page.addInitScript(enabled => {
      localStorage.setItem('nex-note:input-audition', String(enabled));
      const state = { contexts: 0, loads: 0, starts: 0 };
      (window as any).__audioEntryProbe = state;
      const NativeAudioContext = window.AudioContext;
      window.AudioContext = class extends NativeAudioContext {
        constructor(options?: AudioContextOptions) { super(options); state.contexts += 1; }
      };
      (window as any).__NEX_NOTE_E2E_INSTRUMENT_LOADER__ = async () => {
        state.loads += 1;
        return { start() { state.starts += 1; }, stop() {} };
      };
    }, auditionEnabled);
    await bootWithScore(page, buildBlankGuitarTabXml());
    await page.keyboard.press('N');
    if (auditionEnabled) {
      await expect.poll(() => page.evaluate(() => (window as any).__audioEntryProbe.loads)).toBe(1);
    }
    expect(await page.evaluate(() => (window as any).__audioEntryProbe.starts)).toBe(0);
    const before = await page.evaluate(() => ({ ...(window as any).__audioEntryProbe }));
    const target = await findMeasureOneTreblePitchBeatOne(page, 'C4');
    await page.mouse.click(target.click.x, target.click.y);
    await expect.poll(async () => (await readCurrentCore(page)).score.parts[0].staves[0].measures[0].voices[0].events.some(e => e.kind === 'note')).toBe(true);
    if (auditionEnabled) {
      await expect.poll(() => page.evaluate(() => (window as any).__audioEntryProbe.starts)).toBeGreaterThan(0);
      expect(await page.evaluate(() => (window as any).__audioEntryProbe.contexts)).toBe(before.contexts);
      expect(before.contexts).toBe(1);
    } else {
      // Let delayed preview effects settle; this is a silence contract, not an audio latency measurement.
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as any).__audioEntryProbe)).toEqual({ contexts: 0, loads: 0, starts: 0 });
    }
  });
}
