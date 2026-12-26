'use client';

import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';

interface BugReportFormValue {
  title: string;
  whatHappened: string;
  expected: string;
  stepsTried: string;
  includeXml: boolean;
  includeChatTranscript: boolean;
  includeStorageSnapshot: boolean;
}

interface Props {
  open: boolean;
  filename: string;
  directorySupported: boolean;
  directoryLabel: string;
  onChooseDirectory: () => Promise<void> | void;
  onClose: () => void;
  onExport: (value: BugReportFormValue) => Promise<void> | void;
}

const DEFAULT_FORM: BugReportFormValue = {
  title: '',
  whatHappened: '',
  expected: '',
  stepsTried: '',
  includeXml: true,
  includeChatTranscript: true,
  includeStorageSnapshot: true,
};

export default function BugReportDialog({ open, filename, directorySupported, directoryLabel, onChooseDirectory, onClose, onExport }: Props) {
  const { t } = useI18n();
  const [form, setForm] = useState(DEFAULT_FORM);
  const [exporting, setExporting] = useState(false);
  const [choosingDirectory, setChoosingDirectory] = useState(false);

  useEffect(() => {
    if (!open) {
      setForm(DEFAULT_FORM);
      setExporting(false);
    }
  }, [open]);

  if (!open) return null;

  const canExport = form.whatHappened.trim().length > 0 && form.expected.trim().length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 px-4 py-8">
      <div className="w-full max-w-2xl rounded-[1.75rem] border border-stone-200 bg-white shadow-[0_28px_90px_-40px_rgba(15,23,42,0.45)]">
        <div className="border-b border-stone-200 px-6 py-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-rose-700">{t('bug.eyebrow')}</p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-stone-950">{t('app.reportBug')}</h2>
          <p className="mt-2 text-sm text-stone-600">
            {t('bug.intro')} <span className="font-medium text-stone-900">{filename || t('bug.currentScore')}</span>.
          </p>
        </div>

        <div className="space-y-5 px-6 py-5">
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-stone-800">{t('bug.title')}</span>
            <input
              value={form.title}
              onChange={(e) => setForm((current) => ({ ...current, title: e.target.value }))}
              placeholder={t('bug.titleExample')}
              className="w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm text-stone-900 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-200"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-stone-800">{t('bug.what')}</span>
            <textarea
              value={form.whatHappened}
              onChange={(e) => setForm((current) => ({ ...current, whatHappened: e.target.value }))}
              placeholder={t('bug.whatExample')}
              rows={4}
              className="w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm text-stone-900 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-200"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-stone-800">{t('bug.expected')}</span>
            <textarea
              value={form.expected}
              onChange={(e) => setForm((current) => ({ ...current, expected: e.target.value }))}
              placeholder={t('bug.expectedExample')}
              rows={3}
              className="w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm text-stone-900 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-200"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-stone-800">{t('bug.steps')}</span>
            <textarea
              value={form.stepsTried}
              onChange={(e) => setForm((current) => ({ ...current, stepsTried: e.target.value }))}
              placeholder={t('bug.stepsExample')}
              rows={4}
              className="w-full rounded-2xl border border-stone-300 px-4 py-3 text-sm text-stone-900 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-200"
            />
          </label>

          <div className="rounded-2xl bg-stone-100 p-4">
            <p className="text-sm font-medium text-stone-900">{t('bug.include')}</p>
            <div className="mt-3 grid gap-2 text-sm text-stone-700 sm:grid-cols-3">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.includeXml}
                  onChange={(e) => setForm((current) => ({ ...current, includeXml: e.target.checked }))}
                />
                {t('bug.includeXml')}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.includeChatTranscript}
                  onChange={(e) => setForm((current) => ({ ...current, includeChatTranscript: e.target.checked }))}
                />
                {t('bug.includeChat')}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.includeStorageSnapshot}
                  onChange={(e) => setForm((current) => ({ ...current, includeStorageSnapshot: e.target.checked }))}
                />
                {t('bug.includeStorage')}
              </label>
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-stone-900">{t('bug.target')}</p>
                <p className="mt-1 text-sm text-stone-600">
                  {directorySupported
                    ? t('bug.folder', { folder: directoryLabel })
                    : t('bug.download')}
                </p>
              </div>
              {directorySupported && (
                <button
                  onClick={async () => {
                    setChoosingDirectory(true);
                    try {
                      await onChooseDirectory();
                    } finally {
                      setChoosingDirectory(false);
                    }
                  }}
                  className="shrink-0 rounded-2xl border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-100"
                >
                  {choosingDirectory ? t('bug.choosing') : t('bug.changeFolder')}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-stone-200 px-6 py-4">
          <button
            onClick={onClose}
            className="rounded-2xl px-4 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
          >
            {t('newScore.cancel')}
          </button>
          <button
            disabled={!canExport || exporting}
            onClick={async () => {
              setExporting(true);
              try {
                await onExport(form);
              } finally {
                setExporting(false);
              }
            }}
            className={`rounded-2xl px-4 py-2 text-sm font-medium transition ${
              !canExport || exporting
                ? 'cursor-not-allowed bg-stone-200 text-stone-400'
                : 'bg-rose-600 text-white hover:bg-rose-500'
            }`}
          >
            {exporting ? t('bug.exporting') : t('bug.export')}
          </button>
        </div>
      </div>
    </div>
  );
}
