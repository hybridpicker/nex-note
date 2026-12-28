import { expect, test, type Page } from '@playwright/test';

/*
 * An agent on this computer edits the score in the open window. Needs a server with the agent on:
 * NEX_NOTE_ENABLE_LOCAL_AGENT=true NEX_NOTE_AGENT_SECRET=… npx playwright test e2e/live-agent.spec.ts --project regression
 */
const SECRET = process.env.NEX_NOTE_AGENT_SECRET ?? '';
test.skip(process.env.NEX_NOTE_ENABLE_LOCAL_AGENT !== 'true' || !SECRET, 'the agent is off on this server');

const note = (step: string) => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`;
const XML = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>${['C', 'D', 'E', 'F'].map(note).join('')}</measure></part></score-partwise>`;

async function tool(page: Page, name: string, scoreKey?: string, args: Record<string, unknown> = {}) {
  const response = await page.request.post('/api/local-agent', { headers: { authorization: `Bearer ${SECRET}` }, data: { tool: name, scoreKey, arguments: args } });
  return { status: response.status(), body: await response.json() };
}
const liveScore = async (page: Page, name: string) => (await tool(page, 'list_open_scores')).body.result.scores.find((score: { name: string }) => score.name === name) as { scoreKey: string } | undefined;

test('an edit of an agent is on the page at once, and one Undo takes it back', async ({ page }) => {
  await page.route('**/api/chat', (route) => route.fulfill({ json: {} }));
  await page.addInitScript((xml) => { Object.assign(window, { __NEX_NOTE_E2E_BOOT__: { xml, filename: 'live-agent.musicxml' } }); }, XML);
  await page.goto('/nex-note-app?locale=en');
  const canvas = page.getByTestId('score-canvas');
  await expect(canvas.locator('.vf-notehead')).toHaveCount(4, { timeout: 30_000 });
  await expect.poll(() => liveScore(page, 'live-agent.musicxml'), { timeout: 15_000 }).toBeTruthy();
  const { scoreKey } = (await liveScore(page, 'live-agent.musicxml'))!;

  const preview = await tool(page, 'preview_score_commands', scoreKey, {
    explanation: 'Title and composer.',
    commands: [{ type: 'setTitle', title: 'Written by an agent' }, { type: 'setComposer', composer: 'Agent Test' }],
  });
  expect(preview.status, JSON.stringify(preview.body)).toBe(200);
  await expect(canvas.getByText('Written by an agent')).toHaveCount(0);
  const applied = await tool(page, 'apply_score_preview', scoreKey, { previewId: preview.body.result.previewId, confirm: true });
  expect(applied.body.result, JSON.stringify(applied.body)).toMatchObject({ applied: true, live: true });
  await expect(canvas.getByText('Written by an agent')).toBeVisible();
  await expect(page.getByText('An agent changed the score: Title and composer. Undo takes it back.')).toBeVisible();

  // What the agent reads next is what the window shows.
  const stale = await tool(page, 'preview_score_commands', applied.body.result.scoreKey, { commands: [{ type: 'setTitle', title: 'Too late' }] });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(canvas.getByText('Written by an agent')).toHaveCount(0);
  await expect(canvas.getByText('Agent Test')).toHaveCount(0);

  const late = await tool(page, 'apply_score_preview', applied.body.result.scoreKey, { previewId: stale.body.result.previewId, confirm: true });
  expect(late.body.code).toBe('stale_preview');
  await expect(canvas.getByText('Too late')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(canvas.getByText('Written by an agent')).toBeVisible();
});
