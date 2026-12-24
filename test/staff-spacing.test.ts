import test from 'node:test';
import assert from 'node:assert/strict';
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { spacingCommands } from '../components/PageSetupDialog.tsx';
import { createDefaultNewScoreDraft, createNewScoreXml } from '../lib/new-score.ts';
import { importMusicXmlToCore } from '../src/musicxml-adapter/import/import-musicxml.ts';
import { exportCoreToMusicXml } from '../src/musicxml-adapter/export/export-core-to-musicxml.ts';
import { applyCoreCommands } from '../src/score-core/commands/core-command-executor.ts';
import { applyStaffSpacing, uniformStaffSpacing } from '../src/render-bridge/osmd/engraving-rules.ts';

const drawn = (document: Parameters<typeof applyStaffSpacing>[1]) => {
  const osmd = { EngravingRules: {} } as unknown as OpenSheetMusicDisplay;
  applyStaffSpacing(osmd, document);
  return osmd.EngravingRules.MinimumStaffLineDistance;
};

test('the spacing of the layout panel is drawn, saved, and only counts for the whole score', () => {
  const xml = createNewScoreXml({ ...createDefaultNewScoreDraft(), instrumentIds: ['flute', 'piano'], measureCount: 3 });
  const plain = importMusicXmlToCore(xml);
  assert.equal(uniformStaffSpacing(plain), null);
  assert.equal(drawn(plain), 4);

  const spaced = (value: number) => applyCoreCommands(plain, spacingCommands(plain, value));
  assert.ok(drawn(spaced(72)) < 4);
  assert.equal(drawn(spaced(96)), 4);
  assert.ok(drawn(spaced(124)) > drawn(spaced(112)));

  const again = importMusicXmlToCore(exportCoreToMusicXml(xml, spaced(112)));
  assert.equal(uniformStaffSpacing(again), 112);

  const oneBar = applyCoreCommands(plain, spacingCommands(plain, 124).slice(0, 1));
  assert.equal(drawn(oneBar), 4);
});
