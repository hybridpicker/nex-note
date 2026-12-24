import { presetShortcutLabel } from '@/src/score-input/keyboard-preset';

function isMacPlatform(platform: string | undefined) {
  return /\b(Mac|iPhone|iPad|iPod)/i.test(platform ?? '');
}

function browserPlatform() {
  if (typeof navigator === 'undefined') return undefined;
  return navigator.platform;
}

export function formatShortcutHint(shortcut: string, platform = browserPlatform()) {
  const commandLabel = isMacPlatform(platform) ? 'Cmd' : 'Ctrl';
  const optionLabel = isMacPlatform(platform) ? 'Option' : 'Alt';

  // Someone who works with the keys of another program is told those.
  return presetShortcutLabel(shortcut)
    .replace(/\bCmd\/Ctrl\b/g, commandLabel)
    .replace(/\bCtrl\/Cmd\b/g, commandLabel)
    .replace(/\bCmd\b/g, commandLabel)
    .replace(/\bOption\/Alt\b/g, optionLabel)
    .replace(/\bAlt\/Option\b/g, optionLabel)
    .replace(/\bOption\b/g, optionLabel);
}

const MAC_KEYS: Record<string, string> = { ctrl: '⌃', option: '⌥', alt: '⌥', shift: '⇧', cmd: '⌘' };

/** The keys as the menus of the platform write them: ⇧⌘S on a Mac, Ctrl+Shift+S elsewhere. */
export function shortcutLabel(shortcut: string, platform = browserPlatform()) {
  const hint = formatShortcutHint(shortcut, platform);
  if (!isMacPlatform(platform)) return hint;
  const keys = hint.split(/[+\s]+(?=\S)/);
  const held = Object.keys(MAC_KEYS).filter((name) => keys.some((key) => key.toLowerCase() === name));
  const rest = keys.filter((key) => !MAC_KEYS[key.toLowerCase()]);
  // Only a plain chord is written with signs; "Alt+1 / Alt+2" stays a sentence.
  return held.length > 0 && rest.length === 1 ? held.map((name) => MAC_KEYS[name]).join('') + rest[0] : hint;
}
