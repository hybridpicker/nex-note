'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlayedMidiRoute } from '@/hooks/usePlayback';
import { allExpressionMaps, keepExpressionMaps, readExpressionMaps, type ExpressionMap } from '@/lib/expression-map';
import { findOutput, keepRouting, readRouting, type MidiOutputPort, type MidiRoute, type MidiRouting } from '@/lib/midi-output';

export type MidiOutputStatus = 'unsupported' | 'idle' | 'requesting' | 'connected' | 'denied' | 'error';

interface MidiAccessLike {
  outputs: Map<string, MidiOutputPort>;
  onstatechange: (() => void) | null;
}
type MidiNavigator = Navigator & { requestMIDIAccess?: (options?: { sysex?: boolean; software?: boolean }) => Promise<MidiAccessLike> };

/** Whether this app can send MIDI at all; the iPad app and Safari cannot. */
const midiRequest = () => (typeof navigator === 'undefined' ? undefined : (navigator as MidiNavigator).requestMIDIAccess);

/** The outputs of this computer, where each part of the open score plays, and the expression maps. */
export function useMidiOutput({ scoreId, onRoutes }: { scoreId: string | null; onRoutes: (routes: ReadonlyMap<string, PlayedMidiRoute>) => void }) {
  const [status, setStatus] = useState<MidiOutputStatus>('idle');
  const [outputs, setOutputs] = useState<MidiOutputPort[]>([]);
  const [routing, setRouting] = useState<MidiRouting>({});
  const [ownMaps, setOwnMaps] = useState<ExpressionMap[]>([]);
  const accessRef = useRef<MidiAccessLike | null>(null);
  const maps = useMemo(() => allExpressionMaps(ownMaps), [ownMaps]);

  useEffect(() => {
    if (!midiRequest()) setStatus('unsupported');
    setOwnMaps(readExpressionMaps());
  }, []);

  const refresh = useCallback(() => {
    const access = accessRef.current;
    if (!access) return;
    const present = [...access.outputs.values()].filter((output) => output.state !== 'disconnected');
    setOutputs((current) => (current.length === present.length && current.every((output, index) => output === present[index]) ? current : present));
  }, []);

  const connect = useCallback(async () => {
    const request = midiRequest();
    if (!request || accessRef.current) return;
    setStatus('requesting');
    try {
      const access = await request.call(navigator, { sysex: false, software: true });
      accessRef.current = access;
      access.onstatechange = refresh;
      refresh();
      setStatus('connected');
    } catch (error) {
      setStatus(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'error');
    }
  }, [refresh]);

  // Linux does not always say when a device comes or goes, so the list is read again now and then.
  useEffect(() => {
    if (status !== 'connected') return;
    const timer = setInterval(refresh, 3000);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh, status]);
  useEffect(() => () => { if (accessRef.current) accessRef.current.onstatechange = null; }, []);

  // A score that was left with parts in another program finds them again.
  const routed = Object.keys(routing).length > 0;
  useEffect(() => { if (routed && status === 'idle') void connect(); }, [connect, routed, status]);
  useEffect(() => { if (scoreId) keepRouting(scoreId, routing); }, [routing, scoreId]);

  useEffect(() => {
    onRoutes(new Map(Object.entries(routing).flatMap(([partId, route]) => {
      // While the other program is not there, the part plays with the sounds of Nex Note.
      const port = findOutput(outputs, route);
      return port ? [[partId, { port, channel: route.channel, map: maps.find((map) => map.id === route.mapId) ?? null }] as const] : [];
    })));
  }, [maps, onRoutes, outputs, routing]);

  /** The routing of the score that was opened. */
  const openScore = useCallback((id: string | null) => setRouting(readRouting(id)), []);
  const setRoute = useCallback((partId: string, route: MidiRoute | null) => setRouting(({ [partId]: _before, ...others }) => (route ? { ...others, [partId]: route } : others)), []);

  const changeMaps = useCallback((change: (current: ExpressionMap[]) => ExpressionMap[]) => setOwnMaps((current) => {
    const next = change(current);
    keepExpressionMaps(next);
    return next;
  }), []);
  const saveMap = useCallback((map: ExpressionMap) => changeMaps((current) => (
    current.some((other) => other.id === map.id) ? current.map((other) => (other.id === map.id ? map : other)) : [...current, map]
  )), [changeMaps]);
  /** Takes a map away; a built-in one is again as it came. */
  const removeMap = useCallback((id: string) => changeMaps((current) => current.filter((map) => map.id !== id)), [changeMaps]);

  return { status, outputs, routing, maps, ownMaps, connect, openScore, setRoute, saveMap, removeMap };
}

export type MidiOutputControls = ReturnType<typeof useMidiOutput>;
