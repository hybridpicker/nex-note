function getSvgBBox(element: SVGGraphicsElement): DOMRect | null {
  try {
    return element.getBBox();
  } catch {
    return null;
  }
}

const TAB_CLEF_SIGN_PATTERN = /<sign(?:\s[^>]*)?>\s*TAB\s*<\/sign>/i;

/** Whether a MusicXML text has a TAB clef, the only case in which `postProcessTabClefs` has work. */
export function musicXmlHasTabClef(xml: string) {
  return TAB_CLEF_SIGN_PATTERN.test(xml);
}

/** Draws the letters of a TAB clef in the type and size of the app, in place of the engraver's sign. */
export function postProcessTabClefs(container: HTMLElement, hasTabClef = true) {
  // Every page is a drawing of its own.
  container.querySelectorAll<SVGSVGElement>(':scope > svg, [id^="osmdCanvasPage"] > svg').forEach((svg) => postProcessTabClefsOf(svg, hasTabClef));
}

function postProcessTabClefsOf(svg: SVGSVGElement, hasTabClef: boolean) {
  svg.querySelectorAll('[data-nex-tab-clef-label="true"]').forEach((label) => label.remove());
  svg.querySelectorAll<SVGGraphicsElement>('[data-nex-tab-clef-original="true"]').forEach((element) => {
    element.style.removeProperty('opacity');
    element.removeAttribute('data-nex-tab-clef-original');
  });
  // Without a TAB staff there is no clef to replace; measuring every path of the score was the
  // whole cost of this function on every drawing.
  if (!hasTabClef) return;

  // Each path and line is measured once (it used to be once per TAB staff again for the clef).
  const boxes = new Map<SVGGraphicsElement, DOMRect | null>();
  const boxOf = (element: SVGGraphicsElement) => {
    if (!boxes.has(element)) boxes.set(element, getSvgBBox(element));
    return boxes.get(element) ?? null;
  };

  const staffLineSegments = Array.from(svg.querySelectorAll<SVGGraphicsElement>('path, line'))
    .map((element) => {
      const box = boxOf(element);
      if (!box || box.width < 80 || box.height > 2.5) return null;
      return {
        element,
        x: box.x,
        right: box.x + box.width,
        y: box.y + (box.height / 2),
        width: box.width,
      };
    })
    .filter((line): line is NonNullable<typeof line> => Boolean(line))
    .sort((a, b) => a.y - b.y);

  const staffLines: Array<{ x: number; right: number; y: number; width: number }> = [];
  staffLineSegments.forEach((segment) => {
    const existing = staffLines.find((line) => Math.abs(line.y - segment.y) <= 1.5);
    if (!existing) {
      staffLines.push({
        x: segment.x,
        right: segment.right,
        y: segment.y,
        width: segment.width,
      });
      return;
    }

    const left = Math.min(existing.x, segment.x);
    const right = Math.max(existing.right, segment.right);
    existing.x = left;
    existing.right = right;
    existing.y = ((existing.y * existing.width) + (segment.y * segment.width)) / (existing.width + segment.width);
    existing.width = right - left;
  });
  staffLines.sort((a, b) => a.y - b.y);

  const tabStaffs: Array<{ left: number; right: number; top: number; bottom: number; lineGap: number }> = [];
  for (let index = 0; index <= staffLines.length - 6; index += 1) {
    const group = staffLines.slice(index, index + 6);
    const gaps = group.slice(1).map((line, gapIndex) => line.y - group[gapIndex].y);
    const averageGap = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    if (averageGap < 5 || averageGap > 36) continue;
    if (gaps.some((gap) => Math.abs(gap - averageGap) > Math.max(2, averageGap * 0.22))) continue;

    const left = Math.max(...group.map((line) => line.x));
    const right = Math.min(...group.map((line) => line.right));
    if (right - left < 80) continue;
    if (tabStaffs.some((staff) => Math.abs(staff.top - group[0].y) < averageGap)) continue;

    tabStaffs.push({
      left,
      right,
      top: group[0].y,
      bottom: group[5].y,
      lineGap: averageGap,
    });
  }

  if (tabStaffs.length === 0) return;
  const pathBoxes = Array.from(svg.querySelectorAll<SVGGraphicsElement>('path'))
    .map((element) => ({ element, box: boxOf(element) }))
    .filter((entry): entry is { element: SVGGraphicsElement; box: DOMRect } => Boolean(entry.box));
  tabStaffs.forEach((staff) => {
    const staffHeight = staff.bottom - staff.top;
    const staffCenterY = staff.top + (staffHeight / 2);
    const expectedClefX = staff.left + staff.lineGap;
    const clef = pathBoxes
      .filter(({ element, box }) => {
        if (element.hasAttribute('data-nex-tab-clef-original')) return false;
        const centerY = box.y + (box.height / 2);
        const right = box.x + box.width;
        return box.height >= staffHeight * 0.45
          && box.height <= staffHeight * 2.4
          && box.width >= staff.lineGap * 0.8
          && box.width <= staff.lineGap * 5
          && centerY >= staff.top - (staff.lineGap * 2)
          && centerY <= staff.bottom + (staff.lineGap * 2)
          && right <= staff.left + (staff.lineGap * 5)
          && box.x >= staff.left - (staff.lineGap * 4);
      })
      .sort((a, b) => {
        const aCenterY = a.box.y + (a.box.height / 2);
        const bCenterY = b.box.y + (b.box.height / 2);
        const aCenterX = a.box.x + (a.box.width / 2);
        const bCenterX = b.box.x + (b.box.width / 2);
        const aScore = Math.abs(aCenterY - staffCenterY) + (Math.abs(aCenterX - expectedClefX) * 0.4);
        const bScore = Math.abs(bCenterY - staffCenterY) + (Math.abs(bCenterX - expectedClefX) * 0.4);
        return aScore - bScore;
      })[0];

    if (!clef) return;

    clef.element.setAttribute('data-nex-tab-clef-original', 'true');
    clef.element.style.opacity = '0';

    const fontSize = Math.min(Math.max(staff.lineGap * 1.196, 10.4), 20.8);
    const centerX = clef.box.x + (clef.box.width / 2);
    const centerY = staffCenterY;
    const letterGap = staffHeight / 3;
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    label.setAttribute('data-nex-tab-clef-label', 'true');
    label.setAttribute('aria-label', 'TAB');
    label.setAttribute('pointer-events', 'none');

    ['T', 'A', 'B'].forEach((letter, letterIndex) => {
      const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      text.textContent = letter;
      text.setAttribute('x', String(centerX));
      text.setAttribute('y', String(centerY + ((letterIndex - 1) * letterGap)));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'middle');
      text.setAttribute('fill', '#111827');
      text.setAttribute('font-family', '"Avenir Next", "Segoe UI", "Helvetica Neue", Inter, "Noto Sans", "DejaVu Sans", Arial, sans-serif');
      text.setAttribute('font-size', fontSize.toFixed(2));
      text.setAttribute('font-weight', '650');
      text.setAttribute('letter-spacing', '0');
      label.appendChild(text);
    });

    clef.element.parentNode?.appendChild(label);
  });
}
