import { isLandscape, pageSetupProblem, paperOf, unitsPerMillimetre, type PageSetup } from '@/src/layout/page-setup';

interface XmlTag { tagName: string; nodeType: number; textContent: string | null; childNodes: ArrayLike<unknown>; getAttribute(name: string): string | null }

const tags = (node: XmlTag | null | undefined, name: string) => Array.from(node?.childNodes ?? []).filter((child): child is XmlTag => (child as XmlTag).nodeType === 1 && (child as XmlTag).tagName === name);
const number = (node: XmlTag | null | undefined, name: string) => Number.parseFloat(tags(node, name)[0]?.textContent ?? '');
/** Files give their sizes in rounded tenths: 209.99 mm is A4. */
const round = (value: number) => Math.round(value * 10) / 10;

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
  return setup;
}

export interface PageDefaults { millimeters: string; tenths: string; width: string; height: string; margins: Record<'left' | 'right' | 'top' | 'bottom', string> }

export function pageDefaults(setup: PageSetup): PageDefaults {
  const tenths = (mm: number) => String(Math.round(mm * unitsPerMillimetre(setup) * 100) / 100);
  return {
    millimeters: String(setup.staffSize), tenths: '40', width: tenths(setup.width), height: tenths(setup.height),
    margins: { left: tenths(setup.margins.left), right: tenths(setup.margins.right), top: tenths(setup.margins.top), bottom: tenths(setup.margins.bottom) },
  };
}
