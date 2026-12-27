import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';

import { JOB_KEYS, type JobId } from '../test/support/job-keys';
import { summarizeScore } from '../test/support/score-summary';
import { EntrySession } from './support/entry-session';
import { LayoutKeyboard } from './support/layout-keys';

/*
 * Gate 5 of docs/first-class-editor-prompt.md: J1 to J5 from the empty app to the end score with keys
 * alone, on a US, a UK and a German keyboard. The scripts are those that test/job-keys.test.ts counts
 * against MuseScore's; nothing is looked up on the page while they are typed.
 */
const LAYOUTS = ['us', 'uk', 'de'] as const;

/** What each job is compared by. Left out: a tempo without words, which the New Score dialog writes, and what a tablature repeats. */
const FACTS: Record<JobId, RegExp> = {
  J1: /^(m\d+ (?!.* direction$)|slur|tie|lyric)/,
  J2: /^(s\d (?!.* direction$)|slur|tie)/,
  J3: / v\d @| key | time | clef |^lyric/,
  J4: /^(P\d(?!.* direction$)|slur|tie)/,
  J5: /^(s\d (?!.* (direction$|clef |words ))|slur|tie)/,
};
const facts = (xml: string, id: JobId) => summarizeScore(xml).filter((line) => FACTS[id].test(line))
  // The end of a bar and the beginning of the next are one place.
  .map((line) => line.replace('m18 @0 wedge stop', 'm17 @4 wedge stop')).sort();
const technical = (xml: string) => [...xml.matchAll(/<(string|fret|fingering|bend-alter|capo|trill-mark|mordent|turn)\b[^>]*>([^<]*)/g)].map((match) => `${match[1]} ${match[2]}`).sort();

for (const job of JOB_KEYS) {
  for (const layout of LAYOUTS) {
    test(`${job.id} on a ${layout.toUpperCase()} keyboard: keys alone reach the end score`, async ({ page }, testInfo) => {
      test.setTimeout(300_000);
      const session = await EntrySession.empty(page, testInfo, { layout });
      const keyboard = new LayoutKeyboard(page, layout);
      const dialog = page.getByRole('dialog');
      const trace: string[] = [];
      for (const [index, token] of job.nex.entries()) {
        // Chrome on Linux keeps Ctrl+T for itself; staff text has a second key for that (ledger PG21).
        await keyboard.press(token === 'Cmd+t' && process.platform === 'linux' ? 'Alt+Shift+x' : token);
        // The one place where somebody has to wait: the new score has to be there before its first key.
        if (token === 'Cmd+Enter' && !job.nex.slice(0, index).includes('Cmd+Enter')) {
          await expect(dialog).toHaveCount(0);
          await expect(page.getByTestId('score-canvas')).toHaveAttribute('data-edit-map-measure-count', /^[1-9]\d*$/, { timeout: 15_000 });
        } else await page.evaluate(() => new Promise(requestAnimationFrame));
        if (process.env.NEX_JOB_OUT) { const at = (await session.state().catch(() => null))?.selectedNote; trace.push(`${token}\t${at ? `${at.corePartId} s${at.staffIndex} m${at.measureNumber} ${at.timestampNum}/${at.timestampDen} ${at.step ?? ''}${at.octave ?? ''}` : '-'}`); }
      }
      if (process.env.NEX_JOB_OUT) writeFileSync(`${process.env.NEX_JOB_OUT}-${job.id}-${layout}.txt`, trace.join('\n'));
      await session.settle();
      const xml = await session.xml();
      if (process.env.NEX_JOB_OUT) writeFileSync(`${process.env.NEX_JOB_OUT}-${job.id}-${layout}.musicxml`, xml);
      expect(facts(xml, job.id)).toEqual(facts(job.end, job.id));
      if (job.id === 'J2' || job.id === 'J5') expect(technical(xml)).toEqual(technical(job.end));
    });
  }
}
