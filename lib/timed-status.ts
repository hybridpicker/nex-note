/**
 * Clears a status message after it could be read. The time counts only while the page answers: a
 * drawing that blocks it for seconds must not use up the message before anyone has seen it. Nor does
 * it count while `isCovered` says that another message stands in its place.
 */
export function clearAfterReading(
  clear: () => void,
  visibleMs: number,
  { tickMs = 100, isCovered = () => false }: { tickMs?: number; isCovered?: () => boolean } = {},
): () => void {
  let left = Math.max(1, Math.ceil(visibleMs / tickMs));
  let timer = setTimeout(tick, tickMs);
  let wasCovered = false;
  function tick() {
    const covered = isCovered();
    // A tick in which the message came into view was not all seen.
    if (!covered && !wasCovered) left -= 1;
    wasCovered = covered;
    if (left <= 0) clear();
    else timer = setTimeout(tick, tickMs);
  }
  return () => clearTimeout(timer);
}
