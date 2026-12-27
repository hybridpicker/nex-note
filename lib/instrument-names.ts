// The names of the instruments in the languages of the app, for the dialogs, for the parts of a new
// score, and for the way back: a part is taken for the instrument its name stands for, whatever
// language the app speaks now. Names and abbreviations follow MuseScore 4.6.0
// (share/locale/instruments_de.ts, _fr, _es and _zh_CN on github.com/musescore/MuseScore); what it
// calls these instruments beside our own name is listed as `also`. It writes Latin abbreviations in
// Chinese, too.

import type { Locale } from '@/lib/locales';

type Named = readonly [name: string, abbreviation: string];
interface InstrumentNames extends Record<Locale, Named> {
  /** Further names of the same instrument in the scores of MuseScore. */
  also?: readonly string[];
}

export const INSTRUMENT_NAMES = {
  piano: { en: ['Piano', 'Pno.'], de: ['Klavier', 'Klav.'], fr: ['Piano', 'Pia.'], es: ['Piano', 'Pno.'], zh: ['钢琴', 'Pno.'] },
  organ: { en: ['Organ', 'Org.'], de: ['Orgel', 'Org.'], fr: ['Orgue', 'Org.'], es: ['Órgano', 'Org.'], zh: ['管风琴', 'Org.'], also: ['风琴'] },
  harp: { en: ['Harp', 'Hrp.'], de: ['Harfe', 'Hf.'], fr: ['Harpe', 'Hrp.'], es: ['Arpa', 'Arp.'], zh: ['竖琴', 'Hrp.'] },
  violin: { en: ['Violin', 'Vln.'], de: ['Violine', 'Vl.'], fr: ['Violon', 'Vln.'], es: ['Violín', 'Vln.'], zh: ['小提琴', 'Vln.'] },
  viola: { en: ['Viola', 'Vla.'], de: ['Viola', 'Va.'], fr: ['Alto', 'Alt.'], es: ['Viola', 'Vla.'], zh: ['中提琴', 'Vla.'] },
  cello: { en: ['Cello', 'Vc.'], de: ['Violoncello', 'Vc.'], fr: ['Violoncelle', 'Vlc.'], es: ['Violonchelo', 'Vc.'], zh: ['大提琴', 'Vc.'] },
  'double-bass': { en: ['Double Bass', 'Db.'], de: ['Kontrabass', 'Kb.'], fr: ['Contrebasse', 'Cb.'], es: ['Contrabajo', 'Cb.'], zh: ['低音提琴', 'Cb.'] },
  flute: { en: ['Flute', 'Fl.'], de: ['Flöte', 'Fl.'], fr: ['Flûte', 'Fl.'], es: ['Flauta', 'Fl.'], zh: ['长笛', 'Fl.'] },
  oboe: { en: ['Oboe', 'Ob.'], de: ['Oboe', 'Ob.'], fr: ['Hautbois', 'Htbs.'], es: ['Oboe', 'Ob.'], zh: ['双簧管', 'Ob.'] },
  'clarinet-bb': { en: ['Clarinet in Bb', 'Cl.'], de: ['Klarinette in B', 'Kl.'], fr: ['Clarinette en si♭', 'Clar.'], es: ['Clarinete en si♭', 'Cl.'], zh: ['降B调单簧管', 'Cl.'], also: ['Clarinete', '单簧管'] },
  bassoon: { en: ['Bassoon', 'Bsn.'], de: ['Fagott', 'Fg.'], fr: ['Basson', 'Bsn.'], es: ['Fagot', 'Fg.'], zh: ['大管', 'Bsn.'] },
  'sax-alto-eb': { en: ['Alto Saxophone in Eb', 'A. Sax.'], de: ['Altsaxophon in Es', 'Asax.'], fr: ['Saxophone alto en mi♭', 'Sax. A.'], es: ['Saxofón alto en mi♭', 'Sax. A.'], zh: ['降E调中音萨克斯', 'A. Sax.'], also: ['Saxophone alto', 'Saxofón alto', '中音萨克斯'] },
  'trumpet-bb': { en: ['Trumpet in Bb', 'Tpt.'], de: ['Trompete in B', 'Trp.'], fr: ['Trompette en si♭', 'Tromp.'], es: ['Trompeta en si♭', 'Tpt.'], zh: ['降B调小号', 'Tpt.'], also: ['Trompeta', '小号'] },
  'horn-f': { en: ['Horn in F', 'Hn.'], de: ['Horn in F', 'Hn.'], fr: ['Cor en fa', 'Cor'], es: ['Trompa en fa', 'Tpa.'], zh: ['F调圆号', 'Hn.'], also: ['Trompa', '圆号'] },
  trombone: { en: ['Trombone', 'Tbn.'], de: ['Posaune', 'Pos.'], fr: ['Trombone', 'Tbn.'], es: ['Trombón', 'Tbn.'], zh: ['长号', 'Tbn.'] },
  tuba: { en: ['Tuba', 'Tba.'], de: ['Tuba', 'Tb.'], fr: ['Tuba', 'Tba.'], es: ['Tuba', 'Tba.'], zh: ['大号', 'Tba.'] },
  voice: { en: ['Voice', 'Vo.'], de: ['Gesang', 'Ges.'], fr: ['Voix', 'Vx.'], es: ['Voz', 'Vo.'], zh: ['人声', 'Vo.'], also: ['Stimme', 'Vocals'] },
  soprano: { en: ['Soprano', 'S.'], de: ['Sopran', 'S.'], fr: ['Soprano', 'S.'], es: ['Soprano', 'S.'], zh: ['女高音', 'S.'] },
  alto: { en: ['Alto', 'A.'], de: ['Alt', 'A.'], fr: ['Alto', 'A.'], es: ['Contralto', 'A.'], zh: ['女低音', 'A.'] },
  tenor: { en: ['Tenor', 'T.'], de: ['Tenor', 'T.'], fr: ['Ténor', 'T.'], es: ['Tenor', 'T.'], zh: ['男高音', 'T.'] },
  bass: { en: ['Bass', 'B.'], de: ['Bass', 'B.'], fr: ['Basse', 'B.'], es: ['Bajo', 'B.'], zh: ['男低音', 'B.'] },
  guitar: { en: ['Guitar', 'Gtr.'], de: ['Gitarre', 'Git.'], fr: ['Guitare', 'Guit.'], es: ['Guitarra', 'Guit.'], zh: ['吉他', 'Gtr.'] },
  'acoustic-guitar': { en: ['Acoustic Guitar', 'A. Gtr.'], de: ['Westerngitarre', 'W.-Git.'], fr: ['Guitare folk', 'Guit. F.'], es: ['Guitarra acústica', 'Guit. A.'], zh: ['民谣吉他', 'A. Gtr.'], also: ['原音吉他'] },
  'classical-guitar': { en: ['Classical Guitar', 'C. Gtr.'], de: ['Konzertgitarre', 'K.-Git.'], fr: ['Guitare classique', 'Guit. C.'], es: ['Guitarra clásica', 'Guit. C.'], zh: ['古典吉他', 'C. Gtr.'] },
  'electric-guitar': { en: ['Electric Guitar', 'E. Gtr.'], de: ['E-Gitarre', 'E-Git.'], fr: ['Guitare électrique', 'Guit. él.'], es: ['Guitarra eléctrica', 'Guit. el.'], zh: ['电吉他', 'E. Gtr.'], also: ['电子吉他'] },
  'electric-bass': { en: ['Electric Bass', 'E. Bass'], de: ['E-Bass', 'E-Bass'], fr: ['Basse électrique', 'B. él.'], es: ['Bajo eléctrico', 'Baj. el.'], zh: ['电贝斯', 'E. Bass'], also: ['Guitare basse', '低音吉他'] },
  'five-string-electric-bass': { en: ['5-String Electric Bass', '5-Str. Bass'], de: ['Fünfsaitiger E-Bass', '5-s. E-Bass'], fr: ['Basse électrique 5 cordes', 'B. él. 5'], es: ['Bajo eléctrico de 5 cuerdas', 'Baj. el. 5'], zh: ['五弦电贝斯', '5-Str. Bass'], also: ['5-stg. elektrischer Bass', 'Basse électrique à 5 cordes'] },
  ukulele: { en: ['Ukulele', 'Uk.'], de: ['Ukulele', 'Uk.'], fr: ['Ukulélé', 'Uk.'], es: ['Ukelele', 'Uk.'], zh: ['尤克里里', 'Uk.'] },
  mandolin: { en: ['Mandolin', 'Mdn.'], de: ['Mandoline', 'Mand.'], fr: ['Mandoline', 'Mdn.'], es: ['Mandolina', 'Mdn.'], zh: ['曼陀林', 'Mdn.'] },
  'drum-set': { en: ['Drum Set', 'Dr.'], de: ['Schlagzeug', 'Schlgz.'], fr: ['Batterie', 'Bat.'], es: ['Batería', 'Bat.'], zh: ['架子鼓', 'Dr.'], also: ['Set de batterie'] },
  harpsichord: { en: ['Harpsichord', 'Hch.'], de: ['Cembalo', 'Cemb.'], fr: ['Clavecin', 'Cla.'], es: ['Clavicémbalo', 'Clavm.'], zh: ['羽管键琴', 'Hch.'], also: ['Clave'] },
  'electric-piano': { en: ['Electric Piano', 'El. Pno.'], de: ['E-Piano', 'E-Pno.'], fr: ['Piano électrique', 'Pia. él.'], es: ['Piano eléctrico', 'Pno. el.'], zh: ['电钢琴', 'El. Pno.'], also: ['Elektrisches Klavier', '电子琴'] },
  celesta: { en: ['Celesta', 'Cel.'], de: ['Celesta', 'Cel.'], fr: ['Célesta', 'Cél.'], es: ['Celesta', 'Cel.'], zh: ['钢片琴', 'Cel.'] },
  accordion: { en: ['Accordion', 'Acc.'], de: ['Akkordeon', 'Akk.'], fr: ['Accordéon', 'Acc.'], es: ['Acordeón', 'Acord.'], zh: ['手风琴', 'Acc.'] },
  piccolo: { en: ['Piccolo', 'Picc.'], de: ['Piccolo', 'Picc.'], fr: ['Piccolo', 'Picc.'], es: ['Flautín', 'Fln.'], zh: ['短笛', 'Picc.'] },
  recorder: { en: ['Soprano Recorder', 'S. Rec.'], de: ['Sopranblockflöte', 'Sblfl.'], fr: ['Flûte à bec soprano', 'Fl. bec S.'], es: ['Flauta dulce soprano', 'Fl. dul. Sop.'], zh: ['高音竖笛', 'S. Rec.'] },
  'english-horn': { en: ['English Horn', 'E. Hn.'], de: ['Englischhorn', 'Eh.'], fr: ['Cor anglais', 'C. A.'], es: ['Corno inglés', 'Cor. Ingl.'], zh: ['英国管', 'E. Hn.'] },
  'bass-clarinet': { en: ['Bass Clarinet in Bb', 'B. Cl.'], de: ['Bassklarinette in B', 'Bkl.'], fr: ['Clarinette basse en si♭', 'Clar. Basse'], es: ['Clarinete bajo en si♭', 'Cl. B.'], zh: ['降B调低音单簧管', 'B. Cl.'], also: ['Bass Clarinet', 'Bassklarinette', 'Clarinette basse', 'Clarinete bajo', '低音单簧管'] },
  contrabassoon: { en: ['Contrabassoon', 'Cbsn.'], de: ['Kontrafagott', 'Kfg.'], fr: ['Contrebasson', 'Cbsn.'], es: ['Contrafagot', 'Cfg.'], zh: ['低音大管', 'Cbsn.'] },
  'sax-soprano': { en: ['Soprano Saxophone in Bb', 'S. Sax.'], de: ['Sopransaxophon in B', 'Ssax.'], fr: ['Saxophone soprano en si♭', 'Sax. S.'], es: ['Saxofón soprano en si♭', 'Sax. Spr.'], zh: ['降B调高音萨克斯', 'S. Sax.'], also: ['Soprano Saxophone', 'Sopransaxophon', 'Saxophone soprano', 'Saxofón soprano', '高音萨克斯'] },
  'sax-tenor': { en: ['Tenor Saxophone in Bb', 'T. Sax.'], de: ['Tenorsaxophon in B', 'Tsax.'], fr: ['Saxophone ténor en si♭', 'Sax. T.'], es: ['Saxofón tenor en si♭', 'Sax. T.'], zh: ['降B调次中音萨克斯', 'T. Sax.'], also: ['Tenor Saxophone', 'Tenorsaxophon', 'Saxophone ténor', 'Saxofón tenor', '次中音萨克斯'] },
  'sax-baritone': { en: ['Baritone Saxophone in Eb', 'Bar. Sax.'], de: ['Baritonsaxophon in Es', 'Barsax.'], fr: ['Saxophone baryton en mi♭', 'Sax. Bar.'], es: ['Saxofón barítono en mi♭', 'Sax. Bar.'], zh: ['降E调上低音萨克斯', 'Bar. Sax.'], also: ['Baritone Saxophone', 'Baritonsaxophon', 'Saxophone baryton', 'Saxofón barítono', '上低音萨克斯'] },
  flugelhorn: { en: ['Flugelhorn', 'Flghn.'], de: ['Flügelhorn', 'Flghn.'], fr: ['Bugle', 'Bu.'], es: ['Fliscorno', 'Flisc.'], zh: ['富鲁格号', 'Flghn.'] },
  euphonium: { en: ['Euphonium', 'Euph.'], de: ['Euphonium', 'Euph.'], fr: ['Euphonium', 'Euph.'], es: ['Bombardino', 'Bo.'], zh: ['上低音号', 'Euph.'] },
  timpani: { en: ['Timpani', 'Timp.'], de: ['Pauken', 'Pk.'], fr: ['Timbales', 'Timb.'], es: ['Timbales', 'Timb.'], zh: ['定音鼓', 'Timp.'] },
  glockenspiel: { en: ['Glockenspiel', 'Glock.'], de: ['Glockenspiel', 'Glsp.'], fr: ['Glockenspiel', 'Glock.'], es: ['Glockenspiel', 'Glock.'], zh: ['钟琴', 'Glock.'] },
  xylophone: { en: ['Xylophone', 'Xyl.'], de: ['Xylophon', 'Xyl.'], fr: ['Xylophone', 'Xyl.'], es: ['Xilófono', 'Xil.'], zh: ['木琴', 'Xyl.'] },
  vibraphone: { en: ['Vibraphone', 'Vib.'], de: ['Vibraphon', 'Vibr.'], fr: ['Vibraphone', 'Vib.'], es: ['Vibráfono', 'Vib.'], zh: ['颤音琴', 'Vib.'] },
  marimba: { en: ['Marimba', 'Mrm.'], de: ['Marimba', 'Mar.'], fr: ['Marimba', 'Mrm.'], es: ['Marimba', 'Mrm.'], zh: ['马林巴琴', 'Mrm.'] },
} as const satisfies Record<string, InstrumentNames>;

export type NamedInstrumentId = keyof typeof INSTRUMENT_NAMES;

const TAB = ' + TAB';
const names = INSTRUMENT_NAMES as Readonly<Record<string, InstrumentNames>>;
/** `guitar-tab` is the guitar with a second staff, and is called so. */
const plainId = (id: string) => (!Object.hasOwn(names, id) && id.endsWith('-tab') ? id.slice(0, -'-tab'.length) : id);

function named(id: string, locale: Locale): Named | null {
  return Object.hasOwn(names, plainId(id)) ? names[plainId(id)]![locale] : null;
}

export function instrumentName(id: string, locale: Locale): string | null {
  const entry = named(id, locale);
  return entry && (plainId(id) === id ? entry[0] : `${entry[0]}${TAB}`);
}

export function instrumentAbbreviation(id: string, locale: Locale): string | null {
  return named(id, locale)?.[1] ?? null;
}

const fold = (name: string) => name.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

const BY_NAME = new Map<string, Set<NamedInstrumentId>>();
for (const [id, { also = [], ...languages }] of Object.entries(names)) {
  for (const name of [...Object.values(languages as Record<Locale, Named>).map(([entry]) => entry), ...also]) {
    BY_NAME.set(fold(name), (BY_NAME.get(fold(name)) ?? new Set()).add(id as NamedInstrumentId));
  }
}

/** Every instrument that has exactly this name in one of the languages; "Alto" is a voice and, in French, the viola. */
export function instrumentsNamed(name: string): readonly NamedInstrumentId[] {
  return [...(BY_NAME.get(fold(name)) ?? [])];
}

/** The rows of the text table (lib/message-texts.ts): English to German, French, Spanish and Chinese. */
export const INSTRUMENT_TEXTS: Readonly<Record<string, readonly [string, string, string, string]>> = Object.fromEntries(
  Object.values(names).map(({ en, de, fr, es, zh }) => [en[0], [de[0], fr[0], es[0], zh[0]] as const]),
);
