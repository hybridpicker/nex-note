import { pageSetupProblem, type PageSetup } from './page-setup';

/** How one part is laid out on its own; everything else it takes from the score. */
export interface PartLayout {
  pageSetup?: PageSetup;
  /** Bars that begin a system or a page in this part. */
  systemBreaks?: number[];
  pageBreaks?: number[];
}

/** A layout as it may stand in a file or a command, cleaned, or null when it is none. */
export function readPartLayout(value: unknown): PartLayout | null {
  if (!value || typeof value !== 'object') return null;
  const { pageSetup, systemBreaks, pageBreaks } = value as Record<string, unknown>;
  if (pageSetup != null && pageSetupProblem(pageSetup as PageSetup)) return null;
  const bars = (list: unknown) => (Array.isArray(list) ? [...new Set(list.filter((bar): bar is number => Number.isInteger(bar) && bar > 0))].sort((a, b) => a - b) : []);
  const [systems, pages] = [bars(systemBreaks), bars(pageBreaks)];
  return { ...(pageSetup ? { pageSetup: structuredClone(pageSetup) as PageSetup } : {}), ...(systems.length ? { systemBreaks: systems } : {}), ...(pages.length ? { pageBreaks: pages } : {}) };
}

interface AnyCommand { type: string; measureNumber?: unknown; hint?: unknown; value?: unknown }

/**
 * While one part is shown, a break belongs to that part. Commands that would break the systems of the
 * score become its layout; every other command goes to the score unchanged.
 */
export function breaksForPart<T extends AnyCommand>(commands: T[], partId: string, layout: PartLayout | undefined): Array<T | { type: 'setPartLayout'; partId: string; layout: PartLayout }> {
  const next = { systemBreaks: new Set(layout?.systemBreaks), pageBreaks: new Set(layout?.pageBreaks) };
  let touched = false;
  const rest = commands.filter((command) => {
    const kind = command.type === 'setSystemBreak' || (command.type === 'setMeasureLayoutHint' && command.hint === 'newSystem') ? 'systemBreaks'
      : command.type === 'setPageBreak' || (command.type === 'setMeasureLayoutHint' && command.hint === 'newPage') ? 'pageBreaks' : null;
    if (!kind) return true;
    touched = true;
    if (command.value === false) next[kind].delete(command.measureNumber as number);
    else next[kind].add(command.measureNumber as number);
    return false;
  });
  if (!touched) return commands;
  const sorted = (bars: Set<number>) => [...bars].sort((left, right) => left - right);
  return [...rest, { type: 'setPartLayout', partId, layout: { ...layout, systemBreaks: sorted(next.systemBreaks), pageBreaks: sorted(next.pageBreaks) } }];
}
