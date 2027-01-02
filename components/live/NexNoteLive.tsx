'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStageKeys } from '@/components/StageView';
import LiveSetlist from '@/components/live/LiveSetlist';
import LiveSettings from '@/components/live/LiveSettings';
import LiveStage, { type StageItem } from '@/components/live/LiveStage';
import { useI18n } from '@/lib/i18n';
import { getLiveDevice, type LiveAccount, type LiveDevice } from '@/lib/live/device';
import { DEFAULT_ZOOM, drawingKey, drawMusic, isCurrentDrawing, type Drawing } from '@/lib/live/draw';
import { arrange, fetchFiles, isSyncFile, partsOf, searchScores, takeVersions, type LiveOrder, type LiveScore } from '@/lib/live/library';
import { copySetlist, heldScores, type RunningSetlist, type Setlist, type SetlistEntry } from '@/lib/live/setlists';
import { openLiveDatabase, type LiveDatabase } from '@/lib/live/store';
import { createRandomId } from '@/lib/random-id';

const CHECK_EVERY_MS = 15_000;
const DRAWINGS_IN_MEMORY = 6;

interface Saved {
  setlists: Setlist[];
  running: RunningSetlist | null;
  /** Scores whose newer version came while a setlist was running: it is offered, not taken. */
  offered: string[];
  /** Part and size the player chose for a score. */
  choices: Record<string, { part?: string; zoom?: number }>;
  settings: { halfTurns: boolean; dark: boolean; locked: boolean; order: LiveOrder };
  checkedAt: number | null;
}
const NOTHING_SAVED: Saved = { setlists: [], running: null, offered: [], choices: {}, settings: { halfTurns: false, dark: false, locked: false, order: 'newest' }, checkedAt: null };

type Trouble = 'offline' | 'signed-out' | 'folder-gone' | 'storage' | null;
const troubleOf = (error: unknown): Trouble => {
  const code = (error as { code?: string } | null)?.code;
  if (code === 'signed-out' || code === 'folder-gone') return code;
  return (error as { name?: string } | null)?.name === 'QuotaExceededError' ? 'storage' : 'offline';
};

/** The space a score has on the stage. The stage begins below the clock. */
function stageSize(turned = false) {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top,0px)';
  document.body.append(probe);
  const inset = document.documentElement.classList.contains('nex-note-native') ? probe.offsetHeight : 0;
  probe.remove();
  const { innerWidth, innerHeight } = window;
  return turned ? { width: innerHeight, height: innerWidth - inset } : { width: innerWidth, height: innerHeight - inset };
}

export default function NexNoteLive() {
  const [device, setDevice] = useState<LiveDevice | null | undefined>(undefined);
  const { t } = useI18n();
  useEffect(() => { setDevice(getLiveDevice()); }, []);
  if (device === undefined) return <main className="live" />;
  if (!device) return <main className="live"><h1>{t('live.title')}</h1><p>{t('live.browser')}</p></main>;
  return <Live device={device} />;
}

function Live({ device }: { device: LiveDevice }) {
  const { t, locale } = useI18n();
  const keysRef = useStageKeys();
  const db = useMemo<LiveDatabase>(openLiveDatabase, []);
  const [loaded, setLoaded] = useState(false);
  const [account, setAccount] = useState<LiveAccount>({ signedIn: false, folder: null });
  const [scores, setScoresState] = useState<LiveScore[]>([]);
  const [saved, setSavedState] = useState<Saved>(NOTHING_SAVED);
  const [stage, setStageState] = useState<{ items: StageItem[]; index: number; setlistId?: string } | null>(null);
  const [view, setView] = useState<'scores' | 'setlists' | 'settings'>('scores');
  const [openSetlist, setOpenSetlist] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [progress, setProgress] = useState<{ done: number; all: number } | null>(null);
  const [trouble, setTrouble] = useState<Trouble>(null);
  const [waiting, setWaiting] = useState<string[]>([]);
  const [signInFailed, setSignInFailed] = useState(false);
  const [drawn, setDrawn] = useState<ReadonlySet<string>>(new Set());
  const [parts, setParts] = useState<Record<string, Array<{ id: string; name: string }>>>({});

  // What runs in the background reads these, not the state of the render it began in.
  const scoresRef = useRef(scores);
  const savedRef = useRef(saved);
  const stageRef = useRef(stage);
  const checking = useRef(false);
  const drawnRef = useRef(drawn);
  drawnRef.current = drawn;

  const setScores = useCallback((next: LiveScore[]) => {
    scoresRef.current = next;
    setScoresState(next);
    return db.saveScores(next);
  }, [db]);
  const save = useCallback((change: Partial<Saved>) => {
    savedRef.current = { ...savedRef.current, ...change };
    setSavedState(savedRef.current);
    void db.saveState('saved', savedRef.current).catch(() => setTrouble('storage'));
  }, [db]);
  const setStage = useCallback((next: typeof stage) => {
    if (Boolean(next) !== Boolean(stageRef.current)) void device.stage(Boolean(next)).catch(() => undefined);
    stageRef.current = next;
    setStageState(next);
  }, [device]);

  // --- Drawings -----------------------------------------------------------------------------

  const memory = useRef(new Map<string, Promise<Drawing>>());
  const engraving = useRef(Promise.resolve<unknown>(undefined));
  const musicOf = useCallback(async (hash: string) => {
    const music = await db.music(hash);
    if (!music) throw new Error('The music is not on this iPad.');
    return music;
  }, [db]);
  const drawingOf = useCallback((item: Pick<StageItem, 'hash' | 'part' | 'zoom'>, size = stageSize()) => {
    const options = { part: item.part, zoom: item.zoom, ...size };
    const key = drawingKey(item.hash, options);
    const held = memory.current.get(key);
    if (held) { memory.current.delete(key); memory.current.set(key, held); return held; }
    const drawing = db.drawing(key).catch(() => null).then((stored) => stored ?? new Promise<Drawing>((resolve, reject) => {
      engraving.current = engraving.current.then(async () => {
        // Taps and paint come first.
        await new Promise((next) => { setTimeout(next, 0); });
        const fresh = await drawMusic(await musicOf(item.hash), options, device.pdfPages);
        // A full iPad costs the store, not the score.
        await db.putDrawing(key, fresh).catch(() => undefined);
        resolve(fresh);
      }).catch(reject);
    }));
    memory.current.set(key, drawing);
    drawing.then(() => setDrawn((all) => (all.has(key) ? all : new Set(all).add(key))), () => memory.current.delete(key));
    for (const old of [...memory.current.keys()].slice(0, -DRAWINGS_IN_MEMORY)) memory.current.delete(old);
    return drawing;
  }, [db, device, musicOf]);
  const partsOfItem = useCallback(async ({ hash }: Pick<StageItem, 'hash'>) => {
    const music = await musicOf(hash);
    return music.kind === 'xml' ? partsOf(music.xml) : [];
  }, [musicOf]);

  const itemOf = useCallback((score: LiveScore, entry?: SetlistEntry): StageItem => {
    const choice = savedRef.current.choices[score.id];
    return {
      key: entry?.key ?? score.id, scoreId: score.id, hash: score.hash, title: score.title, note: entry?.note,
      part: entry?.part ?? choice?.part, zoom: entry?.zoom ?? choice?.zoom ?? DEFAULT_ZOOM[score.kind],
    };
  }, []);
  const itemsOf = useCallback((setlist: Setlist | undefined) => (setlist?.entries ?? []).flatMap((entry) => {
    const score = scoresRef.current.find(({ id }) => id === entry.scoreId);
    return score ? [itemOf(score, entry)] : [];
  }), [itemOf]);

  // --- Google Drive -------------------------------------------------------------------------

  /** Shows newer versions. While a setlist is running its scores are left alone and their versions offered later. */
  const take = useCallback(async (only?: ReadonlySet<string>) => {
    const held = () => {
      const all = heldScores(savedRef.current.setlists, savedRef.current.running, null);
      for (const item of stageRef.current?.items ?? []) all.add(item.scoreId);
      if (!only) for (const id of savedRef.current.offered) all.add(id);
      if (only) for (const { id } of scoresRef.current) if (!only.has(id)) all.add(id);
      return all;
    };
    const before = scoresRef.current;
    const { scores: after } = await takeVersions({
      scores: before, held, mayGoOn: () => !stageRef.current,
      draw: async (hash) => { const score = before.find(({ next }) => next?.hash === hash)!; await drawingOf({ ...itemOf(score), hash, part: undefined }); },
    });
    // A score may have been opened in the meantime.
    const opened = new Map(scoresRef.current.map(({ id, openedHash }) => [id, openedHash]));
    await setScores(after.map((score) => ({ ...score, openedHash: opened.get(score.id) ?? score.openedHash })));
    save({ offered: savedRef.current.offered.filter((id) => scoresRef.current.some((score) => score.id === id && score.next)) });
  }, [drawingOf, itemOf, save, setScores]);

  const check = useCallback(async () => {
    if (checking.current || stageRef.current) return;
    checking.current = true;
    try {
      const now = await device.status();
      setAccount(now);
      if (!now.folder) return;
      if (!now.signedIn) { setTrouble('signed-out'); return; }
      const result = await fetchFiles({ source: device, store: db, mayGoOn: () => !stageRef.current, onProgress: (done, all) => setProgress({ done, all }) });
      const files = await db.files();
      const inSetlist = new Set(savedRef.current.setlists.flatMap(({ entries }) => entries.map(({ scoreId }) => scoreId)));
      await setScores(arrange(scoresRef.current, files, inSetlist));
      const held = heldScores(savedRef.current.setlists, savedRef.current.running, null);
      const offered = scoresRef.current.filter(({ id, next }) => next && held.has(id)).map(({ id }) => id);
      if (offered.some((id) => !savedRef.current.offered.includes(id))) save({ offered: [...new Set([...savedRef.current.offered, ...offered])] });
      await take();
      if (result.finished) {
        save({ checkedAt: Date.now() });
        setWaiting(result.waiting.map((name) => (isSyncFile({ name, folder: 'Nex Note Sync' }) ? '' : name)));
        setTrouble(null);
      }
    } catch (error) {
      setTrouble(troubleOf(error));
    } finally {
      checking.current = false;
      setProgress(null);
    }
  }, [db, device, save, setScores, take]);

  useEffect(() => {
    let current = true;
    void (async () => {
      void navigator.storage?.persist?.().catch(() => undefined);
      const [list, state, files] = await Promise.all([db.scores(), db.state<Saved>('saved'), db.files()]);
      if (!current) return;
      scoresRef.current = list;
      savedRef.current = { ...NOTHING_SAVED, ...state, settings: { ...NOTHING_SAVED.settings, ...state?.settings } };
      setScoresState(list);
      setSavedState(savedRef.current);
      // Music the system took away is loaded again.
      const missing = new Set(await db.missingMusic(list.map(({ hash }) => hash)));
      for (const file of files) if (file.music && missing.has(file.music.hash)) await db.putFile({ ...file, stamp: '' });
      await device.status().then(setAccount, () => undefined);
      if (!current) return;
      setLoaded(true);
      const hashes = new Set([...list.flatMap(({ hash, next }) => [hash, ...(next ? [next.hash] : [])]), ...files.flatMap(({ music }) => (music ? [music.hash] : []))]);
      await db.tidy(hashes, (key) => isCurrentDrawing(key, hashes)).catch(() => undefined);
    })().catch(() => { if (current) { setTrouble('storage'); setLoaded(true); } });
    return () => { current = false; };
  }, [db, device]);

  const onStage = Boolean(stage);
  useEffect(() => {
    if (!loaded || onStage) return;
    const look = () => { if (document.visibilityState === 'visible') void check(); };
    look();
    const timer = window.setInterval(look, CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', look);
    window.addEventListener('online', look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('online', look);
    };
  }, [check, loaded, onStage]);

  // Setlists are drawn ahead, upright and across, while nobody plays.
  useEffect(() => {
    if (!loaded || onStage) return;
    let current = true;
    const timer = window.setTimeout(() => { void (async () => {
      const first = saved.setlists.filter(({ id }) => id === openSetlist || id === saved.running?.setlistId);
      const all = [...first, ...saved.setlists.filter((setlist) => !first.includes(setlist))];
      for (const turned of [false, true]) for (const setlist of all) for (const item of itemsOf(setlist)) {
        if (!current || stageRef.current) return;
        const size = stageSize(turned);
        if (!drawnRef.current.has(drawingKey(item.hash, { part: item.part, zoom: item.zoom, ...size }))) await drawingOf(item, size).catch(() => undefined);
      }
    })(); }, 400);
    return () => { current = false; window.clearTimeout(timer); };
  }, [drawingOf, itemsOf, loaded, onStage, openSetlist, saved.choices, saved.running, saved.setlists, scores]);

  const shownSetlist = saved.setlists.find(({ id }) => id === openSetlist);
  useEffect(() => {
    for (const { scoreId } of shownSetlist?.entries ?? []) {
      const score = scoresRef.current.find(({ id }) => id === scoreId);
      if (score && !parts[scoreId]) void partsOfItem(score).then((list) => setParts((all) => ({ ...all, [scoreId]: list })), () => undefined);
    }
  }, [parts, partsOfItem, shownSetlist]);

  // --- The stage ----------------------------------------------------------------------------

  const markOpened = (scoreId: string) => {
    if (scoresRef.current.some(({ id, hash, openedHash }) => id === scoreId && hash !== openedHash)) {
      void setScores(scoresRef.current.map((score) => (score.id === scoreId ? { ...score, openedHash: score.hash } : score))).catch(() => undefined);
    }
  };
  const openScore = async (score: LiveScore) => {
    if (score.next && !heldScores(saved.setlists, saved.running, null).has(score.id)) await take(new Set([score.id]));
    const now = scoresRef.current.find(({ id }) => id === score.id);
    if (!now || stageRef.current) return;
    setStage({ items: [itemOf(now)], index: 0 });
    markOpened(now.id);
  };
  const playSetlist = (setlist: Setlist, entryIndex: number) => {
    const items = itemsOf(setlist);
    // An entry whose score is gone is not on the stage.
    const index = Math.max(0, items.findIndex(({ key }) => key === setlist.entries[entryIndex]?.key));
    if (!items.length) return;
    save({ running: { setlistId: setlist.id, index } });
    setStage({ items, index, setlistId: setlist.id });
    markOpened(items[index].scoreId);
  };
  const turnTo = (index: number) => {
    const now = stageRef.current;
    if (!now) return;
    setStage({ ...now, index });
    if (now.setlistId) save({ running: { setlistId: now.setlistId, index } });
    markOpened(now.items[index].scoreId);
  };
  const changeItem = (change: { part?: string; zoom?: number }) => {
    const now = stageRef.current;
    if (!now) return;
    const item = now.items[now.index];
    const next = { ...item, ...change };
    setStage({ ...now, items: now.items.map((one, index) => (index === now.index ? next : one)) });
    const { part, zoom } = next;
    if (now.setlistId) save({ setlists: savedRef.current.setlists.map((setlist) => (setlist.id !== now.setlistId ? setlist : { ...setlist, entries: setlist.entries.map((entry) => (entry.key === item.key ? { ...entry, part, zoom } : entry)) })) });
    else save({ choices: { ...savedRef.current.choices, [item.scoreId]: { part, zoom } } });
  };
  const changeSettings = (change: Partial<Saved['settings']>) => save({ settings: { ...savedRef.current.settings, ...change } });

  if (stage) {
    return (
      <LiveStage items={stage.items} index={stage.index} setlist={Boolean(stage.setlistId)} keysRef={keysRef} settings={saved.settings}
        drawing={drawingOf} parts={partsOfItem} onSettings={changeSettings} onItem={changeItem} onIndex={turnTo}
        onLeave={() => setStage(null)} />
    );
  }

  // --- Home ---------------------------------------------------------------------------------

  const day = (time: number) => {
    const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const date = new Date(time);
    const days = Math.round((midnight(date) - midnight(new Date())) / 86_400_000);
    const clock = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    return days <= 0 && days > -2 ? `${new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(days, 'day')} ${clock}`
      : date.toLocaleDateString(locale, { day: 'numeric', month: 'short', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  };
  const checkedAt = saved.checkedAt ? day(saved.checkedAt) : t('live.never');
  const status = progress ? t('live.loading', progress)
    : trouble === 'signed-out' ? t('live.signedOut')
    : trouble === 'folder-gone' ? t('live.folderGone', { name: account.folder ?? '' })
    : trouble === 'storage' ? t('live.storage')
    : trouble === 'offline' ? t('live.offline', { time: checkedAt })
    : waiting.length ? t('live.missing', { names: waiting.map((name) => name || t('live.aScore')).join(', ') })
    : saved.checkedAt ? t('live.allHere', { count: scores.length, time: checkedAt })
    : t('live.checking');
  const running = saved.setlists.find(({ id }) => id === saved.running?.setlistId);
  const offers = running ? [] : scores.filter(({ id, next }) => next && saved.offered.includes(id));
  const needsAccount = loaded && (!account.signedIn || !account.folder);
  const signIn = () => {
    setSignInFailed(false);
    void device.signIn().then((now) => { setAccount(now); setTrouble(null); if (now.signedIn && !now.folder) setView('settings'); void check(); }, () => setSignInFailed(true));
  };
  const chooseFolder = async (folder: { id: string; name: string }) => {
    await device.chooseFolder(folder);
    await db.forgetFiles();
    // Scores of a setlist are found again by their id.
    await setScores([]);
    save({ checkedAt: null, offered: [] });
    setAccount({ ...account, folder: folder.name });
    setView('scores');
    void check();
  };
  const addSetlist = () => {
    const setlist: Setlist = { id: createRandomId(), name: `${t('live.newSetlist')} ${saved.setlists.length + 1}`, entries: [] };
    save({ setlists: [...saved.setlists, setlist] });
    setOpenSetlist(setlist.id);
  };
  const found = searchScores(scores, query, saved.settings.order, locale);
  const readyOf = (setlist: Setlist) => itemsOf(setlist).filter((item) => drawn.has(drawingKey(item.hash, { part: item.part, zoom: item.zoom, ...stageSize() }))).length;

  return (
    <main className={`live ${saved.settings.dark ? 'live-dark' : ''}`} data-testid="live-home" data-loaded={loaded || undefined}>
      <header className="live-row">
        <h1>{t('live.title')}</h1>
        <nav className="live-tabs">
          {(['scores', 'setlists', 'settings'] as const).map((name) => (
            <button key={name} type="button" aria-current={view === name ? 'page' : undefined} onClick={() => { setView(name); setOpenSetlist(null); }}>{t(`live.${name}`)}</button>
          ))}
        </nav>
      </header>
      <div className="live-row live-status">
        <p role="status" data-testid="live-status" data-trouble={trouble ?? undefined}>
          {status}{(trouble || waiting.length > 0) && !progress && <small>{t('live.count', { count: scores.length })}</small>}
        </p>
        {account.signedIn && account.folder && <button type="button" onClick={() => { void check(); }}>{t('live.checkNow')}</button>}
      </div>
      {needsAccount && view !== 'settings' && (
        <section className="live-banner">
          <p>{account.missingClient ? t('live.missingClient') : signInFailed ? t('live.signInFailed') : t('live.signInWhy')}</p>
          {!account.missingClient && (account.signedIn
            ? <button type="button" className="live-primary" onClick={() => setView('settings')}>{t('live.chooseFolder')}</button>
            : <button type="button" className="live-primary" onClick={signIn}>{t('live.signIn')}</button>)}
        </section>
      )}
      {running && saved.running && (
        <section className="live-banner" data-testid="live-running">
          <p>{t('live.running', { name: running.name, index: saved.running.index + 1, all: running.entries.length })}</p>
          <button type="button" className="live-primary" onClick={() => playSetlist(running, saved.running!.index)}>{t('live.goOn')}</button>
          <button type="button" onClick={() => { save({ running: null }); void check(); }}>{t('live.finish')}</button>
        </section>
      )}
      {offers.length > 0 && (
        <section className="live-banner" data-testid="live-offer">
          <p>{t('live.offer', { names: offers.map(({ title }) => title).join(', ') })}</p>
          <button type="button" className="live-primary" onClick={() => { void take(new Set(offers.map(({ id }) => id))); }}>{t('live.take')}</button>
        </section>
      )}

      {view === 'settings' && (
        <LiveSettings device={device} account={account} settings={saved.settings} onSettings={changeSettings} onSignIn={signIn}
          onSignOut={() => { void device.signOut().then(() => setAccount({ ...account, signedIn: false })); }}
          onFolder={(folder) => { void chooseFolder(folder); }} onClose={() => setView('scores')} />
      )}

      {view === 'scores' && <>
        <div className="live-row">
          <input type="search" aria-label={t('live.search')} placeholder={t('live.search')} value={query} onChange={(event) => setQuery(event.target.value)} />
          <div className="live-tabs">
            <button type="button" aria-pressed={saved.settings.order === 'newest'} onClick={() => changeSettings({ order: 'newest' })}>{t('live.newest')}</button>
            <button type="button" aria-pressed={saved.settings.order === 'title'} onClick={() => changeSettings({ order: 'title' })}>{t('live.byTitle')}</button>
          </div>
        </div>
        {loaded && !found.length && <p>{scores.length ? t('live.noMatch') : t('live.noScores')}</p>}
        <ul className="live-list">
          {found.map((score) => (
            <li key={score.id}>
              <button type="button" data-testid="live-score" onClick={() => { void openScore(score); }}>
                <span className="live-title">{score.title}<small>{[score.composer, score.kind === 'pdf' ? score.kind.toUpperCase() : ''].filter(Boolean).join(' · ')}</small>
                  {score.brokenHash && <small className="live-warning">{t('live.broken')}</small>}</span>
                {score.removed && <mark>{t('live.removed')}</mark>}
                {score.openedHash && score.openedHash !== (score.next?.hash ?? score.hash) && <mark>{t('live.changed')}</mark>}
                <time dateTime={new Date(score.changedAt).toISOString()}>{day(score.changedAt)}</time>
              </button>
            </li>
          ))}
        </ul>
      </>}

      {view === 'setlists' && !shownSetlist && <>
        <div className="live-row"><button type="button" className="live-primary" onClick={addSetlist}>{t('live.newSetlist')}</button></div>
        {!saved.setlists.length && <p>{t('live.noSetlists')}</p>}
        <ul className="live-list">
          {saved.setlists.map((setlist) => (
            <li key={setlist.id}><button type="button" data-testid="live-setlist" onClick={() => setOpenSetlist(setlist.id)}>
              <span className="live-title">{setlist.name}</span><small>{t('live.songs', { count: setlist.entries.length })}</small>
            </button></li>
          ))}
        </ul>
      </>}
      {view === 'setlists' && shownSetlist && (
        <LiveSetlist key={shownSetlist.id} setlist={shownSetlist} scores={scores} ready={readyOf(shownSetlist)} parts={parts}
          sizeOf={(entry) => entry.zoom ?? saved.choices[entry.scoreId]?.zoom ?? DEFAULT_ZOOM[scores.find(({ id }) => id === entry.scoreId)?.kind ?? 'xml']}
          onChange={(setlist) => save({ setlists: saved.setlists.map((one) => (one.id === setlist.id ? setlist : one)) })}
          onCopy={() => { const copy = copySetlist(shownSetlist, t('live.copyName', { name: shownSetlist.name }), createRandomId); save({ setlists: [...saved.setlists, copy] }); setOpenSetlist(copy.id); }}
          onDelete={() => { save({ setlists: saved.setlists.filter(({ id }) => id !== shownSetlist.id), ...(saved.running?.setlistId === shownSetlist.id ? { running: null } : {}) }); setOpenSetlist(null); }}
          onPlay={(index) => playSetlist(shownSetlist, index)} onBack={() => setOpenSetlist(null)} />
      )}
    </main>
  );
}
