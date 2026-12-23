import type { PartGroup } from '@/src/score-core/model/types';

interface XmlNode { nodeType: number; childNodes: ArrayLike<unknown> }
interface XmlTag extends XmlNode { tagName: string; textContent: string | null; getAttribute(name: string): string | null }

const childTags = (node: XmlNode | null | undefined) => Array.from(node?.childNodes ?? []).filter((child): child is XmlTag => (child as XmlTag).nodeType === 1);
const SYMBOLS = ['bracket', 'brace', 'line', 'square'] as const;

/** Brackets and braces of the part list, outer ones first. */
export function readPartGroups(doc: { getElementsByTagName(name: string): ArrayLike<unknown> }): PartGroup[] {
  const list = doc.getElementsByTagName('part-list')[0] as XmlNode | undefined;
  const open = new Map<string, PartGroup>();
  const groups: PartGroup[] = [];
  let lastPart = '';
  for (const child of childTags(list)) {
    if (child.tagName === 'score-part') {
      lastPart = child.getAttribute('id') ?? '';
      for (const group of open.values()) group.startPartId ||= lastPart;
    } else if (child.tagName === 'part-group') {
      const number = child.getAttribute('number') ?? '1';
      if (child.getAttribute('type') === 'stop') {
        const group = open.get(number);
        if (group?.startPartId) group.endPartId = lastPart;
        open.delete(number);
        continue;
      }
      const text = (tag: string) => childTags(child).find((entry) => entry.tagName === tag)?.textContent?.trim();
      const symbol = SYMBOLS.find((entry) => entry === text('group-symbol'));
      const barline = text('group-barline');
      const group: PartGroup = {
        startPartId: '', endPartId: '',
        ...(symbol ? { symbol } : {}), ...(barline ? { barlines: barline === 'yes' } : {}),
        ...(text('group-name') ? { name: text('group-name') } : {}), ...(text('group-abbreviation') ? { abbreviation: text('group-abbreviation') } : {}),
      };
      open.set(number, group);
      groups.push(group);
    }
  }
  return groups.filter((group) => group.startPartId && group.endPartId);
}
