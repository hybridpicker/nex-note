'use client';

import { useI18n } from '@/lib/i18n';

/** What the window is for right now: writing, the pages, or listening (board screens 02 and 04). */
export type WorkspaceMode = 'write' | 'layout' | 'playback';

const MODES: Array<{ mode: WorkspaceMode; path: string }> = [
  { mode: 'write', path: 'm4 20 1-4L16.5 4.5a2 2 0 0 1 3 3L8 19l-4 1Z' },
  { mode: 'layout', path: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9.5 9 5 9-5M3 17l9 5 9-5' },
  { mode: 'playback', path: 'M7 4.5v15l12-7.5-12-7.5Z' },
];

export default function WorkspaceModeSwitch({ mode, onChange }: { mode: WorkspaceMode; onChange: (mode: WorkspaceMode) => void }) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={t('mode.label')} data-testid="workspace-modes" className="flex h-full items-stretch gap-2 self-stretch">
      {MODES.map((entry) => (
        <button
          key={entry.mode}
          type="button"
          aria-pressed={mode === entry.mode}
          aria-label={t(`mode.${entry.mode}`)}
          title={t(`mode.${entry.mode}`)}
          data-mode={entry.mode}
          onClick={() => onChange(entry.mode)}
          className={`flex min-w-11 items-center justify-center gap-2 border-b-2 border-t-2 border-t-transparent px-4 text-[15px] font-medium transition-colors ${
            mode === entry.mode ? 'border-b-nex-accent text-nex-accent' : 'border-b-transparent text-nex-ink hover:text-nex-accent'
          }`}
        >
          <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={entry.path} /></svg>
          <span className="nex-mode-label">{t(`mode.${entry.mode}`)}</span>
        </button>
      ))}
    </div>
  );
}
