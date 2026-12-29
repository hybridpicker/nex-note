import { headers } from 'next/headers';
import { resolveSiteLocale, type SiteLocale } from './locale';

export type SiteSearchParams = Record<string, string | string[] | undefined>;

/** Locale for a website page: `?locale=` first, then Accept-Language, then English. */
export async function readPageLocale(searchParams?: Promise<SiteSearchParams>): Promise<SiteLocale> {
  const params = (await searchParams) ?? {};
  const acceptLanguage = (await headers()).get('accept-language');
  return resolveSiteLocale(params.locale, acceptLanguage);
}
