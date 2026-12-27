const frozen = new WeakSet<object>();

/**
 * Locks a document with everything in it, so that code which changes it in place throws. The history hands
 * its states back without copying them; a changed one would come back wrong after an undo.
 */
export function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || frozen.has(value)) return value;
  frozen.add(value);
  if (!(value instanceof Set) && !(value instanceof Map)) Object.freeze(value);
  Object.values(value).forEach(deepFreeze);
  return value;
}
