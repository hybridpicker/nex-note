import { readFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import JSZip from 'jszip';
import { Midi } from '@tonejs/midi';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score';
import { applyDocumentCommands, buildDocumentState } from '../src/score-core/commands/apply-document-commands';
import { DEFAULT_PAGE_SETUP } from '../src/layout/page-setup';
import { EntrySession } from './support/entry-session';
import { Pointer } from './support/pointer';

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

const flute = (more = {}) => blank({ instrumentIds: ['flute'], measureCount: 4, ...more });
const midiOf = async (page: Page) => {
  // The real one, not the file the other tests answer with.
  await page.unroute('**/api/midi');
  await page.getByTestId('export-menu').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /^MIDI/ }).click()]);
  return new Midi(readFileSync((await download.path())!));
};

test('PG82: the line of a melisma ends under its last note, not at the end of the music', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: flute() });
  await session.keys('N 5 g a b a g a b a 6 g a Escape Cmd+Home Cmd+l');
  await page.keyboard.type('la__');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await session.xml()).toMatch(/<extend type="stop"/);
  const stop = [...((await session.xml()) ?? '').matchAll(/<note\b[\s\S]*?<\/note>/g)].findIndex(([note]) => note.includes('<extend type="stop"'));
  expect(stop).toBeGreaterThan(0);
  const heads = await page.getByTestId('score-canvas').locator('.vf-notehead').evaluateAll((all) => all.map((head) => head.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
  const label = (await page.getByTestId('score-canvas').locator('text', { hasText: /^la$/ }).boundingBox())!;
  const lines = await page.getByTestId('score-canvas').evaluate((canvas, from) => [...canvas.querySelectorAll('path, line, rect')].filter((mark) => !mark.closest('.vf-stave, .vf-measure')).map((mark) => mark.getBoundingClientRect())
    .filter((box) => box.height < 4 && box.width > 12 && Math.abs(box.top - from.y) < from.height && box.left >= from.x + from.width - 2).map(({ left, right }) => ({ left, right })), label);
  expect(lines).toHaveLength(1);
  expect(Math.abs(lines[0]!.right - heads[stop]!.right)).toBeLessThan(6);
});

test('WF96: the exported MIDI has the swing of the score, once and the right way round', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const start = applyDocumentCommands(buildDocumentState(flute()), Array.from({ length: 8 }, (_, index) => ({
    type: 'insertNoteAt', measureNumber: 1, staffIndex: 1, voiceId: 1, timestampNum: index, timestampDen: 8, step: 'CDEFGABC'[index], octave: 5, alter: 0, durationType: 'eighth', isDotted: false,
  })) as unknown as Parameters<typeof applyDocumentCommands>[1]);
  for (const [ratio, place] of [[0.5, 0.5], [0.6, 0.6], [0.667, 0.667], [0.75, 0.75]] as const) {
    const { xml } = applyDocumentCommands(start, [{ type: 'setSwing', ratio }] as Parameters<typeof applyDocumentCommands>[1]);
    expect(xml.includes('<swing>'), `${ratio}`).toBe(ratio !== 0.5);
    const tab = await page.context().newPage();
    await EntrySession.boot(tab, testInfo, { xml });
    const midi = await midiOf(tab);
    const beats = midi.tracks.flatMap((track) => track.notes).map((note) => note.ticks / midi.header.ppq).sort((left, right) => left - right);
    expect(beats).toHaveLength(8);
    beats.forEach((beat, index) => expect(Math.abs(beat % 1 - (index % 2 ? place : 0)), `note ${index} at ${beat}`).toBeLessThan(0.02));
    await tab.close();
  }
});

test('WF98: a note tied out of an octave line sounds once', async ({ page }, testInfo) => {
  const tied = `<note><pitch><step>B</step><octave>5</octave></pitch><duration>32</duration>${'<tie type="start"/>'}<voice>1</voice><type>whole</type><notations><tied type="start"/></notations></note>`;
  const held = tied.replaceAll('type="start"', 'type="stop"');
  const shift = (type: string) => `<direction placement="above"><direction-type><octave-shift type="${type}" size="8"/></direction-type></direction>`;
  const bars = (content: string[]) => { let index = -1; return flute().replace(/<note>[\s\S]*?<\/note>/g, (note) => { index += 1; return content[index] ?? note; }); };
  const tab = await page.context().newPage();
  await EntrySession.boot(tab, testInfo, { xml: bars([`${shift('down')}${tied}${shift('stop')}`, held]) });
  const notes = (await midiOf(tab)).tracks.flatMap((track) => track.notes);
  expect(notes.map((note) => note.midi)).toEqual([83]);
  expect(notes[0]!.duration).toBeGreaterThan(3);
});

test('WF97: a new score begins in voice 1', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: flute() });
  await session.keys('N Cmd+Alt+2 5 g Escape');
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: /^New/ }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  const dialog = page.getByRole('dialog');
  await expect.poll(() => dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.type('flute');
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: /Score information|Information/ }).first().click();
  await dialog.getByRole('button', { name: 'Create score' }).click();
  await expect(dialog).toHaveCount(0);
  await session.waitForScore();
  await session.keys('N 5 g Escape');
  const voices = (await session.core()).score.parts[0]!.staves[0]!.measures[0]!.voices.filter((voice) => voice.events.some((event) => event.kind === 'note'));
  expect(voices.map((voice) => voice.voiceId)).toEqual([1]);
});

test('WF99: a fermata stands over a rest, by its command', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: flute() });
  await session.keys('N 5 g a Escape Cmd+Home ArrowRight ArrowRight');
  await expect(status(page)).toContainText(/rest/i);
  await page.locator('header button').filter({ hasText: /⌘K|Ctrl\+K/ }).first().click();
  await page.keyboard.type('fermata');
  await page.keyboard.press('Enter');
  await expect.poll(async () => /<rest\/>(?:(?!<\/note>)[\s\S])*<fermata/.test((await session.xml()) ?? '')).toBe(true);
});

test('WF100: a click that writes a note leaves the page where it was scrolled to', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await EntrySession.boot(page, testInfo, { xml: flute() });
  await page.getByLabel('Score view mode').selectOption('page');
  await session.keys('N 5');
  await viewport(page).evaluate((view) => { view.scrollTop = 80; });
  const { x, y, height } = (await session.measureBox(1))!;
  const top = await viewport(page).evaluate((view) => view.scrollTop);
  expect(top).toBeGreaterThan(40);
  await page.mouse.click(x + 90, y + height / 2);
  await expect.poll(async () => ((await session.xml()) ?? '').includes('<pitch>')).toBe(true);
  await session.settle();
  expect(await viewport(page).evaluate((view) => view.scrollTop)).toBe(top);
});

test('WF101: while the music plays the button pauses it, also with a note selected', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: flute({ measureCount: 24 }) });
  await session.keys('N 4 c d e f g a b c Escape Cmd+Home');
  await page.keyboard.press('Space');
  const pause = page.getByRole('button', { name: 'Pause (Space)', exact: true });
  await expect(pause).toBeVisible();
  await pause.click();
  await expect(page.getByRole('button', { name: 'Play (Space)', exact: true })).toBeVisible();
});

/* WF106 to WF110 and PG84 to PG88: what a copyist found in round 8. */
const syllables = async (session: EntrySession) => [...((await session.xml()) ?? '').matchAll(/<note\b[\s\S]*?<\/note>/g)].map(([note]) => /<text>([^<]*)<\/text>/.exec(note)?.[1] ?? '').filter(Boolean);
const field = (page: Page) => page.getByTestId('inline-entry-popover').locator('input');

test('WF106: the lyrics field goes through syllables that stand there and changes only what is typed', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: flute() });
  await session.keys('N 5 g a b a 7 g Escape Cmd+Home Cmd+l');
  await page.keyboard.type('one two three-four');
  await page.keyboard.press('Enter');
  await session.settle();
  const before = await session.xml();
  expect(await syllables(session)).toEqual(['one', 'two', 'three', 'four']);

  // The key opens the first free verse; the arrow goes up to the one that stands there.
  await session.keys('Cmd+Home Cmd+l ArrowUp');
  for (const [shown, key] of [['one', 'Space'], ['two', 'Space'], ['three', '-'], ['four', 'Space']] as const) {
    await expect(field(page)).toHaveValue(shown);
    await page.keyboard.press(key);
  }
  await page.keyboard.press('Escape');
  await session.settle();
  expect(await session.xml()).toBe(before);

  // A syllable corrected on the way keeps its neighbours, and a line drawn up to a syllable keeps that one.
  await session.keys('Cmd+Home Cmd+l ArrowUp');
  await page.keyboard.press('Space');
  await expect(field(page)).toHaveValue('two');
  await page.keyboard.type('tea');
  await page.keyboard.press('Space');
  await expect(field(page)).toHaveValue('three');
  await page.keyboard.press('Escape');
  await session.keys('Cmd+Home Cmd+l ArrowUp');
  await page.keyboard.press('_');
  await expect(field(page)).toHaveValue('tea');
  await page.keyboard.press('Space');
  await page.keyboard.press('Escape');
  await session.settle();
  expect(await syllables(session)).toEqual(['one', 'tea', 'three', 'four']);
});

test('WF109: the clock and the tempo field follow the tempo marks', async ({ page }, testInfo) => {
  const tempo = { ...createDefaultNewScoreDraft().tempo, bpm: 60, beatUnit: 'quarter', showMarking: false } as const;
  const state = applyDocumentCommands(buildDocumentState(flute({ tempo })), [
    ...[1, 2, 3, 4].map((measureNumber) => ({ type: 'insertNoteAt', measureNumber, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 1, step: 'C', octave: 5, alter: 0, durationType: 'whole', isDotted: false })),
    { type: 'addTempoText', measureNumber: 2, staffIndex: 1, timestampNum: 0, timestampDen: 1, text: 'q=120', bpm: 120, beatUnit: 'quarter' },
  ] as unknown as Parameters<typeof applyDocumentCommands>[1]);
  const session = await EntrySession.boot(page, testInfo, { xml: state.xml });
  // The real rendering, of a score the app has not heard yet.
  await page.unroute('**/api/midi');
  await session.keys('Cmd+Home ArrowUp');
  await session.settle();
  await expect(page.getByTestId('tempo-value')).toHaveText('60');
  await page.getByRole('tab', { name: 'Playback' }).or(page.getByRole('button', { name: 'Playback', exact: true })).first().click();
  await viewport(page).focus();
  await page.keyboard.press('Space');
  const position = page.getByTestId('playback-position');
  // A bar of four seconds and three of two.
  await expect(position.locator('span').last()).toHaveText('0:10', { timeout: 15_000 });
  // The button says Play until the sound starts, so wait for the start before the end.
  await expect(page.getByRole('button', { name: 'Pause (Space)', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play (Space)', exact: true })).toBeVisible({ timeout: 12_000 });
  await session.keys('Cmd+Home');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('tempo-value')).toHaveText('60');
  await expect(page.getByTestId('tempo-value')).toHaveText('120', { timeout: 8_000 });
  await expect(position.locator('span').first()).toHaveText(/0:0[45]/);
  await page.keyboard.press('Space');
});

test('WF110: after Find and Escape the keys belong to the score again', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: flute() });
  const zoom = page.getByRole('group', { name: 'Zoom' }).locator('input').first();
  const before = await zoom.inputValue();
  await session.keys('Cmd+f');
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(viewport(page)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+=');
  await expect(zoom).not.toHaveValue(before);
  await page.keyboard.press('ControlOrMeta+0');
  await expect(zoom).toHaveValue(before);
});

/** Where each quarter stands and which way its stem goes. */
const stems = (page: Page) => page.getByTestId('score-canvas').locator('.vf-stavenote').evaluateAll((notes) => notes.flatMap((note) => {
  const [stem, head] = ['.vf-stem', '.vf-notehead'].map((part) => note.querySelector(part)?.getBoundingClientRect());
  return stem?.height && head ? [{ left: Math.round(head.left), top: Math.round(head.top), up: stem.top + stem.height / 2 < head.top + head.height / 2 }] : [];
}));

test('PG84: notes of the left hand moved to the upper staff leave the stems of the others alone', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: flute({ instrumentIds: ['piano'] }) });
  await session.keys('N 5 5 c d e f Escape Cmd+Home Alt+ArrowDown N 5 g Cmd+ArrowDown a b c d e g a Escape Cmd+Home Alt+ArrowDown Cmd+ArrowRight');
  const before = await stems(page);
  expect(before.some(({ up }) => up) && before.some(({ up }) => !up)).toBe(true);
  // The last note of the first bar of the left hand.
  await session.keys('ArrowLeft Cmd+Shift+ArrowUp Escape');
  await session.settle();
  expect(await session.xml()).toMatch(/<voice>5<\/voice>(?:(?!<\/note>)[\s\S])*<staff>1<\/staff>/);
  const after = await stems(page);
  const inOrder = (all: typeof before) => all.map(({ up }) => up);
  // The right hand has a second voice over its last quarter alone.
  expect(inOrder(after).slice(0, 3)).toEqual(inOrder(before).slice(0, 3));
  expect(inOrder(after).slice(-4)).toEqual(inOrder(before).slice(-4));
});

const measure = (content: string[]) => content.map((bar, index) => `<measure number="${index + 1}">${bar}</measure>`).join('');
const pitches = (steps: string, type: string, duration: number) => [...steps].map((step) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type></note>`).join('');
const line = (location: string, style: string, direction = '') => `<barline location="${location}"><bar-style>${style}</bar-style>${direction ? `<repeat direction="${direction}"/>` : ''}</barline>`;
const SETUP = '<attributes><divisions>2</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';
const solo = (...content: string[]) => `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${measure(content)}</part></score-partwise>`;
/** Each bar of the first staff in spaces: its left and right end, the heads, the signs of the key and the dots of repeats. */
const barsInSpaces = (page: Page) => page.getByTestId('score-canvas').evaluate((canvas) => {
  const space = canvas.querySelector('.vf-stave')!.getBoundingClientRect().height / 4;
  const spans = (root: Element, selector: string) => [...root.querySelectorAll(selector)].map((element) => element.getBoundingClientRect()).filter((box) => box.width > 0).map((box) => ({ left: box.left / space, right: box.right / space }));
  const dots = [...canvas.querySelectorAll('path')].filter((path) => !path.closest('.vf-stavenote')).map((path) => path.getBoundingClientRect())
    .filter((box) => Math.abs(box.width - box.height) < 0.05 * space && box.width > 0.25 * space && box.width < 0.6 * space).map((box) => ({ left: box.left / space, right: box.right / space }));
  return { dots, bars: [...canvas.querySelectorAll('.vf-measure')].map((bar) => ({ ...spans(bar, '.vf-stave')[0]!, heads: spans(bar, '.vf-notehead'), key: spans(bar, '.vf-keysignature') })) };
});

test('PG85 and PG87: repeats and final barlines stand clear of the notes and of a new key', async ({ page }, testInfo) => {
  const eighths = pitches('FGABAGFG', 'eighth', 1);
  await EntrySession.boot(page, testInfo, { xml: solo(
    `${SETUP}${eighths}${line('right', 'light-heavy', 'backward')}`,
    `${line('left', 'heavy-light', 'forward')}<attributes><key><fifths>-3</fifths></key></attributes>${eighths}${line('right', 'light-heavy', 'backward')}`,
    `${eighths}${line('right', 'light-heavy')}`,
  ) });
  const { bars, dots } = await barsInSpaces(page);
  expect(bars).toHaveLength(3);
  const [first, second, third] = bars;
  // Three signs: the end of the first repeat, the beginning and the end of the second.
  expect(dots).toHaveLength(6);
  const key = { left: Math.min(...second!.key.map((sign) => sign.left)), right: Math.max(...second!.key.map((sign) => sign.right)) };
  expect(dots.filter((dot) => dot.right > key.left && dot.left < key.right), 'dots under the key').toEqual([]);
  expect(dots.filter((dot) => dot.right <= key.left)).toHaveLength(2);
  expect(dots.filter((dot) => dot.left >= key.right && dot.right < second!.heads[0]!.left)).toHaveLength(2);
  for (const bar of [first!, second!]) {
    const end = Math.min(...dots.map((dot) => dot.left).filter((left) => left > bar.heads.at(-1)!.left && left < bar.right + 0.5));
    expect(end - bar.heads.at(-1)!.right).toBeGreaterThan(0.8);
  }
  // The thin line of the final barline stands nine tenths before the end.
  expect(third!.right - 0.9 - third!.heads.at(-1)!.right).toBeGreaterThan(0.8);
});

test('PG86: a collected rest is no narrower than a bar with one note', async ({ page }, testInfo) => {
  const rest = '<note><rest measure="yes"/><duration>8</duration><voice>1</voice></note>';
  await EntrySession.boot(page, testInfo, { xml: solo(
    `${SETUP}${pitches('C', 'whole', 8)}`, pitches('D', 'whole', 8), pitches('E', 'whole', 8), `<attributes><measure-style><multiple-rest>4</multiple-rest></measure-style></attributes>${rest}`, rest, rest, rest, pitches('G', 'whole', 8),
  ) });
  const { bars } = await barsInSpaces(page);
  expect(bars).toHaveLength(5);
  expect(bars[3]!.right - bars[3]!.left).toBeGreaterThanOrEqual(bars[1]!.right - bars[1]!.left - 0.5);
});

const TEXTS = () => {
  const { xml } = applyDocumentCommands(buildDocumentState(flute({ measureCount: 8 })), [
    { type: 'addWords', text: 'pizz.', measureNumber: 2, staffIndex: 1 }, { type: 'addWords', text: 'Swing', measureNumber: 1, staffIndex: 1 },
    { type: 'addTempoText', text: 'Lively', bpm: 100, measureNumber: 1 }, { type: 'addRehearsalMark', measureNumber: 3, text: 'B' },
    { type: 'addSegno', measureNumber: 2 }, { type: 'addToCoda', measureNumber: 4 }, { type: 'addDalsegno', measureNumber: 6, al: 'coda' }, { type: 'addCoda', measureNumber: 7 },
  ] as unknown as Parameters<typeof applyDocumentCommands>[1]);
  const quarter = /<divisions>(\d+)/.exec(xml)![1];
  const notes = [['C', '3', 'la'], ['D', '1', 'lu'], ['E', '4', 'li'], ['F', '2', 'lo']].map(([step, finger, syllable]) => (
    `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>${quarter}</duration><voice>1</voice><type>quarter</type><staff>1</staff><notations><technical><fingering>${finger}</fingering></technical></notations><lyric number="1"><syllabic>single</syllabic><text>${syllable}</text></lyric></note>`
  )).join('');
  return xml.replace(/(<measure number="2"[\s\S]*?)<note>[\s\S]*?<\/note>(\s*<\/measure>)/, (_, before, after) => before + notes + after);
};
const NAMES = /<(words|rehearsal|text|fingering|segno|coda|per-minute)\b[^>]*?(?:\/>|>([^<]*)<)/g;
const written = async (session: EntrySession) => [...(await session.xml()).matchAll(NAMES)].map((match) => match[2] ?? match[1]!).sort();
const drawn = (page: Page, selector: string, text?: string) => page.getByTestId('score-canvas').locator(selector).filter(text ? { hasText: text } : {}).first();
/** The middle of what is drawn; `share` goes along it. */
async function pressOn(page: Page, session: EntrySession, selector: string, text?: string, share = 0.5, count = 1) {
  await drawn(page, selector, text).scrollIntoViewIfNeeded();
  const box = (await drawn(page, selector, text).boundingBox())!;
  await page.mouse.click(box.x + box.width * share, box.y + box.height / 2, { clickCount: count });
  await session.settle();
}

test('WF113: a click on a text, a sign, a syllable or a finger selects it alone, and Delete takes it and no note', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TEXTS() });
  const notes = async () => (await session.xml()).match(/<step>/g)!.length;
  const before = await notes();
  let left = await written(session);
  for (const [gone, selector, text, share] of [
    ['pizz.', '.osmd-words', 'pizz.'], ['Lively', '.osmd-words', 'Lively', 0.9], ['Swing', '.osmd-words', 'Swing'], ['B', '.vf-stavesection', 'B'], ['segno', 'path.vf-repetition'],
    ['To Coda', '.vf-repetition', 'To'], ['D.S. al Coda', '.vf-repetition', 'D.S.'], ['coda', '.vf-repetition', 'Coda'], ['lu', '.osmd-lyrics', 'lu'], ['4', '.osmd-fingering', '4'],
  ] as Array<[string, string, string?, number?]>) {
    await pressOn(page, session, selector, text, share);
    expect((await session.state()).selectedNote, gone).toBeNull();
    await page.keyboard.press('Delete');
    await session.settle();
    const now = await written(session);
    // The tempo is a word and a number and goes as one.
    const wanted = gone === 'Lively' ? ['Lively', '100'] : [gone];
    expect(now, gone).toEqual(left.filter((entry) => !wanted.includes(entry)));
    expect(now.length, gone).toBe(left.length - wanted.length);
    left = now;
    expect(await notes(), gone).toBe(before);
  }
  await session.keys('Cmd+z');
  await session.settle();
  expect(await written(session)).toContain('4');
});

test('WF114: a double click or Enter opens a text that stands there, and an emptied field takes it away', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: TEXTS() });
  const input = page.getByTestId('inline-entry-popover').locator('input');
  const before = await session.xml();
  await pressOn(page, session, '.osmd-words', 'pizz.', 0.5, 2);
  await expect(input).toHaveValue('pizz.');
  await page.keyboard.press('Enter');
  await expect(input).toHaveCount(0);
  expect(await session.xml()).toBe(before);

  await pressOn(page, session, '.osmd-words', 'pizz.', 0.5, 2);
  await input.fill('arco');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await session.xml()).toBe(before.replace('>pizz.<', '>arco<'));

  await pressOn(page, session, '.vf-stavesection', 'B');
  await page.keyboard.press('Enter');
  await expect(input).toHaveValue('B');
  await input.fill('Coda 2');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await written(session)).toContain('Coda 2');

  await pressOn(page, session, '.osmd-words', 'Lively', 0.9, 2);
  await expect(input).toHaveValue('Lively q=100');
  await input.fill('Lively q=88');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await written(session)).toEqual(expect.arrayContaining(['Lively', '88']));
  expect(await written(session)).not.toContain('100');

  await pressOn(page, session, '.osmd-words', 'arco', 0.5, 2);
  await input.fill('');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await written(session)).not.toContain('arco');
});

/** One voice in D major, twelve divisions to the quarter; each bar is what stands in it. */
const voice = (bars: string[]) => `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>Harbour</work-title></work><part-list><score-part id="P1"><part-name>Voice</part-name></score-part></part-list><part id="P1">${bars.map((bar, index) => (
  `<measure number="${index + 1}">${index ? '' : '<attributes><divisions>12</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>'}${bar}</measure>`
)).join('')}</part></score-partwise>`;
const noteXml = (pitch: string, duration: number, type: string, { tie = '', notations = '', time = '', lyric = '' } = {}) => (
  `<note><pitch><step>${pitch[0]}</step><octave>${pitch[1]}</octave></pitch><duration>${duration}</duration>${tie ? `<tie type="${tie}"/>` : ''}<voice>1</voice><type>${type}</type>${time}${tie || notations ? `<notations>${tie ? `<tied type="${tie}"/>` : ''}${notations}</notations>` : ''}${lyric ? `<lyric number="1">${lyric}</lyric>` : ''}</note>`
);
const chord = (step: string, kind = 'minor-seventh', text = 'm7') => `<harmony><root><root-step>${step}</root-step></root><kind text="${text}">${kind}</kind></harmony>`;
const boxesOf = (page: Page, selector: string) => page.getByTestId('score-canvas').locator(selector).evaluateAll((all) => all.map((entry) => entry.getBoundingClientRect()).map(({ left, right, top, bottom, width }) => ({ left, right, top, bottom, width })));
const spaceOf = async (page: Page) => { const [bar] = await boxesOf(page, '.vf-stavebarline'); return (bar!.bottom - bar!.top) / 4; };

test('PG90 and PG92: a tie and the line of a melisma from the system before are seen in the new one', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: voice([
    noteXml('E4', 48, 'whole', { tie: 'start', lyric: '<syllabic>single</syllabic><text>breath</text><extend type="start"/>' }),
    `<print new-system="yes"/>${noteXml('E4', 48, 'whole', { tie: 'stop', lyric: '<extend type="stop"/>' })}`,
    noteXml('G4', 48, 'whole'),
  ]) });
  const space = await spaceOf(page);
  const ties = await boxesOf(page, '.vf-stavetie');
  expect(ties).toHaveLength(2);
  expect(ties[1]!.width).toBeGreaterThan(2 * space);
  const head = (await boxesOf(page, '.vf-notehead'))[1]!;
  expect(ties[1]!.right).toBeLessThan(head.left + 1);
  const lines = await page.getByTestId('score-canvas').evaluate((canvas) => [...canvas.querySelectorAll('path, line, rect')].filter((mark) => !mark.closest('.vf-stave, .vf-measure')).map((mark) => mark.getBoundingClientRect())
    .filter((box) => box.height < 4 && box.width > 6).map(({ left, right, top }) => ({ left, right, top })));
  const under = lines.filter((line) => line.top > head.bottom && line.left < head.left && line.right > head.left);
  expect(under).toHaveLength(1);
});

test('PG91: the number of an ending stands clear of the chord symbol, and its bracket is one line over all its bars', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: voice([
    noteXml('G4', 48, 'whole'),
    `<direction placement="above"><direction-type><segno/></direction-type></direction><barline location="left"><ending number="1" type="start"/></barline>${chord('G')}${noteXml('G4', 48, 'whole')}`,
    `${chord('C')}${noteXml('G4', 48, 'whole')}<barline location="right"><bar-style>light-heavy</bar-style><ending number="1" type="stop"/><repeat direction="backward"/></barline>`,
    `<barline location="left"><ending number="2" type="start"/></barline>${chord('F')}${noteXml('A5', 48, 'whole')}<barline location="right"><ending number="2" type="stop"/></barline>`,
  ]) });
  const space = await spaceOf(page);
  const brackets = await boxesOf(page, '.vf-volta');
  expect(brackets).toHaveLength(3);
  for (const bracket of brackets) expect(Math.abs(bracket.top - brackets[0]!.top)).toBeLessThan(1);
  const [number] = await page.getByTestId('score-canvas').locator('.vf-volta text').evaluateAll((all) => all.map((entry) => entry.getBoundingClientRect().bottom));
  const symbol = (await page.getByTestId('score-canvas').locator('text', { hasText: 'Gm7' }).boundingBox())!;
  // The boxes of the letters are higher than what is drawn of them.
  expect(symbol.y - number!).toBeGreaterThan(-0.2 * space);
});

test('PG89: a slur over sung triplets with stems up runs at the heads and not through the brackets', async ({ page }, testInfo) => {
  const time = '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
  const notes = ['E4', 'F4', 'G4', 'G4', 'F4', 'E4'].map((pitch, index) => noteXml(pitch, 8, 'quarter', {
    time, lyric: '<syllabic>single</syllabic><text>la</text>',
    notations: `${index % 3 === 0 ? '<tuplet type="start" number="1" bracket="yes"/>' : index % 3 === 2 ? '<tuplet type="stop" number="1"/>' : ''}${index === 0 ? '<slur type="start" number="1"/>' : index === 5 ? '<slur type="stop" number="1"/>' : ''}`,
  }));
  await EntrySession.boot(page, testInfo, { xml: voice([notes.join('')]) });
  const [slur] = await boxesOf(page, '.osmd-slur');
  const heads = await boxesOf(page, '.vf-notehead');
  expect(slur!.top).toBeGreaterThan(Math.max(...heads.map((head) => (head.top + head.bottom) / 2)));
  const syllable = (await boxesOf(page, '.osmd-lyrics'))[0]!;
  expect(slur!.bottom).toBeLessThan(syllable.bottom);
});

test('WF121: any words of a tempo mark stand bold on one line with the number', async ({ page }, testInfo) => {
  const marks = ['Lively', 'Piu mosso', 'Meno mosso', 'Più mosso', 'Tempo I', 'A tempo', 'Allegro'];
  const { xml } = applyDocumentCommands(buildDocumentState(flute({ measureCount: 16 })), marks.map((text, index) => (
    { type: 'addTempoText', text, bpm: 80 + index, measureNumber: 1 + index * 2 }
  )) as unknown as Parameters<typeof applyDocumentCommands>[1]);
  await EntrySession.boot(page, testInfo, { xml });
  const canvas = page.getByTestId('score-canvas');
  await expect(canvas.locator('.vf-stavetempo')).toHaveCount(marks.length);
  for (const [index, words] of marks.entries()) {
    const text = canvas.locator('text', { hasText: words });
    const box = (await text.boundingBox())!;
    const number = (await canvas.locator('.vf-stavetempo text', { hasText: `= ${80 + index}` }).boundingBox())!;
    expect.soft(Math.abs(box.y + box.height / 2 - (number.y + number.height / 2)), words).toBeLessThan(8);
    const look = await text.evaluate((entry) => { const style = getComputedStyle(entry); return [style.fontWeight, style.fontStyle]; });
    expect.soft(look, words).toEqual(['700', 'normal']);
  }
});

test('WF123: an empty or damaged file is turned away in words, and the open score stays', async ({ page }, testInfo) => {
  const xml = flute();
  const session = await EntrySession.boot(page, testInfo, { xml });
  const before = await session.xml();
  for (const damaged of ['', 'hello', xml.slice(0, xml.length / 2), '<html><body>score</body></html>']) {
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'march.musicxml', mimeType: 'application/xml', buffer: Buffer.from(damaged) });
    await expect(page.getByText('‘march.musicxml’ is empty, damaged').or(page.getByText("'march.musicxml' is empty, damaged"))).toBeVisible();
    await expect(page.getByText('Drawing the score…')).toHaveCount(0);
    expect(await session.xml()).toBe(before);
  }
  await expect(page.getByTestId('export-menu')).toBeVisible();
});

test('WF118: the preview of a note names the bar by its number on the page, also after a pickup', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: flute({ ...PICKUP, measureCount: 4 }) });
  await session.keys('N');
  const bars = await page.getByTestId('score-canvas').locator('.vf-stave').evaluateAll((staves) => staves.map((stave) => stave.getBoundingClientRect()).map(({ left, right, top, bottom }) => ({ x: (left + right) / 2, y: (top + bottom) / 2 })));
  for (const [index, bar] of bars.slice(0, 3).entries()) {
    await page.mouse.move(bar.x - 3, bar.y);
    await page.mouse.move(bar.x, bar.y);
    await expect(page.locator('[aria-label^="Pitch preview"]').first()).toHaveAttribute('aria-label', new RegExp(`measure ${index}$`));
  }
});

/* WF124 to WF133, PG93 to PG96 and MU32: rounds 11 and 12. */
test('WF124: the lyrics and the fingering field stay open behind the last note, and letters typed there change no note', async ({ page }, testInfo) => {
  const four = [...'CDEF'].map((step) => noteXml(`${step}4`, 12, 'quarter')).join('');
  const session = await EntrySession.boot(page, testInfo, { xml: voice([four]) });
  const pitches = async () => [...((await session.xml()) ?? '').matchAll(/<step>(\w)<\/step>/g)].map((match) => match[1]).join('');
  await session.keys('Cmd+Home Cmd+l');
  await page.keyboard.type('one two three four ');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('gab');
  await page.keyboard.press('Escape');
  expect(await pitches()).toBe('CDEF');
  expect((await syllables(session)).slice(0, 3)).toEqual(['one', 'two', 'three']);
});

test('WF128: octave, pedal and text lines are selected by a click, lengthened with the keys and deleted alone', async ({ page }, testInfo) => {
  const bar = [...'CDEF'].map((step) => noteXml(`${step}4`, 12, 'quarter')).join('');
  const direction = (type: string, place: string) => `<direction placement="${place}"><direction-type>${type}</direction-type></direction>`;
  const session = await EntrySession.boot(page, testInfo, { xml: voice([
    `${direction('<octave-shift type="down" size="8" number="1"/>', 'above')}${bar}${direction('<octave-shift type="stop" size="8" number="1"/>', 'above')}`,
    `${direction('<pedal type="start" line="yes" number="1"/>', 'below')}${bar}${direction('<pedal type="stop" line="yes" number="1"/>', 'below')}`,
    `${direction('<words>dolce</words>', 'above')}${direction('<dashes type="start" number="1"/>', 'above')}${bar}${direction('<dashes type="stop" number="1"/>', 'above')}`,
    bar,
  ]) });
  const canvas = page.getByTestId('score-canvas');
  const count = async (tag: string) => ((await session.xml()) ?? '').split(`<${tag} `).length - 1;
  const notes = async () => ((await session.xml()) ?? '').split('<step>').length - 1;
  const before = await notes();
  const pick = async (line: string, share: number) => {
    const box = (await canvas.locator(line).first().boundingBox())!;
    await page.mouse.click(box.x + box.width * share, box.y + (line === '.vf-nex-octave' ? box.height * 0.3 : box.height - 1));
    await expect(page.getByTestId('span-handle-stop')).toBeVisible();
  };
  for (const [line, tag, share] of [['.vf-nex-octave', 'octave-shift', 0.02], ['.vf-nex-pedal', 'pedal', 0.5], ['.osmd-expression-dashes', 'dashes', 0.5]] as const) {
    await expect(canvas.locator(line)).not.toHaveCount(0);
    expect(await count(tag)).toBe(2);
    await pick(line, share);
    // A selected line takes the colour and stays a line.
    expect(await canvas.locator(line).first().evaluate((element) => [element, ...element.querySelectorAll('*')].filter((part) => part.getAttribute('fill') === 'none' && getComputedStyle(part).fill !== 'none').length)).toBe(0);
    const long = (await canvas.locator(line).first().boundingBox())!.width;
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(async () => (await canvas.locator(line).first().boundingBox())!.width, line).toBeLessThan(long - 5);
    await page.keyboard.press('Delete');
    await expect.poll(() => count(tag), line).toBe(0);
    expect(await notes()).toBe(before);
  }
  expect(await session.xml()).not.toContain('dolce');
});

test('WF129: Transpose begins with the key as it sounds', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['clarinet-bb', 'flute'], keyFifths: 0 }) });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Transpose/ }).click();
  await expect(page.getByTestId('transpose-dialog').locator('select')).toHaveValue('0');
});

test('WF130: the zoom field takes a number while it is typed, and Enter gives the keys back', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: blank() });
  const zoom = page.getByLabel('Zoom percent');
  await zoom.click();
  await page.keyboard.type('170');
  await expect(zoom).toHaveValue('170');
  await page.keyboard.press('Enter');
  await expect(zoom).not.toBeFocused();
  await expect(zoom).toHaveValue('170');
});

test('WF131: a triplet typed over a triplet takes its place', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: voice(['<note><rest measure="yes"/><duration>48</duration><voice>1</voice></note>']) });
  const steps = async () => [...((await session.xml()) ?? '').matchAll(/<step>(\w)<\/step>/g)].map((match) => match[1]).join('');
  await session.keys('Cmd+Home n 5 Cmd+3 d e f 5 Cmd+3 g f e 6 d Escape');
  await expect.poll(steps).toBe('DEFGFED');
  await session.keys('Cmd+Home n 5 Cmd+3 c c c 5 Cmd+3 a a a 6 g Escape');
  await expect.poll(steps).toBe('CCCAAAG');
  expect(((await session.xml()) ?? '').match(/<tuplet\b[^>]*type="start"/g)).toHaveLength(2);
});

test('WF132: an interval is added to each selected note', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: voice([[...'CDEF'].map((step) => noteXml(`${step}4`, 12, 'quarter')).join('')]) });
  await session.keys('Cmd+Home Cmd+Shift+ArrowRight Alt+3');
  await expect.poll(async () => [...((await session.xml()) ?? '').matchAll(/<step>(\w)<\/step>/g)].map((match) => match[1]).join('')).toBe('CEDFEGFA');
});

test('PG93: a syllable that waits for its next one keeps its hyphen', async ({ page }, testInfo) => {
  const sung = (text: string, syllabic: string) => `<lyric number="1"><syllabic>${syllabic}</syllabic><text>${text}</text></lyric>`;
  await EntrySession.boot(page, testInfo, { xml: voice([
    noteXml('C4', 24, 'half', { lyric: sung('The', 'single') }) + noteXml('D4', 24, 'half', { lyric: sung('win', 'begin') }),
    noteXml('E4', 24, 'half', { lyric: sung('New', 'single') }) + noteXml('F4', 24, 'half', { lyric: sung('day', 'single') }),
  ]) });
  await expect.poll(async () => (await page.getByTestId('score-canvas').locator('text').allTextContents()).map((entry) => entry.replace(/\u2060/g, ''))).toContain('win-');
});

test('PG96: a start repeat behind a new key stands at one place in all staves, also with a transposing part', async ({ page }, testInfo) => {
  const { xml } = applyDocumentCommands(buildDocumentState(blank({ measureCount: 6 })), [{ type: 'addStartRepeat', measureNumber: 3 }, { type: 'setKey', fifths: 2, measureNumber: 3 }] as never) as { xml: string };
  await EntrySession.boot(page, testInfo, { xml });
  // The dots of the sign, and the heavy line of each staff and of the line through the system.
  const heavy = await page.getByTestId('score-canvas').locator('rect').evaluateAll((all) => all.filter((entry) => Math.abs(Number(entry.getAttribute('width')) - 3.5) < 0.01 || Math.abs(Number(entry.getAttribute('width')) - 3) < 0.01)
    .map((entry) => entry.getBoundingClientRect()).map(({ left }) => Math.round(left * 10) / 10));
  const places = [...new Set(heavy)].sort((a, b) => a - b);
  // One for the repeat and one for the end of the piece.
  expect(places, places.join(' ')).toHaveLength(2);
});

test('PG94: a finger keeps clear of the number of the tuplet under it', async ({ page }, testInfo) => {
  const time = '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
  const finger = (number: number, more = '') => `${more}<technical><fingering placement="above">${number}</fingering></technical>`;
  const upper = [...'DEF'].map((step, index) => noteXml(`${step}5`, 4, 'eighth', { time, notations: finger(index + 1, index === 0 ? '<tuplet type="start" bracket="yes"/>' : index === 2 ? '<tuplet type="stop"/>' : '') }).replace('<notations>', '<stem>up</stem><notations>')).join('');
  const lower = noteXml('G4', 48, 'whole').replace('<voice>1', '<voice>2');
  await EntrySession.boot(page, testInfo, { xml: voice([`${upper}${noteXml('G5', 12, 'quarter')}${noteXml('A5', 24, 'half')}<backup><duration>48</duration></backup>${lower}`]) });
  // The foot of the digits: the box of a text reaches below them, to where a "g" would end.
  const feet = await page.evaluate(() => [...document.querySelectorAll<SVGTextElement>('.osmd-fingering text, text.osmd-fingering')].map((text) => {
    const box = text.getBBox();
    const matrix = text.getScreenCTM()!;
    return matrix.f + matrix.d * (Number(text.getAttribute('y')) || box.y + box.height * 0.8);
  }));
  const [numbers, space] = [await boxesOf(page, '.vf-tuplet'), await spaceOf(page)];
  expect(feet.length).toBe(3);
  // The middle finger stands over the number, which is higher than the bracket.
  const gap = (Math.min(...numbers.map((box) => box.top)) - feet[1]!) / space;
  expect(gap).toBeGreaterThan(0.5);
});

test('PG95: a bar with syllables is as wide as another one with the same rhythm', async ({ page }, testInfo) => {
  const RHYTHM = [['F4', 18, 'quarter'], ['G4', 6, 'eighth'], ['A4', 12, 'quarter'], ['C5', 12, 'quarter']] as const;
  const sung = (words: string, second: string) => {
    const [first, below] = [words.split(' '), second.split(' ')];
    return RHYTHM.map(([pitch, duration, type], index) => noteXml(pitch, duration, type, {
      lyric: `<syllabic>single</syllabic><text>${first[index]}</text></lyric><lyric number="2"><syllabic>single</syllabic><text>${below[index]}</text>`,
    }).replace('</type>', duration === 18 ? '</type><dot/>' : '</type>')).join('');
  };
  const upbeat = noteXml('C4', 6, 'eighth', { lyric: '<syllabic>single</syllabic><text>The</text>' }) + noteXml('D4', 6, 'eighth', { lyric: '<syllabic>begin</syllabic><text>cop</text>' });
  await EntrySession.boot(page, testInfo, { xml: voice([upbeat, sung('per lan terns glow', 'dow keeps a small'), sung('soft ly they fade', 'those who wan der'), noteXml('A4', 48, 'whole')]).replace('<measure number="1">', '<measure number="0" implicit="yes">') });
  const heads = (await boxesOf(page, '.vf-notehead')).sort((a, b) => a.left - b.left);
  expect(heads.length).toBe(11);
  const [first, second, last] = [heads[2]!, heads[6]!, heads[10]!];
  expect((second.left - first.left) / (last.left - second.left)).toBeLessThan(1.3);
  expect((second.left - first.left) / (last.left - second.left)).toBeGreaterThan(0.75);
});

/* WF135 to WF143 and PG97 to PG100: rounds 13 and 14. */
test('WF141: Cmd+A selects the music when nothing is selected, not the words of the window', async ({ page }, testInfo) => {
  const bar = [...'CDEF'].map((step) => noteXml(`${step}4`, 12, 'quarter')).join('');
  const session = await EntrySession.boot(page, testInfo, { xml: voice([bar, bar]) });
  await session.keys('Escape Cmd+a');
  expect(await page.evaluate(() => String(window.getSelection() ?? ''))).toBe('');
  await session.keys('Delete');
  await expect.poll(async () => ((await session.xml()) ?? '').split('<step>').length - 1).toBe(0);
});

test('WF142: Go to selects one note where two voices begin together', async ({ page }, testInfo) => {
  const [upper, lower] = [noteXml('G5', 48, 'whole'), noteXml('C4', 48, 'whole').replace('<voice>1', '<voice>2')];
  const bar = `${upper}<backup><duration>48</duration></backup>${lower}`;
  const session = await EntrySession.boot(page, testInfo, { xml: voice([bar, bar, bar]) });
  await session.keys('Cmd+f');
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(status(page)).toContainText('G5');
  await session.keys('ArrowUp');
  await expect.poll(async () => [...((await session.xml()) ?? '').matchAll(/<pitch>[\s\S]*?<\/pitch>/g)].map(([pitch]) => pitch.replace(/<[^>]*>|\s/g, '')).join(' ')).toBe('G5 C4 G15 C4 G5 C4');
});

test('WF143: the preview names the voice as the toolbar does, also where the file counts on over the staves', async ({ page }, testInfo) => {
  const rest = (staff: number, number: number) => `<note><rest measure="yes"/><duration>48</duration><voice>${number}</voice><staff>${staff}</staff></note>`;
  const xml = voice([1, 2].map(() => `${rest(1, 1)}<backup><duration>48</duration></backup>${rest(2, 5)}`))
    .replace('<clef><sign>G</sign><line>2</line></clef>', '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>');
  const session = await EntrySession.boot(page, testInfo, { xml });
  await session.keys('N');
  const lower = (await boxesOf(page, '.vf-stave')).sort((left, right) => right.top - left.top)[0];
  const [x, y] = [lower!.left + (lower!.right - lower!.left) * 0.6, (lower!.top + lower!.bottom) / 2];
  await page.mouse.move(x - 3, y);
  await page.mouse.move(x, y);
  await expect(page.locator('[aria-label^="Pitch preview"]').first()).toHaveAttribute('aria-label', /voice 1, staff 2/i);
});

test('WF140: words of a tempo without a number are bold on the page', async ({ page }, testInfo) => {
  const { xml } = applyDocumentCommands(buildDocumentState(flute()), [{ type: 'addTempoText', text: 'Slow Swing', measureNumber: 1 }] as never);
  await EntrySession.boot(page, testInfo, { xml });
  const look = await page.getByTestId('score-canvas').locator('text', { hasText: 'Slow Swing' }).evaluate((entry) => getComputedStyle(entry).fontWeight);
  expect(look).toBe('700');
});

test('PG97: the page number has one size on any paper and stands at the margin', async ({ page }, testInfo) => {
  const score = flute({ instrumentIds: ['flute', 'oboe', 'clarinet-bb', 'horn-f', 'bassoon', 'violin', 'viola', 'cello'], measureCount: 90 });
  const { xml } = applyDocumentCommands(buildDocumentState(score), [{ type: 'setPageSetup', setup: { width: 297, height: 420, margins: { top: 15, right: 15, bottom: 15, left: 20 }, staffSize: 7 } }] as never);
  await EntrySession.boot(page, testInfo, { xml });
  await page.getByLabel('Score view mode').selectOption('page');
  const number = page.locator('.nex-page-number').first();
  await expect(number).toBeAttached();
  // In millimetres of the paper, which is 297 wide.
  const seen = await number.evaluate((text) => {
    const millimetre = (text as SVGTextElement).ownerSVGElement!.viewBox.baseVal.width / 297;
    return { size: Number(text.getAttribute('font-size')) / millimetre, margin: Number(text.getAttribute('x')) / millimetre };
  });
  expect(seen.size).toBeCloseTo(3.4, 1);
  expect(seen.margin).toBeCloseTo(20, 1);
});

const direct = (type: string, place: string) => `<direction placement="${place}"><direction-type>${type}</direction-type></direction>`;

test('PG98: a hairpin that leads to a dynamic ends before it', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: voice([
    `${direct('<wedge type="crescendo" number="1"/>', 'below')}${noteXml('F4', 48, 'whole')}`,
    `${direct('<dynamics><f/></dynamics>', 'below')}${noteXml('E4', 18, 'quarter').replace('</type>', '</type><dot/>')}${direct('<wedge type="stop" number="1"/>', 'below')}${noteXml('F4', 6, 'eighth')}${noteXml('G4', 12, 'quarter')}${noteXml('B4', 12, 'quarter')}`,
    noteXml('C5', 48, 'whole'),
  ]) });
  const [wedges, [dynamic], space] = [await boxesOf(page, '.osmd-wedge'), await boxesOf(page, '.osmd-dynamic'), await spaceOf(page)];
  expect(wedges.length).toBeGreaterThan(0);
  expect((dynamic!.left - Math.max(...wedges.map((box) => box.right))) / space).toBeGreaterThan(0);
  const middle = (Math.min(...wedges.map((box) => box.top)) + Math.max(...wedges.map((box) => box.bottom))) / 2;
  expect(Math.abs(middle - (dynamic!.top + dynamic!.bottom) / 2) / space).toBeLessThan(1);
});

test('PG99: the dashes behind "rit." keep off the staff in the next system', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: voice([
    `${direct('<words font-weight="bold">rit.</words>', 'above')}${direct('<dashes type="start" number="1"/>', 'above')}${noteXml('A4', 48, 'whole')}`,
    `<print new-system="yes"/>${noteXml('E4', 48, 'whole')}${direct('<dashes type="stop" number="1"/>', 'above')}`,
  ]) });
  const lower = (await boxesOf(page, '.vf-stave')).sort((left, right) => right.top - left.top)[0]!;
  const dashes = (await boxesOf(page, '.osmd-expression-dashes')).filter((box) => box.top > lower.top - 60);
  expect(dashes.length).toBeGreaterThan(0);
  expect((lower.top - Math.max(...dashes.map((box) => box.bottom))) / await spaceOf(page)).toBeGreaterThan(0.55);
});

test('PG100: the line of a melisma begins at its word, so that a short one has room too', async ({ page }, testInfo) => {
  const sung = (text: string, held = false) => `<syllabic>single</syllabic><text>${text}</text>${held ? '<extend/>' : ''}`;
  await EntrySession.boot(page, testInfo, { xml: voice([
    noteXml('B4', 18, 'quarter', { lyric: sung('home', true) }).replace('</type>', '</type><dot/>') + noteXml('A4', 6, 'eighth') + noteXml('G4', 12, 'quarter', { lyric: sung('to') }) + noteXml('F4', 12, 'quarter', { lyric: sung('the') }),
    noteXml('A4', 36, 'half', { lyric: sung('bay') }).replace('</type>', '</type><dot/>') + noteXml('C5', 6, 'eighth', { lyric: sung('I') }) + noteXml('D5', 6, 'eighth', { lyric: sung('will') }),
    noteXml('A4', 48, 'whole', { lyric: sung('stay') }), noteXml('A4', 48, 'whole', { lyric: sung('here') }),
  ]) });
  const line = await page.getByTestId('score-canvas').evaluate((canvas) => {
    const space = canvas.querySelector('.vf-stave')!.getBoundingClientRect().height / 4;
    const row = [...canvas.querySelectorAll('text')].find((entry) => entry.textContent === 'home')!.getBoundingClientRect();
    const held = [...canvas.querySelectorAll('path, line, rect')].map((path) => path.getBoundingClientRect()).find((box) => box.height < 3 && box.width > space * 0.9 && box.width < space * 20 && box.left > row.left + space && box.top > row.top && box.bottom < row.bottom + space);
    return held ? { width: held.width / space, from: (held.left - row.right) / space } : null;
  });
  expect(line).not.toBeNull();
  expect(line!.from).toBeLessThan(0.35);
});

/* WF144 to WF153 and PG101 to PG103: rounds 15 and 16. */
const names = async (session: EntrySession) => [...((await session.xml()) ?? '').matchAll(/<note\b[\s\S]*?<\/note>/g)].map(([note]) => (/<step>(\w)/.exec(note)?.[1] ?? 'r')).join('');
const four = (steps: string, octave = 5) => [...steps].map((step) => noteXml(`${step}${octave}`, 12, 'quarter')).join('');

test('WF144: keys in an open menu do not reach the score, and Escape gives them back to it', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: voice([four('CDEF'), four('GABC')]) });
  await session.keys('Cmd+Home');
  const at = await status(page).textContent();
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await expect(page.getByRole('menuitem').first()).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Delete');
  expect(await names(session)).toBe('CDEFGABC');
  expect(await status(page).textContent()).toBe(at);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(status(page)).toContainText('D5');
});

test('WF145: the view follows a selection that is moved by keys', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: voice(Array.from({ length: 80 }, () => four('CDEF'))) });
  await page.getByLabel('Score view mode').selectOption('page');
  await session.keys('Cmd+Home');
  for (let bar = 0; bar < 60; bar += 1) await page.keyboard.press('Meta+ArrowRight');
  await expect(status(page)).toContainText(/Bar [5-8]\d/);
  const seen = async () => {
    const [frame, marked] = [await viewport(page).boundingBox(), (await boxesOf(page, '.vf-stavenote [style*="fill"]'))[0]];
    return marked ? marked.top >= frame!.y && marked.bottom <= frame!.y + frame!.height : 'nothing marked';
  };
  await expect.poll(seen).toBe(true);
});

/** The signs at the bars, as the file has them. */
const signsIn = async (session: EntrySession) => [...((await session.xml()) ?? '').matchAll(/<measure number="(\d+)"[\s\S]*?<\/measure>/g)].flatMap(([bar, number]) => [
  ...(/<time[ >]/.test(bar) ? ['time'] : []), ...(/<clef/.test(bar) ? ['clef'] : []), ...(/<fifths>/.test(bar) ? ['key'] : []),
  ...(/direction="forward"/.test(bar) ? ['|:'] : []), ...(/direction="backward"/.test(bar) ? [':|'] : []), ...(/<ending/.test(bar) ? ['ending'] : []),
].map((sign) => `${number}:${sign}`)).join(' ');

test('WF151: a click selects a clef, a key, a meter, a repeat and an ending, and Delete takes it away', async ({ page }, testInfo) => {
  const { xml } = applyDocumentCommands(buildDocumentState(voice(Array.from({ length: 10 }, () => four('CDEF')))), [
    { type: 'setClef', sign: 'F', line: 4, measureNumber: 3, staffIndex: 1 }, { type: 'setKey', fifths: -3, measureNumber: 4 }, { type: 'setTimeSignature', beats: 2, beatType: 4, measureNumber: 5 },
    { type: 'setBarline', measureNumber: 7, barline: 'repeat-start' }, { type: 'setBarline', measureNumber: 9, barline: 'repeat-end' },
    { type: 'setEnding', measureNumber: 9, number: '1', endingType: 'start' }, { type: 'setEnding', measureNumber: 9, number: '1', endingType: 'stop' },
  ] as never);
  const session = await EntrySession.boot(page, testInfo, { xml });
  const before = await signsIn(session);
  expect(before).toContain('3:clef');
  const music = await names(session);
  const canvas = page.getByTestId('score-canvas');
  const signs = { clef: '.vf-clef', key: '.vf-keysignature', time: '.vf-timesignature', '|:': '.vf-stavebarline:has(path)', ':|': '.vf-stavebarline:has(path)', ending: '.vf-volta' };
  for (const [sign, selector] of Object.entries(signs)) {
    const found = canvas.locator(selector);
    // The clef, key and meter within the line, not those at its beginning.
    const inLine = await found.evaluateAll((all) => { const line = document.querySelector('.vf-stave')!.getBoundingClientRect().left + 100; return all.findIndex((entry) => entry.getBoundingClientRect().left > line); });
    const target = sign === ':|' ? found.last() : found.nth(inLine);
    const box = (await target.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, sign === 'ending' ? box.y + 1 : box.y + box.height / 2);
    // The sign is coloured, and nothing else.
    await expect.poll(() => target.evaluate((element) => element.matches('[style*="fill"]') || element.querySelector('[style*="fill"]') !== null), sign).toBe(true);
    expect(await canvas.locator('.vf-stavenote [style*="fill"]').count(), sign).toBe(0);
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await signsIn(session)).split(' ').filter((entry) => entry.endsWith(`:${sign}`)).length, sign).toBe(['clef', 'key', 'time'].includes(sign) ? 1 : 0);
    expect(await names(session), sign).toBe(music);
    await session.keys('Cmd+z');
    await expect.poll(() => signsIn(session), sign).toBe(before);
  }
});

test('WF151: with a sign selected, the palette sets a clef, a key, a meter and a barline in its bar', async ({ page }, testInfo) => {
  const { xml } = applyDocumentCommands(buildDocumentState(voice(Array.from({ length: 4 }, () => four('CDEF')))), [{ type: 'setKey', fifths: -3, measureNumber: 3 }] as never);
  const session = await EntrySession.boot(page, testInfo, { xml });
  const found = page.getByTestId('score-canvas').locator('.vf-keysignature');
  const box = (await found.last().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const mouse = new Pointer(session);
  await mouse.palette('Time signatures', /^Time 3\/4/);
  await expect.poll(async () => (await signsIn(session)).split(' ').sort()).toEqual(expect.arrayContaining(['3:key', '3:time']));
  await mouse.palette('Barlines', /^Double barline/);
  await expect.poll(async () => /<measure[^>]*number="3"[\s\S]*?<bar-style>light-light<\/bar-style>/.test((await session.xml()).split('<measure').slice(3, 4).map((part) => `<measure${part}`).join(''))).toBe(true);
});

test('WF153: the preview of the brackets shows them as the page does, the longest at the staves', async ({ page }, testInfo) => {
  const { xml } = applyDocumentCommands(buildDocumentState(blank({ instrumentIds: ['flute', 'clarinet-bb', 'horn-f', 'bassoon'], measureCount: 4 })), [] as never);
  const grouped = xml.replace('<part-list>', '<part-list><part-group type="start" number="2"><group-symbol>bracket</group-symbol></part-group>').replace('</part-list>', '<part-group type="stop" number="2"/></part-list>');
  await EntrySession.boot(page, testInfo, { xml: grouped });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: /Instruments/ }).click();
  const rows = page.getByRole('dialog').locator('[data-row]');
  const [first, last] = await Promise.all([rows.first(), rows.nth(3)].map((row) => row.locator('span[aria-hidden]').evaluateAll((all) => all.map((entry) => entry.getBoundingClientRect().left))));
  expect(first).toHaveLength(2);
  expect(last).toHaveLength(1);
  expect(last![0]).toBe(Math.max(...first!));
});

test('PG101: a rest of the second voice keeps off a note of the first one that still sounds', async ({ page }, testInfo) => {
  const upper = noteXml('F4', 48, 'whole');
  const lower = `${noteXml('C4', 24, 'half')}<note><rest/><duration>12</duration><voice>1</voice><type>quarter</type></note>${noteXml('C4', 12, 'quarter')}`.replaceAll('<voice>1', '<voice>2');
  await EntrySession.boot(page, testInfo, { xml: voice([`${upper}<backup><duration>48</duration></backup>${lower}`]) });
  const [heads, staves, space] = [await boxesOf(page, '.vf-notehead'), await boxesOf(page, '.vf-stave'), await spaceOf(page)];
  const rest = heads.sort((a, b) => b.bottom - b.top - (a.bottom - a.top))[0]!;
  const head = heads.reduce((high, box) => (box.top < high.top && box !== rest ? box : high), heads.at(-1)!);
  expect((rest.top - head.bottom) / space).toBeGreaterThan(-0.05);
  expect(staves.length).toBeGreaterThan(0);
});

test('PG102 and PG103: chord symbols, texts and dynamics of an empty bar stand at their beats', async ({ page }, testInfo) => {
  const state = applyDocumentCommands(buildDocumentState(flute({ measureCount: 8 })), [
    ...[[1, 0, 'C'], [2, 0, 'Am7'], [2, 2, 'Dm7'], [3, 0, 'G7'], [3, 2, 'Cmaj7'], [4, 1, 'F']].map(([measureNumber, timestampNum, value]) => ({ type: 'setHarmonyAt', value, measureNumber, staffIndex: 1, timestampNum, timestampDen: 4 })),
    { type: 'addWords', text: 'solo', measureNumber: 5, staffIndex: 1, timestampNum: 0, timestampDen: 4 }, { type: 'addDynamic', dynamic: 'mf', placement: 'below', measureNumber: 5, staffIndex: 1, voiceId: 1, timestampNum: 0, timestampDen: 4 },
  ] as never);
  await EntrySession.boot(page, testInfo, { xml: state.xml });
  const lines = await page.getByTestId('score-canvas').evaluate((canvas) => {
    const box = (element: Element) => element.getBoundingClientRect();
    const bars = [...canvas.querySelectorAll('.vf-stave')].map(box).sort((a, b) => a.top - b.top || a.left - b.left);
    const text = (words: string) => box([...canvas.querySelectorAll('text')].find((entry) => entry.textContent === words)!);
    const share = (words: string, bar: number) => { const at = text(words); return { share: (at.left - bars[bar]!.left) / bars[bar]!.width, top: Math.round(at.top) }; };
    const dynamic = box(canvas.querySelector('.osmd-dynamic')!);
    return { a: share('Am7', 1), d: share('Dm7', 1), g: share('G7', 2), c: share('Cmaj7', 2), f: share('F', 3), solo: share('solo', 4), mf: (dynamic.left - bars[4]!.left) / bars[4]!.width };
  });
  for (const first of [lines.a.share, lines.g.share, lines.solo.share, lines.mf]) { expect(first, JSON.stringify(lines)).toBeLessThan(0.25); expect(first).toBeGreaterThan(-0.05); }
  for (const third of [lines.d.share, lines.c.share]) { expect(third, JSON.stringify(lines)).toBeGreaterThan(0.4); expect(third).toBeLessThan(0.75); }
  expect(lines.f.share).toBeGreaterThan(0.15); expect(lines.f.share).toBeLessThan(0.45);
  // One line of symbols, none pushed up over another.
  expect(new Set([lines.a, lines.d, lines.g, lines.c].map(({ top }) => top)).size, JSON.stringify(lines)).toBe(1);
});

/* WF159 to WF163 and PG104 to PG110: what the copyists of rounds 17 and 18 found around the score and on the page. */
const wordsOn = (page: Page, texts: string[]) => page.getByTestId('score-canvas').evaluate((canvas, wanted) => {
  const heads = [...canvas.querySelectorAll('.vf-notehead')].map((entry) => entry.getBoundingClientRect()).sort((a, b) => a.top - b.top || a.left - b.left);
  return { heads: heads.map(({ left, top }) => ({ left, top })), texts: wanted.map((text) => {
    const found = [...canvas.querySelectorAll('text')].find((entry) => entry.textContent?.trim() === text);
    if (!found) return null;
    const { left, right, top, bottom } = found.getBoundingClientRect();
    return { left, right, top, bottom, weight: found.getAttribute('font-weight'), style: found.getAttribute('font-style') };
  }) };
}, texts);
const bold = (text: string) => direct(`<words font-weight="bold">${text}</words>`, 'above');
const plain = (text: string) => direct(`<words>${text}</words>`, 'above');
const numbered = (text: string, number: number) => `<direction placement="above"><direction-type><words font-weight="bold">${text}</words></direction-type><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${number}</per-minute></metronome></direction-type></direction>`;

test('PG104 and PG105: every tempo and every text stands by itself, at its note', async ({ page }, testInfo) => {
  const [c, d, e, f] = ['C5', 'D5', 'E5', 'F5'].map((pitch) => noteXml(pitch, 12, 'quarter'));
  await EntrySession.boot(page, testInfo, { xml: voice([
    `${numbered('Medium Swing', 112)}${plain('lightly')}${c}${d}${e}${f}`, `${numbered('Faster', 90)}${c}${d}${bold('Largo')}${e}${f}`, `${plain('Solo')}${plain('Con moto')}${c}${d}${e}${f}`,
    `<print new-system="yes"/>${bold('Meno mosso')}${c}${d}${e}${f}`, `${bold('Allegro con brio')}${c}${d}${e}${f}`, `${plain('pizz.')}${numbered('Slower', 60)}${c}${d}${e}${f}`,
  ]) });
  const space = await spaceOf(page);
  const { texts, heads } = await wordsOn(page, ['Medium Swing', 'lightly', 'Faster', 'Largo', '= 90', 'Solo', 'Con moto', 'Meno mosso', 'Allegro con brio', 'pizz.', 'Slower', '= 60']);
  const [swing, lightly, faster, largo, ninety, solo, moto, meno, allegro, pizz, slower, sixty] = texts.map((box, index) => { expect(box, `text ${index}`).not.toBeNull(); return box!; });
  // Texts of one note are two lines, the tempo above.
  for (const [upper, lower] of [[swing, lightly], [slower, pizz], [moto, solo]] as const) expect(upper!.bottom, 'one above the other').toBeLessThan(lower!.bottom - space);
  for (const text of [swing, faster, largo, meno, allegro, slower]) { expect(text!.weight).toBe('bold'); expect(text!.style).toBe('normal'); }
  for (const text of [lightly, solo, moto, pizz]) expect(text!.weight).not.toBe('bold');
  // The number stands behind its own word.
  for (const [word, number] of [[faster, ninety], [slower, sixty]] as const) {
    expect(number!.left).toBeGreaterThan(word!.right); expect(number!.left - word!.right).toBeLessThan(4 * space); expect(Math.abs(number!.bottom - word!.bottom)).toBeLessThan(space);
  }
  // Each begins with its head.
  const nearest = (text: { left: number }) => Math.min(...heads.map((head) => Math.abs(head.left - text.left))) / space;
  for (const text of [faster, largo, meno, allegro, solo, moto]) expect(nearest(text!), JSON.stringify(text)).toBeLessThan(1.1);
});

test('PG106: a rehearsal mark that comes to a later beat with a new meter stands over its note', async ({ page }, testInfo) => {
  const { xml } = applyDocumentCommands(buildDocumentState(voice([four('CDEF'), four('GABC'), four('CDEF'), four('CDEF')])), [
    { type: 'addRehearsalMark', text: 'A', measureNumber: 3 }, { type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 1 },
  ] as never);
  await EntrySession.boot(page, testInfo, { xml });
  const [mark] = await boxesOf(page, '.vf-stavesection');
  const heads = (await boxesOf(page, '.vf-notehead')).sort((a, b) => a.left - b.left);
  // The ninth note: the last of the third bar of 3/4.
  expect(Math.abs((mark!.left + mark!.right) / 2 - (heads[8]!.left + heads[8]!.right) / 2) / (await spaceOf(page))).toBeLessThan(1.6);
});

test('PG107: another meter behind a pickup is drawn', async ({ page }, testInfo) => {
  const { xml } = applyDocumentCommands(buildDocumentState(flute(PICKUP)), [{ type: 'setTimeSignature', beats: 3, beatType: 4, measureNumber: 2 }] as never);
  await EntrySession.boot(page, testInfo, { xml });
  await expect(page.getByTestId('score-canvas').locator('.vf-timesignature')).toHaveCount(2);
});

test('PG108: a whole rest hangs from the same line whether it fills its bar or not', async ({ page }, testInfo) => {
  const rest = (duration: number, more = '') => `<note><rest${more}/><duration>${duration}</duration><voice>1</voice><type>whole</type></note>`;
  const five = '<attributes><time><beats>5</beats><beat-type>4</beat-type></time></attributes>';
  await EntrySession.boot(page, testInfo, { xml: voice([four('CDEF'), `${five}${noteXml('C5', 12, 'quarter')}${rest(48)}`, rest(60, ' measure="yes"')]) });
  const [stave] = await boxesOf(page, '.vf-stavebarline');
  const rests = (await boxesOf(page, '.vf-notehead')).filter((box) => box.bottom - box.top < 0.75 * (stave!.bottom - stave!.top) / 4);
  expect(rests).toHaveLength(2);
  expect(Math.abs(rests[0]!.top - rests[1]!.top)).toBeLessThan(0.5);
  expect((rests[0]!.top - stave!.top) / (await spaceOf(page))).toBeLessThan(1.2);
});

test('PG109: a slur over stems of both directions stands above, on both sides of a line break', async ({ page }, testInfo) => {
  const slur = (type: string) => ({ notations: `<slur type="${type}" number="1"/>` });
  await EntrySession.boot(page, testInfo, { xml: voice([
    `${noteXml('G4', 12, 'quarter', slur('start'))}${noteXml('F4', 12, 'quarter')}${noteXml('E4', 12, 'quarter')}${noteXml('F4', 12, 'quarter')}`,
    `<print new-system="yes"/>${noteXml('D5', 24, 'half')}${noteXml('E5', 24, 'half', slur('stop'))}`,
  ]) });
  const [slurs, heads, staves] = await Promise.all(['.vf-curve', '.vf-notehead', '.vf-stave'].map((selector) => boxesOf(page, selector)));
  expect(slurs).toHaveLength(2);
  expect(staves).toHaveLength(2);
  // Each piece lies above all the heads of its line.
  for (const stave of staves!) {
    const near = <Box extends { top: number }>(all: Box[]) => all.filter((box) => staves!.every((other) => Math.abs(box.top - stave.top) <= Math.abs(box.top - other.top)));
    expect(near(slurs!)).toHaveLength(1);
    expect(near(slurs!)[0]!.top).toBeLessThan(Math.min(...near(heads!).map((head) => head.top)));
  }
});

test('PG110: the line of a melisma goes on at the height of the verse in its new system', async ({ page }, testInfo) => {
  const sung = (text: string, extend = '') => ({ lyric: `<lyric number="1"><syllabic>single</syllabic>${text ? `<text>${text}</text>` : ''}${extend ? `<extend type="${extend}"/>` : ''}</lyric>` });
  await EntrySession.boot(page, testInfo, { xml: voice([
    noteXml('A3', 48, 'whole', sung('low', 'start')), `<print new-system="yes"/>${noteXml('C5', 24, 'half')}${noteXml('C5', 24, 'half', { lyric: '<lyric number="1"><extend type="stop"/></lyric>' })}`,
    `${noteXml('C5', 24, 'half', sung('high'))}${noteXml('D5', 24, 'half', sung('up'))}`,
  ]) });
  const { texts: [high] } = await wordsOn(page, ['high']);
  const lines = await page.getByTestId('score-canvas').evaluate((canvas) => [...canvas.querySelectorAll('path, line, rect')].map((entry) => entry.getBoundingClientRect())
    .filter((box) => box.width > 20 && box.height < 3).map(({ left, top, bottom }) => ({ left, top, bottom })));
  // Under the verse there is no other line than its own, close to the foot of the letters.
  const own = lines.filter((line) => line.top > high!.top && line.top < high!.bottom + 80);
  expect(own.length).toBeGreaterThan(0);
  for (const line of own) expect(line.top).toBeLessThan(high!.bottom + 1);
});

test('WF159: an instrument moved past a bracketed pair leaves the bracket', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['flute', 'clarinet-bb', 'cello'], measureCount: 4 }) });
  const groups = async () => ((await session.xml()).match(/<part-group type="start"/g) ?? []).length;
  expect(await groups()).toBe(1);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: /Instruments/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('option').nth(2).click();
  for (let step = 0; step < 2; step += 1) await dialog.getByRole('button', { name: /^Move up|^Up/ }).click();
  await expect(dialog.getByRole('option').first()).toContainText(/Cello/);
  await dialog.getByRole('button', { name: /^(Apply|OK|Done|Save)/ }).click();
  await expect.poll(async () => (await session.xml()).indexOf('Cello') < (await session.xml()).indexOf('Flute')).toBe(true);
  expect(await groups()).toBe(1);
});

test('WF160: the zoom keys work after a click on a button, and the pages side by side keep their zoom to themselves', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await EntrySession.boot(page, testInfo, { xml: voice(Array.from({ length: 90 }, () => four('CDEF'))) });
  const zoom = page.locator('.nex-zoom-input');
  const before = await zoom.inputValue();
  await page.getByRole('button', { name: 'Layout', exact: true }).click();
  await page.getByLabel('Two pages side by side').check();
  await expect.poll(async () => Number(await zoom.inputValue())).toBeLessThan(80);
  // A new score made from here began with the small zoom and kept it.
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: /^New/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /Choose instruments/ }).click();
  await dialog.locator('#instrument-search').fill('Flute');
  await dialog.getByRole('button', { name: /flute/i }).first().click();
  await dialog.getByRole('button', { name: /^Create/ }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('score-canvas').locator('.vf-stave').first()).toBeVisible();
  await page.getByRole('button', { name: 'Write', exact: true }).click();
  await expect(zoom).toHaveValue(before);
  await page.keyboard.press('ControlOrMeta+-');
  await expect(zoom).not.toHaveValue(before);
  await page.getByRole('button', { name: 'Playback', exact: true }).click();
  await page.keyboard.press('ControlOrMeta+0');
  await expect(zoom).toHaveValue('100');
});

test('WF161: the status line says what a text says now', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: voice([`${plain('Solo')}${four('CDEF')}`, four('CDEF')]) });
  const text = drawn(page, 'text', 'Solo');
  await text.click();
  await expect(status(page)).toContainText('Solo');
  await text.dblclick();
  await field(page).fill('Tutti');
  await page.keyboard.press('Enter');
  await expect(drawn(page, 'text', 'Tutti')).toBeVisible();
  await expect(status(page)).not.toContainText('Solo');
});

test('WF162: _ under a note without a syllable draws the line of the last one on to it', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: voice([four('CDEF'), four('CDEF')]) });
  await session.keys('Cmd+Home Cmd+l');
  for (const key of ['calls', ' ', '_', '_', 'home']) await page.keyboard.type(key);
  await page.keyboard.press('Enter');
  await session.settle();
  const lyrics = [...(await session.xml()).matchAll(/<note\b[\s\S]*?<\/note>/g)].slice(0, 4).map(([entry]) => `${/<text>([^<]*)</.exec(entry)?.[1] ?? ''}${/<extend type="(\w+)"/.exec(entry)?.[1] ?? ''}`);
  expect(lyrics).toEqual(['callsstart', '', 'stop', 'home']);
});

test('WF173: an instrument of another family goes behind the bracket, not into it', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['flute', 'clarinet-bb', 'horn-f'], measureCount: 4 }) });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: /Instruments/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('option').first().click();
  await page.keyboard.type('contrabass');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('option').nth(2)).toContainText('Double Bass');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(dialog).toHaveCount(0);
  await session.settle();
  expect([...(await session.xml()).matchAll(/<part-name>([^<]*)</g)].map(([, name]) => name)).toEqual(['Flute', 'Clarinet in Bb', 'Double Bass', 'Horn in F']);
});

/** Four quarters and an empty bar for a voice; the first note is selected. */
const fourSung = async (page: Page, testInfo: TestInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['voice'], measureCount: 2 }) });
  await session.keys('N 5 c d e f Escape Cmd+Home');
  return session;
};
const syllablesOf = async (session: EntrySession) => [...(await session.xml()).matchAll(/<lyric[^>]*>([\s\S]*?)<\/lyric>/g)]
  .map(([, inside]) => `${/<text>([^<]*)/.exec(inside!)?.[1] ?? ''}${/<extend type="(\w+)"/.exec(inside!)?.[1] ?? ''}`);

test('WF182: what is typed behind the last note does not run into its syllable', async ({ page }, testInfo) => {
  const session = await fourSung(page, testInfo);
  await session.keys('Cmd+l');
  await page.keyboard.type('one two three four five');
  await expect(page.getByTestId('inline-entry-preview')).toContainText('last note');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('x');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await syllablesOf(session)).toEqual(['one', 'two', 'three', 'foux']);
});

test('WF185: the line behind a syllable is made longer, also to the last note', async ({ page }, testInfo) => {
  const session = await fourSung(page, testInfo);
  await session.keys('Cmd+l');
  await page.keyboard.type('home_');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await syllablesOf(session)).toEqual(['homestart', 'stop']);
  await session.keys('ArrowRight');
  await session.keys('Cmd+l');
  await page.keyboard.type('_');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await syllablesOf(session)).toEqual(['homestart', 'stop']);
  await session.keys('ArrowRight ArrowRight');
  await session.keys('Cmd+l');
  await page.keyboard.type('_');
  await page.keyboard.press('Enter');
  await session.settle();
  expect(await syllablesOf(session)).toEqual(['homestart', 'stop']);
  expect((await session.xml()).match(/<step>F<[\s\S]*?<\/note>/)![0]).toContain('<extend type="stop"');
});

test('WF186: the status line names a syllable as it stands after a correction', async ({ page }, testInfo) => {
  const session = await fourSung(page, testInfo);
  await session.keys('Cmd+l');
  await page.keyboard.type('alpha');
  await page.keyboard.press('Enter');
  await session.settle();
  const syllable = (text: string) => page.getByTestId('score-canvas').locator('svg text', { hasText: text }).first();
  await syllable('alpha').dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('omega');
  await page.keyboard.press('Enter');
  await session.settle();
  await expect(syllable('omega')).toBeVisible();
  await expect(status(page)).toContainText('omega');
  await expect(status(page)).not.toContainText('alpha');
});

test('WF179: a text that is no chord is refused in the field and stays there', async ({ page }, testInfo) => {
  const session = await fourSung(page, testInfo);
  await session.keys('Cmd+k');
  await page.keyboard.type('(D7)');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('inline-entry-preview')).toContainText('not a chord symbol');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('D7');
  await page.keyboard.press('Enter');
  await session.settle();
  expect((await session.xml()).match(/<root-step>\w/g)).toEqual(['<root-step>D']);
});

test('PG113: a rehearsal mark stands above the bar number', async ({ page }, testInfo) => {
  const { xml } = applyDocumentCommands(buildDocumentState(blank({ instrumentIds: ['flute'], measureCount: 6 })), [
    { type: 'addRehearsalMark', text: 'A', measureNumber: 3 }, { type: 'setPageSetup', setup: { ...DEFAULT_PAGE_SETUP, barNumbers: 'bar' } }]);
  await EntrySession.boot(page, testInfo, { xml });
  const mark = await page.locator('.vf-stavesection').boundingBox();
  const number = await page.locator('.osmd-measure-number text', { hasText: /^3$/ }).boundingBox();
  expect(mark!.y + mark!.height).toBeLessThanOrEqual(number!.y + 1);
});

test('WF187: the export of an opened project does not keep the ending of the project', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: flute(), name: 'Harbour.nxn' });
  await page.getByTestId('export-menu').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /^MusicXML/ }).click()]);
  expect(download.suggestedFilename()).toBe('Harbour.mxl');
});

/** Two voices: a hidden half rest above, a quarter rest below, then a bar of rest and one whose rest has a height in the file. */
const RESTS = blank({ instrumentIds: ['flute'], measureCount: 1 }).replace(/<measure[\s\S]*<\/measure>/, `
  <measure number="1"><attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
    <note><pitch><step>E</step><octave>5</octave></pitch><duration>8</duration><voice>1</voice><type>half</type></note><note print-object="no"><rest/><duration>8</duration><voice>1</voice><type>half</type></note><backup><duration>16</duration></backup>
    <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><voice>2</voice><type>quarter</type></note><note><rest/><duration>4</duration><voice>2</voice><type>quarter</type></note><note><pitch><step>C</step><octave>5</octave></pitch><duration>8</duration><voice>2</voice><type>half</type></note></measure>
  <measure number="2"><note><rest measure="yes"/><duration>16</duration><voice>1</voice></note></measure>
  <measure number="3"><note><rest><display-step>D</display-step><display-octave>6</display-octave></rest><duration>8</duration><voice>1</voice><type>half</type></note><note><rest><display-step>B</display-step><display-octave>4</display-octave></rest><duration>4</duration><voice>1</voice><type>quarter</type></note><note><rest/><duration>4</duration><voice>1</voice><type>quarter</type></note></measure>`);
/** The middle of each rest on the page, voice by voice in every bar, in pixels: hidden, below it, whole bar, D6, B4, no height. */
const restsOnPage = (page: Page) => page.getByTestId('score-canvas').evaluate((canvas) => (
  [...canvas.querySelectorAll('.vf-stavenote')].filter((note) => !note.querySelector('.vf-stem')).map((note) => { const box = note.getBoundingClientRect(); return box.y + box.height / 2; })
));

test('WF188: the arrow keys move a rest by a space, from where it stands', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: RESTS });
  const before = (await restsOnPage(page));
  const space = await page.locator('.vf-stave path').first().evaluate((line) => { const [first, second] = [...line.parentElement!.querySelectorAll('path')].map((each) => each.getBoundingClientRect().y); return second! - first!; });
  // The quarter rest with the height of the middle line stands where the one without a height does.
  expect(Math.abs(before[4]! - before[5]!)).toBeLessThan(0.5);
  await session.keys('Cmd+Home ArrowRight ArrowUp ArrowUp');
  await session.settle();
  const after = (await restsOnPage(page));
  expect((before[0]! - after[0]!) / space).toBeCloseTo(2, 1);
  expect(after[1]).toBeCloseTo(before[1]!, 0);
  await session.keys('ArrowRight ArrowDown');
  await session.settle();
  expect((((await restsOnPage(page))[2]!) - after[2]!) / space).toBeCloseTo(1, 1);
});

test('WF189: a hidden rest stays pale when it is selected', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: RESTS });
  const fill = () => page.getByTestId('score-canvas').evaluate((canvas) => [...canvas.querySelectorAll<SVGElement>('path.vf-notehead')].map((path) => path.style.fill).filter(Boolean));
  await session.keys('Cmd+Home');
  expect(await fill()).toContain('rgb(26, 86, 219)');
  await session.keys('ArrowRight');
  await expect(status(page)).toContainText('Rest');
  const [selected] = await fill();
  const light = selected!.match(/\d+/g)!.map(Number).reduce((sum, value) => sum + value) / 3;
  expect(light).toBeGreaterThan(180);
});

/** Four quarters above, a whole note of the second voice below. */
const HAIRPIN = (first: string) => blank({ instrumentIds: ['violin'], measureCount: 1 }).replace(/<measure[\s\S]*<\/measure>/, `
  <measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
    ${first}${['G', 'F', 'E', 'D'].map((step, index) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>${index === 0 ? '<direction placement="below"><direction-type><wedge type="stop" number="1"/></direction-type></direction>' : ''}`).join('')}
    <backup><duration>4</duration></backup><note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration><voice>2</voice><type>whole</type></note></measure>`);
const WEDGE = '<direction placement="below"><direction-type><wedge type="diminuendo" number="1"/></direction-type></direction>';
const PIANO = '<direction placement="below"><direction-type><dynamics><p/></dynamics></direction-type></direction>';

test('PG114: a hairpin over a quarter ends with it beside a whole note of the other voice', async ({ page }, testInfo) => {
  await EntrySession.boot(page, testInfo, { xml: HAIRPIN(WEDGE) });
  const right = Math.max(...(await boxesOf(page, '.osmd-wedge')).map((box) => box.right));
  const heads = (await boxesOf(page, 'path.vf-notehead')).map((box) => box.left).sort((left, other) => left - other);
  // The whole note and the first quarter stand together, then come the other quarters.
  expect(right).toBeGreaterThan(heads[0]!);
  expect(right).toBeLessThan(heads[2]! + 6);
});

test('PG115: a dynamic written behind the hairpin of its note stands before it on the same line', async ({ page }, testInfo) => {
  // The second hairpin of a score; the first one was right before too.
  const quarters = ['C', 'D', 'E', 'F'].map((step) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>8</duration><voice>1</voice><type>quarter</type><staff>1</staff></note>`).join('');
  const bar = (number: number, signs = '') => `<measure number="${number}">${signs}${quarters}${signs && '<direction placement="below"><direction-type><wedge type="stop" number="2"/></direction-type></direction>'}</measure>`;
  const xml = [2, 3].reduce((score, number) => score.replace(new RegExp(`<measure number="${number}"[\\s\\S]*?</measure>`), bar(number, number === 3 ? WEDGE.replace('"1"', '"2"') + PIANO : '')), blank({ instrumentIds: ['violin'], measureCount: 6 }));
  await EntrySession.boot(page, testInfo, { xml });
  const [wedges, [dynamic], space] = [await boxesOf(page, '.osmd-wedge'), await boxesOf(page, '.osmd-dynamic'), await spaceOf(page)];
  const middle = (Math.min(...wedges.map((box) => box.top)) + Math.max(...wedges.map((box) => box.bottom))) / 2;
  expect(Math.abs(middle - (dynamic!.top + dynamic!.bottom) / 2) / space).toBeLessThan(1);
  expect(Math.min(...wedges.map((box) => box.left))).toBeGreaterThan(dynamic!.right - 1);
});

test('WF195: on the second page the mouse, Go to and the sign of a break know where the bars stand', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['violin', 'viola', 'cello', 'flute'], measureCount: 60 }) });
  await page.getByLabel('Score view mode').selectOption('page');
  await expect(page.locator('#osmdCanvasPage2 .vf-stave').first()).toBeAttached();
  await session.settle();
  await session.keys('N 5');
  const spot = await page.locator('#osmdCanvasPage2 .vf-stave').nth(4).evaluate((stave) => {
    stave.scrollIntoView({ block: 'center' });
    const box = stave.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.click(spot.x, spot.y);
  await expect.poll(async () => (await boxesOf(page, '#osmdCanvasPage2 .vf-stem')).length).toBe(1);
  await session.keys('Escape Escape Cmd+z');
  // Bar 59 stands on the last page; Enter breaks the line there.
  await session.keys('Cmd+f');
  await page.keyboard.type('59');
  await page.keyboard.press('Enter');
  await expect(status(page)).toContainText('Bar 59,');
  await expect.poll(() => viewport(page).evaluate((element) => element.scrollTop), 'the page goes there').toBeGreaterThan(400);
  await session.keys('Escape Enter');
  await session.settle();
  await page.getByRole('radio', { name: 'Layout' }).or(page.getByRole('button', { name: 'Layout' })).or(page.getByRole('tab', { name: 'Layout' })).first().click();
  await page.getByLabel(/Show breaks/).check();
  const sign = page.getByTestId('written-break');
  await expect(sign).toHaveCount(1);
  await expect.poll(async () => (await sign.boundingBox())!.y - (await page.locator('[id^=osmdCanvasPage]').nth(1).boundingBox())!.y).toBeGreaterThan(0);
});

test('WF193: a bracket around all players takes the place of the smaller one', async ({ page }, testInfo) => {
  const session = await EntrySession.boot(page, testInfo, { xml: blank({ instrumentIds: ['flute', 'clarinet-bb', 'horn-f', 'bassoon'], measureCount: 2 }) });
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Instruments/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('option').first().click();
  await dialog.getByRole('option').last().click({ modifiers: ['Shift'] });
  await dialog.getByRole('button', { name: 'Bracket', exact: true }).click();
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
  await session.settle();
  expect((await session.xml()).match(/<group-symbol[^>]*>bracket/g)).toHaveLength(1);
});
