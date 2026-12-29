import type { Metadata } from "next";
import { ImpressumView } from "@/components/site/LegalViews";
import { IMPRESSUM_COPY } from "@/lib/site/legal-copy";
import { readPageLocale, type SiteSearchParams } from "@/lib/site/page-locale";
import { siteMetadata } from "@/lib/site/site-metadata";
import { getReleaseAvailability } from "@/lib/site/release-availability.server";

type PageProps = { searchParams?: Promise<SiteSearchParams> };

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const locale = await readPageLocale(searchParams);
  return siteMetadata({ path: "/impressum", locale, title: IMPRESSUM_COPY[locale].metaTitle });
}

export default async function ImpressumPage({ searchParams }: PageProps) {
  const [locale, release] = await Promise.all([readPageLocale(searchParams), getReleaseAvailability()]);
  return <ImpressumView locale={locale} release={release} />;
}
