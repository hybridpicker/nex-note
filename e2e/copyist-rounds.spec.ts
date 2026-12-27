import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { EntrySession } from './support/entry-session';

/* WF55 to WF67 and PG73 of docs/first-class-editor-ledger.md: what two copyists found around the score in rounds 2 and 3. */
const blank = (more = {}) => createNewScoreXml({ ...createDefaultNewScoreDraft(), title: 'Harbour', instrumentIds: ['flute', 'clarinet-bb', 'cello'], measureCount: 24, ...more });
const PICKUP = { pickup: { enabled: true, beats: 1, beatType: 4 } };
const status = (page: Page) => page.locator('.nex-bottom-bar').getByTestId('selection-status');
const viewport = (page: Page) => page.getByTestId('score-viewport');

test('WF55 and WF56: Find and the playback count the bars as the page does, the pickup is bar 0', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: blank(PICKUP) });
  for (const [typed, shown] of [['12', '12'], ['0', '0'], ['1', '1']] as const) {
    await session.keys('Cmd+f');
    await page.keyboard.type(typed);
    await page.keyboard.press('Enter');
    await expect(status(page)).toContainText(`Bar ${shown},`);
    await page.keyboard.press('Escape');
  }
  await session.keys('Cmd+f');
  await page.keyboard.type('12');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  await expect(page.locator('.nex-bottom-bar')).toContainText(/Bar 1[234](?!\d)/);
  await expect(page.locator('.nex-bottom-bar')).not.toContainText('Measure');
  await page.keyboard.press('Space');
});

test('WF57: every New Score begins afresh, with the keys in the first field', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank() });
  for (let round = 0; round < 2; round += 1) {
    await page.getByRole('button', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: /^New/ }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement!.tagName))).toBe(true);
    // The copyist left it on its last page; the next one opened there for a moment and lost the focus.
    await dialog.getByRole('button', { name: /Score information|Information/ }).first().click();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
});

test('WF59 and WF67: Cmd+P prints the pages, Escape and a button leave the print view', async ({ page }, testInfo) => {
  await page.addInitScript(() => { (window as unknown as { printed: number }).printed = 0; window.print = () => { (window as unknown as { printed: number }).printed += 1; }; });
  const session = await EntrySession.boot(page, testInfo, { xml: blank() });
  await session.keys('Cmd+p');
  await expect(page.locator('.nex-print-preview .vf-stave').first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.nex-print-preview')).toHaveCount(0);
  await expect(page.getByTestId('score-canvas')).toBeVisible();
  await session.keys('Cmd+p');
  await page.locator('.nex-print-preview-shell').getByRole('button', { name: 'Back to edit view' }).click();
  await expect(page.locator('.nex-print-preview')).toHaveCount(0);
});

test('WF61: with a part on the page the export offers it as a file of its own', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank() });
  const partsIn = async (item: RegExp) => {
    await page.getByTestId('export-menu').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()]);
    const zip = await JSZip.loadAsync(readFileSync((await download.path())!));
    const xml = await zip.file(/^[^/]*\.(musicxml|xml)$/)[0]!.async('string');
    return { name: download.suggestedFilename(), parts: [...xml.matchAll(/<part id="(P\d)">/g)].map((match) => match[1]) };
  };
  expect((await partsIn(/^MusicXML/)).parts).toEqual(['P1', 'P2', 'P3']);
  await page.getByLabel('Score or part').selectOption({ label: 'Clarinet in Bb' });
  await expect(status(page)).toBeVisible();
  const part = await partsIn(/MusicXML: Clarinet/);
  expect(part.parts).toEqual(['P2']);
  expect(part.name).toContain('Clarinet');
  expect((await partsIn(/MusicXML: full score/)).parts).toEqual(['P1', 'P2', 'P3']);
});

test('WF65: another part and another score begin at the head of the page', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank({ measureCount: 80 }) });
  await page.getByLabel('Score view mode').selectOption('page');
  const top = () => viewport(page).evaluate((element) => element.scrollTop);
  const down = () => viewport(page).evaluate((element) => { element.scrollTo({ top: 600 }); return element.scrollTop; });
  expect(await down()).toBeGreaterThan(300);
  await page.getByLabel('Score or part').selectOption({ label: 'Cello' });
  await expect.poll(top).toBe(0);
  await page.getByLabel('Score or part').selectOption({ index: 0 });
  await expect(page.locator('[data-testid="score-canvas"] .vf-stave').nth(20)).toBeAttached({ timeout: 20_000 });
  expect(await down()).toBeGreaterThan(300);
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: /^New/ }).first().click();
  await page.getByRole('button', { name: /^Flute/ }).first().click();
  await page.getByRole('button', { name: 'Create score' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(top).toBe(0);
});

test('WF66: a field that closes leaves no frame around the score, Tab shows one', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: blank() });
  await session.keys('Cmd+Home Cmd+t');
  await page.keyboard.press('Escape');
  await expect(viewport(page)).toBeFocused();
  const frame = () => viewport(page).evaluate((element) => getComputedStyle(element).outlineStyle);
  expect(await frame()).toBe('none');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(viewport(page)).toBeFocused();
  expect(await frame()).toBe('solid');
});

test('PG73: D.S. al Coda and D.C. al Fine end at the barline', async ({ page }, testInfo) => {
  const words = (bar: number, text: string) => (xml: string) => xml.replace(new RegExp(`(<measure number="${bar}">)`), `$1<direction placement="above"><direction-type><words>${text}</words></direction-type><staff>1</staff></direction>`);
  const xml = [words(2, 'D.S. al Coda'), words(6, 'D.C. al Fine')].reduce((score, add) => add(score), blank({ instrumentIds: ['flute'], measureCount: 8 }));
  await EntrySession.boot(page, testInfo, { xml });
  for (const text of ['D.S. al Coda', 'D.C. al Fine']) {
    const gap = await page.getByTestId('score-canvas').evaluate((canvas, wanted) => {
      const label = [...canvas.querySelectorAll('text')].find((element) => element.textContent === wanted)!.getBoundingClientRect();
      const staves = [...canvas.querySelectorAll('.vf-stave')].map((element) => element.getBoundingClientRect());
      const own = staves.filter((box) => box.left < label.left + label.width / 2 && box.right > label.left + label.width / 2 && box.bottom > label.top).sort((a, b) => a.top - b.top)[0]!;
      return (own.right - label.right) / (own.height / 4);
    }, text);
    expect(gap, text).toBeGreaterThan(-0.3);
    expect(gap, text).toBeLessThan(1.5);
  }
});

const sung = (words: Array<[string, string]>) => {
  let index = 0;
  return blank({ instrumentIds: ['voice'], measureCount: 4 }).replace(/<note>[\s\S]*?<\/note>/g, () => Array.from({ length: 2 }, () => {
    const [text, syllabic] = words[index % words.length]!;
    index += 1;
    return `<note><pitch><step>A</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><type>half</type><lyric number="1"><syllabic>${syllabic}</syllabic><text>${text}</text></lyric></note>`;
  }).join(''));
};

test('WF69: a double click on a syllable opens it, and it stays in its word', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: sung([['har', 'begin'], ['bour', 'end'], ['wind', 'single'], ['sings', 'single']]) });
  const syllable = (text: string) => page.getByTestId('score-canvas').locator('text', { hasText: new RegExp(`^${text}$`) });
  const lines = async () => [...(await session.xml()).matchAll(/<syllabic>(\w+)<\/syllabic>\s*<text>([^<]*)</g)].slice(0, 4).map((match) => `${match[2]}:${match[1]}`);
  await syllable('bour').first().dblclick();
  const field = page.getByTestId('inline-entry-popover').locator('input').first();
  await expect(field).toHaveValue('bour');
  await field.fill('bor');
  await page.keyboard.press('Enter');
  await expect.poll(lines).toEqual(['har:begin', 'bor:end', 'wind:single', 'sings:single']);
  await syllable('wind').first().dblclick();
  await expect(field).toHaveValue('wind');
  await field.fill('');
  await page.keyboard.press('Enter');
  await expect.poll(lines).toEqual(['har:begin', 'bor:end', 'sings:single', 'har:begin']);
});

test('WF70: the status bar names a selected chord symbol', async ({ page }, testInfo) => {
  const xml = blank({ instrumentIds: ['flute'], measureCount: 4 }).replace('<measure number="2">', '<measure number="2"><harmony><root><root-step>G</root-step></root><kind>dominant</kind></harmony>');
  await EntrySession.boot(page, testInfo, { xml });
  await page.getByTestId('score-canvas').locator('text', { hasText: /^G7$/ }).first().click();
  await expect(status(page)).toContainText('Bar 2');
  await expect(status(page)).toContainText('G7');
});

test('WF71: Go to and a click select the note, not its grace note with it', async ({ page }, testInfo) => {
  const note = (step: string, grace: boolean) => `<note>${grace ? '<grace slash="yes"/>' : ''}<pitch><step>${step}</step><octave>5</octave></pitch>${grace ? '' : '<duration>32</duration>'}<voice>1</voice><type>${grace ? 'eighth' : 'whole'}</type></note>`;
  let bar = 0;
  const xml = blank({ instrumentIds: ['flute'], measureCount: 4 }).replace(/<note>[\s\S]*?<\/note>/g, (rest) => ((bar += 1) === 3 ? note('D', true) + note('C', false) : rest));
  const session = await EntrySession.boot(page, testInfo, { xml });
  await session.keys('Cmd+f');
  await page.keyboard.type('3');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(status(page)).toContainText('C5');
  await expect(status(page)).toContainText('Bar 3');
  // A click on the note leaves its grace note alone as well.
  await session.keys('Escape');
  await page.locator('[data-testid="score-canvas"] .vf-stavenote').nth(2).locator('.vf-notehead').first().click();
  await expect(status(page)).toContainText('C5');
  await session.keys('ArrowUp');
  await expect.poll(async () => [...(await session.xml()).matchAll(/<step>(\w)<\/step>(?:\s*<alter>(-?\d)<\/alter>)?/g)].map((match) => `${match[1]}${match[2] ?? ''}`)).toEqual(['D', 'C1']);
});

test('PG74: the last syllable of a bar keeps clear of the first of the next', async ({ page }, testInfo) => {
  const note = (step: string, octave: number, duration: number, type: string, text: string) => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type>${duration === 12 ? '<dot/>' : ''}<lyric number="1"><syllabic>single</syllabic><text>${text}</text></lyric></note>`;
  let bar = 0;
  await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['voice'], measureCount: 8 }).replace(/<note>[\s\S]*?<\/note>/g, () => ((bar += 1) % 2
    ? `${note('G', 4, 16, 'half', 'while')}${note('A', 4, 12, 'quarter', 'the')}${note('B', 4, 4, 'eighth', 'strength')}`
    : `${note('C', 5, 16, 'half', 'murmurs')}${note('C', 5, 16, 'half', 'through')}`)) });
  const gaps = await page.getByTestId('score-canvas').evaluate((canvas) => {
    const staff = canvas.querySelector('.vf-stave')!.getBoundingClientRect().height / 4;
    const boxes = [...canvas.querySelectorAll('text')].filter((text) => /^(while|the|strength|murmurs|through)$/.test(text.textContent!)).map((text) => text.getBoundingClientRect());
    return boxes.slice(1).flatMap((box, index) => (Math.abs(box.top - boxes[index]!.top) < 3 ? [(box.left - boxes[index]!.right) / staff] : []));
  });
  expect(gaps.length).toBeGreaterThan(3);
  expect(Math.min(...gaps)).toBeGreaterThan(0.5);
});

test('PG75: the name of a part stands beside the title, not close above the staff', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank() });
  await page.getByLabel('Score or part').selectOption({ label: 'Clarinet in Bb' });
  const name = page.getByTestId('score-canvas').locator('text', { hasText: /^Clarinet in B/ });
  await expect(name).toHaveCount(1);
  const [label, title, staff] = await Promise.all([name, page.getByTestId('score-canvas').locator('text', { hasText: /^Harbour$/ }), page.locator('[data-testid="score-canvas"] .vf-stave').first()].map(async (item) => (await item.boundingBox())!));
  expect(label.y + label.height).toBeLessThan(title.y + title.height + 1);
  expect(staff.y - label.y - label.height).toBeGreaterThan(staff.height / 2);
  expect(label.x + label.width).toBeLessThan(title.x);
});

/* WF79, WF80, WF82, WF86 and PG76 to PG81: what the copyists of rounds 4 and 5 found on the page. */
const NOTE = (step: string, octave: number, duration: number, type: string, more = '') => `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type>${more}</note>`;
const SUNG = (text: string, held = false) => `<lyric number="1"><syllabic>single</syllabic><text>${text}</text>${held ? '<extend/>' : ''}</lyric>`;
const barsOf = (xml: string, bars: string[]) => { let bar = 0; return xml.replace(/<note>[\s\S]*?<\/note>/g, (rest) => bars[bar++] ?? rest); };

test('WF79: in Playback a click beside the page leaves the play position alone', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['flute'], measureCount: 4 }) });
  await page.getByText('Playback', { exact: true }).first().click();
  const view = (await viewport(page).boundingBox())!;
  const score = (await page.getByTestId('score-canvas').boundingBox())!;
  const bar = (await page.locator('[data-measure-number="3"]').first().boundingBox())!;
  const position = () => viewport(page).getAttribute('data-playback-measure');
  await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await expect.poll(position).toBe('3');
  expect(view.y + view.height).toBeGreaterThan(score.y + score.height + 60);
  await page.mouse.click(score.x + score.width * 0.95, view.y + view.height - 20);
  await page.waitForTimeout(400);
  expect(await position()).toBe('3');
});

test('WF80: the caret of a second voice stands at the rest it will replace, in any bar', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: applyDocumentCommands(buildDocumentState(blank({ instrumentIds: ['piano'], measureCount: 6 })), [{ type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 1 }]).xml });
  await session.keys('N 5 . e 4 d 5 c Cmd+3 d e f 5 g Escape Cmd+Home Cmd+ArrowRight N Cmd+Alt+2 5 a');
  await expect(status(page)).toContainText('Bar 2, beat 2');
  const second = (await session.caret())!.x;
  await session.keys('a');
  await expect(status(page)).toContainText('Bar 2, beat 3');
  await expect.poll(async () => (await session.caret())!.x - second).toBeGreaterThan(15);
});

test('WF82: a click on one of two grace notes selects it, and the keys change it alone', async ({ page }, testInfo) => {
  const grace = (step: string) => `<note><grace slash="yes"/><pitch><step>${step}</step><octave>4</octave></pitch><voice>1</voice><type>eighth</type></note>`;
  const session = await EntrySession.boot(page, testInfo, { xml: barsOf(blank({ instrumentIds: ['flute'], measureCount: 4 }), [grace('E') + grace('F') + NOTE('A', 4, 32, 'whole')]) });
  const small = page.locator('[data-testid="score-canvas"] .vf-gracenotegroup .vf-notehead, [data-testid="score-canvas"] .vf-notehead');
  const names = [];
  for (let index = 0; index < 3; index += 1) { await small.nth(index).click({ force: true }); names.push(/([A-G]\d)/.exec((await status(page).textContent())!)?.[1]); await session.keys('Escape'); }
  expect([...names].sort()).toEqual(['A4', 'E4', 'F4']);
  await small.nth(names.indexOf('E4')).click({ force: true });
  await session.keys('ArrowUp');
  await expect.poll(async () => [...(await session.xml()).matchAll(/<step>(\w)<\/step>(?:\s*<alter>(-?\d)<\/alter>)?/g)].slice(0, 3).map((match) => `${match[1]}${match[2] ?? ''}`)).toEqual(['F', 'F', 'A']);
});

test('PG76: a hairpin that is broken over two lines keeps clear of the left hand', async ({ page }, testInfo) => {
  const wedge = (type: string) => `<direction placement="below"><direction-type><wedge type="${type}" number="1"/></direction-type><staff>1</staff></direction>`;
  const commands = [1, 2, 3, 4, 5, 6].flatMap((measureNumber) => [0, 2].map((timestampNum) => ({ type: 'insertNoteAt' as const, measureNumber, staffIndex: 2, voiceId: 1, timestampNum, timestampDen: 4, step: 'G', octave: 4, alter: 0, durationType: 'half' as const })));
  const xml = applyDocumentCommands(buildDocumentState(blank({ instrumentIds: ['piano'], measureCount: 6 })), commands).xml
    .replace(/(<measure number="3"[\s\S]*?)(<note)/, `$1${wedge('diminuendo')}$2`)
    .replace(/<measure number="4"[^>]*>/, (bar) => `${bar}<print new-system="yes"/>`)
    .replace(/(<measure number="5"[\s\S]*?)(<note)/, `$1${wedge('stop')}$2`);
  await EntrySession.boot(page, testInfo, { xml });
  const free = await page.getByTestId('score-canvas').evaluate((canvas) => {
    const staff = canvas.querySelector('.vf-stave')!.getBoundingClientRect().height / 4;
    const lines = [...canvas.querySelectorAll('path')].map((path) => path.getBoundingClientRect()).filter((box) => box.width > staff * 6 && box.height > 0 && box.height < staff * 1.2);
    const heads = [...canvas.querySelectorAll('.vf-notehead')].map((head) => head.getBoundingClientRect());
    return { lines: lines.length, hits: lines.filter((line) => heads.some((head) => head.left < line.right && head.right > line.left && head.top < line.bottom && head.bottom > line.top)).length };
  });
  expect(free.lines).toBeGreaterThan(1);
  expect(free.hits).toBe(0);
});

test('PG77 and PG81: the line of a melisma ends with its last note, before the next syllable, and is never a dot', async ({ page }, testInfo) => {
  const chord = '<harmony><root><root-step>G</root-step></root><kind>dominant-ninth</kind></harmony>';
  const xml = barsOf(blank({ instrumentIds: ['voice'], measureCount: 4 }), [
    NOTE('G', 4, 4, 'eighth', SUNG('through', true)) + NOTE('A', 4, 4, 'eighth') + NOTE('B', 4, 8, 'quarter', SUNG('sing')) + NOTE('C', 5, 8, 'quarter', SUNG('sings', true)) + chord + NOTE('D', 5, 8, 'quarter'),
    NOTE('C', 5, 16, 'half', SUNG('once')) + NOTE('B', 4, 16, 'half', SUNG('end')),
  ]);
  await EntrySession.boot(page, testInfo, { xml });
  const seen = await page.getByTestId('score-canvas').evaluate((canvas) => {
    const staff = canvas.querySelector('.vf-stave')!.getBoundingClientRect().height / 4;
    const text = (name: string) => [...canvas.querySelectorAll('text')].find((entry) => entry.textContent === name)!.getBoundingClientRect();
    const row = text('sings');
    const lines = [...canvas.querySelectorAll('path, line, rect')].map((path) => path.getBoundingClientRect()).filter((box) => box.height < 3 && box.width < staff * 40 && box.top > row.top && box.bottom < row.bottom + staff);
    const last = [...canvas.querySelectorAll('.vf-notehead')][4]!.getBoundingClientRect();
    const held = lines.find((line) => line.left > row.right - 2 && line.left < last.right);
    return { shortest: Math.min(...lines.map((line) => line.width)) / staff, over: held ? (held.right - last.right) / staff : null, next: held ? (text('once').left - held.right) / staff : null };
  });
  expect(seen.shortest).toBeGreaterThan(0.95);
  expect(Math.abs(seen.over!)).toBeLessThan(0.4);
  expect(seen.next!).toBeGreaterThan(0.4);
});

test('PG78: a lone start repeat shows no end repeat, and the final barline stays', async ({ page }, testInfo) => {
  const ends = async (repeat: string) => {
    const other = await page.context().newPage();
    await EntrySession.boot(other, testInfo, { xml: blank({ instrumentIds: ['flute'], measureCount: 4 }).replace('<measure number="2">', `<measure number="2">${repeat}`) });
    const marks = await other.getByTestId('score-canvas').evaluate((canvas) => {
      const staff = [...canvas.querySelectorAll('.vf-stave')].at(-1)!.getBoundingClientRect();
      const right = [...canvas.querySelectorAll('.vf-measure')].at(-1)!.getBoundingClientRect().right;
      // The dots of a repeat stand between the lines, right before the barline.
      return [...canvas.querySelectorAll('path')].map((path) => path.getBoundingClientRect()).filter((box) => box.width < staff.height / 4 && box.height < staff.height / 4 && box.right > right - staff.height / 2 && box.top > staff.top && box.bottom < staff.bottom).length;
    });
    await other.close();
    return marks;
  };
  expect(await ends('<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>')).toBe(await ends(''));
});

test('PG79: a staff text stands above and an expression below the same note', async ({ page }, testInfo) => {
  const at = { measureNumber: 1, staffIndex: 1, timestampNum: 0, timestampDen: 32 };
  const xml = applyDocumentCommands(buildDocumentState(blank({ instrumentIds: ['flute'], measureCount: 4 })), [{ type: 'addExpressionText', text: 'pizz.', placement: 'above', ...at }, { type: 'addExpressionText', text: 'dolce', placement: 'below', ...at }]).xml;
  await EntrySession.boot(page, testInfo, { xml });
  const canvas = page.getByTestId('score-canvas');
  const [above, below, staff] = await Promise.all([canvas.locator('text', { hasText: /^pizz\.$/ }), canvas.locator('text', { hasText: /^dolce$/ }), canvas.locator('.vf-stave').first()].map(async (item) => (await item.boundingBox())!));
  expect(above.y + above.height).toBeLessThan(staff.y + 3);
  expect(below.y).toBeGreaterThan(staff.y + staff.height - 3);
});

test('WF86: the cards of the library show the beginning of a score', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['flute'], measureCount: 4 }) });
  await page.getByTitle('Library', { exact: true }).first().click();
  const frame = page.getByTestId('library-score-preview-frame').first();
  const title = page.frameLocator('[data-testid="library-score-preview-iframe"]').first().locator('text', { hasText: /^Harbour$/ });
  await expect(title).toBeVisible({ timeout: 20_000 });
  const card = (await frame.boundingBox())!;
  const clef = (await page.frameLocator('[data-testid="library-score-preview-iframe"]').first().locator('.vf-clef').first().boundingBox())!;
  const name = (await title.boundingBox())!;
  for (const box of [clef, name]) {
    expect(box.x).toBeGreaterThan(card.x);
    expect(box.y).toBeGreaterThan(card.y);
    expect(box.x + box.width).toBeLessThan(card.x + card.width);
  }
});
