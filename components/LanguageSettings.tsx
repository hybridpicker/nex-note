'use client';

import { LOCALE_OPTIONS, useI18n } from '@/lib/i18n';

export default function LanguageSettings() {
  const { locale, setLocale, t } = useI18n();
  return (
    <select
      id="nex-note-language"
      aria-label={t('app.language')}
      value={locale}
      onChange={(event) => setLocale(event.target.value as typeof locale)}
      className="nex-panel-field w-full"
    >
      {LOCALE_OPTIONS.map((option) => <option key={option.locale} value={option.locale}>{option.label}</option>)}
    </select>
  );
}
