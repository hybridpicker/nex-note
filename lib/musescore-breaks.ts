import JSZip from 'jszip';

/*
 * MuseScore writes every line and page break of its own layout into MusicXML, not only the breaks
 * somebody set: an automatic break looks like a wish then, and one that falls together with a line
 * break of the user turns it into a page break. The MuseScore file itself tells them apart (FB3).
 */

export interface MuseScoreBreaks {
  measureCount: number;
  /** Measures, counted from 0, that begin a system because the user (or a frame) says so. */
  systems: ReadonlySet<number>;
  /** The same for pages. */
  pages: ReadonlySet<number>;
}

/** The breaks somebody set in a MuseScore score, or null when the file cannot tell. */
export function readMuseScoreBreaks(mscx: string): MuseScoreBreaks | null {
  // The first staff with music carries the breaks. `<Staff>` within a part only describes the staff.
  const staff = [...mscx.matchAll(/<Staff\b[^>]*>([\s\S]*?)<\/Staff>/g)].find((match) => /<Measure\b/.test(match[1]))?.[1];
  if (!staff) return null;

  const systems = new Set<number>();
  const pages = new Set<number>();
  const measureIds = new Map<string, number>();
  let measureCount = 0;
  for (const [, element, body] of staff.matchAll(/<(Measure|VBox|TBox|FBox)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    if (element === 'Measure') {
      // The bar that stands for a multi-measure rest repeats bars that are written out as well.
      if (/<multiMeasureRest>/.test(body)) continue;
      const id = body.match(/^\s*<eid>([^<]+)<\/eid>/)?.[1];
      if (id) measureIds.set(id, measureCount);
      measureCount += 1;
    } else if (measureCount > 0) {
      systems.add(measureCount);
    }
    for (const [, kind] of body.matchAll(/<LayoutBreak\b[^>]*>[\s\S]*?<subtype>(\w+)<\/subtype>[\s\S]*?<\/LayoutBreak>/g)) {
      if (kind === 'page') pages.add(measureCount);
      else if (kind === 'line' || kind === 'section') systems.add(measureCount);
    }
  }

  // "Lock systems" (MuseScore 4.5 and later) holds a range of bars together.
  for (const [lock] of mscx.matchAll(/<systemLock\b[^>]*>[\s\S]*?<\/systemLock>/gi)) {
    const start = measureIds.get(lock.match(/<startMeasure>([^<]+)</)?.[1] ?? '');
    const end = measureIds.get(lock.match(/<endMeasure>([^<]+)</)?.[1] ?? '');
    if (start === undefined || end === undefined) return null;
    systems.add(start);
    systems.add(end + 1);
  }
  for (const set of [systems, pages]) {
    set.delete(0);
    set.delete(measureCount);
  }
  return { measureCount, systems, pages };
}

/** The same for a `.mscz` archive or the bytes of an uncompressed `.mscx`. */
export async function readMuseScoreFileBreaks(file: Buffer, compressed: boolean): Promise<MuseScoreBreaks | null> {
  if (!compressed) return readMuseScoreBreaks(file.toString('utf-8'));
  const zip = await JSZip.loadAsync(file);
  const container = await zip.file('META-INF/container.xml')?.async('string');
  const name = container?.match(/full-path="([^"]+\.mscx)"/)?.[1]
    ?? Object.keys(zip.files).filter((entry) => /^[^/]+\.mscx$/i.test(entry)).sort()[0];
  const mscx = name ? await zip.file(name)?.async('string') : undefined;
  return mscx ? readMuseScoreBreaks(mscx) : null;
}

/**
 * A scan is recognized line by line, so every line of the paper arrives as a break. On another size of
 * page they only leave bars alone on a line. The staves find their own lines instead.
 */
export function dropAutomaticBreaks(xml: string): string {
  return xml.replace(/<print\b[^>]*>/g, (print) => print.replace(/\s(?:new-system|new-page|page-number)=(?:"[^"]*"|'[^']*')/g, ''));
}

/** Leaves only the breaks of `breaks` in a MusicXML export of the same score. */
export function keepOnlyMuseScoreBreaks(xml: string, breaks: MuseScoreBreaks | null): string {
  if (!breaks) return xml;
  let sameBars = true;
  const kept = xml.replace(/<part\s[^>]*>[\s\S]*?<\/part>/g, (part) => {
    let index = -1;
    const changed = part.replace(/(<measure\s[^>]*>)(\s*)(<print\b[^>]*>)?/g, (_all, measure: string, space: string, print?: string) => {
      index += 1;
      const wanted = breaks.pages.has(index) ? ' new-page="yes"' : breaks.systems.has(index) ? ' new-system="yes"' : '';
      if (!print) return wanted ? `${measure}${space}<print${wanted}/>${space}` : `${measure}${space}`;
      const rest = print.replace(/\s(?:new-system|new-page|page-number)="[^"]*"/g, '');
      return `${measure}${space}${rest.replace('<print', `<print${wanted}`)}`;
    });
    if (index + 1 !== breaks.measureCount) sameBars = false;
    return changed;
  });
  // Bars that do not match would move a break of the user: then the export stays as it is.
  return sameBars ? kept : xml;
}
