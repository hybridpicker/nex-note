'use client';

import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import type { LiveAccount, LiveDevice } from '@/lib/live/device';

interface Props {
  device: LiveDevice;
  account: LiveAccount;
  settings: { halfTurns: boolean; dark: boolean; locked: boolean };
  onSettings(change: Partial<Props['settings']>): void;
  onSignIn(): void;
  onSignOut(): void;
  onFolder(folder: { id: string; name: string }): void;
  onClose(): void;
}

export default function LiveSettings({ device, account, settings, onSettings, onSignIn, onSignOut, onFolder, onClose }: Props) {
  const { t } = useI18n();
  const [choosing, setChoosing] = useState(account.signedIn && !account.folder);
  const toggle = (name: 'halfTurns' | 'dark' | 'locked', label: string, why?: string) => (
    <label className="live-toggle">
      <span>{label}{why && <small>{why}</small>}</span>
      <input type="checkbox" role="switch" checked={settings[name]} onChange={(event) => onSettings({ [name]: event.target.checked })} />
    </label>
  );
  return (
    <section className="live-panel" aria-label={t('live.settings')}>
      <div className="live-row"><h2>{t('live.settings')}</h2><button type="button" className="live-primary" onClick={onClose}>{t('live.done')}</button></div>
      {toggle('halfTurns', t('live.halfTurns'), t('live.halfTurnsWhy'))}
      {toggle('dark', t('live.dark'))}
      {toggle('locked', t('live.lock'), t('live.lockWhy'))}
      <h3>{t('live.folder')}</h3>
      {account.missingClient ? <p>{t('live.missingClient')}</p> : account.signedIn ? <>
        <p>{account.folder}</p>
        {choosing ? <FolderChooser device={device} onChoose={(folder) => { setChoosing(false); onFolder(folder); }} /> : (
          <div className="live-row">
            <button type="button" onClick={() => setChoosing(true)}>{t('live.chooseFolder')}</button>
            <button type="button" onClick={onSignOut}>{t('live.signOut')}</button>
          </div>
        )}
      </> : <><p>{t('live.signInWhy')}</p><button type="button" className="live-primary" onClick={onSignIn}>{t('live.signIn')}</button></>}
    </section>
  );
}

function FolderChooser({ device, onChoose }: { device: LiveDevice; onChoose(folder: { id: string; name: string }): void }) {
  const { t } = useI18n();
  const [path, setPath] = useState<Array<{ id: string; name: string }>>([]);
  const [folders, setFolders] = useState<Array<{ id: string; name: string }> | null>(null);
  const [failed, setFailed] = useState(false);
  const here = path[path.length - 1];
  useEffect(() => {
    let current = true;
    setFolders(null);
    setFailed(false);
    device.folders(here?.id).then((list) => { if (current) setFolders(list); }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [device, here?.id]);
  return (
    <div className="live-folders" data-testid="live-folders">
      <div className="live-row">
        {here && <button type="button" onClick={() => setPath(path.slice(0, -1))}>{t('live.back')}</button>}
        <strong>{here?.name ?? t('live.myDrive')}</strong>
        {here && <button type="button" className="live-primary" onClick={() => onChoose(here)}>{t('live.useFolder', { name: here.name })}</button>}
      </div>
      {failed ? <p role="alert">{t('live.foldersFailed')}</p> : folders && !folders.length ? <p>{t('live.noFolders')}</p> : (
        <ul>{folders?.map((folder) => <li key={folder.id}><button type="button" onClick={() => setPath([...path, folder])}>{folder.name}</button></li>)}</ul>
      )}
    </div>
  );
}
