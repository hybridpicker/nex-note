import assert from 'node:assert/strict';
import test from 'node:test';

import { JOB_KEYS } from './support/job-keys.ts';

/* Gate 5 of docs/first-class-editor-prompt.md. That the scripts reach the end scores is shown by e2e/job-keys.spec.ts. */
for (const job of JOB_KEYS) {
  test(`${job.id}: the whole job needs at most 110 % of the keys MuseScore needs`, (context) => {
    const ratio = job.nex.length / job.musescore.length;
    context.diagnostic(`${job.nex.length} keys against ${job.musescore.length} (${Math.round(ratio * 100)} %)`);
    assert.ok(ratio <= 1.1, `${job.nex.length} keys against MuseScore's ${job.musescore.length} (${Math.round(ratio * 100)} %)`);
  });
}
