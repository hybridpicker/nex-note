import type { BaseTimedEvent } from './model/types';

/**
 * What of the kept MusicXML the later part of a divided note still is: its drum, its notehead and its cue size.
 * Fingerings and ornaments stand at the first part only.
 */
export function continuedXml(xml: BaseTimedEvent['preservedXml']): BaseTimedEvent['preservedXml'] {
  const only = (fragments: string[] | undefined, tag: string) => (fragments ?? []).filter((fragment) => new RegExp(`^\\s*<${tag}[\\s>/]`).test(fragment));
  const [beforePitch, afterDuration, afterType] = [only(xml?.beforePitch, 'cue'), only(xml?.afterDuration, 'instrument'), only(xml?.afterType, 'notehead')];
  const attributes = xml?.attributes;
  if (!beforePitch.length && !afterDuration.length && !afterType.length && !attributes) return undefined;
  return {
    ...(beforePitch.length ? { beforePitch } : {}), ...(afterDuration.length ? { afterDuration } : {}), ...(afterType.length ? { afterType } : {}),
    ...(attributes ? { attributes } : {}),
  };
}

/** Whether a note carries nothing of its own that joining it to the note before would lose. */
export function continues(event: BaseTimedEvent, before: BaseTimedEvent) {
  const own = event.preservedXml;
  if (!own?.beforePitch?.length && !own?.afterType?.length && !own?.notationChildren?.length) return true;
  const plain = (xml: BaseTimedEvent['preservedXml']) => JSON.stringify([xml?.beforePitch ?? [], xml?.afterType ?? [], xml?.notationChildren ?? []]);
  return plain(own) === plain(continuedXml(before.preservedXml));
}
