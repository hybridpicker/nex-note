import { Eyebrow, focusRing, siteText } from './SiteChrome';
import { TOUR_SIZE, type LandingCopy, type TourItem } from '@/lib/site/landing-copy';

type Shot = TourItem['shots'][number];

/** A picture of the app that opens at full size, because an editor window is small on a phone. */
export function AppShot({ shot, enlarge, eager = false }: { shot: Shot; enlarge: string; eager?: boolean }) {
  return (
    <a
      href={shot.src}
      target="_blank"
      rel="noopener"
      title={enlarge}
      className={`block overflow-hidden rounded-xl border ${siteText.border} bg-white shadow-[0_30px_80px_-50px_rgba(79,70,255,0.55)] transition hover:border-[#4f46ff] dark:hover:border-[#a5a1ff] ${focusRing}`}
    >
      <img src={shot.src} alt={shot.alt} {...TOUR_SIZE} loading={eager ? 'eager' : 'lazy'} decoding="async" className="block h-auto w-full" />
    </a>
  );
}

function Text({ item, wide }: { item: TourItem; wide: boolean }) {
  return (
    <div className={wide ? 'grid gap-x-12 gap-y-5 lg:grid-cols-2' : ''}>
      <div>
        <h3 id={`${item.id}-title`} className="text-2xl font-semibold tracking-tight sm:text-3xl">{item.title}</h3>
        <p className={`mt-4 text-base leading-7 ${siteText.muted}`}>{item.text}</p>
      </div>
      <ul className={`grid content-start gap-3 text-sm leading-6 ${wide ? '' : 'mt-6'}`}>
        {item.points.map((point) => (
          <li key={point} className="flex gap-3">
            <svg aria-hidden="true" viewBox="0 0 20 20" className={`mt-1 h-4 w-4 shrink-0 ${siteText.accent}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="m4 10.5 4 4 8-9" />
            </svg>
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One chapter per thing the app does. Two pictures stand side by side, one picture beside its text. */
export default function FeatureTour({ copy }: { copy: LandingCopy['tour'] }) {
  let single = 0;
  return (
    <section id="features" aria-labelledby="tour-title" className={`border-y ${siteText.border} ${siteText.surface}`}>
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-8 lg:px-10 lg:py-20">
        <div className="max-w-2xl">
          <Eyebrow>{copy.eyebrow}</Eyebrow>
          <h2 id="tour-title" className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">{copy.title}</h2>
          <p className={`mt-4 text-base leading-7 ${siteText.muted}`}>{copy.lead}</p>
        </div>
        <nav aria-label={copy.navLabel} className="mt-8 flex flex-wrap gap-2">
          {copy.items.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={`rounded-full border ${siteText.border} px-4 py-2 text-sm font-medium transition hover:border-[#4f46ff] hover:text-[#4338ca] dark:hover:border-[#a5a1ff] dark:hover:text-[#c7c4ff] ${focusRing}`}
            >
              {item.nav}
            </a>
          ))}
        </nav>
        <div className="mt-14 grid gap-20 lg:gap-28">
          {copy.items.map((item) => {
            if (item.shots.length > 1) {
              return (
                <article key={item.id} id={item.id} aria-labelledby={`${item.id}-title`} className="scroll-mt-24">
                  <Text item={item} wide />
                  <div className="mt-8 grid gap-6 md:grid-cols-2">
                    {item.shots.map((shot) => <AppShot key={shot.src} shot={shot} enlarge={copy.enlarge} />)}
                  </div>
                </article>
              );
            }
            const pictureFirst = single++ % 2 === 1;
            return (
              <article
                key={item.id}
                id={item.id}
                aria-labelledby={`${item.id}-title`}
                className={`grid scroll-mt-24 items-center gap-8 lg:gap-12 ${pictureFirst ? 'lg:grid-cols-[2fr_1fr]' : 'lg:grid-cols-[1fr_2fr]'}`}
              >
                <Text item={item} wide={false} />
                <div className={pictureFirst ? 'lg:order-first' : ''}>
                  <AppShot shot={item.shots[0]!} enlarge={copy.enlarge} />
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
