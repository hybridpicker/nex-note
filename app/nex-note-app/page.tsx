import type { Metadata } from "next";
import NexNoteApp from "@/components/NexNoteApp";
import BrowserPreviewBanner from "@/components/site/BrowserPreviewBanner";
import { SITE_URL, SHARE_IMAGE_SIZE, shareImagePath } from "@/lib/site/site-metadata";

type SearchParamValue = string | string[] | undefined;
type SearchParamRecord = Record<string, SearchParamValue>;

const description = "Try the Nex Note editor in your browser, with no install and no account.";

// A shared link to the editor shows the same picture as the website; the window keeps its short title.
export const metadata: Metadata = {
  description,
  alternates: { canonical: `${SITE_URL}/nex-note-app` },
  openGraph: {
    type: "website",
    siteName: "Nex Note",
    url: `${SITE_URL}/nex-note-app`,
    title: "Nex Note in your browser",
    description,
    images: [{ url: `${SITE_URL}${shareImagePath("en")}`, ...SHARE_IMAGE_SIZE }],
  },
  twitter: { card: "summary_large_image" },
};

interface NexNoteAppPageProps {
  searchParams?: Promise<SearchParamRecord>;
}

export default function NexNoteAppPage({ searchParams }: NexNoteAppPageProps) {
  return (
    <>
      <NexNoteApp searchParams={searchParams} />
      <BrowserPreviewBanner />
    </>
  );
}
