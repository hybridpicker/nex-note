/*
 * What is put in its place after the engraver has drawn: a pass of our own over the drawing. It moves
 * marks only, never notes, because the pointer maps are read from the drawn notes.
 */

interface Box { left: number; right: number; top: number; bottom: number }

const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * How the tempo mark and its word come to stand on one line, the mark behind the word: on the line of
 * the word where that is free, else on that of the mark above it. Null when both are taken.
 */
export function onOneLine(mark: Box, word: Box, others: Box[], space: number) {
  const dx = word.right + 0.6 * space - mark.left;
  const dy = word.bottom - mark.bottom;
  const free = (box: Box) => !others.some((other) => overlaps(box, other));
  const markAt = (up: number) => ({ left: mark.left + dx, right: mark.right + dx, top: mark.top + up, bottom: mark.bottom + up });
  if (free(markAt(dy))) return { mark: { dx, dy }, word: { dx: 0, dy: 0 } };
  if (free(markAt(0)) && free({ ...word, top: word.top - dy, bottom: word.bottom - dy })) return { mark: { dx, dy: 0 }, word: { dx: 0, dy: -dy } };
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

/** "Andante ♩ = 76" on one line; the engraver puts the number above the word. */
function putTempoBesideItsWord(svg: SVGSVGElement, drawn?: ReadonlySet<Element>) {
  const isNew = (mark: Element) => { for (let node: Element | null = mark; node && node !== svg; node = node.parentElement) if (drawn!.has(node)) return true; return false; };
  const marks = Array.from(svg.querySelectorAll<SVGGElement>('.vf-stavetempo')).filter((mark) => !drawn || isNew(mark));
  // Measuring makes the browser lay out the page.
  if (marks.length === 0) return;
  const matrix = svg.getScreenCTM();
  if (!matrix?.a) return;
  const space = 10 * matrix.a;
  for (const mark of marks) {
    const number = mark.querySelector('text');
    const staff = mark.closest('.osmd-staffline');
    if (!number || !staff || mark.hasAttribute('transform')) continue;
    const box = mark.getBoundingClientRect();
    const numberBox = number.getBoundingClientRect();
    const rest = barRest(mark.closest('.vf-measure'), space);
    const reach = rest ? Math.max(8 * space, rest.right - box.left) : 8 * space;
    const found = Array.from(staff.querySelectorAll<SVGTextElement>('.osmd-words text, .osmd-tempo text'))
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .find(({ element, box: { left, bottom } }) => (
        element.getAttribute('font-weight') === 'bold'
        && Math.abs(left - box.left) < reach
        && bottom > numberBox.bottom && bottom - numberBox.bottom < 5 * space
      ));
    if (!found) continue;
    const aside = rest ? rest.start - found.box.left : 0;
    const word = { element: found.element, box: { left: found.box.left + aside, right: found.box.right + aside, top: found.box.top, bottom: found.box.bottom } };
    // Boxes of a line of text are higher than its letters; the number and the word share a baseline.
    const others = Array.from(svg.querySelectorAll('text, .vf-notehead, .vf-beam, .vf-stem, .vf-flag, .vf-curve, .vf-modifiers > *'))
      .filter((element) => element !== word.element && !mark.contains(element))
      .map((element) => {
        const { left, right, top, bottom, height } = element.getBoundingClientRect();
        const slack = element.tagName === 'text' ? height * 0.2 : 0;
        return { left, right: Math.max(right, left + 1), top: top + slack, bottom: bottom - slack };
      });
    const size = { left: Math.min(box.left, numberBox.left), right: Math.max(box.right, numberBox.right), top: box.top, bottom: numberBox.bottom };
    const move = onOneLine(size, word.box, others, space);
    if (!move) continue;
    const shift = (element: SVGElement, { dx, dy }: { dx: number; dy: number }) => {
      if (dx || dy) element.setAttribute('transform', `translate(${dx / matrix.a} ${dy / matrix.d})`);
    };
    shift(mark, move.mark);
    shift(word.element, { dx: aside, dy: move.word.dy });
  }
}

/** `drawn`: the nodes that are new on the page; without it everything on it is looked at. */
export function touchUpPage(container: HTMLElement, drawn?: ReadonlySet<Element>) {
  container.querySelectorAll('svg').forEach((svg) => putTempoBesideItsWord(svg, drawn));
}
