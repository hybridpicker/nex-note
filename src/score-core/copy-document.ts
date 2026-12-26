/**
 * A deep copy of a score document or a part of it: plain objects, lists and sets. Every edit copies the
 * document, and `structuredClone` takes more than three times as long. Anything else goes there.
 */
export function copyDocument<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) {
    const copy = new Array(value.length);
    for (let index = 0; index < value.length; index += 1) copy[index] = copyDocument(value[index]);
    return copy as T;
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    if (value instanceof Set) return new Set([...value].map(copyDocument)) as T;
    return structuredClone(value);
  }
  const copy: Record<string, unknown> = {};
  for (const key in value) copy[key] = copyDocument((value as Record<string, unknown>)[key]);
  return copy as T;
}
