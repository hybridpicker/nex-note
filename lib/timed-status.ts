/**
 * Clears a status message after it could be read. The time counts only while the page answers: a
 * drawing that blocks it for seconds must not use up the message before anyone has seen it.
 */
export function clearAfterReading(clear: () => void, visibleMs: number, tickMs = 100): () => void {
  let left = Math.max(1, Math.ceil(visibleMs / tickMs));
  let timer = setTimeout(tick, tickMs);
  function tick() {
    left -= 1;
    if (left <= 0) clear();
    else timer = setTimeout(tick, tickMs);
  }
  return () => clearTimeout(timer);
}
