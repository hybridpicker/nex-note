import DownloadButtons from './DownloadButtons';
import FeatureTour, { AppShot } from './FeatureTour';
import { SiteFooter, SiteHeader, SkipLink, focusRing, siteText } from './SiteChrome';
import { LANDING_COPY } from '@/lib/site/landing-copy';
import { LEGAL_CONTACT_EMAIL } from '@/lib/site/legal-contact';
import type { SiteLocale } from '@/lib/site/locale';
import type { ReleaseAvailability } from '@/lib/site/release-availability';
import { NEW_ISSUE_URL, RELEASE_LINKS } from '@/lib/site/release-links';

export function browserPreviewHref(locale: SiteLocale) {
  return `/nex-note-app?locale=${locale}`;
}

export default function LandingView({ locale, release }: { locale: SiteLocale; release: ReleaseAvailability }) {
  const copy = LANDING_COPY[locale];
  const released = release.status === 'available';
  const navLink = `hidden rounded text-sm font-medium md:inline ${siteText.muted} hover:text-[#0b0f14] dark:hover:text-white ${focusRing}`;

  return (
    <div lang={locale} className={`flex-1 ${siteText.page}`}>
      <SkipLink locale={locale} />
      <SiteHeader locale={locale} path="/">
        <nav aria-label="Main" className="flex items-center gap-6">
          <a className={navLink} href="#features">{copy.nav.tour}</a>
          <a className={navLink} href="#formats">{copy.nav.formats}</a>
          <a className={navLink} href="#privacy">{copy.nav.privacy}</a>
          <a className={navLink} href="#faq">{copy.nav.faq}</a>
          {released ? <a className={navLink} href="#get">{copy.nav.download}</a> : null}
        </nav>
      </SiteHeader>

      <main id="content">
        <section
          id="download"
          aria-labelledby="hero-title"
          className="relative overflow-hidden bg-[radial-gradient(ellipse_at_top_right,rgba(79,70,255,0.14),transparent_60%)] dark:bg-[radial-gradient(ellipse_at_top_right,rgba(124,58,237,0.22),transparent_60%)]"
        >
          <div className="mx-auto max-w-7xl px-4 pb-14 pt-14 sm:px-8 sm:pt-20 lg:px-10 lg:pb-20">
            <p className="inline-flex rounded-full border border-[#d9dcff] bg-white/70 px-3 py-1 text-xs font-semibold text-[#4338ca] dark:border-[#2f3650] dark:bg-white/5 dark:text-[#c7c4ff]">
              {copy.hero.badge}
            </p>
            <h1
              id="hero-title"
              className="mt-6 max-w-4xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl"
            >
              {copy.hero.title}
            </h1>
            <p className={`mt-6 max-w-2xl text-lg leading-8 ${siteText.muted}`}>{copy.hero.lead}</p>
            <div className="mt-9">
              <DownloadButtons
                copy={copy.download}
                links={RELEASE_LINKS}
                release={release}
                locale={locale}
                browserPreviewHref={browserPreviewHref(locale)}
              />
            </div>
            <div className="mt-12 lg:mt-16">
              <AppShot shot={copy.hero.shot} enlarge={copy.tour.enlarge} eager />
            </div>
          </div>
        </section>

        <section id="why" aria-labelledby="why-title" className="mx-auto max-w-3xl px-4 pb-16 sm:px-8 lg:pb-20">
          <h2 id="why-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">{copy.why.title}</h2>
          {copy.why.paragraphs.map((text) => <p key={text} className="mt-5 text-lg leading-8">{text}</p>)}
          <p className={`mt-6 text-base ${siteText.muted}`}>Lukas Schönsgibl</p>
          <p className="mt-6 text-lg leading-8">
            {copy.why.mail}{' '}
            <a href={`mailto:${LEGAL_CONTACT_EMAIL}?subject=Nex%20Note`} className={`rounded font-semibold [overflow-wrap:anywhere] ${siteText.accent} ${siteText.link} ${focusRing}`}>{LEGAL_CONTACT_EMAIL}</a>
          </p>
          {released ? (
            <a href={NEW_ISSUE_URL} className={`mt-2 inline-block rounded text-base ${siteText.accent} ${siteText.link} ${focusRing}`}>{copy.why.github}</a>
          ) : null}
        </section>

        <FeatureTour copy={copy.tour} />

        <section aria-labelledby="features-title">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-8 lg:px-10">
            <h2 id="features-title" className="max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
              {copy.features.title}
            </h2>
            <ul className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {copy.features.items.map((item) => (
                <li key={item.title} className={`border-t-2 border-[#4f46ff] pt-4 dark:border-[#a5a1ff]`}>
                  <h3 className="text-base font-semibold">{item.title}</h3>
                  <p className={`mt-2 text-sm leading-6 ${siteText.muted}`}>{item.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="formats" aria-labelledby="formats-title" className="mx-auto max-w-7xl px-4 pb-16 sm:px-8 lg:px-10">
          <div className="max-w-2xl">
            <h2 id="formats-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
              {copy.formats.title}
            </h2>
            <p className={`mt-4 text-base leading-7 ${siteText.muted}`}>
              {released ? copy.formats.lead : copy.formats.leadComingSoon}
            </p>
          </div>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <article className={`rounded-xl border ${siteText.border} ${siteText.surface} p-6`}>
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#10b981]" />
                {copy.formats.supportedTitle}
              </h3>
              <ul className="mt-4 grid gap-2 text-sm">
                {copy.formats.supported.map((item) => (
                  <li key={item} className="rounded-md bg-[#ecfdf5] px-3 py-2 font-medium text-[#065f46] dark:bg-[#0f2a22] dark:text-[#a7f3d0]">
                    {item}
                  </li>
                ))}
              </ul>
            </article>
            <article className={`rounded-xl border ${siteText.border} ${siteText.surface} p-6`}>
              <h3 className="flex items-center gap-2 text-lg font-semibold">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" />
                {copy.formats.experimentalTitle}
              </h3>
              <ul className="mt-4 grid gap-2 text-sm">
                {copy.formats.experimental.map((item) => (
                  <li key={item} className="rounded-md bg-[#fffbeb] px-3 py-2 font-medium text-[#7c4a03] dark:bg-[#2a2110] dark:text-[#fde68a]">
                    {item}
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </section>

        <section
          id="privacy"
          aria-labelledby="privacy-title"
          className="border-y border-[#d9dcff] bg-[#f1f2ff] dark:border-[#262b4a] dark:bg-[#12142a]"
        >
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:px-10">
            <div>
              <h2 id="privacy-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
                {copy.privacy.title}
              </h2>
              <p className={`mt-4 text-base leading-7 ${siteText.muted}`}>{copy.privacy.lead}</p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2">
              {copy.privacy.points.map((point) => (
                <li key={point.title} className="rounded-xl border border-[#d9dcff] bg-white/80 p-5 dark:border-[#2f3650] dark:bg-white/5">
                  <h3 className="text-base font-semibold">{point.title}</h3>
                  <p className={`mt-2 text-sm leading-6 ${siteText.muted}`}>{point.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="faq" aria-labelledby="faq-title" className={`border-t ${siteText.border} ${siteText.surface}`}>
          <div className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
            <h2 id="faq-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
              {copy.faq.title}
            </h2>
            <div className={`mt-8 divide-y ${siteText.border} border-y ${siteText.border} dark:divide-[#242c38]`}>
              {copy.faq.items.map((item) => (
                <details key={item.q} className="group py-4">
                  <summary
                    className={`flex cursor-pointer list-none items-center justify-between gap-4 rounded text-base font-semibold ${focusRing}`}
                  >
                    <h3>{item.q}</h3>
                    <span aria-hidden="true" className={`text-xl leading-none transition group-open:rotate-45 ${siteText.accent}`}>+</span>
                  </summary>
                  <p className={`mt-3 text-sm leading-6 ${siteText.muted}`}>
                    {!released && item.aComingSoon ? item.aComingSoon : item.a}
                    {released && item.link ? (
                      <>
                        {' '}
                        <a href={item.link.href} className={`rounded font-semibold underline underline-offset-4 ${siteText.accent} ${focusRing}`}>{item.link.label}</a>
                      </>
                    ) : null}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {released ? (
          <section id="get" aria-labelledby="get-title" className="mx-auto max-w-7xl px-4 py-16 sm:px-8 lg:px-10">
            <h2 id="get-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">{copy.get.title}</h2>
            <p className={`mt-4 max-w-2xl text-base leading-7 ${siteText.muted}`}>{copy.get.lead}</p>
            <ul className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {[
                release.mac && { href: RELEASE_LINKS.macDmgUrl, label: copy.download.macLabel, detail: copy.download.macDetail },
                release.linux && { href: RELEASE_LINKS.linuxAppImageUrl, label: copy.download.linuxLabel, detail: copy.download.linuxDetail },
              ].map((entry) => entry && (
                <li key={entry.href} className={`flex flex-col rounded-xl border ${siteText.border} ${siteText.surface} p-6`}>
                  <a href={entry.href} className={`rounded text-lg font-semibold ${siteText.accent} ${siteText.link} ${focusRing}`}>{entry.label}</a>
                  <p className={`mt-2 text-sm leading-6 ${siteText.muted}`}>{entry.detail}</p>
                </li>
              ))}
              {release.linux ? (
                <li className={`rounded-xl border ${siteText.border} ${siteText.surface} p-6`}>
                  <h3 className="text-lg font-semibold">{copy.get.omarchyTitle}</h3>
                  <p className={`mt-2 text-sm leading-6 ${siteText.muted}`}>{copy.get.omarchyDetail}</p>
                  <code className="mt-3 block rounded bg-[#ecebff] px-2 py-1.5 font-mono text-xs leading-5 text-[#302b8f] [overflow-wrap:anywhere] dark:bg-[#1e1b4b] dark:text-[#c7c4ff]">
                    {RELEASE_LINKS.omarchyInstallCommand}
                  </code>
                </li>
              ) : null}
              <li className={`flex flex-col rounded-xl border ${siteText.border} ${siteText.surface} p-6`}>
                <a href={RELEASE_LINKS.windowsTestUrl} className={`rounded text-lg font-semibold ${siteText.accent} ${siteText.link} ${focusRing}`}>{copy.download.windowsTestLink}</a>
                <p className={`mt-2 text-sm leading-6 ${siteText.muted}`}>{copy.get.windowsDetail}</p>
              </li>
            </ul>
          </section>
        ) : null}
      </main>

      <SiteFooter locale={locale} release={release} />
    </div>
  );
}
