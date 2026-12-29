// All copy for the public landing page, in English and German.
// The `LandingCopy` type keeps both languages complete: a missing string is a
// type error, not a silent fallback.
import type { SiteLocale } from './locale';
import { WINDOWS_TEST_URL } from './release-links';

export type DownloadCopy = {
  macLabel: string;
  macDetail: string;
  linuxLabel: string;
  linuxDetail: string;
  omarchyHint: string;
  /** The other system's download, as a link beside the button for the visitor's own. */
  alsoMac: string;
  alsoLinux: string;
  /** The unsigned test version, for visitors on another system; those on Windows get `otherOsNote`. */
  alsoWindows: string;
  /** For visitors without a Mac or Linux computer; the link to the Windows test version follows it. */
  otherOsNote: string;
  windowsTestLink: string;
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
/** `aComingSoon` replaces the answer, link included, while no Release can be downloaded. */
type Faq = { q: string; a: string; link?: { label: string; href: string }; aComingSoon?: string };

export type LandingCopy = {
  metaTitle: string;
  metaDescription: string;
  skipToContent: string;
  nav: { tour: string; formats: string; privacy: string; faq: string; download: string };
  languageSwitchLabel: string;
  hero: { badge: string; title: string; lead: string; shot: Shot };
  download: DownloadCopy;
  /** Why the app exists, in the words of its author. */
  why: { title: string; paragraphs: string[]; mail: string; github: string };
  tour: { title: string; lead: string; navLabel: string; enlarge: string; items: TourItem[] };
  features: { title: string; items: Card[] };
  formats: {
    title: string;
    lead: string;
    leadComingSoon: string;
    supportedTitle: string;
    supported: string[];
    experimentalTitle: string;
    experimental: string[];
  };
  privacy: { title: string; lead: string; points: Card[] };
  get: { title: string; lead: string; omarchyTitle: string; omarchyDetail: string; windowsDetail: string };
  faq: { title: string; items: Faq[] };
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
  metaTitle: 'Nex Note: free music notation software for macOS and Linux',
  metaDescription:
    'Write scores, guitar TAB, lead sheets and parts, play them back and print. Open source, no account, with the keys you know from MuseScore, Sibelius or Finale.',
  skipToContent: 'Skip to content',
  nav: { tour: 'What it does', formats: 'Formats', privacy: 'Privacy', faq: 'FAQ', download: 'Download' },
  languageSwitchLabel: 'Language',
  hero: {
    badge: 'Free Public Beta',
    title: 'A notation editor that fits everyone.',
    lead:
      'Whether you come from MuseScore, Sibelius or Finale, you write in Nex Note with the keys you already know. For scores, guitar TAB, lead sheets and parts. Free, open source and without an account.',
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
    alsoWindows: 'Also for Windows (test version)',
    otherOsNote: 'Nex Note runs on macOS and Linux. For Windows there is a first test version.',
    windowsTestLink: 'Get the Windows test version',
    tryInBrowser: 'Try in browser',
    allDownloads: 'All downloads and checksums',
    versionLabel: 'Version',
    comingSoon: 'Public Beta – coming soon',
    comingSoonDetail: 'The desktop app for macOS and Linux is on its way. Until then, try the editor in your browser.',
    tryInBrowserDetail: 'Runs in your browser, with no install and no account.',
  },
  why: {
    title: 'Why I am building Nex Note',
    paragraphs: [
      'Finale, MuseScore or Sibelius: I wanted one notation editor that fits everyone. I have been working on it with Claude since June. Claude writes a large part of the code. I decide what gets built and check the result.',
      'AI that makes music or paints pictures has never interested me. I think it should assist us when we make music and teach, and take the tedious work off our hands. What goes into the score is up to you.',
      'Nex Note is a beta and not perfect yet. So tell me what is missing, and what annoys you about the editor you use now.',
    ],
    mail: 'Write to me:',
    github: 'Or open an issue on GitHub',
  },
  tour: {
    title: 'What you can do with it',
    lead: 'The pictures come straight from the app, with demo scores. Click one to enlarge it.',
    navLabel: 'Chapters of the tour',
    enlarge: 'Open the picture at full size',
    items: [
      {
        id: 'write',
        nav: 'Write',
        title: 'Entering notes',
        text: 'Type, click, or play on a MIDI keyboard or the piano keys on the screen. Nex Note also tells you in words which note is selected, for example: bar 1, beat 3, G5, half note.',
        points: [
          'Voices, chords, ties, tuplets, grace notes and ornaments',
          'Search the palette for dynamics, articulations, clefs and barlines',
          'Saves by itself while you write, and you can undo up to 1,000 steps',
        ],
        shots: [shot('en', 'write', 'Note entry in Nex Note with the palette open and piano keys below the score; the selected note is marked on the keys')],
      },
      {
        id: 'switch',
        nav: 'Your keys',
        title: 'Your keys from MuseScore, Sibelius or Finale',
        text: 'At the first start you say which program you come from. Note entry and the common commands then use the keys that are already in your fingers.',
        points: [
          'MuseScore 4, Sibelius (keypad and laptop) and Finale (Simple and Speedy Entry)',
          'If a key does not suit you, change it. You can take your keys along as a file.',
          'The app is available in English, German, French, Spanish and Chinese',
        ],
        shots: [shot('en', 'switch', 'The start screen of Nex Note asks “Which program do you come from?” with MuseScore, Sibelius, Sibelius (Laptop) and Finale as answers')],
      },
      {
        id: 'guitar',
        nav: 'Guitar',
        title: 'Guitar: notation and TAB',
        text: 'Notation and TAB belong together. Change something in one staff and it changes in the other.',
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
        text: 'Write chord symbols and lyrics right at the notes, with as many verses as the song has. Playback follows repeats, endings, segno and coda.',
        points: [
          'Hyphens and melisma lines in the lyrics',
          'Rehearsal marks and tempo marks',
          'Playback with swing',
        ],
        shots: [
          shot('en', 'leadsheet', 'A lead sheet with chord symbols, two verses, rehearsal marks, endings and a coda'),
          shot('en', 'choir', 'A choir score for soprano, alto, tenor and bass with lyrics under every staff'),
        ],
      },
      {
        id: 'ensemble',
        nav: 'Score and parts',
        title: 'Score and parts',
        text: 'Pick an instrument and you see only its part, already transposed. Correct a note there and it is right in the score too.',
        points: [
          'Switch between written and concert pitch',
          'Long rests are combined in the part, and its pages can break differently from the score',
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
        title: 'Setting up pages and printing',
        text: 'In Layout mode you see the pages as they come out of the printer. Paper, margins, staff size and spacing are set right beside them.',
        points: [
          'The navigator shows every page in small',
          'Set line and page breaks yourself, so that page turns work',
          'Print or save as PDF',
        ],
        shots: [shot('en', 'layout', 'Layout mode with two A4 pages side by side, the page navigator on the left and the page setup on the right')],
      },
      {
        id: 'playback',
        nav: 'Playback',
        title: 'Listening',
        text: 'Playback follows your dynamics, articulations, repeats and tempo changes. A line in the score shows where you are.',
        points: [
          'Mixer with volume, mute and solo for every part',
          'Loop bars, change the tempo, add a metronome',
          'Export as MIDI or WAV',
        ],
        shots: [shot('en', 'playback', 'Playback of a wind score with the playhead in bar 2 and the mixer with level meters beside it')],
      },
      {
        id: 'assistant',
        nav: 'AI',
        title: 'An AI assistant, if you want one',
        text: 'Write what you need in your own words, for example chord symbols for the first eight bars. You get a preview first, and it only goes into the score when you accept it. I am still testing this part.',
        points: [
          'Chord symbols, second voices, piano accompaniment, four-part settings',
          'With OpenAI, Claude, Gemini or Ollama, on your computer or in the cloud',
          'The AI stays off until you switch it on',
        ],
        shots: [shot('en', 'assistant', 'The AI assistant shows a preview of chord symbols for bars 1 to 8 with the buttons Discard and Apply')],
      },
      {
        id: 'start',
        nav: 'Start',
        title: 'Starting a new score',
        text: 'Take a template or type the names of your instruments. Nex Note sets clefs, brackets and transposition for you. Your scores are kept in a library on your computer.',
        points: [
          'Piano, strings, choir, saxophones, percussion, ukulele and more',
          'Search, favourites and a trash',
        ],
        shots: [
          shot('en', 'instruments', 'The dialog for a new score with a string quartet put together'),
          shot('en', 'start', 'The start screen with recently opened scores and templates for piano, guitar, string quartet and lead sheet'),
        ],
      },
    ],
  },
  features: {
    title: 'What else it can do',
    items: [
      { title: 'Transpose', text: 'A selection or the whole score, to a key or by an interval. Chord symbols, key signatures and frets move along.' },
      { title: 'Find commands', text: 'Press Cmd/Ctrl+K and type what you are looking for. The key for it is shown beside it.' },
      { title: 'Drums', text: 'Percussion staves have their own entry and a drum kit for playback.' },
      { title: 'Copy between instruments', text: 'Paste a clarinet line into the horn: it sounds the same, and the written notes are adjusted.' },
      { title: 'Select similar notes', text: 'Find all notes with the same pitch, value or beat and change them together.' },
      { title: 'Without internet', text: 'You can write, listen, print and save PDFs offline.' },
    ],
  },
  formats: {
    title: 'Which files work',
    lead: 'Music from Finale, Sibelius and MuseScore comes in best as MusicXML. With the experimental formats, please check the result closely. Some of them need extra software.',
    leadComingSoon: 'Nex Note is heading for its Public Beta. Music from Finale, Sibelius and MuseScore comes in best as MusicXML. With the experimental formats, please check the result closely. Some of them need extra software.',
    supportedTitle: 'Supported',
    supported: ['MusicXML (.musicxml, .xml)', 'Compressed MusicXML (.mxl)', 'Nex Note projects (.nxn)', 'PDF export and printing', 'MIDI and audio (WAV) export'],
    experimentalTitle: 'Experimental or needs extra software',
    experimental: [
      'MuseScore files (.mscz) via MuseScore 4',
      'Guitar Pro importer',
      'MIDI import (reconstructed notation)',
      'ABC export',
      'PDF, photo and scan import of printed music (needs Audiveris)',
    ],
  },
  privacy: {
    title: 'Your music stays with you',
    lead: 'Nex Note runs entirely without internet. Only if you connect a cloud AI does music from your score go to that provider.',
    points: [
      { title: 'The AI is off', text: 'As long as you connect no provider, nothing is sent to an AI.' },
      { title: 'No cloud, no account', text: 'Your files are opened and saved on your computer. There is no Nex Note cloud.' },
      { title: 'Look first, then accept', text: 'You see every change the AI suggests as a preview first.' },
      {
        title: 'AI in the browser version',
        text: 'To try AI in the browser, paste a key from your provider (Session Key). It is not stored. Your requests go through nex-note.com to the provider you chose.',
      },
    ],
  },
  get: {
    title: 'Download Nex Note',
    lead: 'Free for macOS and Linux. The Mac app is signed and notarized by Apple. On Linux, make the AppImage executable and start it.',
    omarchyTitle: 'Omarchy and Arch',
    omarchyDetail: 'Builds and installs the package. Run it again for a new version.',
    windowsDetail: 'For 64-bit Windows. Not signed yet, so Windows warns you at the first start.',
  },
  faq: {
    title: 'Questions and answers',
    items: [
      {
        q: 'What are the system requirements?',
        a: 'macOS 13 Ventura or later on Apple Silicon or Intel (one universal download), or a 64-bit x86 Linux system for the AppImage. To import MuseScore files, install MuseScore 4 as well; for PDFs and photos of printed music, install Audiveris.',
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
        a: 'There is a first test version for 64-bit Windows. It is not signed yet, so Windows warns you when you start it for the first time. Nobody has tried sound, MIDI keyboards and printing on Windows yet, and this version does not look for updates. If something does not work, please tell me.',
        link: { label: 'Get the Windows test version', href: WINDOWS_TEST_URL },
        aComingSoon: 'Not yet. On Windows you can try the Browser Preview.',
      },
      {
        q: 'Which files may I use?',
        a: 'Only files you are allowed to process: scores you wrote, own, have a licence for, or that are in the public domain. Nex Note does not give you rights to copy, convert or share someone else’s music.',
      },
    ],
  },
  footer: {
    tagline: 'A free notation editor for macOS and Linux.',
    changelog: 'Changelog',
    openSource: 'Open source on GitHub',
    licenseNote: 'Licensed under AGPL-3.0',
    reportBug: 'Report a bug',
    impressum: 'Legal notice',
    privacy: 'Privacy policy',
  },
};

const de: LandingCopy = {
  metaTitle: 'Nex Note: kostenloses Notensatzprogramm für macOS und Linux',
  metaDescription:
    'Noten schreiben, Gitarren-TAB, Leadsheets, Stimmen, Wiedergabe und Druck. Open Source, ohne Konto, mit den Tasten aus MuseScore, Sibelius oder Finale.',
  skipToContent: 'Zum Inhalt springen',
  nav: { tour: 'Funktionen', formats: 'Formate', privacy: 'Datenschutz', faq: 'FAQ', download: 'Download' },
  languageSwitchLabel: 'Sprache',
  hero: {
    badge: 'Kostenlose Public Beta',
    title: 'Ein Noteneditor, der für alle passt.',
    lead:
      'Egal ob du von MuseScore, Sibelius oder Finale kommst: In Nex Note schreibst du mit den Tasten, die du schon kennst. Für Partituren, Gitarren-TAB, Leadsheets und Einzelstimmen. Kostenlos, Open Source und ohne Konto.',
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
    alsoWindows: 'Auch für Windows (Testversion)',
    otherOsNote: 'Nex Note läuft auf macOS und Linux. Für Windows gibt es eine erste Testversion.',
    windowsTestLink: 'Zur Windows-Testversion',
    tryInBrowser: 'Im Browser ausprobieren',
    allDownloads: 'Alle Downloads und Prüfsummen',
    versionLabel: 'Version',
    comingSoon: 'Public Beta – bald verfügbar',
    comingSoonDetail: 'Die Desktop-App für macOS und Linux ist unterwegs. Bis dahin kannst du den Editor im Browser ausprobieren.',
    tryInBrowserDetail: 'Läuft im Browser, ohne Installation und ohne Konto.',
  },
  why: {
    title: 'Warum ich Nex Note baue',
    paragraphs: [
      'Finale, MuseScore oder Sibelius: Ich wollte einen Noteneditor, der für alle passt. Daran arbeite ich seit Juni mit Claude. Claude schreibt einen großen Teil des Codes. Ich entscheide, was gebaut wird, und prüfe das Ergebnis.',
      'KI, die Musik macht oder Bilder malt, hat mich nie interessiert. Ich bin der Meinung, dass sie uns beim Musizieren und Unterrichten assistieren und die nervigen Arbeiten abnehmen soll. Was in die Noten kommt, entscheidest du.',
      'Nex Note ist eine Beta und noch nicht perfekt. Sag mir deshalb, was dir fehlt und was dich an deinem jetzigen Editor nervt.',
    ],
    mail: 'Schreib mir:',
    github: 'Oder auf GitHub melden',
  },
  tour: {
    title: 'Was du damit machen kannst',
    lead: 'Die Bilder sind direkt aus der App, mit Demo-Noten. Zum Vergrößern anklicken.',
    navLabel: 'Kapitel der Tour',
    enlarge: 'Bild in voller Größe öffnen',
    items: [
      {
        id: 'write',
        nav: 'Schreiben',
        title: 'Noten eingeben',
        text: 'Du kannst tippen, klicken oder spielen, am MIDI-Keyboard oder auf der Klaviatur am Bildschirm. Welche Note gerade gewählt ist, steht auch in Worten da, zum Beispiel: Takt 1, Schlag 3, G5, Halbe.',
        points: [
          'Stimmen, Akkorde, Haltebögen, Triolen, Vorschläge und Verzierungen',
          'Dynamik, Artikulation, Schlüssel und Taktstriche findest du über die Suche in der Palette',
          'Speichert von selbst beim Schreiben, und du kannst bis zu 1.000 Schritte zurück',
        ],
        shots: [shot('de', 'write', 'Noteneingabe in Nex Note mit offener Palette und Klaviatur unter den Noten; die gewählte Note ist auf den Tasten markiert')],
      },
      {
        id: 'switch',
        nav: 'Deine Tasten',
        title: 'Deine Tasten aus MuseScore, Sibelius oder Finale',
        text: 'Beim ersten Start sagst du, aus welchem Programm du kommst. Für die Noteneingabe und die gängigen Befehle gelten dann die Tasten, die du schon in den Fingern hast.',
        points: [
          'MuseScore 4, Sibelius (Ziffernblock und Laptop) und Finale (Simple und Speedy Entry)',
          'Passt dir eine Taste nicht, änderst du sie. Deine Belegung kannst du als Datei mitnehmen.',
          'Die App gibt es auf Deutsch, Englisch, Französisch, Spanisch und Chinesisch',
        ],
        shots: [shot('de', 'switch', 'Der Startbildschirm von Nex Note fragt „Aus welchem Programm kommst du?“ mit MuseScore, Sibelius, Sibelius (Laptop) und Finale zur Auswahl')],
      },
      {
        id: 'guitar',
        nav: 'Gitarre',
        title: 'Gitarre: Noten und TAB',
        text: 'Noten und TAB gehören zusammen. Änderst du etwas im einen System, ändert es sich auch im anderen.',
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
        text: 'Akkordsymbole und Text schreibst du direkt zu den Noten, mit so vielen Strophen, wie der Song hat. Wiederholungen, Klammern, Segno und Coda werden beim Abspielen beachtet.',
        points: [
          'Trennstriche und Melismen im Text',
          'Studierzeichen und Tempoangaben',
          'Wiedergabe mit Swing',
        ],
        shots: [
          shot('de', 'leadsheet', 'Ein Leadsheet mit Akkordsymbolen, zwei Strophen, Studierzeichen, Klammern und Coda'),
          shot('de', 'choir', 'Ein Chorsatz für Sopran, Alt, Tenor und Bass mit Text unter jedem System'),
        ],
      },
      {
        id: 'ensemble',
        nav: 'Partitur und Stimmen',
        title: 'Partitur und Stimmen',
        text: 'Wähl ein Instrument aus, und du siehst nur seine Stimme, schon transponiert. Korrigierst du dort einen Ton, stimmt er auch in der Partitur.',
        points: [
          'Umschalten zwischen notierter und klingender Tonhöhe',
          'Lange Pausen werden in der Stimme zusammengefasst, und die Seiten dürfen anders umbrechen als in der Partitur',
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
        title: 'Seiten einrichten und drucken',
        text: 'Im Modus Layout siehst du die Seiten so, wie sie aus dem Drucker kommen. Papier, Ränder, Notengröße und Abstände stellst du gleich daneben ein.',
        points: [
          'Der Navigator zeigt alle Seiten im Kleinen',
          'Zeilen- und Seitenumbrüche setzt du selbst, damit es beim Umblättern passt',
          'Drucken oder als PDF speichern',
        ],
        shots: [shot('de', 'layout', 'Der Modus Layout mit zwei A4-Seiten nebeneinander, links der Navigator, rechts die Seiteneinrichtung')],
      },
      {
        id: 'playback',
        nav: 'Wiedergabe',
        title: 'Anhören',
        text: 'Beim Abspielen hörst du auch Dynamik, Artikulation, Wiederholungen und Tempowechsel. Eine Linie in den Noten zeigt, wo du gerade bist.',
        points: [
          'Mixer mit Lautstärke, Stumm und Solo für jede Stimme',
          'Takte wiederholen, Tempo ändern, Metronom dazuschalten',
          'Als MIDI oder WAV exportieren',
        ],
        shots: [shot('de', 'playback', 'Wiedergabe einer Bläserpartitur mit der Abspiellinie in Takt 2 und dem Mixer mit Pegelanzeigen daneben')],
      },
      {
        id: 'assistant',
        nav: 'KI',
        title: 'Ein KI-Assistent, wenn du willst',
        text: 'Du schreibst in eigenen Worten, was du brauchst, zum Beispiel Akkordsymbole für die ersten acht Takte. Du bekommst zuerst eine Vorschau, und erst wenn du sie annimmst, steht sie in den Noten. Diesen Teil teste ich noch weiter.',
        points: [
          'Akkordsymbole, zweite Stimmen, Klavierbegleitung, vierstimmige Sätze',
          'Mit OpenAI, Claude, Gemini oder Ollama, auf deinem Rechner oder in der Cloud',
          'Die KI ist aus, bis du sie einschaltest',
        ],
        shots: [shot('de', 'assistant', 'Der KI-Assistent zeigt eine Vorschau von Akkordsymbolen für die Takte 1 bis 8 mit den Schaltflächen Verwerfen und Anwenden')],
      },
      {
        id: 'start',
        nav: 'Loslegen',
        title: 'Eine neue Partitur anlegen',
        text: 'Nimm eine Vorlage oder tipp die Namen deiner Instrumente ein. Schlüssel, Klammern und Transposition setzt Nex Note für dich. Deine Noten liegen in einer Bibliothek auf deinem Rechner.',
        points: [
          'Klavier, Streicher, Chor, Saxofone, Schlagwerk, Ukulele und mehr',
          'Suche, Favoriten und ein Papierkorb',
        ],
        shots: [
          shot('de', 'instruments', 'Der Dialog für eine neue Partitur mit einem zusammengestellten Streichquartett'),
          shot('de', 'start', 'Der Startbildschirm mit zuletzt geöffneten Partituren und Vorlagen für Klavier, Gitarre, Streichquartett und Leadsheet'),
        ],
      },
    ],
  },
  features: {
    title: 'Was sonst noch geht',
    items: [
      { title: 'Transponieren', text: 'Eine Auswahl oder die ganze Partitur, in eine Tonart oder um ein Intervall. Akkordsymbole, Vorzeichen und Bünde gehen mit.' },
      { title: 'Befehle finden', text: 'Cmd/Strg+K drücken und tippen, was du suchst. Die Taste dafür steht gleich daneben.' },
      { title: 'Schlagzeug', text: 'Schlagzeugsysteme haben eine eigene Eingabe und ein Set für die Wiedergabe.' },
      { title: 'Zwischen Instrumenten kopieren', text: 'Füg eine Klarinettenstimme ins Horn ein: Sie klingt gleich, die notierten Töne werden angepasst.' },
      { title: 'Ähnliche Noten auswählen', text: 'Alle Noten mit gleicher Tonhöhe, gleichem Wert oder Schlag finden und zusammen ändern.' },
      { title: 'Ohne Internet', text: 'Schreiben, anhören, drucken und PDFs speichern geht alles offline.' },
    ],
  },
  formats: {
    title: 'Welche Dateien gehen',
    lead: 'Noten aus Finale, Sibelius und MuseScore kommen am besten als MusicXML herein. Bei den experimentellen Formaten schau dir das Ergebnis bitte genau an. Manche brauchen auch Zusatzsoftware.',
    leadComingSoon: 'Nex Note ist auf dem Weg zur Public Beta. Noten aus Finale, Sibelius und MuseScore kommen am besten als MusicXML herein. Bei den experimentellen Formaten schau dir das Ergebnis bitte genau an. Manche brauchen auch Zusatzsoftware.',
    supportedTitle: 'Unterstützt',
    supported: ['MusicXML (.musicxml, .xml)', 'Komprimiertes MusicXML (.mxl)', 'Nex-Note-Projekte (.nxn)', 'PDF-Export und Druck', 'MIDI- und Audio-Export (WAV)'],
    experimentalTitle: 'Experimentell oder mit Zusatzsoftware',
    experimental: [
      'MuseScore-Dateien (.mscz) über MuseScore 4',
      'Guitar-Pro-Import',
      'MIDI-Import (rekonstruierte Notation)',
      'ABC-Export',
      'Import von PDF, Fotos und Scans gedruckter Noten (braucht Audiveris)',
    ],
  },
  privacy: {
    title: 'Deine Noten bleiben bei dir',
    lead: 'Nex Note läuft komplett ohne Internet. Nur wenn du eine Cloud-KI verbindest, gehen Noten aus deiner Partitur an diesen Anbieter.',
    points: [
      { title: 'Die KI ist aus', text: 'Solange du keinen Anbieter verbindest, wird nichts an eine KI geschickt.' },
      { title: 'Keine Cloud, kein Konto', text: 'Deine Dateien werden auf deinem Rechner geöffnet und gespeichert. Eine Nex-Note-Cloud gibt es nicht.' },
      { title: 'Erst ansehen, dann annehmen', text: 'Jede Änderung, die die KI vorschlägt, siehst du zuerst als Vorschau.' },
      {
        title: 'KI in der Browser-Version',
        text: 'Um die KI im Browser zu testen, fügst du einen Schlüssel deines Anbieters ein (Session Key). Er wird nicht gespeichert. Deine Anfragen laufen über nex-note.com zum gewählten Anbieter.',
      },
    ],
  },
  get: {
    title: 'Nex Note laden',
    lead: 'Kostenlos für macOS und Linux. Die Mac-App ist signiert und von Apple notarisiert. Unter Linux machst du das AppImage ausführbar und startest es.',
    omarchyTitle: 'Omarchy und Arch',
    omarchyDetail: 'Baut und installiert das Paket. Für eine neue Version einfach noch einmal ausführen.',
    windowsDetail: 'Für 64-Bit-Windows. Noch nicht signiert, deshalb warnt Windows beim ersten Start.',
  },
  faq: {
    title: 'Fragen und Antworten',
    items: [
      {
        q: 'Was sind die Systemvoraussetzungen?',
        a: 'macOS 13 Ventura oder neuer auf Apple Silicon oder Intel (ein gemeinsamer Download) oder ein 64-Bit-x86-Linux für das AppImage. Für den Import von MuseScore-Dateien installierst du zusätzlich MuseScore 4, für PDFs und Fotos gedruckter Noten Audiveris.',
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
        a: 'Es gibt eine erste Testversion für 64-Bit-Windows. Sie ist noch nicht signiert, deshalb warnt Windows beim ersten Start. Ton, MIDI-Keyboards und Drucken hat unter Windows noch niemand ausprobiert, und nach Updates sucht diese Version nicht. Wenn etwas nicht klappt, sag es mir bitte.',
        link: { label: 'Zur Windows-Testversion', href: WINDOWS_TEST_URL },
        aComingSoon: 'Noch nicht. Unter Windows kannst du die Browser Preview ausprobieren.',
      },
      {
        q: 'Welche Dateien darf ich verwenden?',
        a: 'Nur Dateien, die du rechtmäßig verarbeiten darfst: selbst geschriebene, eigene, lizenzierte oder gemeinfreie Noten. Nex Note gibt dir keine Rechte, fremde Musik zu kopieren, umzuwandeln oder weiterzugeben.',
      },
    ],
  },
  footer: {
    tagline: 'Ein kostenloser Noteneditor für macOS und Linux.',
    changelog: 'Changelog',
    openSource: 'Open Source auf GitHub',
    licenseNote: 'Lizenziert unter AGPL-3.0',
    reportBug: 'Fehler melden',
    impressum: 'Impressum',
    privacy: 'Datenschutz',
  },
};

export const LANDING_COPY: Record<SiteLocale, LandingCopy> = { en, de };
