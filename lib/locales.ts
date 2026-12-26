// The languages of the app, without React: the score core and the server read them too.
export const SUPPORTED_LOCALES = ['de', 'en', 'fr', 'es', 'zh'] as const;
export type Locale = typeof SUPPORTED_LOCALES[number];

export function isSupportedLocale(value: string | null | undefined): value is Locale {
  return Boolean(value && (SUPPORTED_LOCALES as readonly string[]).includes(value));
}
