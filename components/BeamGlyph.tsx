import { useI18n } from '@/lib/i18n';
import type { BeamMode } from '@/src/score-core/beaming';

export const BEAM_MODES: readonly BeamMode[] = ['join', 'break', 'none', 'auto'];

const NOTES = [5, 12, 19];
const BEAMS: Record<BeamMode, string> = { join: 'M6.5 5 H20.5', break: 'M13.5 5 H20.5', none: '', auto: 'M6.5 5 H13.5' };

/** Three stems with the beam a button makes of them. */
export default function BeamGlyph({ mode }: { mode: BeamMode }) {
  const { t } = useI18n();
  if (mode === 'auto') return <span aria-hidden="true" className="text-[11px] font-semibold leading-none">{t('palette.beamAutoShort')}</span>;
  return (
    <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" stroke="currentColor" fill="currentColor">
      {NOTES.map((x) => <ellipse key={x} cx={x - 0.5} cy={18.5} rx={2.2} ry={1.7} stroke="none" />)}
      {NOTES.map((x) => <path key={x} d={`M${x + 1.5} 18 V5${mode === 'none' || (mode === 'break' && x === 5) ? ' q2 2 2 5' : ''}`} fill="none" strokeWidth={1.3} />)}
      {BEAMS[mode] && <path d={BEAMS[mode]} fill="none" strokeWidth={3} />}
    </svg>
  );
}
