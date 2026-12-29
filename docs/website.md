# Public website

The public website at nex-note.com is part of the Next.js app. It offers the
Public Beta downloads, links to the Browser Preview, and carries the legal pages.

Live since 2026-11-23, before the first Release: until GitHub reports a
published Release, the site shows "Public Beta – coming soon" and leads to the
Browser Preview (see "Release availability").

## Routes

| Route | Purpose | Notes |
| --- | --- | --- |
| `/` | Landing page | On localhost (developer server, desktop shell) it redirects to `/nex-note-app`, as before. |
| `/impressum` | Impressum / Legal notice | Renders on every host. |
| `/datenschutz` | Datenschutzerklärung / Privacy policy | Renders on every host. |
| `/nex-note-app` | Browser Preview | Shows a dismissible banner on public hosts only. |
| `/de`, `/en` | Short language paths | Redirect (307) to `/?locale=de` and `/?locale=en`. |

## Structure

- `app/page.tsx`, `app/impressum/page.tsx`, `app/datenschutz/page.tsx`: thin
  server routes. They resolve the locale and the release availability
  (`getReleaseAvailability()`), set metadata (see "Meta tags") and render a view. All three views take the `release` prop,
  because the footer and the Impressum link into the repository only once it
  is public.
- `lib/site/release-availability.ts` (pure, tested) and
  `lib/site/release-availability.server.ts` (the cached server call): see
  "Release availability".
- `components/site/LandingView.tsx`: landing sections in order: hero with
  download and one large picture, why the app exists (signed by its author),
  the tour, short features, formats, privacy, FAQ, downloads for both systems (only with
  a Release), footer.
- `components/site/FeatureTour.tsx`: the tour, one chapter per thing the app
  does, with one or two pictures each. A picture opens at full size.
- `components/site/LegalViews.tsx`: Impressum and privacy policy views.
- `components/site/SiteChrome.tsx`: header, language switcher, footer, shared
  colour and focus classes (light and dark follow the system setting).
- `components/site/DownloadButtons.tsx`: the only client component on the
  landing page. Without an available Release (see below) it shows
  "Public Beta – coming soon" and makes "Try in browser" the primary button.
  With one, the server renders both downloads; after hydration it reads
  `navigator` (`lib/site/os-detection.ts`) and narrows to the Release DMG on
  macOS or the AppImage plus Omarchy Package hint on Linux; the other system's file stays
  as a link beside it, and so does the Windows test version (`WINDOWS_TEST_URL`). Other systems keep
  both buttons and a note that leads to the Windows test version. The detection
  runs in the browser only and sends nothing.
- `components/site/BrowserPreviewBanner.tsx` with the decision logic in
  `lib/site/browser-preview-banner.ts`: hidden on localhost, in the Electron
  and native shells (`nex-note-native` class, `NexNoteNative/<version>` user
  agent), in iframes and in embed URLs. Dismissal is remembered in
  `localStorage` (`nex-note:browser-preview-banner-dismissed`).

The pages load no external fonts, scripts, analytics or cookies. Screenshots
live in `public/screenshots/tour/<locale>/` and show only synthetic scores of
this repository.

## Meta tags

`lib/site/site-metadata.ts` gives every page its title, description, canonical
address, `hreflang` links and the link preview (Open Graph, `twitter:card`),
always with full `https://nex-note.com` addresses. The preview pictures are
`public/brand/share-en.jpg` and `share-de.jpg` (1200×630), written by
`node scripts/capture-site-screenshots.mjs <baseUrl> share` from the `editor`
picture of the tour. `app/robots.ts` and `app/sitemap.ts` serve `/robots.txt`
and `/sitemap.xml`. LinkedIn keeps a preview for about a week; its Post
Inspector fetches a new one.

## Languages

English (default) and German. The website uses the editor's mechanism, the
`?locale=` query parameter, through its own small module `lib/site/locale.ts`
(the editor's `lib/i18n.tsx` is a client module and covers five languages):

1. `?locale=en` or `?locale=de` wins.
2. Otherwise the first English or German entry in `Accept-Language`.
3. Otherwise English.

`/de` and `/en` redirect (307) to `/?locale=de` and `/?locale=en`
(`siteLocalePathRedirects()` in `lib/site/locale.ts`, wired in
`next.config.ts`).

The language switcher and all internal links always carry `?locale=`, so a
chosen language sticks. The "Try in browser" link passes the same locale to
`/nex-note-app`. The root layout keeps `<html lang="en">`; each page sets
`lang` on its wrapper element.

## Where the copy lives

- Landing page: `lib/site/landing-copy.ts`. The `LandingCopy` type forces
  both languages to be complete. It speaks as Lukas does: first person where it
  is his opinion, plain headings that name the thing, no slogans.
- Legal pages: `lib/site/legal-copy.ts` (German is the primary legal text).
- Contact e-mail for both legal pages and for feedback on the landing page:
  `lib/site/legal-contact.ts`.
- Browser Preview banner: `lib/site/browser-preview-banner.ts`.

Use the terms from `GLOSSARY.md` (Public Beta, Release DMG, Linux Release,
Omarchy Package, Browser Preview, Session Key, Update Check).

## Release links

`lib/site/release-links.ts` is the single place for the download URLs. They
use GitHub's `releases/latest/download/<asset>` redirects and only change if
the asset names change (`Nex-Note-mac-universal.dmg`,
`Nex-Note-linux-x86_64.AppImage`).

The Omarchy line under the Linux button shows `OMARCHY_INSTALL_COMMAND`. While
`AUR_PUBLISHED` is `false` that is `curl -LO …/releases/latest/download/PKGBUILD
&& makepkg -si`; set it to `true` once `nex-note-bin` is on the AUR and the
line becomes `yay -S nex-note-bin` (`packaging/aur/README.md`).

## Release availability

The website can go live before the first Release. The landing page, the
Impressum and the privacy policy ask GitHub on the server whether a Release
can be downloaded (`lib/site/release-availability.ts`, cached in
`lib/site/release-availability.server.ts`):

- One anonymous request to
  `https://api.github.com/repos/hybridpicker/nex-note/releases/latest`:
  no token, no cookies, no visitor headers, a fixed `User-Agent:
  nex-note-website`, 3 s timeout. Browsers never contact GitHub for this.
- The answer is cached for 600 s per server with `unstable_cache`, shared by
  all visitors and pages (about six requests an hour, well inside GitHub's
  anonymous limit). Next's own `fetch` cache is not used because it keeps
  only 200 responses, so "no Release yet" would hit GitHub on every visit.
- **Available**: HTTP 200, not a draft or prerelease, and at least one of the
  two download assets attached. Each button appears only when its asset is
  attached. The version (`X.Y.Z` from the tag) and the publication date come
  from the Release, never from `package.json`, which carries a `-dev` version
  on `devel` and after a website-only deploy. An unexpected tag hides the
  version line but keeps the buttons.
- **Coming soon**: HTTP 404 (no Release yet; also what a private repository
  answers) is cached like any answer. Every other failure (timeout, 403/429
  rate limit, 5xx, invalid JSON) throws inside the cache, so the last good
  answer stays in place; only a server that has never had an answer shows
  coming soon.

Coming soon changes more than the buttons, because the repository only
becomes public with the first Release (`docs/adr/0001-source-public-at-public-beta.md`):
the Omarchy hint, "All downloads and checksums", the version line and every
link into the repository (footer, Impressum) are hidden, the footer says
"Public Beta – coming soon", and the formats lead and two FAQ answers use
their `leadComingSoon` / `aComingSoon` wording from `lib/site/landing-copy.ts`.

The desktop apps serve the same pages from their local server, which runs
with `NEX_NOTE_DESKTOP_SERVER=1` (`electron/main.cjs`). There the check is
skipped: the app never contacts GitHub for it, and Next's cache would
otherwise be written into the installed app (read-only `/opt/nex-note` on
Linux, the signed bundle on macOS).

0.1.0 was published on 2026-11-23; the downloads appeared on their own as
described. To check the state from outside:

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://api.github.com/repos/hybridpicker/nex-note/releases/latest
```

## Icons

Every icon the website shows is the app icon itself, built from
`assets/app-icon.png` (the same image as the `.icns` and the iPad AppIcon) by
`node scripts/build-web-icons.mjs`:

| File | Use |
| --- | --- |
| `public/brand/nex-note-app-icon.png` (512 px) | Header logo, shown at 36 px with a shadow that follows the rounded tile |
| `public/brand/nex-note-app-icon-192.png` | `<link rel="icon">` |
| `public/brand/apple-touch-icon.png` (180 px) | Home-screen icon: the tile alone, opaque, since iOS rounds the corners itself |
| `app/favicon.ico` (16, 32, 48, 256 px) | Browser tab |

When the app icon changes, run the script and commit its output;
`test/site-pages.test.ts` fails while the website icons differ from it. The
editor's own header (`components/NexNoteBrand.tsx`) keeps the separate
wordmark in `public/brand/nex-note-icon.png` and `nex-note-logo.png`.

## Screenshots

`scripts/capture-site-screenshots.mjs` takes every picture of the landing page
from a running dev server, in English for the English page and in German for
the German one:

```sh
node scripts/capture-site-screenshots.mjs http://127.0.0.1:3000             # all
node scripts/capture-site-screenshots.mjs http://127.0.0.1:3000 de/write    # one
```

It drives the real app with the scores of `test/fixtures/page-corpus` and
`e2e/fixtures`. Only the answer of the AI provider is a fixed one, so no key is
needed. The pictures are 2400×1500 WebP files (`TOUR_SIZE` in
`lib/site/landing-copy.ts`). `scripts/capture-readme-screenshots.mjs` writes
`docs/screenshots/` for the README.

## Keep in step

- `SERVER_LOG_RETENTION` in `lib/site/legal-copy.ts` says 30 days, matching
  `/etc/logrotate.d/nginx` on the web host (`daily`, `rotate 30`; checked
  2026-11-22). Change both together.
- `LEGAL_CONTACT_EMAIL` in `lib/site/legal-contact.ts` is set. Should it ever
  be emptied, the Impressum and privacy policy show a visible red placeholder,
  and `test/site-pages.test.ts` fails.
- The asset names in `lib/site/release-links.ts` and the upload list in
  `docs/release.md`.

## Deploying and checking

A website change goes live with the website-only deployment in
`docs/development.md` (fast-forward `main` to `devel`, push `main`); the web
host deploys `main` by itself. Every commit on `devel` since the last deploy
goes live with it.

On the web host a cron job runs every 10 minutes
(`watch-production-branches.sh`, maintained in the jarvis-agent repository):
`git pull --ff-only`, `npm ci`, `npm run soundfonts:fetch`, `npm run build`,
`pm2 restart nex-note-web`. The fetch step (added 2026-11-23) bundles the
playback instruments under `public/soundfonts/`, so the Browser Preview plays
from nex-note.com and contacts `gleitz.github.io` only if a file is missing.
Changes to that script are server work (a session on the host).

Before pushing `main`, check the production build locally. The landing page
redirects to the editor on localhost, so use a `*.localhost` name, which
browsers resolve to the loopback address:

```sh
npm run build
cd .next/standalone && PORT=3106 HOSTNAME=127.0.0.1 node server.js
```

Then open `http://nex-note.localhost:3106/`, `/?locale=de`, `/impressum` and
`/datenschutz` at desktop and phone width, in light and dark mode: no
horizontal scrolling, no console errors, no request to another host. For
`curl`, add `--resolve nex-note.localhost:3106:127.0.0.1`.

After the deploy, check from outside (status codes only):

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://nex-note.com/
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://nex-note.com/de
curl -s -o /dev/null -w '%{http_code}\n' https://nex-note.com/impressum
curl -s -o /dev/null -w '%{http_code}\n' https://nex-note.com/nex-note-app
```

To see when a deploy has landed, poll a file or path only the new build has.
A request to `/api/ollama-models` with a forged `X-Forwarded-Host: localhost`
must not return a model list.
The instruments must come from the site itself:

```sh
curl -s -o /dev/null -w '%{http_code}\n' https://nex-note.com/soundfonts/FluidR3_GM/acoustic_grand_piano-mp3.js
```

## Tests

```sh
npx tsx --test test/site-release-links.test.ts test/site-os-detection.test.ts test/site-pages.test.ts
```
