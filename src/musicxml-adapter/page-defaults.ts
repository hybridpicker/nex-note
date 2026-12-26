import { isLandscape, pageSetupProblem, paperOf, systemDistanceFits, unitsPerMillimetre, type PageSetup } from '@/src/layout/page-setup';

interface XmlTag { tagName: string; nodeType: number; textContent: string | null; childNodes: ArrayLike<unknown>; getAttribute(name: string): string | null }

const tags = (node: XmlTag | null | undefined, name: string) => Array.from(node?.childNodes ?? []).filter((child): child is XmlTag => (child as XmlTag).nodeType === 1 && (child as XmlTag).tagName === name);
const number = (node: XmlTag | null | undefined, name: string) => Number.parseFloat(tags(node, name)[0]?.textContent ?? '');
/** Files give their sizes in rounded tenths: 209.99 mm is A4. */
const round = (value: number) => Math.round(value * 10) / 10;

const BAR_NUMBERS = { bar: 'measure', none: 'none' } as const;
/** Where the first bar of a file wants its bar numbers. */
function readBarNumbers(root: XmlTag | null): PageSetup['barNumbers'] {
  const bar = tags(tags(root, 'part')[0], 'measure')[0];
  const written = tags(bar, 'print').flatMap((print) => tags(print, 'measure-numbering'))[0]?.textContent?.trim();
  return (Object.keys(BAR_NUMBERS) as Array<keyof typeof BAR_NUMBERS>).find((key) => BAR_NUMBERS[key] === written);
}
export const barNumbersInFile = (setup: PageSetup) => (setup.barNumbers ? BAR_NUMBERS[setup.barNumbers] : 'system');

/** The distance of the systems for the whole score, which MuseScore reads as well. */
function readSystemDistance(defaults: XmlTag | undefined, perTenth: number): number | undefined {
  const layout = tags(defaults, 'system-layout')[0];
  const tenths = number(layout, 'system-distance');
  // This app writes the pair 120 and 95 into every Guitar Pro import and has never drawn it.
  if (tenths === 120 && number(layout, 'top-system-distance') === 95) return undefined;
  const distance = round(tenths * perTenth);
  return systemDistanceFits(distance) ? distance : undefined;
}

/** Paper, margins and staff size of a file, or undefined when it does not state them all. */
export function readPageSetup(doc: { documentElement: unknown }): PageSetup | undefined {
  const defaults = tags(doc.documentElement as XmlTag | null, 'defaults')[0];
  const scaling = tags(defaults, 'scaling')[0];
  const page = tags(defaults, 'page-layout')[0];
  const perTenth = number(scaling, 'millimeters') / number(scaling, 'tenths');
  const margins = tags(page, 'page-margins').find((entry) => entry.getAttribute('type') !== 'even') ?? tags(page, 'page-margins')[0];
  if (!(perTenth > 0) || !page || !margins) return undefined;
  const mm = (node: XmlTag | undefined, name: string) => round(number(node, name) * perTenth);
  const setup: PageSetup = {
    width: mm(page, 'page-width'),
    height: mm(page, 'page-height'),
    margins: { top: mm(margins, 'top-margin'), right: mm(margins, 'right-margin'), bottom: mm(margins, 'bottom-margin'), left: mm(margins, 'left-margin') },
    staffSize: Math.round(perTenth * 40 * 100) / 100,
  };
  if (pageSetupProblem(setup)) return undefined;
  const paper = paperOf(setup);
  if (paper) Object.assign(setup, isLandscape(setup) ? { width: paper.height, height: paper.width } : { width: paper.width, height: paper.height });
  const barNumbers = readBarNumbers(doc.documentElement as XmlTag | null);
  const systemDistance = readSystemDistance(defaults, perTenth);
  return { ...setup, ...(barNumbers ? { barNumbers } : {}), ...(systemDistance != null ? { systemDistance } : {}) };
}

export interface PageDefaults { systemDistance: string | null; millimeters: string; tenths: string; width: string; height: string; margins: Record<'left' | 'right' | 'top' | 'bottom', string> }

export function pageDefaults(setup: PageSetup): PageDefaults {
  const tenths = (mm: number) => String(Math.round(mm * unitsPerMillimetre(setup) * 100) / 100);
  return {
    systemDistance: setup.systemDistance != null ? tenths(setup.systemDistance) : null,
    millimeters: String(setup.staffSize), tenths: '40', width: tenths(setup.width), height: tenths(setup.height),
    margins: { left: tenths(setup.margins.left), right: tenths(setup.margins.right), top: tenths(setup.margins.top), bottom: tenths(setup.margins.bottom) },
  };
}
