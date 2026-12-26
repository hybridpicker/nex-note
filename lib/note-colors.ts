import type { TranslationKey } from './i18n';

/** Dark enough to be read on white paper. */
export const NOTE_COLORS: Array<{ key: TranslationKey; color: string | null }> = [
  { key: 'color.black', color: null },
  { key: 'color.red', color: '#D32F2F' },
  { key: 'color.orange', color: '#E65100' },
  { key: 'color.green', color: '#2E7D32' },
  { key: 'color.blue', color: '#1565C0' },
  { key: 'color.purple', color: '#6A1B9A' },
];
