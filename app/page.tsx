import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import LandingView from "@/components/site/LandingView";
import { LANDING_COPY } from "@/lib/site/landing-copy";
import { readPageLocale, type SiteSearchParams } from "@/lib/site/page-locale";
import { siteMetadata } from "@/lib/site/site-metadata";
import { getReleaseAvailability } from "@/lib/site/release-availability.server";

type PageProps = { searchParams?: Promise<SiteSearchParams> };

function isLocalAppHost(host: string) {
  const normalized = host.trim().toLowerCase();
  return normalized === "localhost"
    || normalized.startsWith("localhost:")
    || normalized === "127.0.0.1"
    || normalized.startsWith("127.0.0.1:")
    || normalized === "::1"
    || normalized === "[::1]"
    || normalized.startsWith("[::1]:");
}

function buildLocalAppHref(searchParams: SiteSearchParams) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) {
      value.forEach((entry) => {
        if (entry !== undefined) params.append(key, entry);
      });
    } else if (value !== undefined) {
      params.set(key, value);
    }
  }
  if (!params.has("locale")) params.set("locale", "en");
  return `/nex-note-app?${params.toString()}`;
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const locale = await readPageLocale(searchParams);
  const copy = LANDING_COPY[locale];
  return siteMetadata({ path: "/", locale, title: copy.metaTitle, description: copy.metaDescription });
}

export default async function LandingPage({ searchParams }: PageProps) {
  // On localhost (developer server, desktop shell) the root opens the editor.
  const host = (await headers()).get("host") ?? "";
  if (isLocalAppHost(host)) {
    redirect(buildLocalAppHref((await searchParams) ?? {}));
  }

  const [locale, release] = await Promise.all([readPageLocale(searchParams), getReleaseAvailability()]);
  return <LandingView locale={locale} release={release} />;
}
