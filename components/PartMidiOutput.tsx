'use client';

import type { MidiOutputControls } from '@/hooks/useMidiOutput';
import { getMidiOutputGuideHref, useI18n } from '@/lib/i18n';
import { defaultChannel, findOutput, outputName } from '@/lib/midi-output';

const SELECT = 'h-9 min-w-0 rounded-lg border border-nex-border bg-white px-2 text-sm text-nex-ink';

/** Where one part plays: with the sounds of Nex Note, or through a MIDI output with its channel and map. */
export function PartMidiOutput({ partId, name, index, drums, midi }: { partId: string; name: string; index: number; drums: boolean; midi: MidiOutputControls }) {
  const { t } = useI18n();
  const route = midi.routing[partId];
  const found = route ? findOutput(midi.outputs, route) : null;
  const choose = (portId: string) => {
    const port = midi.outputs.find((output) => output.id === portId);
    midi.setRoute(partId, port ? { ...(route ?? { channel: defaultChannel(index, drums) }), portId: port.id, portName: outputName(port) } : null);
  };
  return (
    <div className="mb-2 space-y-2">
      <select className={`w-full ${SELECT}`} aria-label={t('midiOut.output', { part: name })} title={t('midiOut.output', { part: name })} value={route ? found?.id ?? 'missing' : ''} onChange={(event) => { if (event.target.value !== 'missing') choose(event.target.value); }}>
        <option value="">Nex Note</option>
        {midi.outputs.map((output) => <option key={output.id} value={output.id}>{outputName(output)}</option>)}
        {route && !found && <option value="missing">{t('midiOut.missing', { name: route.portName })}</option>}
      </select>
      {route && (
        <div className="flex gap-2">
          <select className={`w-24 shrink-0 ${SELECT}`} aria-label={t('midiOut.channel', { part: name })} title={t('midiOut.channel', { part: name })} value={route.channel} onChange={(event) => midi.setRoute(partId, { ...route, channel: Number(event.target.value) })}>
            {Array.from({ length: 16 }, (_, channel) => <option key={channel} value={channel + 1}>{t('midiOut.channelShort', { number: channel + 1 })}</option>)}
          </select>
          <select className={`flex-1 ${SELECT}`} aria-label={t('midiOut.map', { part: name })} title={t('midiOut.map', { part: name })} value={midi.maps.some((map) => map.id === route.mapId) ? route.mapId : ''} onChange={(event) => midi.setRoute(partId, { ...route, mapId: event.target.value || undefined })}>
            <option value="">{t('midiOut.noMap')}</option>
            {midi.maps.map((map) => <option key={map.id} value={map.id}>{map.name}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}

const missingOutputKey = () => {
  const system = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return /Windows/.test(system) ? 'midiOut.none.windows' as const : /Mac/.test(system) ? 'midiOut.none.mac' as const : 'midiOut.none.linux' as const;
};

/** The end of the mixer: connects the MIDI outputs and opens the expression maps. */
export function MidiOutputSection({ midi, onOpenMaps }: { midi: MidiOutputControls; onOpenMaps: () => void }) {
  const { t, locale } = useI18n();
  if (midi.status === 'unsupported') return null;
  const connected = midi.status === 'connected';
  const button = 'mt-3 h-9 w-full rounded-lg border border-nex-border text-sm font-medium text-nex-ink hover:bg-nex-surface disabled:opacity-50';
  return (
    <section className="border-b border-nex-border py-5" aria-label={t('midiOut.title')} data-testid="midi-output" data-status={midi.status}>
      <h3 className="text-[15px] font-semibold text-nex-ink">{t('midiOut.title')}</h3>
      <p className="mt-1 text-sm text-slate-600" role="status">
        {connected ? t(midi.outputs.length ? 'midiOut.choose' : missingOutputKey()) : t(midi.status === 'denied' ? 'midiOut.denied' : midi.status === 'error' ? 'midiOut.error' : 'midiOut.intro')}
      </p>
      {connected
        ? <button type="button" className={button} onClick={onOpenMaps}>{t('midiOut.maps')}</button>
        : <button type="button" className={button} disabled={midi.status === 'requesting'} onClick={() => void midi.connect()}>{t('midiOut.connect')}</button>}
      <a href={getMidiOutputGuideHref(locale)} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-nex-accent hover:underline">{t('midiOut.guide')}</a>
    </section>
  );
}
