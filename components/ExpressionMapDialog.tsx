'use client';

import { useRef, useState } from 'react';
import ModalPanel from '@/components/ModalPanel';
import type { MidiOutputControls } from '@/hooks/useMidiOutput';
import { MAX_OFFSET_MS, PLAYING_MARKS, isBuiltIn, newSlot, readCubaseExpressionMap, type ExpressionMap, type ExpressionSlot, type PlayingMark, type SlotMessage } from '@/lib/expression-map';
import { useI18n, type TranslationKey } from '@/lib/i18n';

const FIELD = 'h-9 w-full min-w-0 rounded-lg border border-nex-border bg-white px-2 text-sm text-nex-ink outline-none focus:border-nex-accent';
const BUTTON = 'h-9 rounded-lg border border-nex-border px-3 text-sm font-medium text-nex-ink hover:bg-nex-surface';
const COLUMNS = 'grid grid-cols-[minmax(0,1.1fr)_minmax(0,1.9fr)_minmax(0,1.5fr)_84px_36px] items-center gap-2';

const newId = () => `map-${crypto.randomUUID()}`;
const markKey = (mark: PlayingMark) => `expr.mark.${mark}` as TranslationKey;

function NumberField({ value, low, high, label, onChange }: { value: number; low: number; high: number; label: string; onChange: (value: number) => void }) {
  // What is typed, until it is a number: the minus on the way to "-120" must not be taken away.
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      type="text" inputMode="numeric" className={`${FIELD} text-right tabular-nums`} aria-label={label} title={label} value={typed ?? String(value)}
      onChange={(event) => {
        setTyped(event.target.value);
        const number = Number(event.target.value.trim().replace('−', '-') || Number.NaN);
        if (Number.isInteger(number) && number >= low && number <= high) onChange(number);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

/** What switches to an articulation. Several messages, as an imported map can have them, are shown and kept. */
function MessageFields({ slot, onChange }: { slot: ExpressionSlot; onChange: (messages: SlotMessage[]) => void }) {
  const { t } = useI18n();
  if (slot.messages.length > 1) {
    const text = slot.messages.map((message) => (
      message.type === 'note' ? `${t('expr.note')} ${message.key}` : message.type === 'cc' ? `CC ${message.controller} = ${message.value}` : `${t('expr.program')} ${message.program + 1}`
    )).join(', ');
    return <p className="truncate text-sm text-slate-600" title={text}>{text}</p>;
  }
  const message = slot.messages[0];
  return (
    <div className="flex min-w-0 gap-1">
      <select className={`${FIELD} flex-1`} aria-label={t('expr.sendsOf', { name: slot.name })} value={message?.type ?? ''} onChange={(event) => onChange(
        event.target.value === 'note' ? [{ type: 'note', key: 24, velocity: 100 }] : event.target.value === 'cc' ? [{ type: 'cc', controller: 32, value: 1 }] : event.target.value === 'program' ? [{ type: 'program', program: 0 }] : [],
      )}>
        <option value="">{t('expr.nothing')}</option>
        <option value="note">{t('expr.note')}</option>
        <option value="cc">CC</option>
        <option value="program">{t('expr.program')}</option>
      </select>
      {message?.type === 'note' && <span className="w-14 shrink-0"><NumberField value={message.key} low={0} high={127} label={t('expr.keyNumber')} onChange={(key) => onChange([{ ...message, key }])} /></span>}
      {message?.type === 'cc' && <>
        <span className="w-14 shrink-0"><NumberField value={message.controller} low={0} high={127} label={t('expr.controllerNumber')} onChange={(controller) => onChange([{ ...message, controller }])} /></span>
        <span className="w-14 shrink-0"><NumberField value={message.value} low={0} high={127} label={t('expr.controllerValue')} onChange={(value) => onChange([{ ...message, value }])} /></span>
      </>}
      {message?.type === 'program' && <span className="w-14 shrink-0"><NumberField value={message.program + 1} low={1} high={128} label={t('expr.programNumber')} onChange={(program) => onChange([{ ...message, program: program - 1 }])} /></span>}
    </div>
  );
}

function MarkFields({ slot, onChange }: { slot: ExpressionSlot; onChange: (marks: PlayingMark[]) => void }) {
  const { t } = useI18n();
  const [first, second] = slot.marks;
  const options = (without?: PlayingMark) => PLAYING_MARKS.filter((mark) => mark !== without).map((mark) => <option key={mark} value={mark}>{t(markKey(mark))}</option>);
  return (
    <div className="flex min-w-0 gap-1">
      <select className={FIELD} aria-label={t('expr.forOf', { name: slot.name })} value={first ?? ''} onChange={(event) => onChange(event.target.value ? [event.target.value as PlayingMark, ...(second && second !== event.target.value ? [second] : [])] : [])}>
        <option value="">{t('expr.never')}</option>
        {options()}
      </select>
      {first && (
        <select className={FIELD} aria-label={t('expr.alsoOf', { name: slot.name })} title={t('expr.alsoOf', { name: slot.name })} value={second ?? ''} onChange={(event) => onChange([first, ...(event.target.value ? [event.target.value as PlayingMark] : [])])}>
          <option value="">+ …</option>
          {options(first)}
        </select>
      )}
    </div>
  );
}

/** The expression maps of this device: read from Cubase files, built in, or written here. Changes count at once. */
export default function ExpressionMapDialog({ midi, onClose }: { midi: MidiOutputControls; onClose: () => void }) {
  const { t } = useI18n();
  const [openId, setOpenId] = useState(() => Object.values(midi.routing).find((route) => route.mapId)?.mapId ?? '');
  const [problem, setProblem] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const map = midi.maps.find((entry) => entry.id === openId) ?? midi.maps[0]!;
  const changed = midi.ownMaps.some((entry) => entry.id === map.id);
  const patch = (change: Partial<ExpressionMap>) => midi.saveMap({ ...map, ...change });
  const patchSlot = (id: string, change: Partial<ExpressionSlot>) => patch({ slots: map.slots.map((slot) => (slot.id === id ? { ...slot, ...change } : slot)) });

  const importFiles = async (files: File[]) => {
    const refused: string[] = [];
    for (const file of files) {
      const read = readCubaseExpressionMap(await file.text(), newId());
      if (!read) { refused.push(file.name); continue; }
      midi.saveMap(read);
      setOpenId(read.id);
    }
    setProblem(refused.length ? t('expr.badFile', { name: refused.join(', ') }) : '');
  };
  const create = () => {
    const id = newId();
    midi.saveMap({ id, name: t('expr.new'), dynamics: 1, slots: (['long', 'legato', 'staccato', 'pizzicato'] as const).map((mark) => newSlot(mark, t(markKey(mark)), [mark])) });
    setOpenId(id);
  };

  return (
    <ModalPanel
      title={t('expr.title')} testId="expression-map-dialog" width="max-w-6xl" onClose={onClose} closeLabel={t('panel.close')}
      aside={(
        <div className="flex flex-col gap-1">
          {midi.maps.map((entry) => (
            <button key={entry.id} type="button" aria-pressed={entry.id === map.id} title={entry.name} onClick={() => setOpenId(entry.id)}
              className={`truncate rounded-lg px-3 py-2 text-left text-sm font-medium ${entry.id === map.id ? 'bg-nex-accent-muted text-nex-accent' : 'text-nex-ink hover:bg-white'}`}>{entry.name}</button>
          ))}
          <button type="button" className={`mt-3 bg-white ${BUTTON}`} onClick={() => fileRef.current?.click()}>{t('expr.import')}</button>
          <button type="button" className={`bg-white ${BUTTON}`} onClick={create}>{t('expr.new')}</button>
          <input ref={fileRef} type="file" accept=".expressionmap" multiple className="hidden" tabIndex={-1} data-testid="expression-map-file" onChange={(event) => {
            const files = [...event.target.files ?? []];
            event.target.value = '';
            void importFiles(files);
          }} />
          {problem && <p role="alert" className="mt-2 break-words text-sm text-red-700">{problem}</p>}
        </div>
      )}
      footer={<>
        {changed && <button type="button" className={`mr-auto ${BUTTON}`} onClick={() => midi.removeMap(map.id)}>{t(isBuiltIn(map) ? 'expr.reset' : 'expr.delete')}</button>}
        <button type="button" className="h-9 rounded-lg bg-nex-accent px-4 text-sm font-semibold text-white" onClick={onClose}>{t('expr.done')}</button>
      </>}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-nex-ink">{t('expr.name')}
          <input className={`mt-2 font-normal ${FIELD}`} value={map.name} readOnly={isBuiltIn(map)} onChange={(event) => patch({ name: event.target.value })} />
        </label>
        <label className="text-sm font-semibold text-nex-ink">{t('expr.dynamics')}
          <select className={`mt-2 font-normal ${FIELD}`} value={map.dynamics ?? ''} onChange={(event) => patch({ dynamics: event.target.value ? Number(event.target.value) : null })}>
            <option value="">{t('expr.dynamics.none')}</option>
            {[...new Set([1, 2, 11, ...(map.dynamics != null ? [map.dynamics] : [])])].map((controller) => (
              <option key={controller} value={controller}>{controller === 1 ? t('expr.dynamics.cc1') : controller === 2 ? t('expr.dynamics.cc2') : controller === 11 ? t('expr.dynamics.cc11') : `CC ${controller}`}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-3 text-sm text-slate-600">{map.id === 'builtin:spitfire-uacc' && `${t('expr.uacc')} `}{t('expr.offsetHint')}</p>
      <div className="mt-4 overflow-x-auto">
        <div className="min-w-[720px]">
          <div className={`${COLUMNS} pb-2 text-xs font-semibold text-slate-600`} aria-hidden>
            <span>{t('expr.slot')}</span><span>{t('expr.for')}</span><span>{t('expr.sends')}</span><span className="text-right">{t('expr.offset')}</span><span />
          </div>
          <ul className="space-y-1.5">
            {map.slots.map((slot) => (
              <li key={slot.id} className={COLUMNS} data-testid="expression-slot">
                <input className={FIELD} aria-label={t('expr.slot')} title={slot.name} value={slot.name} onChange={(event) => patchSlot(slot.id, { name: event.target.value })} />
                <MarkFields slot={slot} onChange={(marks) => patchSlot(slot.id, { marks })} />
                <MessageFields slot={slot} onChange={(messages) => patchSlot(slot.id, { messages })} />
                <NumberField value={slot.offsetMs} low={-MAX_OFFSET_MS} high={MAX_OFFSET_MS} label={t('expr.offsetOf', { name: slot.name })} onChange={(offsetMs) => patchSlot(slot.id, { offsetMs })} />
                <button type="button" aria-label={t('expr.remove', { name: slot.name })} title={t('expr.remove', { name: slot.name })} onClick={() => patch({ slots: map.slots.filter((other) => other.id !== slot.id) })} className="flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-nex-surface hover:text-nex-ink">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden><path strokeLinecap="round" d="M5 5l14 14M19 5 5 19" /></svg>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className={`mt-3 ${BUTTON}`} onClick={() => patch({ slots: [...map.slots, newSlot(`slot-${crypto.randomUUID()}`, t('expr.slot'))] })}>{t('expr.add')}</button>
        </div>
      </div>
    </ModalPanel>
  );
}
