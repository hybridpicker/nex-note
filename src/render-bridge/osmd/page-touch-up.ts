import { DEFAULT_PAGE_SETUP, type PageSetup } from '@/src/layout/page-setup';

/*
 * What is put in its place after the engraver has drawn: a pass of our own over the drawing. It moves
 * marks only, never notes, because the pointer maps are read from the drawn notes.
 */

interface Box { left: number; right: number; top: number; bottom: number }

/** By more than the noise of the browser's boxes: what just touches is free, however the page is scrolled. */
const overlaps = (a: Box, b: Box, noise: number) => a.left < b.right - noise && a.right > b.left + noise && a.top < b.bottom - noise && a.bottom > b.top + noise;

/**
 * The lowest place above the staff where the boxes touch nothing: how far they move down, or up when they
 * already stand too low. Null when nothing is free within ten spaces.
 */
export function lowestFree(boxes: Box[], others: Box[], floor: number, space: number, margin = 0.3, below = margin) {
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  const room = margin * space;
  for (let step = 0; step <= 80; step += 1) {
    const dy = floor - bottom - step * space / 4;
    const free = boxes.every((box) => {
      const moved = { left: box.left - room, right: box.right + room, top: box.top + dy - room, bottom: box.bottom + dy + below * space };
      return !others.some((other) => overlaps(moved, other, space / 100));
    });
    if (free) return dy;
    if (dy < -10 * space) return null;
  }
  return null;
}

/**
 * The engraver sets a word in the middle of a bar that is one rest, or a collected rest, and the number
 * at the bar line. Both belong to the beginning of the bar, at its meter if it has one, as in MuseScore.
 */
function barRest(bar: Element | null, space: number) {
  if (!bar) return null;
  const parts = Array.from(bar.children);
  // The rest of a whole bar is a flat block; a whole note alone in its bar is as high as a space.
  const entries = parts.filter((part) => part.matches('.vf-stavenote'));
  const rest = parts.find((part) => part.matches('.vf-multirest'))
    ?? (entries.length === 1 && entries[0]!.getBoundingClientRect().height < 0.7 * space ? entries[0] : null);
  const stave = parts.find((part) => part.matches('.vf-stave'));
  if (!rest || !stave) return null;
  const { left, right } = rest.getBoundingClientRect();
  const from = stave.getBoundingClientRect().left;
  const meter = parts.find((part) => part.matches('.vf-timesignature'));
  const signs = parts.filter((part) => part.matches('.vf-clef, .vf-keysignature')).map((sign) => sign.getBoundingClientRect().right);
  return { right, start: Math.min(left, meter ? meter.getBoundingClientRect().left : Math.max(from, ...signs) + 0.6 * space) };
}

/** In spaces. A staccato dot as near to the note of a metronome mark as to its own reads as a part of the mark. */
const CLEAR_BELOW_TEMPO = 1.25;

/** On the word of a tempo that has no number. */
export const TEMPO_WITHOUT_NUMBER = 'data-tempo-without-number';

const boxOf = (element: Element): Box => element.getBoundingClientRect();

/** What is drawn on the staff and around it, without the lines of the staff and the marks that are about to move. */
function drawnAround(staff: Element, without: Element[]) {
  // The bar numbers of a page are drawn beside its staves.
  const numbers = staff.closest('svg')?.querySelectorAll('.osmd-measure-number text') ?? [];
  return [...staff.querySelectorAll('text, path, rect'), ...numbers]
    .filter((element) => !element.closest('.vf-stave') && !without.some((mark) => mark.contains(element)))
    .map((element) => {
      const { left, right, top, bottom, height } = boxOf(element) as DOMRect;
      // The box of a line of text is higher than its letters.
      const slack = element.tagName === 'text' ? height * 0.2 : 0;
      return { left, right: Math.max(right, left + 1), top: top + slack, bottom: bottom - slack };
    })
    .filter((box) => box.bottom > box.top);
}

/**
 * "Andante ♩ = 76" on one line, from the meter of its bar or else from its first note, close above the
 * staff. The engraver centers the word, and puts the number above it or, where that is taken, before it.
 */
function placeTempo(mark: SVGGElement, staff: Element, movable: Element[], matrix: DOMMatrix) {
  const space = 10 * matrix.a;
  const number = mark.querySelector('text');
  const bar = mark.closest('.vf-measure');
  const stave = bar?.querySelector(':scope > .vf-stave');
  if (!number || !bar || !stave) return;
  const box = boxOf(mark);
  const numberBox = boxOf(number);
  const rest = barRest(bar, space);
  const reach = rest ? Math.max(8 * space, rest.right - box.left) : 8 * space;
  const word = Array.from(staff.querySelectorAll<SVGTextElement>('.osmd-words text, .osmd-tempo text'))
    .map((element) => ({ element, box: boxOf(element) }))
    .filter(({ element, box: { left, bottom } }) => (
      element.getAttribute('font-weight') === 'bold' && !element.hasAttribute('transform')
      && !element.hasAttribute(TEMPO_WITHOUT_NUMBER)
      && Math.abs(left - box.left) < reach
      && Math.abs(bottom - numberBox.bottom) < 5 * space
    ))
    // Of two in one bar the one over the same note.
    .sort((a, b) => Math.abs(a.box.left - box.left) - Math.abs(b.box.left - box.left))[0];
  const first = Array.from(bar.children).find((part) => part.matches('.vf-stavenote'));
  const meter = Array.from(bar.children).find((part) => part.matches('.vf-timesignature'));
  const left = word ? Math.min(word.box.left, box.left) : box.left;
  const opensBar = !first || left < boxOf(first).left + space;
  const start = rest?.start ?? (opensBar && (meter ?? first) ? boxOf((meter ?? first)!).left : left);
  const wordBox = word && { ...plain(word.box), left: start, right: start + word.box.right - word.box.left };
  const dx = (wordBox ? wordBox.right + 0.6 * space : start) - Math.min(box.left, numberBox.left);
  // The number and the word share a baseline.
  const down = word ? word.box.bottom - numberBox.bottom : 0;
  const markBox = { left: Math.min(box.left, numberBox.left) + dx, right: Math.max(box.right, numberBox.right) + dx, top: box.top + down, bottom: numberBox.bottom + down };
  const others = drawnAround(staff, [mark, ...(word ? [word.element] : []), ...movable]);
  const dy = lowestFree(wordBox ? [wordBox, markBox] : [markBox], others, boxOf(stave).top - space, space, 0.3, CLEAR_BELOW_TEMPO);
  if (dy === null) return;
  shift(mark, dx, down + dy, matrix);
  if (word) shift(word.element, start - word.box.left, dy, matrix);
}

const plain = ({ left, right, top, bottom }: Box): Box => ({ left, right, top, bottom });

function shift(element: SVGElement, dx: number, dy: number, matrix: DOMMatrix) {
  if (dx || dy) element.setAttribute('transform', `translate(${dx / matrix.a} ${dy / matrix.d})`);
}

/**
 * A rehearsal mark, segno or coda keeps the height the engraver gave it above a tempo that has moved, and
 * a rehearsal mark sits on the first note. It goes to the beginning of its bar, behind the clef of a new
 * line, and each as low as there is room.
 */
function placeSign(sign: SVGGraphicsElement, staff: Element, waiting: Element[], matrix: DOMMatrix) {
  const space = 10 * matrix.a;
  const bar = sign.closest('.vf-measure');
  const stave = bar?.querySelector(':scope > .vf-stave');
  if (!bar || !stave) return;
  const box = plain(boxOf(sign));
  let dx = 0;
  if (sign.matches('.vf-stavesection')) {
    const clef = Array.from(bar.children).find((part) => part.matches('.vf-clef'));
    const beginning = boxOf(stave).left;
    const opensLine = clef && boxOf(clef).left < beginning + 2 * space;
    const first = Array.from(bar.children).find((part) => part.matches('.vf-stavenote'));
    // One on a later beat stays there.
    if (!first || box.left < boxOf(first).right + 1.5 * space) dx = Math.min(0, (opensLine ? boxOf(clef).right + 0.3 * space : beginning) - box.left);
  }
  const moved = { ...box, left: box.left + dx, right: box.right + dx };
  const dy = lowestFree([moved], drawnAround(staff, [sign, ...waiting]), boxOf(stave).top - space, space, 0.5);
  if (dy !== null) shift(sign, dx, dy, matrix);
}

function placeMarksAbove(svg: SVGSVGElement, drawn?: ReadonlySet<Element>) {
  const isNew = (mark: Element) => { for (let node: Element | null = mark; node && node !== svg; node = node.parentElement) if (drawn!.has(node)) return true; return false; };
  const marks = Array.from(svg.querySelectorAll<SVGGElement>('.vf-stavetempo, path.vf-repetition, .vf-stavesection'))
    .filter((mark) => !mark.hasAttribute('transform') && (!drawn || isNew(mark)));
  // Measuring makes the browser lay out the page.
  if (marks.length === 0) return;
  const matrix = svg.getScreenCTM();
  if (!matrix?.a) return;
  const order = ['.vf-stavetempo', '.vf-repetition', '.vf-stavesection'];
  marks.sort((a, b) => order.findIndex((kind) => a.matches(kind)) - order.findIndex((kind) => b.matches(kind)));
  marks.forEach((mark, index) => {
    const staff = mark.closest('.osmd-staffline');
    if (!staff) return;
    const waiting = marks.slice(index + 1);
    if (mark.matches('.vf-stavetempo')) placeTempo(mark, staff, waiting, matrix);
    else placeSign(mark, staff, waiting, matrix);
  });
}

const PAGE_NUMBER = 'nex-page-number';

/** The number at the foot of the second page and of those behind it, on the outer side, as in MuseScore. */
function numberPages(pages: SVGSVGElement[], setup: PageSetup) {
  pages.forEach((page, index) => {
    page.querySelector(`.${PAGE_NUMBER}`)?.remove();
    const { width, height } = page.viewBox.baseVal;
    if (index === 0 || !width) return;
    const millimetre = width / setup.width;
    const text = page.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'text');
    const right = index % 2 === 0;
    text.setAttribute('class', PAGE_NUMBER);
    text.setAttribute('x', String(right ? width - setup.margins.right * millimetre : setup.margins.left * millimetre));
    text.setAttribute('y', String(height - 7 * millimetre));
    text.setAttribute('text-anchor', right ? 'end' : 'start');
    text.setAttribute('font-family', 'Times New Roman, STIX Two Text, serif');
    text.setAttribute('font-size', String(3.4 * millimetre));
    text.textContent = String(index + 1);
    page.append(text);
  });
}

/** `drawn`: the nodes that are new on the page; without it everything on it is looked at. */
export function touchUpPage(container: HTMLElement, setup: PageSetup = DEFAULT_PAGE_SETUP, drawn?: ReadonlySet<Element>) {
  const pages = Array.from(container.querySelectorAll('svg'));
  pages.forEach((svg) => placeMarksAbove(svg, drawn));
  numberPages(pages, setup);
}
