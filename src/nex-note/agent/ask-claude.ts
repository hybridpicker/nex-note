import type { TranslationKey } from '@/lib/i18n';
import type { ScoreDocumentModel } from '@/src/score-core/model/types';
import { shownBar } from '@/src/score-core/bar-numbers';

/** The key of the menu bar for it (`electron/main.cjs`). */
export const ASK_CLAUDE_SHORTCUT = 'Cmd+Alt+C';

/**
 * The first words of a question to Claude, with the selected bars as the page counts them. No name of the score and no
 * music: Claude reads those itself, with the tools of the extension.
 */
export function askClaudeText(t: (key: TranslationKey, values?: Record<string, string | number>) => string, bars: number[], document: ScoreDocumentModel | null) {
  if (bars.length === 0) return t('askClaude.start');
  const [from, to] = [Math.min(...bars), Math.max(...bars)].map((bar) => shownBar(document, bar));
  return from === to ? t('askClaude.bar', { bar: from }) : t('askClaude.bars', { from, to });
}
