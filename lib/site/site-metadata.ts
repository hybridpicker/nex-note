import type { Metadata, MetadataRoute } from 'next';
import { DEFAULT_SITE_LOCALE, SITE_LOCALES, siteHref, type SiteLocale } from './locale';

/** Search engines and link previews need full addresses, also when another host serves the page. */
export const SITE_URL = 'https://nex-note.com';
/** The size LinkedIn, Mastodon, Slack and the like expect of a preview picture. */
export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;

const OG_LOCALES: Record<SiteLocale, string> = { en: 'en_US', de: 'de_AT' };
const SHARE_IMAGE_ALT: Record<SiteLocale, string> = {
  en: 'Nex Note, a free music notation app for macOS and Linux, with a piano score in the editor',
  de: 'Nex Note, ein kostenloses Notensatzprogramm für macOS und Linux, mit einer Klavierpartitur im Editor',
};

export const shareImagePath = (locale: SiteLocale) => `/brand/share-${locale}.jpg`;
const absolute = (path: string) => `${SITE_URL}${path}`;
const languages = (path: string) => ({
  ...Object.fromEntries(SITE_LOCALES.map((locale) => [locale, absolute(siteHref(path, locale))])),
  'x-default': absolute(path),
});

/** Title, description, canonical address, languages and link preview of one page of the website. */
export function siteMetadata({ path, locale, title, description }: {
  path: string;
  locale: SiteLocale;
  title: string;
  description?: string;
}): Metadata {
  const url = absolute(siteHref(path, locale));
  const image = { url: absolute(shareImagePath(locale)), ...SHARE_IMAGE_SIZE, alt: SHARE_IMAGE_ALT[locale] };
  return {
    title,
    description,
    alternates: { canonical: url, languages: languages(path) },
    openGraph: {
      type: 'website',
      siteName: 'Nex Note',
      url,
      title,
      description,
      locale: OG_LOCALES[locale],
      alternateLocale: SITE_LOCALES.filter((entry) => entry !== locale).map((entry) => OG_LOCALES[entry]),
      images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export function siteRobots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: '/api/' }, sitemap: absolute('/sitemap.xml') };
}

export function siteSitemap(): MetadataRoute.Sitemap {
  return ['/', '/impressum', '/datenschutz'].map((path) => ({
    url: absolute(siteHref(path, DEFAULT_SITE_LOCALE)),
    alternates: { languages: languages(path) },
  }));
}
