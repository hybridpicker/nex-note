// All copy for the public landing page, in English and German.
// The `LandingCopy` type keeps both languages complete: a missing string is a
// type error, not a silent fallback.
import type { SiteLocale } from './locale';

export type DownloadCopy = {
  macLabel: string;
  macDetail: string;
  linuxLabel: string;
  linuxDetail: string;
  omarchyHint: string;
  /** The other system's download, as a link beside the button for the visitor's own. */
  alsoMac: string;
  alsoLinux: string;
  otherOsNote: string;
  tryInBrowser: string;
  allDownloads: string;
  versionLabel: string;
  /** Shown instead of the download buttons while no Release can be downloaded. */
  comingSoon: string;
  comingSoonDetail: string;
  tryInBrowserDetail: string;
};

type Card = { title: string; text: string };
type Shot = { src: string; alt: string };
/** One chapter of the tour: what it does, and one or two pictures of the app doing it. */
export type TourItem = { id: string; nav: string; title: string; text: string; points: string[]; shots: Shot[] };
/** Pixel size of every tour picture: a 1200×750 window at 2× (scripts/capture-site-screenshots.mjs). */
export const TOUR_SIZE = { width: 2400, height: 1500 } as const;
const shot = (locale: SiteLocale, name: string, alt: string): Shot => ({ src: `/screenshots/tour/${locale}/${name}.webp`, alt });
/** `aComingSoon` replaces the answer while no Release can be downloaded. */
type Faq = { q: string; a: string; aComingSoon?: string };

export type LandingCopy = {
  metaTitle: string;
  metaDescription: string;
  skipToContent: string;
  nav: { tour: string; formats: string; privacy: string; faq: string; download: string };
  languageSwitchLabel: string;
  hero: { badge: string; title: string; lead: string; shot: Shot };
  download: DownloadCopy;
  tour: { eyebrow: string; title: string; lead: string; navLabel: string; enlarge: string; items: TourItem[] };
  features: { eyebrow: string; title: string; items: Card[] };
  formats: {
    eyebrow: string;
    title: string;
    lead: string;
    leadComingSoon: string;
    supportedTitle: string;
    supported: string[];
    experimentalTitle: string;
    experimental: string[];
  };
  privacy: { eyebrow: string; title: string; lead: string; points: Card[] };
  audience: { eyebrow: string; title: string; items: Card[] };
  get: { eyebrow: string; title: string; lead: string; omarchyTitle: string; omarchyDetail: string };
  faq: { eyebrow: string; title: string; items: Faq[] };
  footer: {
    tagline: string;
    changelog: string;
    openSource: string;
    licenseNote: string;
    reportBug: string;
    impressum: string;
    privacy: string;
  };
};

const en: LandingCopy = {
  metaTitle: 'Nex Note: music notation that stays on your computer',
  metaDescription:
    'Nex Note is a free, open-source music notation app for macOS and Linux. Write and edit scores, guitar tabs and lead sheets locally, with optional AI you bring yourself.',
  skipToContent: 'Skip to content',
  nav: { tour: 'What it does', formats: 'Formats', privacy: 'Privacy', faq: 'FAQ', download: 'Download' },
  languageSwitchLabel: 'Language',
  hero: {
    badge: 'Free Public Beta',
    title: 'Music notation that stays on your computer.',
    lead:
      'Nex Note is a desktop app for writing, cleaning up and arranging scores, guitar tabs and lead sheets. Your files live on your machine. AI is optional, off by default, and only ever uses a provider you connect yourself.',
    shot: shot('en', 'editor', 'The Nex Note editor with a piano study in two voices: slurs, dynamics, a triplet, an octave line and pedal marks'),
  },
  download: {
    macLabel: 'Download for macOS',
    macDetail: 'Universal: Apple Silicon and Intel. macOS 13 Ventura or later.',
    linuxLabel: 'Download for Linux',
    linuxDetail: 'AppImage for x86_64.',
    omarchyHint: 'Omarchy / Arch:',
    alsoMac: 'Also for macOS',
    alsoLinux: 'Also for Linux (AppImage)',
    otherOsNote: 'Nex Note runs on macOS and Linux. Windows is not available yet.',
    tryInBrowser: 'Try in browser',
    allDownloads: 'All downloads and checksums',
    versionLabel: 'Version',
    comingSoon: 'Public Beta – coming soon',
    comingSoonDetail: 'The desktop app for macOS and Linux is on its way. Until then, try the editor in your browser.',
    tryInBrowserDetail: 'Runs in your browser, with no install and no account.',
  },
  tour: {
    eyebrow: 'What it does',
    title: 'See what you can do with it.',
    lead: 'Every picture shows the app itself with our own demo scores. Click a picture to see it at full size.',
    navLabel: 'Chapters of the tour',
    enlarge: 'Open the picture at full size',
    items: [
      {
        id: 'write',
        nav: 'Write',
        title: 'Write notes your way',
        text: 'Type them, click them, or play them on a MIDI keyboard or the piano keys on the screen. Nex Note names the selected note as a musician would: bar 1, beat 3, G5, half note.',
        points: [
          'Voices, chords, ties, tuplets, grace notes and ornaments',
          'A searchable palette for dynamics, articulations, clefs and barlines',
          'Up to 1,000 undo steps, and your work is saved while you write',
        ],
        shots: [shot('en', 'write', 'Note entry in Nex Note with the palette open and piano keys below the score; the selected note is marked on the keys')],
      },
      {
        id: 'switch',
        nav: 'Your keys',
        title: 'Coming from MuseScore, Sibelius or Finale?',
        text: 'At the first start Nex Note asks which program you know and takes over its keys for note entry and the common commands.',
        points: [
          'Presets for MuseScore 4, Sibelius (keypad and laptop) and Finale (Simple and Speedy Entry)',
          'Change any key yourself and take your keys along as a file',
          'The app speaks English, German, French, Spanish and Chinese',
        ],
        shots: [shot('en', 'switch', 'The start screen of Nex Note asks “Which program do you come from?” with MuseScore, Sibelius, Sibelius (Laptop) and Finale as answers')],
      },
      {
        id: 'guitar',
        nav: 'Guitar',
        title: 'Guitar notation and TAB, linked',
        text: 'Both staves show the same music. Change one and the other follows.',
        points: [
          'Bends, slides, hammer-ons, pull-offs, palm mute and harmonics',
          'Standard, Drop D, DADGAD and Open G, plus bass and ukulele tablature',
          'Fingerings, capo and chord diagrams from opened MusicXML files',
        ],
        shots: [shot('en', 'guitar', 'Guitar notation with fingerings above a linked TAB staff that shows two bends')],
      },
      {
        id: 'songs',
        nav: 'Songs and choir',
        title: 'Lead sheets and choir scores',
        text: 'Type chord symbols and lyrics straight under the notes, verse by verse.',
        points: [
          'Repeats, endings, segno and coda, all followed in playback',
          'Several verses, with hyphens and melisma lines',
          'Rehearsal marks, tempo marks and swing playback',
        ],
        shots: [
          shot('en', 'leadsheet', 'A lead sheet with chord symbols, two verses, rehearsal marks, endings and a coda'),
          shot('en', 'choir', 'A choir score for soprano, alto, tenor and bass with lyrics under every staff'),
        ],
      },
      {
        id: 'ensemble',
        nav: 'Score and parts',
        title: 'One score, every part',
        text: 'Pick an instrument from a list and you see its part, already transposed for the player. Score and part are the same music: correct a note in one and it is corrected in the other.',
        points: [
          'Written or concert pitch at the press of a button',
          'Long rests are collected in the part; page setup and breaks can differ from the score',
          'Notes outside an instrument’s range are coloured on screen',
        ],
        shots: [
          shot('en', 'score', 'A full score for flute, clarinet in B flat, horn in F and cello'),
          shot('en', 'part', 'The clarinet part of the same score on its own, in the key the clarinettist reads'),
        ],
      },
      {
        id: 'layout',
        nav: 'Pages',
        title: 'Pages ready for the music stand',
        text: 'The Layout mode shows the pages as they will be printed. Set paper, margins, staff size and spacing beside them and see each change at once.',
        points: [
          'A navigator with a picture of every page',
          'Line and page breaks where you want them',
          'Print or save as PDF',
        ],
        shots: [shot('en', 'layout', 'Layout mode with two A4 pages side by side, the page navigator on the left and the page setup on the right')],
      },
      {
        id: 'playback',
        nav: 'Playback',
        title: 'Listen while you follow the score',
        text: 'Sampled instruments play your dynamics, articulations, repeats and tempo changes, and a line on the page shows where you are.',
        points: [
          'A mixer with volume, mute and solo for every part',
          'Loop the selected bars, change the tempo, add a metronome',
          'Export what you hear as MIDI or WAV',
        ],
        shots: [shot('en', 'playback', 'Playback of a wind score with the playhead in bar 2 and the mixer with level meters beside it')],
      },
      {
        id: 'assistant',
        nav: 'AI',
        title: 'AI that asks before it writes',
        text: 'Describe a change in your own words. The assistant prepares it, names the bars it touches and waits for your decision.',
        points: [
          'Chord symbols, second voices, piano accompaniment, four-part settings',
          'OpenAI, Claude, Gemini or a local Ollama model, connected by you',
          'Off until you switch it on; every change can be undone in one step',
        ],
        shots: [shot('en', 'assistant', 'The AI assistant shows a preview of chord symbols for bars 1 to 8 with the buttons Discard and Apply')],
      },
      {
        id: 'start',
        nav: 'Start',
        title: 'From an empty page to your line-up',
        text: 'Start with a template or put your instruments together by typing their names. Everything you write stays in a library on your own computer.',
        points: [
          'From piano, strings and choir to saxophones, percussion and ukulele',
          'Names, clefs, brackets and transposition are set for you',
          'Favourites, search and a trash you can restore from',
        ],
        shots: [
          shot('en', 'instruments', 'The dialog for a new score with a string quartet put together'),
          shot('en', 'start', 'The start screen with recently opened scores and templates for piano, guitar, string quartet and lead sheet'),
        ],
      },
    ],
  },
  features: {
    eyebrow: 'And also',
    title: 'The small things that save you time.',
    items: [
      { title: 'Transpose', text: 'Move a selection or the whole score to a key or by an interval. Chord symbols, key signatures and frets follow.' },
      { title: 'Command search', text: 'Cmd/Ctrl+K finds every command by name, with its key beside it.' },
      { title: 'Drums', text: 'Percussion staves with their own entry and a built-in kit for playback.' },
      { title: 'Copy between instruments', text: 'Paste a clarinet line into the horn: the sound stays, the written notes change.' },
      { title: 'Select alike', text: 'Find all notes with the same pitch, value or beat and change them in one go.' },
      { title: 'Works offline', text: 'Writing, playback, printing and PDF need no internet and no account.' },
    ],
  },
  formats: {
    eyebrow: 'Formats',
    title: 'Honest about what works today.',
    lead: 'Nex Note is a Public Beta. Some paths are solid, others need extra software or a careful look at the result.',
    leadComingSoon: 'Nex Note is heading for its Public Beta. Some paths are solid, others need extra software or a careful look at the result.',
    supportedTitle: 'Supported',
    supported: ['MusicXML (.musicxml, .xml)', 'Compressed MusicXML (.mxl)', 'Nex Note projects (.nxn)', 'PDF export and printing', 'MIDI and audio (WAV) export'],
    experimentalTitle: 'Experimental or needs extra software',
    experimental: [
      'MuseScore files (.mscz) via MuseScore 4',
      'Guitar Pro importer',
      'MIDI import (reconstructed notation)',
      'ABC export',
      'PDF, photo and scan import (needs MuseScore and Audiveris)',
    ],
  },
  privacy: {
    eyebrow: 'Local-first',
    title: 'Bring your own AI. Or none at all.',
    lead: 'Nex Note works fully offline. AI is a tool you can switch on, not a service your scores are fed into.',
    points: [
      { title: 'AI is off by default', text: 'Nothing is sent to an AI provider until you connect one yourself.' },
      { title: 'Your scores stay on your computer', text: 'Files are opened and saved locally. There is no Nex Note cloud and no account.' },
      { title: 'Preview before apply', text: 'Every AI change is shown first. You decide whether it lands in your score.' },
      {
        title: 'Session Key in the Browser Preview',
        text: 'To try AI in the browser, paste a Session Key. It is not stored, and each request is relayed through nex-note.com to the provider you chose.',
      },
    ],
  },
  audience: {
    eyebrow: 'Who it is for',
    title: 'Made for people who work with music every day.',
    items: [
      { title: 'Music teachers', text: 'Prepare exercises, transpose for your students and print clean practice sheets.' },
      { title: 'Guitar teachers', text: 'Notation and TAB side by side, with Guitar Pro and MIDI files as a starting point.' },
      { title: 'Choirs, bands and small music schools', text: 'Keep your own arrangements and parts in order, without uploading them anywhere.' },
      { title: 'Arrangers', text: 'Clean up imports, write parts and try voicings, with AI help when you want it.' },
    ],
  },
  get: {
    eyebrow: 'Download',
    title: 'Free for macOS and Linux.',
    lead: 'The Mac app is signed and notarized by Apple. On Linux, make the AppImage executable and start it.',
    omarchyTitle: 'Omarchy and Arch',
    omarchyDetail: 'Builds and installs the package. Run it again for a new version.',
  },
  faq: {
    eyebrow: 'FAQ',
    title: 'Questions and answers',
    items: [
      {
        q: 'What are the system requirements?',
        a: 'macOS 13 Ventura or later on Apple Silicon or Intel (one universal download), or a 64-bit x86 Linux system for the AppImage. Importing MuseScore files, PDFs or photos needs MuseScore 4 and Audiveris installed separately.',
      },
      {
        q: 'Is Nex Note free?',
        a: 'Yes. The Public Beta is free to download and use, with no account and no sign-up. The source code is open under the AGPL-3.0.',
        aComingSoon: 'Yes. The Public Beta will be free to download and use, with no account and no sign-up. The source code will be published under the AGPL-3.0 with the Public Beta.',
      },
      {
        q: 'How do updates work?',
        a: 'The app asks before it checks for updates, and you can turn the Update Check off at any time. Nex Note sends no telemetry, usage statistics or crash reports.',
      },
      {
        q: 'Does it run on Linux and Omarchy?',
        a: 'Yes. Download the x86_64 AppImage, which keeps itself up to date, or on Omarchy and Arch install the package with the command shown under the download button.',
        aComingSoon: 'Linux arrives with the Public Beta: an x86_64 AppImage, and on Omarchy and Arch a package your package manager keeps up to date. Until then you can try the Browser Preview.',
      },
      {
        q: 'Is there a Windows version?',
        a: 'Not yet, and it is not planned for now. On Windows you can try the Browser Preview.',
      },
      {
        q: 'Which files may I use?',
        a: 'Only files you are allowed to process: scores you wrote, own, have a licence for, or that are in the public domain. Nex Note does not give you rights to copy, convert or share someone else’s music.',
      },
    ],
  },
  footer: {
    tagline: 'Music notation that stays on your computer.',
    changelog: 'Changelog',
    openSource: 'Open source on GitHub',
    licenseNote: 'Licensed under AGPL-3.0',
    reportBug: 'Report a bug',
    impressum: 'Legal notice',
    privacy: 'Privacy policy',
  },
};

const de: LandingCopy = {
  metaTitle: 'Nex Note: Notensatz, der auf deinem Rechner bleibt',
  metaDescription:
    'Nex Note ist eine kostenlose Open-Source-Notensatz-App für macOS und Linux. Partituren, Gitarren-Tabs und Leadsheets lokal schreiben und bearbeiten, mit optionaler KI deiner Wahl.',
  skipToContent: 'Zum Inhalt springen',
  nav: { tour: 'Funktionen', formats: 'Formate', privacy: 'Datenschutz', faq: 'FAQ', download: 'Download' },
  languageSwitchLabel: 'Sprache',
  hero: {
    badge: 'Kostenlose Public Beta',
    title: 'Notensatz, der auf deinem Rechner bleibt.',
    lead:
      'Nex Note ist eine Desktop-App zum Schreiben, Aufräumen und Arrangieren von Partituren, Gitarren-Tabs und Leadsheets. Deine Dateien bleiben auf deinem Rechner. KI ist optional, standardmäßig aus und nutzt nur einen Anbieter, den du selbst verbindest.',
    shot: shot('de', 'editor', 'Der Nex Note Editor mit einer zweistimmigen Klavierstudie: Bögen, Dynamik, Triole, Oktavlinie und Pedal'),
  },
  download: {
    macLabel: 'Für macOS laden',
    macDetail: 'Universal: Apple Silicon und Intel. Ab macOS 13 Ventura.',
    linuxLabel: 'Für Linux laden',
    linuxDetail: 'AppImage für x86_64.',
    omarchyHint: 'Omarchy / Arch:',
    alsoMac: 'Auch für macOS',
    alsoLinux: 'Auch für Linux (AppImage)',
    otherOsNote: 'Nex Note läuft auf macOS und Linux. Windows gibt es noch nicht.',
    tryInBrowser: 'Im Browser ausprobieren',
    allDownloads: 'Alle Downloads und Prüfsummen',
    versionLabel: 'Version',
    comingSoon: 'Public Beta – bald verfügbar',
    comingSoonDetail: 'Die Desktop-App für macOS und Linux ist unterwegs. Bis dahin kannst du den Editor im Browser ausprobieren.',
    tryInBrowserDetail: 'Läuft im Browser, ohne Installation und ohne Konto.',
  },
  tour: {
    eyebrow: 'Funktionen',
    title: 'Sieh dir an, was damit geht.',
    lead: 'Alle Bilder zeigen die App selbst, mit eigenen Demo-Partituren. Ein Klick öffnet das Bild in voller Größe.',
    navLabel: 'Kapitel der Tour',
    enlarge: 'Bild in voller Größe öffnen',
    items: [
      {
        id: 'write',
        nav: 'Schreiben',
        title: 'Noten eingeben, wie es dir liegt',
        text: 'Tippen, klicken oder spielen, auf dem MIDI-Keyboard oder der Klaviatur am Bildschirm. Nex Note benennt die gewählte Note so, wie Musiker:innen es tun: Takt 1, Schlag 3, G5, Halbe.',
        points: [
          'Stimmen, Akkorde, Haltebögen, Triolen, Vorschläge und Verzierungen',
          'Durchsuchbare Palette für Dynamik, Artikulation, Schlüssel und Taktstriche',
          'Bis zu 1.000 Schritte rückgängig, und gespeichert wird schon beim Schreiben',
        ],
        shots: [shot('de', 'write', 'Noteneingabe in Nex Note mit offener Palette und Klaviatur unter den Noten; die gewählte Note ist auf den Tasten markiert')],
      },
      {
        id: 'switch',
        nav: 'Deine Tasten',
        title: 'Du kommst von MuseScore, Sibelius oder Finale?',
        text: 'Beim ersten Start fragt Nex Note, welches Programm du kennst, und übernimmt dessen Tasten für die Noteneingabe und die gängigen Befehle.',
        points: [
          'Belegungen für MuseScore 4, Sibelius (Ziffernblock und Laptop) und Finale (Simple und Speedy Entry)',
          'Jede Taste lässt sich ändern und als Datei mitnehmen',
          'Die App spricht Deutsch, Englisch, Französisch, Spanisch und Chinesisch',
        ],
        shots: [shot('de', 'switch', 'Der Startbildschirm von Nex Note fragt „Aus welchem Programm kommst du?“ mit MuseScore, Sibelius, Sibelius (Laptop) und Finale zur Auswahl')],
      },
      {
        id: 'guitar',
        nav: 'Gitarre',
        title: 'Gitarrennoten und TAB, fest verbunden',
        text: 'Beide Systeme zeigen dieselbe Musik. Änderst du eines, zieht das andere mit.',
        points: [
          'Bendings, Slides, Hammer-ons, Pull-offs, Palm Mute und Flageoletts',
          'Standard, Drop D, DADGAD und Open G, dazu Tabulatur für Bass und Ukulele',
          'Fingersätze, Kapodaster und Akkorddiagramme aus geöffneten MusicXML-Dateien',
        ],
        shots: [shot('de', 'guitar', 'Gitarrennoten mit Fingersätzen über einem verbundenen TAB-System mit zwei Bendings')],
      },
      {
        id: 'songs',
        nav: 'Songs und Chor',
        title: 'Leadsheets und Chorsätze',
        text: 'Akkordsymbole und Liedtext tippst du direkt an die Noten, Strophe für Strophe.',
        points: [
          'Wiederholungen, Klammern, Segno und Coda, auch in der Wiedergabe',
          'Mehrere Strophen mit Trennstrichen und Melismen',
          'Studierzeichen, Tempoangaben und Wiedergabe mit Swing',
        ],
        shots: [
          shot('de', 'leadsheet', 'Ein Leadsheet mit Akkordsymbolen, zwei Strophen, Studierzeichen, Klammern und Coda'),
          shot('de', 'choir', 'Ein Chorsatz für Sopran, Alt, Tenor und Bass mit Text unter jedem System'),
        ],
      },
      {
        id: 'ensemble',
        nav: 'Partitur und Stimmen',
        title: 'Eine Partitur, alle Stimmen',
        text: 'Wähle ein Instrument aus der Liste, und du siehst seine Stimme, fertig transponiert. Partitur und Stimme sind dieselbe Musik: Was du in der einen korrigierst, ist auch in der anderen korrigiert.',
        points: [
          'Notierte oder klingende Tonhöhe auf Knopfdruck',
          'Lange Pausen werden in der Stimme zusammengefasst; Seite und Umbrüche dürfen von der Partitur abweichen',
          'Noten außerhalb des Tonumfangs sind am Bildschirm farbig',
        ],
        shots: [
          shot('de', 'score', 'Eine Partitur für Flöte, Klarinette in B, Horn in F und Cello'),
          shot('de', 'part', 'Die Klarinettenstimme derselben Partitur allein, in der Tonart, die gelesen wird'),
        ],
      },
      {
        id: 'layout',
        nav: 'Seiten',
        title: 'Seiten, fertig fürs Notenpult',
        text: 'Der Modus Layout zeigt die Seiten so, wie sie gedruckt werden. Papier, Ränder, Notengröße und Abstände stellst du daneben ein und siehst jede Änderung sofort.',
        points: [
          'Navigator mit einem Bild jeder Seite',
          'Zeilen- und Seitenumbrüche, wo du sie willst',
          'Drucken oder als PDF speichern',
        ],
        shots: [shot('de', 'layout', 'Der Modus Layout mit zwei A4-Seiten nebeneinander, links der Navigator, rechts die Seiteneinrichtung')],
      },
      {
        id: 'playback',
        nav: 'Wiedergabe',
        title: 'Anhören und in den Noten mitlesen',
        text: 'Gesampelte Instrumente spielen deine Dynamik, Artikulation, Wiederholungen und Tempowechsel, und eine Linie zeigt die Stelle in den Noten.',
        points: [
          'Mixer mit Lautstärke, Stumm und Solo für jede Stimme',
          'Gewählte Takte wiederholen, Tempo ändern, Metronom dazu',
          'Das Gehörte als MIDI oder WAV exportieren',
        ],
        shots: [shot('de', 'playback', 'Wiedergabe einer Bläserpartitur mit der Abspiellinie in Takt 2 und dem Mixer mit Pegelanzeigen daneben')],
      },
      {
        id: 'assistant',
        nav: 'KI',
        title: 'KI, die fragt, bevor sie schreibt',
        text: 'Beschreibe eine Änderung in eigenen Worten. Der Assistent bereitet sie vor, nennt die betroffenen Takte und wartet auf deine Entscheidung.',
        points: [
          'Akkordsymbole, zweite Stimmen, Klavierbegleitung, vierstimmige Sätze',
          'OpenAI, Claude, Gemini oder ein lokales Ollama-Modell, von dir verbunden',
          'Aus, bis du sie einschaltest; jede Änderung ist mit einem Schritt rückgängig',
        ],
        shots: [shot('de', 'assistant', 'Der KI-Assistent zeigt eine Vorschau von Akkordsymbolen für die Takte 1 bis 8 mit den Schaltflächen Verwerfen und Anwenden')],
      },
      {
        id: 'start',
        nav: 'Loslegen',
        title: 'Vom leeren Blatt zur eigenen Besetzung',
        text: 'Beginne mit einer Vorlage oder stell deine Instrumente zusammen, indem du ihre Namen tippst. Alles, was du schreibst, bleibt in einer Bibliothek auf deinem Rechner.',
        points: [
          'Von Klavier, Streichern und Chor bis Saxofon, Schlagwerk und Ukulele',
          'Namen, Schlüssel, Klammern und Transposition sind schon richtig gesetzt',
          'Favoriten, Suche und ein Papierkorb zum Wiederherstellen',
        ],
        shots: [
          shot('de', 'instruments', 'Der Dialog für eine neue Partitur mit einem zusammengestellten Streichquartett'),
          shot('de', 'start', 'Der Startbildschirm mit zuletzt geöffneten Partituren und Vorlagen für Klavier, Gitarre, Streichquartett und Leadsheet'),
        ],
      },
    ],
  },
  features: {
    eyebrow: 'Und außerdem',
    title: 'Kleine Dinge, die Zeit sparen.',
    items: [
      { title: 'Transponieren', text: 'Eine Auswahl oder die ganze Partitur in eine Tonart oder um ein Intervall versetzen. Akkordsymbole, Vorzeichen und Bünde gehen mit.' },
      { title: 'Befehlssuche', text: 'Cmd/Strg+K findet jeden Befehl beim Namen und zeigt die Taste dazu.' },
      { title: 'Schlagzeug', text: 'Schlagzeugsysteme mit eigener Eingabe und einem eingebauten Set für die Wiedergabe.' },
      { title: 'Zwischen Instrumenten kopieren', text: 'Eine Klarinettenlinie ins Horn einfügen: Der Klang bleibt, die notierten Töne passen sich an.' },
      { title: 'Ähnliches auswählen', text: 'Alle Noten mit gleicher Tonhöhe, gleichem Wert oder Schlag finden und auf einmal ändern.' },
      { title: 'Ohne Internet', text: 'Schreiben, Anhören, Drucken und PDF brauchen kein Internet und kein Konto.' },
    ],
  },
  formats: {
    eyebrow: 'Formate',
    title: 'Ehrlich, was heute funktioniert.',
    lead: 'Nex Note ist eine Public Beta. Manche Wege sind stabil, andere brauchen Zusatzsoftware oder einen genauen Blick auf das Ergebnis.',
    leadComingSoon: 'Nex Note ist auf dem Weg zur Public Beta. Manche Wege sind stabil, andere brauchen Zusatzsoftware oder einen genauen Blick auf das Ergebnis.',
    supportedTitle: 'Unterstützt',
    supported: ['MusicXML (.musicxml, .xml)', 'Komprimiertes MusicXML (.mxl)', 'Nex-Note-Projekte (.nxn)', 'PDF-Export und Druck', 'MIDI- und Audio-Export (WAV)'],
    experimentalTitle: 'Experimentell oder mit Zusatzsoftware',
    experimental: [
      'MuseScore-Dateien (.mscz) über MuseScore 4',
      'Guitar-Pro-Import',
      'MIDI-Import (rekonstruierte Notation)',
      'ABC-Export',
      'Import von PDF, Fotos und Scans (braucht MuseScore und Audiveris)',
    ],
  },
  privacy: {
    eyebrow: 'Local-first',
    title: 'Deine eigene KI. Oder gar keine.',
    lead: 'Nex Note funktioniert komplett offline. KI ist ein Werkzeug, das du einschalten kannst, kein Dienst, an den deine Noten gehen.',
    points: [
      { title: 'KI ist standardmäßig aus', text: 'Nichts geht an einen KI-Anbieter, solange du nicht selbst einen verbindest.' },
      { title: 'Deine Noten bleiben auf deinem Rechner', text: 'Dateien werden lokal geöffnet und gespeichert. Es gibt keine Nex-Note-Cloud und kein Konto.' },
      { title: 'Erst Vorschau, dann übernehmen', text: 'Jede KI-Änderung wird zuerst angezeigt. Du entscheidest, ob sie in die Partitur kommt.' },
      {
        title: 'Session Key in der Browser Preview',
        text: 'Um KI im Browser zu testen, fügst du einen Session Key ein. Er wird nicht gespeichert; jede Anfrage wird über nex-note.com an den gewählten Anbieter weitergeleitet.',
      },
    ],
  },
  audience: {
    eyebrow: 'Für wen',
    title: 'Für Menschen, die täglich mit Musik arbeiten.',
    items: [
      { title: 'Musiklehrer:innen', text: 'Übungen vorbereiten, für Schüler:innen transponieren und saubere Übeblätter drucken.' },
      { title: 'Gitarrenlehrer:innen', text: 'Noten und TAB nebeneinander, mit Guitar-Pro- und MIDI-Dateien als Ausgangspunkt.' },
      { title: 'Chöre, Bands und kleine Musikschulen', text: 'Eigene Arrangements und Stimmen ordnen, ohne sie irgendwo hochzuladen.' },
      { title: 'Arrangeur:innen', text: 'Importe aufräumen, Stimmen schreiben und Voicings ausprobieren, mit KI-Hilfe, wenn du willst.' },
    ],
  },
  get: {
    eyebrow: 'Download',
    title: 'Kostenlos für macOS und Linux.',
    lead: 'Die Mac-App ist signiert und von Apple notarisiert. Unter Linux machst du das AppImage ausführbar und startest es.',
    omarchyTitle: 'Omarchy und Arch',
    omarchyDetail: 'Baut und installiert das Paket. Für eine neue Version einfach noch einmal ausführen.',
  },
  faq: {
    eyebrow: 'FAQ',
    title: 'Fragen und Antworten',
    items: [
      {
        q: 'Was sind die Systemvoraussetzungen?',
        a: 'macOS 13 Ventura oder neuer auf Apple Silicon oder Intel (ein gemeinsamer Download) oder ein 64-Bit-x86-Linux für das AppImage. Für den Import von MuseScore-Dateien, PDFs oder Fotos müssen MuseScore 4 und Audiveris separat installiert sein.',
      },
      {
        q: 'Ist Nex Note kostenlos?',
        a: 'Ja. Die Public Beta ist kostenlos, ohne Konto und ohne Anmeldung. Der Quellcode ist offen unter der AGPL-3.0.',
        aComingSoon: 'Ja. Die Public Beta wird kostenlos sein, ohne Konto und ohne Anmeldung. Der Quellcode wird mit der Public Beta unter der AGPL-3.0 veröffentlicht.',
      },
      {
        q: 'Wie funktionieren Updates?',
        a: 'Die App fragt, bevor sie nach Updates sucht, und du kannst die Update-Prüfung jederzeit abschalten. Nex Note sendet keine Telemetrie, keine Nutzungsstatistik und keine Absturzberichte.',
      },
      {
        q: 'Läuft es unter Linux und Omarchy?',
        a: 'Ja. Lade das x86_64-AppImage, das sich selbst aktuell hält, oder installiere unter Omarchy und Arch das Paket mit dem Befehl unter dem Download-Button.',
        aComingSoon: 'Linux kommt mit der Public Beta: ein x86_64-AppImage und unter Omarchy und Arch ein Paket, das dein Paketmanager aktuell hält. Bis dahin kannst du die Browser Preview ausprobieren.',
      },
      {
        q: 'Gibt es eine Windows-Version?',
        a: 'Noch nicht, und sie ist derzeit nicht geplant. Unter Windows kannst du die Browser Preview ausprobieren.',
      },
      {
        q: 'Welche Dateien darf ich verwenden?',
        a: 'Nur Dateien, die du rechtmäßig verarbeiten darfst: selbst geschriebene, eigene, lizenzierte oder gemeinfreie Noten. Nex Note gibt dir keine Rechte, fremde Musik zu kopieren, umzuwandeln oder weiterzugeben.',
      },
    ],
  },
  footer: {
    tagline: 'Notensatz, der auf deinem Rechner bleibt.',
    changelog: 'Changelog',
    openSource: 'Open Source auf GitHub',
    licenseNote: 'Lizenziert unter AGPL-3.0',
    reportBug: 'Fehler melden',
    impressum: 'Impressum',
    privacy: 'Datenschutz',
  },
};

export const LANDING_COPY: Record<SiteLocale, LandingCopy> = { en, de };
