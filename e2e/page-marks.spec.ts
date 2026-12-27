import { readFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

import { readDrawn } from '../scripts/page-report/drawn.mjs';
import { EntrySession } from './support/entry-session';

/*
 * What a reader who did not know which program had made which page found wrong on ours, beside
 * MuseScore's pages of the same music. Measured in page view, in spaces of the staff.
 */
const job = (name: string) => readFileSync(`test/fixtures/page-corpus/${name}.musicxml`, 'utf8');

async function open(page: Page, testInfo: TestInfo, xml: string) {
  const session = await EntrySession.boot(page, testInfo, { xml });
  await page.getByLabel('Score view mode', { exact: true }).selectOption('page');
  await session.settle();
  await session.shot('page');
}

/** Runs in the page: boxes of the drawn signs, and the bars of the first staff of every line in the order of the music. */
const read = (page: Page) => page.evaluate(() => {
  const canvas = document.querySelector('[data-testid="score-canvas"]')!;
  const box = (element: Element) => { const { left, right, top, bottom } = element.getBoundingClientRect(); return { left, right, top, bottom }; };
  const lines = [...canvas.querySelectorAll('.osmd-staffline')].map((line) => {
    const bars = [...line.querySelectorAll('.vf-measure')];
    return {
      bars: bars.map((bar) => ({
        ...box(bar.querySelector('.vf-stave')!),
        meter: [...bar.querySelectorAll('.vf-timesignature')].map(box)[0],
        notes: [...bar.querySelectorAll('.vf-notehead')].map(box),
      })),
    };
  });
  const texts = [...canvas.querySelectorAll('text')].map((text) => ({ text: text.textContent ?? '', bold: text.getAttribute('font-weight') === 'bold', kind: `${text.getAttribute('class') ?? ''} ${text.parentElement!.getAttribute('class') ?? ''}`, ...box(text) }));
  const first = canvas.querySelector('.vf-stave')!.getBoundingClientRect();
  return { lines, texts, tempos: [...canvas.querySelectorAll('.vf-stavetempo')].map(box), space: first.height / 4 };
});

test('PG35: "To Coda" stands over the bar that is still played', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j1'));
  const { lines, texts } = await read(page);
  const bar8 = lines.flatMap((line) => line.bars)[7]!;
  const to = texts.find((entry) => /^To\b/.test(entry.text.trim()))!;
  expect(to.left).toBeGreaterThan(bar8.left);
  expect(to.right).toBeLessThan(bar8.right);
});

for (const [name, word] of [['j5', 'Folk'], ['j1', 'Medium Swing'], ['j3-four-staves', 'Calm']] as const) {
  test(`PG36, PG37: "${word}" before its number, from the meter on, and clear of the staff`, async ({ page }, testInfo) => {
    await open(page, testInfo, job(name));
    const { lines, texts, tempos, space } = await read(page);
    const text = texts.find((entry) => entry.text.trim() === word && entry.bold)!;
    const bar = lines[0]!.bars[0]!;
    expect(tempos[0]!.left, 'number behind the word').toBeGreaterThan(text.right);
    expect(Math.abs(text.left - bar.meter!.left), 'from the meter on').toBeLessThan(space);
    expect(bar.top - tempos[0]!.bottom, 'above the staff').toBeGreaterThan(0.6 * space);
  });
}

test('PG38: a rehearsal mark stands at the barline, clear of the first note', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j4'));
  const { lines, texts, space } = await read(page);
  const mark = texts.find((entry) => entry.text === 'A' && entry.kind.includes('stavesection'))!;
  const bar = lines.flatMap((line) => line.bars).find((entry) => mark.left > entry.left - space && mark.right < entry.right && entry.top > mark.top && entry.top - mark.bottom < 6 * space)!;
  expect(mark.right, 'before the note').toBeLessThan(bar.notes[0]!.left);
  expect(bar.top - mark.bottom, 'above the staff').toBeGreaterThan(0.6 * space);
});

test('PG39: the hairpin of the flute lies nearer to the flute than to the clarinet', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j4'));
  const drawn = (await page.evaluate(readDrawn, 'screen'))!;
  const [segment] = drawn.wedges[0]!.segments;
  const { top, scale } = drawn.svg[segment.page]!;
  const { lines } = await read(page);
  const [flute, clarinet] = lines;
  const middle = top + (segment.y + segment.bottom) / 2 * scale;
  expect(middle - flute!.bars[0]!.bottom).toBeLessThan(clarinet!.bars[0]!.top - middle);
});

test('PG41: the note behind a grace note has its stem as without it, and a tuplet stands at its stems', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j2'));
  const stem = await page.locator('[data-testid="score-canvas"] .vf-stavenote').evaluateAll((notes) => {
    const note = notes.find((entry) => entry.querySelector(':scope > .vf-modifiers .vf-stavenote'))!;
    const [line, head] = ['.vf-stem', '.vf-notehead'].map((part) => note.querySelector(`:scope > .vf-note > ${part}`)!.getBoundingClientRect());
    return { below: line!.bottom - head!.bottom, above: head!.top - line!.top };
  });
  expect(stem.below, 'the B has its stem down').toBeGreaterThan(stem.above);
  // The two triplets of bar 17 have their beams below; the one of bar 3 lies above.
  const tuplets = await page.locator('[data-testid="score-canvas"] .vf-tuplet').evaluateAll((marks) => marks.map((mark) => {
    const { top, bottom } = mark.getBoundingClientRect();
    const stave = mark.closest('.vf-measure')!.querySelector('.vf-stave')!.getBoundingClientRect();
    return (top + bottom) / 2 > (stave.top + stave.bottom) / 2 ? 'below' : 'above';
  }));
  expect(tuplets).toEqual(['above', 'below', 'below']);
});

test('PG42: the second page has its number, the first has none', async ({ page }, testInfo) => {
  const xml = job('j2').replace('<measure number="13">', '<measure number="13"><print new-page="yes"/>');
  expect(xml).toContain('new-page="yes"');
  await open(page, testInfo, xml);
  const pages = page.locator('[data-testid="score-canvas"] svg');
  await expect(pages).toHaveCount(2);
  await expect(pages.nth(0).locator('.nex-page-number')).toHaveCount(0);
  await expect(pages.nth(1).locator('.nex-page-number')).toHaveText('2');
});

test('PG45: beams rise by less than two spaces, and one with a farther note between its ends lies flat', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j4'));
  const rises = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const space = canvas.querySelector('.vf-stave')!.getBoundingClientRect().height / 4;
    // A beam is half a space thick; what its box is higher is its rise.
    return [...canvas.querySelectorAll('path.vf-beam, .vf-beam path')].map((beam) => beam.getBoundingClientRect().height / space - 0.5).filter((rise) => rise >= -0.1);
  });
  expect(rises.length).toBeGreaterThan(4);
  expect(Math.max(...rises)).toBeLessThan(1.9);
});

test('PG46, PG47: a hairpin and the words of a staff begin with their note, a dynamic stays behind the barline', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j4'));
  const { lines, texts, space } = await read(page);
  const solo = texts.find((entry) => entry.text === 'Solo')!;
  const clarinet = lines.find((line) => line.bars[0]!.top > solo.top)!;
  const bar = clarinet.bars.find((entry) => solo.left > entry.left - space && solo.left < entry.right)!;
  expect(Math.abs(solo.left - Math.min(...bar.notes.map((note) => note.left))), 'words').toBeLessThan(0.3 * space);
  const drawn = (await page.evaluate(readDrawn, 'screen'))!;
  const [segment] = drawn.wedges[0]!.segments;
  const wedge = await page.locator('.osmd-wedge').first().boundingBox();
  const under = lines[0]!.bars.find((entry) => wedge!.x > entry.left - space && wedge!.x < entry.right)!;
  expect(segment).toBeTruthy();
  expect(Math.abs(wedge!.x - Math.min(...under.notes.map((note) => note.left))), 'hairpin').toBeLessThan(0.3 * space);
});

test('PG47, PG48: "mp" is clear of the barline, and two brackets in a row do not touch', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j2'));
  const { lines, texts, space } = await read(page);
  for (const text of texts.filter((entry) => entry.kind.includes('osmd-dynamic'))) {
    const line = lines.filter((entry) => entry.bars[0]!.top < text.top).at(-1)!;
    const bar = line.bars.find((entry) => text.right > entry.left && text.right < entry.right)!;
    expect(text.left - bar.left, `${text.text} behind its barline`).toBeGreaterThan(0.3 * space);
  }
  const brackets = await page.evaluate(() => [...document.querySelectorAll('[data-testid="score-canvas"] .vf-tuplet')].map((tuplet) => {
    const { left, right, top } = tuplet.getBoundingClientRect();
    return { left, right, top };
  }));
  const [first, second] = brackets.filter((entry, _, all) => all.some((other) => other !== entry && Math.abs(other.top - entry.top) < 2 * space)).sort((a, b) => a.left - b.left);
  expect(second!.left - first!.right).toBeGreaterThan(0.4 * space);
});

test('PG49: rehearsal marks and the numbers of endings are as large as the words of the page', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j1'));
  const { texts, space } = await read(page);
  const height = (found: (typeof texts)[number]) => (found.bottom - found.top) / space;
  expect(height(texts.find((entry) => entry.text === 'A' && entry.kind.includes('stavesection'))!)).toBeGreaterThan(2.2);
  expect(height(texts.find((entry) => entry.text === '1.')!)).toBeGreaterThan(1.8);
});

/** Left edges of the heads of a bar of the first staff, one for each time. */
const onsets = (bar: { notes: Array<{ left: number }> }) => [...new Set(bar.notes.map((note) => Math.round(note.left * 10) / 10))].sort((left, right) => left - right);
const steps = (places: number[]) => places.slice(1).map((place, index) => place - places[index]!);

test('PG50: equal notes stand at equal distances', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j4'));
  const eighths = steps(onsets((await read(page)).lines[0]!.bars[2]!));
  expect(eighths).toHaveLength(7);
  expect(Math.max(...eighths) / Math.min(...eighths)).toBeLessThan(1.05);
});

test('PG50: a quarter has half as much room again as an eighth', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j5'));
  // Bar 7: two quarters, two eighths and a quarter.
  const bar7 = (await read(page)).lines[2]!.bars[1]!;
  const [, second, third, fourth] = steps(onsets(bar7));
  expect(second! / third!).toBeCloseTo(1.5, 1);
  expect(fourth! / third!).toBeCloseTo(1, 1);
});

test('PG51, PG52: a beam whose ends draw alike goes by the notes inside, and an accent stands above the staff', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j2'));
  const found = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const part = (note: Element, name: string) => note.querySelector(`:scope > .vf-note > ${name}`)!.getBoundingClientRect();
    const bar5 = [...canvas.querySelectorAll('.vf-measure')].find((bar) => bar.id === 'osmd-m4-0')!;
    const accented = [...canvas.querySelectorAll('.vf-stavenote')].find((note) => note.querySelector(':scope > .vf-modifiers .vf-stavenote'))!;
    const accent = accented.querySelector(':scope > .vf-modifiers > path')!.getBoundingClientRect();
    return {
      beamAboveHeads: Math.min(...[...bar5.querySelectorAll('.vf-stavenote')].slice(0, 4).map((note) => part(note, '.vf-notehead').top)) - bar5.querySelector('.vf-beam')!.getBoundingClientRect().bottom,
      accentAboveStaff: accented.closest('.vf-measure')!.querySelector('.vf-stave')!.getBoundingClientRect().top - accent.bottom,
    };
  });
  expect(found.beamAboveHeads, 'G4 A4 B4 D5: stems up').toBeGreaterThan(0);
  expect(found.accentAboveStaff).toBeGreaterThan(0);
});

test('PG53: every hairpin begins at the edge of its first head, also over two voices', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j2'));
  const { lines, space } = await read(page);
  const starts = await page.locator('.osmd-wedge').evaluateAll((wedges) => wedges.map((wedge) => { const { left, top } = wedge.getBoundingClientRect(); return { left, top }; }));
  expect(starts.length).toBeGreaterThan(4);
  for (const wedge of starts) {
    const line = lines.filter((entry) => entry.bars[0]!.top < wedge.top).at(-1)!;
    const near = Math.min(...line.bars.flatMap((bar) => bar.notes.map((note) => Math.abs(note.left - wedge.left))));
    // Bar 17: an "mp" stands under the first note, the hairpin behind it.
    const behindDynamic = await page.locator('.osmd-dynamic').evaluateAll((marks, at) => marks.some((mark) => { const box = mark.getBoundingClientRect(); return box.right < at.left && at.left - box.right < at.space && Math.abs(box.top - at.top) < 3 * at.space; }), { ...wedge, space });
    expect(behindDynamic || near < 0.2 * space, `hairpin at ${Math.round(wedge.left)}: ${(near / space).toFixed(2)} spaces from a head`).toBe(true);
  }
});

test('PG54: the number of a line stands above the head of its clef', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j3-four-staves'));
  const { number, clef } = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const number = canvas.querySelector('.osmd-measure-number')!.getBoundingClientRect();
    const clefs = [...canvas.querySelectorAll('.vf-clef')].map((entry) => entry.getBoundingClientRect());
    return { number: number.bottom, clef: clefs.reduce((best, entry) => (Math.abs(entry.top - number.bottom) < Math.abs(best.top - number.bottom) ? entry : best)).top };
  });
  expect(number).toBeLessThanOrEqual(clef + 0.5);
});

test('PG55: the figures of tablature stand under the middle of the heads', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j5'));
  const { off, space } = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const middle = (element: Element) => { const { left, right } = element.getBoundingClientRect(); return (left + right) / 2; };
    const heads = [...canvas.querySelectorAll('.vf-notehead')].map(middle);
    return {
      off: [...canvas.querySelectorAll('.vf-tabnote text')].filter((figure) => /^\d+$/.test(figure.textContent ?? '')).map((figure) => Math.min(...heads.map((head) => Math.abs(head - middle(figure))))),
      space: canvas.querySelector('.vf-stave')!.getBoundingClientRect().height / 4,
    };
  });
  expect(off.length).toBeGreaterThan(20);
  expect(Math.max(...off) / space).toBeLessThan(0.15);
});

for (const [name, bars] of [['j1', [4, 5, 3, 4, 4]], ['j2', [5, 5, 5, 5, 4]]] as const) {
  test(`PG62: ${name} as MuseScore exports it keeps its lines`, async ({ page }, testInfo) => {
    await open(page, testInfo, job(`${name}.musescore`));
    const { lines } = await read(page);
    const staves = name === 'j1' ? 1 : 2;
    expect(lines.filter((_, index) => index % staves === 0).map((line) => line.bars.length)).toEqual(bars);
  });
}

test('MU28: segno, coda and "D.S. al Coda" of a MuseScore file are on the page', async ({ page }, testInfo) => {
  await open(page, testInfo, job('pg9-crowded.musescore'));
  const { texts } = await read(page);
  const all = texts.map((entry) => entry.text).join('|');
  expect(all).toMatch(/D\.S\. al Coda/);
  expect(all).not.toMatch(/[\ue000-\uf8ff]/);
});

test('PG61: "D.S. al Coda" is on the page also where no segno stands before it', async ({ page }, testInfo) => {
  await open(page, testInfo, job('pg9-crowded').replace(/<direction placement="above"><direction-type><segno\/>.*?<\/direction>/, ''));
  const { texts } = await read(page);
  expect(texts.map((entry) => entry.text).join('|')).toMatch(/D\.S\./);
});

test('PG63: in print "Folk ♩ = 92" is one line too, over a fingering', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j5'));
  await page.getByRole('button', { name: 'View', exact: true }).click();
  await page.getByRole('menuitem', { name: /print view/i }).click();
  await page.locator('.nex-print-preview .vf-stavenote').first().waitFor();
  const { word, number } = await page.locator('.nex-print-preview').evaluate((sheet) => {
    const box = (element: Element) => { const { left, right, bottom, height } = element.getBoundingClientRect(); return { left, right, bottom, height }; };
    return { word: box([...sheet.querySelectorAll('text')].find((text) => text.textContent === 'Folk')!), number: box(sheet.querySelector('.vf-stavetempo text')!) };
  });
  expect(number.left, 'number behind the word').toBeGreaterThan(word.right);
  expect(Math.abs(number.bottom - word.bottom), 'on one line').toBeLessThan(word.height / 4);
});

test('PG64: a staccato dot is nearer to its note than to the metronome mark above it', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j2'));
  const { lines, tempos, space } = await read(page);
  const bar = lines.flatMap((line) => line.bars).filter((entry) => entry.meter && entry.notes.length === 5)[0]!;
  const mark = tempos.find((tempo) => tempo.bottom < bar.top && bar.top - tempo.bottom < 8 * space && tempo.left > bar.left - space && tempo.left < bar.right)!;
  // The third head stands on the first line above the staff's top, its dot over it.
  expect((bar.notes[2]!.top - mark.bottom) / space).toBeGreaterThan(1.9);
});

test('PG65: a low note and the high note of the player below keep two spaces between them', async ({ page }, testInfo) => {
  const half = (step: string, octave: number) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>2</duration><voice>1</voice><type>half</type></note>`;
  const part = (id: string, clef: string, notes: string) => `<part id="${id}"><measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time>${clef}</attributes>${notes}</measure></part>`;
  await open(page, testInfo, `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Trombone</part-name></score-part><score-part id="P2"><part-name>Violin</part-name></score-part></part-list>${
    part('P1', '<clef><sign>F</sign><line>4</line></clef>', half('D', 2) + half('D', 2))}${part('P2', '<clef><sign>G</sign><line>2</line></clef>', half('C', 6) + half('C', 6))}</score-partwise>`);
  const gaps = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const sheet = canvas.querySelector('svg')!;
    const heads = [...sheet.querySelectorAll('.osmd-staffline')].map((line) => [...line.querySelectorAll('.vf-notehead')].map((head) => head.getBoundingClientRect()));
    const space = sheet.querySelector('.vf-stave')!.getBoundingClientRect().height / 4;
    return heads.slice(1).map((below, index) => Math.min(99, ...below.flatMap((low) => heads[index]!
      .filter((high) => high.left < low.right + space && high.right > low.left - space).map((high) => (low.top - high.bottom) / space))));
  });
  expect(gaps).toHaveLength(1);
  expect(Math.min(...gaps)).toBeGreaterThan(1.7);
});

test('PG66: a hairpin and the dynamic it leads to over the barline stand on one level', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j2'));
  const off = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const space = canvas.querySelector('.vf-stave')!.getBoundingClientRect().height / 4;
    const marks = [...canvas.querySelectorAll('.osmd-dynamic')].map((mark) => mark.getBoundingClientRect());
    return [...canvas.querySelectorAll('.osmd-wedge')].map((wedge) => wedge.getBoundingClientRect()).flatMap((wedge) => {
      const next = marks.filter((mark) => mark.left > wedge.right - 1 && mark.left - wedge.right < 3.5 * space && Math.abs(mark.top - wedge.top) < 6 * space)[0];
      return next ? [Math.abs((next.top + next.bottom) / 2 - (wedge.top + wedge.bottom) / 2) / space] : [];
    });
  });
  expect(off.length).toBeGreaterThan(1);
  expect(Math.max(...off)).toBeLessThan(0.8);
});

test('PG67: a tie over a bar rises above the line of the staff it would lie on', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j1'));
  const { tie, lines, space } = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const longest = [...canvas.querySelectorAll('.vf-stavetie')].sort((left, right) => right.getBoundingClientRect().width - left.getBoundingClientRect().width)[0]!;
    const { top, height, left } = longest.getBoundingClientRect();
    const stave = [...canvas.querySelectorAll('.vf-stave')].map((entry) => entry.getBoundingClientRect())
      .filter((entry) => entry.left <= left && entry.right > left).sort((a, b) => Math.abs(a.top - top) - Math.abs(b.top - top))[0]!;
    const unit = stave.height / 4;
    return { tie: { top, height }, space: unit, lines: [0, 1, 2, 3, 4].map((line) => stave.top + line * unit) };
  });
  expect(tie.height / space, 'height of a tie of a whole bar').toBeGreaterThan(1);
  // The middle of its black at the highest place.
  expect(Math.min(...lines.map((line) => Math.abs(line - (tie.top + space * 0.1)))) / space, 'distance to a line').toBeGreaterThan(0.15);
});

test('PG68: thin and heavy stroke of the final barline are apart, the number of an ending is under its bracket', async ({ page }, testInfo) => {
  await open(page, testInfo, job('j1'));
  const { gaps, numbers, space } = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const last = [...canvas.querySelectorAll('.osmd-staffline')].at(-1)!;
    const staff = last.querySelector('.vf-stave')!.getBoundingClientRect();
    const strokes = [...last.querySelectorAll('rect')].map((rect) => rect.getBoundingClientRect())
      .filter((rect) => rect.height > staff.height * 0.9 && rect.width < staff.height / 4).sort((left, right) => left.left - right.left).slice(-2);
    return {
      space: staff.height / 4,
      gaps: [strokes[1]!.left - strokes[0]!.right],
      numbers: [...canvas.querySelectorAll('.vf-volta')].flatMap((volta) => {
        const text = volta.querySelector('text');
        if (!text) return [];
        const box = text.getBoundingClientRect();
        // Digits are seven tenths of the letter size high, and stand on the baseline.
        const baseline = box.top + (Number(text.getAttribute('y')) - (text as unknown as SVGTextElement).getBBox().y) * (box.height / (text as unknown as SVGTextElement).getBBox().height);
        return [{ label: text.textContent, room: baseline - 0.72 * parseFloat(getComputedStyle(text).fontSize) * (box.height / (text as unknown as SVGTextElement).getBBox().height) - volta.getBoundingClientRect().top }];
      }),
    };
  });
  expect(gaps[0]! / space, 'MuseScore: endBarDistance 0.37').toBeGreaterThan(0.36);
  expect(numbers.map((entry) => entry.label)).toEqual(['1.', '2.']);
  for (const { room } of numbers) expect(room / space, 'line to number').toBeGreaterThan(0.35);
});

test('WF42, WF45: a pickup is not counted in the bar numbers, and the copyright line is at the foot of the first page', async ({ page }, testInfo) => {
  const quarters = (count: number) => '<note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>'.repeat(count);
  await open(page, testInfo, `<score-partwise version="4.0"><identification><rights>© 2026 Nobody</rights></identification><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1" implicit="yes"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${quarters(1)}</measure>${
    Array.from({ length: 11 }, (_, index) => `<measure number="${index + 2}">${quarters(4)}</measure>`).join('')}</part></score-partwise>`);
  const { bars, printed, foot } = await page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="score-canvas"]')!;
    const texts = [...canvas.querySelectorAll('text')];
    const sheet = canvas.querySelector('svg')!.getBoundingClientRect();
    return {
      bars: [...canvas.querySelectorAll('.osmd-staffline')].map((line) => line.querySelectorAll('.vf-measure').length),
      printed: texts.map((text) => text.textContent ?? '').filter((text) => /^\d+$/.test(text)).map(Number),
      foot: texts.filter((text) => text.textContent?.includes('Nobody')).map((text) => (text.getBoundingClientRect().top - sheet.top) / sheet.height),
    };
  });
  // The first line holds the pickup and so one bar less than it draws.
  expect(printed).toEqual(bars.slice(0, -1).map((_, index) => bars.slice(0, index + 1).reduce((sum, count) => sum + count, 0)));
  expect(foot).toHaveLength(1);
  expect(foot[0]).toBeGreaterThan(0.85);
});
