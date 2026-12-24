/** Tells two states of a score apart, or two scores of one name; it is no protection against intent. */
export function scoreFingerprint(xml: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < xml.length; index += 1) hash = Math.imul(hash ^ xml.charCodeAt(index), 0x01000193);
  return `${xml.length}:${(hash >>> 0).toString(36)}`;
}
