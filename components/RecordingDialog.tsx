'use client';

import { useEffect, useState } from 'react';
import type { AmpBenchTake } from '@/lib/ampbench-takes';
import { askServer } from '@/lib/ask-server';
import { useI18n } from '@/lib/i18n';
import type { TakeNotation } from '@/src/take/notate-melody';
import ModalPanel from './ModalPanel';

interface Props {
  onClose: () => void;
  onOpen: (notation: TakeNotation, title: string) => void;
}

const FIELD = 'mt-1 h-10 w-full rounded-lg border border-nex-border bg-white px-3 text-sm font-normal text-nex-ink outline-none focus:border-nex-accent';

/** A melody played to the metronome becomes a score: a take of AmpBench, which knows its beats, or a WAV file with the tempo by hand. */
export default function RecordingDialog({ onClose, onOpen }: Props) {
  const { t, locale } = useI18n();
  const [takes, setTakes] = useState<AmpBenchTake[]>([]);
  const [takeId, setTakeId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [bpm, setBpm] = useState('100');
  const [beats, setBeats] = useState('4');
  const [offset, setOffset] = useState('0');
  // As long as nobody decides: tablature when a camera saw the hand.
  const [wantsTab, setWantsTab] = useState<boolean | null>(null);
  const [state, setState] = useState<'idle' | 'reading' | 'failed'>('idle');

  useEffect(() => {
    let open = true;
    void askServer('/api/takes').then(async (response) => {
      const found = response?.ok ? ((await response.json()) as { takes: AmpBenchTake[] | null }).takes ?? [] : [];
      if (!open) return;
      setTakes(found);
      setTakeId((chosen) => chosen || found[0]?.id || '');
    }).catch(() => {});
    return () => { open = false; };
  }, []);

  const tablature = wantsTab ?? (!file && Boolean(takes.find((take) => take.id === takeId)?.hand));
  const grid = { bpm: Number(bpm), beatsPerBar: Number(beats), offset: Number(offset) };
  const gridIsGood = grid.bpm >= 20 && grid.bpm <= 400 && Number.isInteger(grid.beatsPerBar) && grid.beatsPerBar >= 1 && grid.beatsPerBar <= 16 && offset.trim() !== '' && Number.isFinite(grid.offset);
  const ready = state !== 'reading' && (file ? gridIsGood : Boolean(takeId));

  const accept = async () => {
    setState('reading');
    const name = title.trim() || (file ? file.name.replace(/\.[^.]+$/, '') : t('recording.untitled'));
    try {
      if (file) {
        const { writeDownTake } = await import('@/src/take/write-down-take');
        onOpen(writeDownTake(await file.arrayBuffer(), grid, { title: name, tablature: tablature ? {} : undefined }), name);
        return;
      }
      const response = await askServer('/api/takes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: takeId, title: name, tablature }) });
      if (!response?.ok) throw new Error('unreadable');
      onOpen(((await response.json()) as { notation: TakeNotation }).notation, name);
    } catch {
      setState('failed');
    }
  };

  const describe = (take: AmpBenchTake) => {
    const date = new Date(take.createdAt);
    const when = Number.isNaN(date.getTime()) ? '' : `${date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })} · `;
    return `${when}${Math.round(take.duration)} s · ${Math.round(take.bpm)} BPM · ${take.beatsPerBar}/4${take.hand ? ` · ${t('recording.withHand')}` : ''}`;
  };

  return (
    <ModalPanel
      title={t('recording.title')}
      testId="recording-dialog"
      width="max-w-xl"
      onClose={onClose}
      footer={(
        <>
          <button type="button" onClick={onClose} className="h-10 rounded-lg border border-nex-border bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">{t('dialog.cancel')}</button>
          <button type="button" disabled={!ready} onClick={() => { void accept(); }} className="h-10 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-40">{state === 'reading' ? t('recording.reading') : t('recording.open')}</button>
        </>
      )}
    >
      <div className="space-y-4 text-sm font-semibold text-nex-ink">
        <p className="font-normal text-slate-600">{t('recording.hint')}</p>
        {takes.length > 0 && (
          <label className="block">
            {t('recording.takes')}
            <select value={file ? '' : takeId} onChange={(event) => { setTakeId(event.target.value); setFile(null); setState('idle'); }} className={FIELD}>
              {file && <option value="">–</option>}
              {takes.map((take) => <option key={take.id} value={take.id}>{describe(take)}</option>)}
            </select>
          </label>
        )}
        <label className="block">
          {t('recording.file')}
          <input key={file ? 'file' : 'none'} type="file" accept=".wav,audio/wav,audio/x-wav" aria-label={t('recording.file')} onChange={(event) => { const chosen = event.target.files?.[0]; if (chosen) { setFile(chosen); setState('idle'); } }} className="mt-1 block w-full text-sm font-normal" />
          {file && <span className="mt-1 block font-normal text-slate-600">{file.name}</span>}
        </label>
        {file && (
          <div className="grid grid-cols-3 gap-3">
            <label>{t('recording.tempo')}<input type="number" min={20} max={400} value={bpm} onChange={(event) => setBpm(event.target.value)} className={FIELD} /></label>
            <label>{t('recording.beats')}<input type="number" min={1} max={16} value={beats} onChange={(event) => setBeats(event.target.value)} className={FIELD} /></label>
            <label>{t('recording.firstBeat')}<input type="number" step={0.01} value={offset} onChange={(event) => setOffset(event.target.value)} className={FIELD} /></label>
          </div>
        )}
        <label className="block">{t('recording.name')}<input value={title} maxLength={120} placeholder={t('recording.untitled')} onChange={(event) => setTitle(event.target.value)} className={FIELD} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={tablature} onChange={(event) => setWantsTab(event.target.checked)} />{t('recording.tablature')}</label>
        <p role="status" className="font-normal text-slate-600">{state === 'failed' ? t('recording.failed') : ''}</p>
      </div>
    </ModalPanel>
  );
}
