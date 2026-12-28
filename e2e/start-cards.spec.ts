import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { startScores } from './support/start-scores';

/* PG70 of docs/first-class-editor-ledger.md: the card of a score on the start screen is a small picture of its page. */
const CARDS = ['j1', 'j2', 'pg7-chord-symbols', 'pg1-tempo', 'pg9-crowded'];

/** Texts and signs of the first line, in spaces of its staff from the left end and above or below its middle line. */
const firstLine = (root: Element) => {
  const line = root.querySelector('.osmd-staffline')!;
  const stave = line.querySelector('.vf-stave')!.getBoundingClientRect();
  const space = stave.height / 4;
  const bars = line.querySelectorAll('.vf-measure').length;
  const boxes = (selector: string) => [...root.querySelectorAll(selector)].map((element) => ({ element, box: element.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 0 && box.bottom > stave.top - 14 * space && box.top < stave.bottom + 3 * space);
  const texts = boxes('text').map(({ element, box }) => ({ text: element.textContent!.trim(), left: box.left, right: box.right, top: box.top, bottom: box.bottom, slack: 0.2 * box.height })).filter(({ text }) => text);
  // A word over a word cannot be read: what "tempo in the segno" was.
  const clashes = texts.flatMap((a, index) => texts.slice(index + 1).filter((b) => (
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.2 * space
    && Math.min(a.bottom - a.slack, b.bottom - b.slack) - Math.max(a.top + a.slack, b.top + b.slack) > 0.2 * space
  )).map((b) => `${a.text} on ${b.text}`));
  return { bars, texts: texts.map(({ text }) => text), clashes };
};

test('PG70: the cards show chord names, words and signs as the page does', async ({ page }) => {
  await page.route('**/api/chat', (route) => route.fulfill({ json: {} }));
  const now = Date.now();
  const scores = startScores(CARDS.length).map((score, index) => {
    const xml = readFileSync(`test/fixtures/page-corpus/${CARDS[index]}.musicxml`, 'utf8');
    return { ...score, name: `${CARDS[index]}.musicxml`, xml, sizeBytes: xml.length, lastOpenedAt: now - index * 1000 };
  });
  await page.addInitScript((library) => { localStorage.setItem('nex-note:score-library', JSON.stringify(library)); }, scores);
  for (const name of CARDS) {
    await page.goto('/nex-note-app?locale=en');
    await page.getByRole('button', { name: 'All scores', exact: true }).click();
    const card = page.getByRole('article').filter({ has: page.getByRole('button', { name: `Open · ${name}.musicxml`, exact: true }) });
    await card.scrollIntoViewIfNeeded();
    await expect(card.locator('.start-notation .vf-notehead').first()).toBeAttached({ timeout: 20_000 });
    const small = await card.locator('.start-notation').evaluate(firstLine);
    expect(small.clashes, `${name}: words on words`).toEqual([]);

    await page.getByRole('button', { name: `Open · ${name}.musicxml`, exact: true }).click();
    const canvas = page.getByTestId('score-canvas');
    await expect(canvas.locator('.vf-notehead').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('export-menu')).toBeVisible();
    await page.waitForTimeout(500);
    const large = await canvas.evaluate((root) => [...root.querySelectorAll('text')].map((text) => text.textContent!.trim()));
    expect(small.texts.length, name).toBeGreaterThan(2);
    // The card breaks its lines elsewhere and has no name of the part; whatever it says stands on the page in the same words.
    expect(small.texts.filter((text) => !large.includes(text)), `${name}: other words than the page`).toEqual([]);
  }
});

test('PG88: a tempo mark over high notes is not cut off on the card', async ({ page }) => {
  await page.route('**/api/chat', (route) => route.fulfill({ json: {} }));
  const notes = [...'EGEG'].map((step) => `<note><pitch><step>${step}</step><octave>7</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>76</per-minute></metronome></direction-type><sound tempo="76"/></direction>${notes}</measure></part></score-partwise>`;
  const score = { ...startScores(1)[0]!, name: 'high.musicxml', xml, sizeBytes: xml.length, lastOpenedAt: Date.now() };
  await page.addInitScript((library) => { localStorage.setItem('nex-note:score-library', JSON.stringify(library)); }, [score]);
  await page.goto('/nex-note-app?locale=en');
  await page.getByRole('button', { name: 'All scores', exact: true }).click();
  const drawing = page.locator('.start-notation svg').first();
  await expect(drawing.locator('.vf-notehead').first()).toBeAttached({ timeout: 20_000 });
  await expect(drawing).toContainText('76');
  const { top, highest } = await drawing.evaluate((svg: SVGSVGElement) => ({ top: svg.viewBox.baseVal.y, highest: svg.getBBox().y }));
  expect(highest).toBeGreaterThanOrEqual(top);
});

test('PG112: the picture leaves out an octave line that begins in a bar it does not show', async ({ page }) => {
  await page.route('**/api/chat', (route) => route.fulfill({ json: {} }));
  const note = (step: string) => `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
  const shift = (type: string) => `<direction placement="above"><direction-type><octave-shift type="${type}" size="8" number="1"/></direction-type></direction>`;
  const bars = Array.from({ length: 16 }, (_, index) => `<measure number="${index + 1}">${index ? '' : '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>'}${[1, 10].includes(index) ? shift('down') : ''}${[...'CDEF'].map(note).join('')}${[1, 11].includes(index) ? shift('stop') : ''}</measure>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1">${bars}</part></score-partwise>`;
  const score = { ...startScores(1)[0]!, name: 'octave.musicxml', xml, sizeBytes: xml.length, lastOpenedAt: Date.now() };
  await page.addInitScript((library) => { localStorage.setItem('nex-note:score-library', JSON.stringify(library)); }, [score]);
  await page.goto('/nex-note-app?locale=en');
  await page.getByRole('button', { name: 'All scores', exact: true }).click();
  const drawing = page.locator('.start-notation svg').first();
  await expect(drawing.locator('.vf-notehead').first()).toBeAttached({ timeout: 20_000 });
  expect(await drawing.locator('text').evaluateAll((all) => all.filter((entry) => /^8/.test(entry.textContent ?? '')).length)).toBe(1);
});
