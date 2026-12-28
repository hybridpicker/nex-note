import { expect, type Page } from '@playwright/test';
import type { EntryGhost, EntrySession } from './entry-session';

/*
 * The hand of somebody who works with the mouse alone (gate 6 of docs/first-class-editor-prompt.md). Everything here is
 * a movement, a click or a drag; the keyboard is only for `write`, which types text. Where a note goes is found as a
 * person finds it: by moving until the preview shows the wanted place and pitch.
 */

const STEPS = 'CDEFGAB';
const diatonic = (pitch: string) => { const [, step, octave] = /^([A-G])[^\d-]*(-?\d+)$/.exec(pitch)!; return Number(octave) * 7 + STEPS.indexOf(step!); };
const onsetOf = (ghost: EntryGhost) => { const [num, den] = String(ghost.timestamp).split('/').map(Number); return den ? (num! / den) * 4 : Number.NaN; };

export class Pointer {
  readonly page: Page;
  /** Clicks and drags, for a count beside other programs. */
  actions = 0;
  private at = { x: 0, y: 0 };

  constructor(readonly session: EntrySession) { this.page = session.page; }

  /** The part that is shown alone, by its place in the score. */
  part: number | null = null;

  /** Presses a button of the toolbar by its `data-armed-set`. */
  async arm(set: string) {
    await this.press(this.page.locator(`[data-armed-set="${set}"]:visible`).first());
  }

  async press(target: ReturnType<Page['locator']>) {
    await target.click();
    this.actions += 1;
    await this.session.settle();
  }

  /** A sign of the palette: the title of its group, the name its button has. A closed group is opened first. */
  async palette(group: string, name: string | RegExp) {
    const groups = this.page.locator('.nex-note-sidebar-section');
    if (await groups.count() === 0) await this.press(this.page.getByRole('button', { name: 'Show notation tools' }).first());
    const toggle = this.page.locator('.nex-note-sidebar-section-toggle', { hasText: new RegExp(`^${group}`) }).first();
    if (await toggle.getAttribute('aria-expanded') !== 'true') await this.press(toggle);
    await this.press(groups.filter({ has: toggle }).getByRole('button', { name }).last());
  }

  /** A text field of the palette at the selected note: jumps, lines, words. */
  async field(name: string | RegExp, text: string) {
    await this.palette('Text', name);
    await this.write(text);
  }

  private async ghost(x: number, y: number): Promise<EntryGhost | null> {
    await this.page.mouse.move(x, y, { steps: 2 });
    let last = '';
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await this.page.waitForTimeout(20);
      const ghost = await this.session.ghost();
      const now = JSON.stringify(ghost);
      if (ghost && now === last) return ghost;
      last = now;
    }
    return null;
  }

  /** Writes a rest of the armed value where the caret stands. */
  async rest() { await this.press(this.page.locator('[data-quick-tool="rest"]').first()); }

  /** The box of one staff of a bar, scrolled into the view. */
  async staff(bar: number, staff = 1) {
    const staves = this.page.locator(`[data-measure-number="${bar}"][data-measure-staff]`);
    for (let attempt = 0; attempt < 40; attempt += 1) {
      // The page's source may hold the staves in another order than the paper.
      const index = await staves.evaluateAll((elements, nth) => elements.map((element, at) => ({ at, y: element.getBoundingClientRect().y })).sort((left, right) => left.y - right.y)[nth]?.at ?? nth, staff - 1);
      const locator = staves.nth(index);
      const still = await locator.evaluate((element) => {
        const viewport = document.querySelector<HTMLElement>('[data-testid="score-viewport"]')!;
        const view = viewport.getBoundingClientRect();
        const rect = element.getBoundingClientRect();
        const [top, bottom] = [view.top + 40, view.bottom - 110];
        if (rect.top >= top && rect.bottom <= bottom && rect.left >= view.left && rect.right <= view.right) return true;
        const from = `${viewport.scrollLeft}:${viewport.scrollTop}`;
        viewport.scrollBy({ top: rect.top + rect.height / 2 - (top + bottom) / 2, left: rect.left < view.left || rect.right > view.right ? rect.left - view.left - 80 : 0, behavior: 'instant' });
        // At the edge of the page nothing moves any more.
        return `${viewport.scrollLeft}:${viewport.scrollTop}` === from;
      }, undefined, { timeout: 1_000 }).catch(() => false);
      const box = still ? await locator.boundingBox({ timeout: 1_000 }).catch(() => null) : null;
      if (box && box.width > 0) return box;
      await this.page.waitForTimeout(60);
    }
    throw new Error(`bar ${bar} of staff ${staff} is not drawn`);
  }

  /** The part and the staff in it that the n-th staff of the page is. */
  private async place(staff: number) {
    const core = await this.session.core();
    return { core, ...core.score.parts.filter((_, index) => this.part == null || index === this.part).flatMap((part) => part.staves.map((entry) => ({ part: part.id, staffIndex: entry.staffIndex, measures: entry.measures })))[staff - 1]! };
  }

  /** Writes with a click: finds the beat (in quarters) and the pitch by the preview, then clicks there. */
  async note(bar: number, beat: number, pitch: string, staff = 1) {
    const box = await this.staff(bar, staff);
    const middle = box.y + box.height / 2;
    const seen = new Set<string>();
    const offer = async (ratio: number) => {
      const x = box.x + box.width * ratio;
      const ghost = await this.ghost(x, middle);
      if (!ghost || ghost.measure !== bar) return null;
      seen.add(`${onsetOf(ghost)}`);
      return Math.abs(onsetOf(ghost) - beat) < 0.01 ? { x, ghost } : null;
    };
    // The eye goes to about the right place first and looks around from there.
    const guess = 0.12 + 0.8 * (beat / Math.max(4, beat + 1));
    const ratios = Array.from({ length: 49 }, (_, index) => 0.02 + index * 0.02).sort((left, right) => Math.abs(left - guess) - Math.abs(right - guess));
    const offered: Array<{ x: number; ghost: EntryGhost }> = [];
    for (const ratio of ratios) {
      const hit = await offer(ratio);
      if (!hit) continue;
      offered.push(hit);
      for (const way of [-0.02, 0.02]) {
        for (let next = ratio + way, tried = 0; next > 0 && next < 1 && tried < 3; next += way, tried += 1) {
          const more = await offer(next);
          if (!more) break;
          offered.push(more);
        }
      }
      break;
    }
    if (offered.length === 0) throw new Error(`bar ${bar}: no preview at beat ${beat}, only at ${[...seen].join(', ')}`);
    offered.sort((left, right) => left.x - right.x);
    // Not at the edge: there the next beat is a pixel away.
    const at = offered[Math.floor((offered.length - 1) / 2)]!;
    // Half a space is found from the preview itself: it stands on the lines.
    let { ghost } = at;
    // The box of a staff is about twice as high as its five lines.
    const step = box.height / 16;
    let y = middle;
    for (let attempt = 0; attempt < 16 && diatonic(ghost.pitch!) !== diatonic(pitch); attempt += 1) {
      y -= (diatonic(pitch) - diatonic(ghost.pitch!)) * step;
      ghost = (await this.ghost(at.x, y)) ?? ghost;
    }
    if (diatonic(ghost.pitch!) !== diatonic(pitch) || Math.abs(onsetOf(ghost) - beat) > 0.01) {
      throw new Error(`bar ${bar}, beat ${beat}: the preview shows ${ghost.pitch} at ${onsetOf(ghost)}, wanted ${pitch}`);
    }
    const before = await this.session.xml();
    await this.page.mouse.click(at.x, y);
    this.actions += 1;
    const written = await expect.poll(async () => (await this.session.xml()) !== before).toBe(true).then(() => true, () => false);
    if (!written) throw new Error(`bar ${bar}, beat ${beat}: the click on the preview ${JSON.stringify(ghost)} wrote nothing`);
    await this.session.settle();
  }

  /** Clicks a note that is there, outside note input. */
  async select(bar: number, beat: number, pitch: string, staff = 1, button: 'left' | 'right' = 'left', grace = false) {
    const box = await this.staff(bar, staff);
    // Heads and rests of that bar, the ones nearest to the beat first.
    const { core, part, staffIndex } = await this.place(staff);
    const beats = [...new Set(core.score.parts.flatMap((entry) => entry.staves).flatMap((entry) => entry.measures.filter((measure) => measure.measureNumber === bar))
      .flatMap((measure) => measure.voices).flatMap((voice) => voice.events).map((event) => (event.timestampNum / Math.max(event.timestampDen, 1)) * 4))].sort((left, right) => left - right);
    const wanted = beats.findIndex((entry) => Math.abs(entry - beat) < 0.01) / Math.max(beats.length, 1);
    const heads = await this.page.locator('[data-testid="score-canvas"] .vf-notehead').evaluateAll((elements, area) => elements.map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, width: rect.width, height: rect.height };
    }).filter((point) => point.x > area.x - 4 && point.x < area.x + area.width + 4 && point.y > area.y - area.height && point.y < area.y + area.height * 2), box);
    heads.sort((left, right) => Math.abs((left.x - box.x) / box.width - wanted) - Math.abs((right.x - box.x) / box.width - wanted));
    // A grace note is known by its small head, as the eye knows it: lower and narrower than a space of the staff.
    // Rests are among the heads too, some higher than a head and some flat, and a whole note is wider than others.
    const space = box.height / 8;
    const small = (head: { width: number; height: number }) => head.height < space * 0.85 && head.width < space;
    for (const head of heads.filter((entry) => small(entry) === grace)) {
      await this.page.mouse.click(head.x, head.y);
      await this.session.settle();
      const chosen = (await this.session.state()).selectedNote as { measureNumber: number; staffIndex: number; coreEntityId?: string | null; corePartId?: string | null; step?: string; octave?: number; timestampNum: number; timestampDen: number } | null;
      if (!chosen || chosen.measureNumber !== bar || chosen.staffIndex !== staffIndex || (core.score.parts.length > 1 && chosen.corePartId !== part) || `${chosen.step}${chosen.octave}` !== pitch.replace(/[#b]/g, '')
        || Math.abs((chosen.timestampNum / chosen.timestampDen) * 4 - beat) > 0.01) continue;
      this.actions += 1;
      this.at = head;
      if (button === 'right') { await this.page.mouse.click(head.x, head.y, { button }); this.actions += 1; await this.session.settle(); }
      return head;
    }
    throw new Error(`bar ${bar}, beat ${beat}: no ${pitch} under ${heads.length} heads`);
  }

  /** Drags a note by staff steps, up with a positive number. */
  async dragNote(bar: number, beat: number, pitch: string, steps: number, staff = 1, grace = false) {
    const { height } = await this.staff(bar, staff);
    const head = await this.select(bar, beat, pitch, staff, 'left', grace);
    await this.page.mouse.move(head.x, head.y);
    await this.page.mouse.down();
    // A drag begins after 4 px, more than one step is high at 100 %.
    await this.page.mouse.move(head.x, head.y - Math.sign(steps) * Math.max((Math.abs(steps) * height) / 16, 4.6), { steps: 8 });
    await this.page.mouse.up();
    this.actions += 1;
    await this.session.settle();
  }

  /** Clicks the first rest of a bar. */
  async selectRest(bar: number, staff = 1) {
    const box = await this.staff(bar, staff);
    for (let ratio = 0.05; ratio < 0.95; ratio += 0.03) {
      const point = { x: box.x + box.width * ratio, y: box.y + box.height / 2 };
      await this.page.mouse.click(point.x, point.y);
      await this.session.settle();
      const chosen = (await this.session.state()).selectedNote;
      if (chosen?.isRest && chosen.measureNumber === bar) { this.actions += 1; this.at = point; return; }
    }
    throw new Error(`bar ${bar}: no rest to click`);
  }

  /** The bars from one to another: the menu of the first bar, then a click into the last one. */
  async selectBars(from: number, to: number, staff = 1) {
    const last = from === to ? null : await this.paper(to, staff);
    const first = await this.paper(from, staff);
    this.at = first;
    if (!last) return;
    await this.menuHere(/^Select up to/);
    await this.page.mouse.click(last.x, last.y);
    this.actions += 1;
    await this.session.settle();
  }

  /** Clicks an empty place of a bar, which selects the bar, and returns it. A clef, a key or a meter is no empty place: a click selects it. */
  private async paper(bar: number, staff: number) {
    const box = await this.staff(bar, staff);
    const heads = await this.page.locator('[data-testid="score-canvas"] :is(.vf-notehead, .vf-stem, .vf-flag, .vf-beam, .vf-clef, .vf-keysignature, .vf-timesignature)').evaluateAll((elements) => elements.map((element) => { const rect = element.getBoundingClientRect(); return [rect.left, rect.top, rect.right, rect.bottom] as const; }));
    const room = (x: number, y: number) => Math.min(...heads.map(([left, top, right, bottom]) => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom))));
    const places = [0.28, 0.5, 0.72].flatMap((down) => Array.from({ length: 24 }, (_, index) => ({ x: box.x + 5 + ((box.width - 10) * index) / 23, y: box.y + box.height * down })));
    const at = places.sort((left, right) => room(right.x, right.y) - room(left.x, left.y))[0]!;
    await this.page.mouse.click(at.x, at.y);
    this.actions += 1;
    await this.session.settle();
    return at;
  }

  /** The notes from one to another: the first, "Select up to…", then the last. */
  async span(from: readonly [number, number, string], to: readonly [number, number, string], staff = 1) {
    const end = await this.select(...to, staff);
    await this.menu(...from, /^Select up to/, undefined, staff);
    await this.page.mouse.click(end.x, end.y);
    this.actions += 1;
    await this.session.settle();
  }

  /** The menu of the right mouse button where the last click was. */
  async menuHere(entry: string | RegExp, text?: string) {
    await this.page.mouse.click(this.at.x, this.at.y, { button: 'right' });
    this.actions += 1;
    await this.press(this.page.getByTestId('score-context-menu').getByRole('menuitem', { name: entry }));
    if (text !== undefined) await this.write(text);
  }

  /** Another click where the last one was: of several notes that begin together, the one under the pointer. */
  async again() {
    await this.page.mouse.click(this.at.x, this.at.y);
    this.actions += 1;
    await this.session.settle();
  }

  /** Of the selected notes those in the voice of the clicked one. */
  async sameVoice() {
    await this.press(this.page.getByRole('button', { name: 'Edit', exact: true }).first());
    await this.press(this.page.getByRole('menuitem', { name: 'Select more…' }));
    const dialog = this.page.getByTestId('select-more-dialog');
    await this.press(dialog.getByRole('checkbox', { name: 'Voice' }));
    await this.press(dialog.getByRole('button', { name: 'All notes', exact: true }));
    await this.press(dialog.getByRole('button', { name: 'Select', exact: true }));
  }

  /** An entry of the menu of the right mouse button at a note; `text` is typed into the field it opens. */
  async menu(bar: number, beat: number, pitch: string, entry: string | RegExp, text?: string, staff = 1) {
    await this.select(bar, beat, pitch, staff, 'right');
    await this.press(this.page.getByTestId('score-context-menu').getByRole('menuitem', { name: entry }));
    if (text !== undefined) await this.write(text);
  }

  /** Types into the open field; Enter ends the text. */
  async write(text: string) {
    const field = this.page.getByTestId('inline-entry-popover');
    await expect(field).toBeVisible();
    await this.page.keyboard.type(text);
    await this.page.keyboard.press('Enter');
    await expect(field).toHaveCount(0);
    await this.session.settle();
  }

  /** Clicks the line of a slur or a hairpin that is drawn over a bar. */
  async selectLine(selector: string, bar: number, staff = 1) {
    const box = await this.staff(bar, staff);
    const points = await this.page.locator(`[data-testid="score-canvas"] :is(${selector})`).evaluateAll((elements) => elements.map((element) => {
      const shape = (element instanceof SVGGeometryElement ? element : element.querySelector('path')) as SVGGeometryElement | null;
      if (!shape) return null;
      const point = shape.getPointAtLength(shape.getTotalLength() / 4).matrixTransform(shape.getScreenCTM()!);
      return { x: point.x, y: point.y };
    }));
    const point = points.find((entry) => entry && Math.abs(entry.y - box.y - box.height / 2) < box.height * 2 && entry.x > box.x - 6);
    if (!point) throw new Error(`no line over bar ${bar}`);
    await this.page.mouse.click(point.x, point.y);
    this.actions += 1;
    await expect(this.page.getByTestId('span-handle-stop')).toBeVisible();
  }

  /** Clicks the hairpin that begins below a note. */
  async selectHairpin(bar: number, from: { x: number }, staff = 1) {
    const box = await this.staff(bar, staff);
    for (let y = box.y + box.height; y < box.y + box.height + 90; y += 3) {
      await this.page.mouse.click(from.x + 9, y);
      if (await this.page.getByTestId('span-handle-stop').count()) { this.actions += 1; return; }
    }
    throw new Error(`no hairpin below bar ${bar}`);
  }

  /** Drags the end of the selected slur, hairpin or line to a point. */
  async dragEnd(end: 'start' | 'stop', x: number) {
    const box = (await this.page.getByTestId(`span-handle-${end}`).boundingBox())!;
    await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await this.page.mouse.down();
    await this.page.mouse.move(x, box.y + 6, { steps: 6 });
    await this.page.mouse.up();
    this.actions += 1;
    await this.session.settle();
  }
}
