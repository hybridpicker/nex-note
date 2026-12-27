'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import MenuIcon, { commandIcon } from '@/components/MenuIcon';
import { useI18n } from '@/lib/i18n';
import { commandSynonyms, plainLetters } from '@/lib/command-synonyms';
import { formatShortcutHint, shortcutLabel } from '@/lib/shortcut-hints';
import OwnKeyButton from '@/components/OwnKeyButton';
import { getOwnKeys, isCapturingKey, ownKeysFile, readOwnKeysFile, setOwnKeys } from '@/src/score-input/own-keys';
import { deliverFile } from '@/lib/deliver-file';

export interface CommandCenterAction {
  id: string;
  title: string;
  description?: string;
  group: string;
  keywords?: string[];
  shortcut?: string;
  /** Set when somebody chose the key. */
  ownKey?: string;
  literalKey?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onRun: () => void;
}

interface Props {
  open: boolean;
  actions: CommandCenterAction[];
  onClose: () => void;
  onSubmitQuery?: (query: string) => boolean;
  /** The list of keys: actions with a key, or any that is searched for, and each key can be changed. */
  shortcutsOnly?: boolean;
}

const INERTED_ATTR = 'data-command-center-inerted';
const PREV_ARIA_HIDDEN_ATTR = 'data-command-center-prev-aria-hidden';
const PREV_INERT_ATTR = 'data-command-center-prev-inert';
const ABSENT_ATTR_VALUE = '__absent__';

function restoreCommandCenterInertedElements(root?: ParentNode) {
  const searchRoot = root ?? (typeof document === 'undefined' ? null : document);
  if (!searchRoot) return;
  searchRoot.querySelectorAll<HTMLElement>(`[${INERTED_ATTR}="true"]`).forEach((element) => {
    const previousAriaHidden = element.getAttribute(PREV_ARIA_HIDDEN_ATTR);
    const previousInert = element.getAttribute(PREV_INERT_ATTR);

    if (previousAriaHidden === ABSENT_ATTR_VALUE || previousAriaHidden === null) {
      element.removeAttribute('aria-hidden');
    } else {
      element.setAttribute('aria-hidden', previousAriaHidden);
    }
    element.inert = previousInert === 'true';
    element.removeAttribute(INERTED_ATTR);
    element.removeAttribute(PREV_ARIA_HIDDEN_ATTR);
    element.removeAttribute(PREV_INERT_ATTR);
  });
}

const KEYCAP = 'inline-flex items-center justify-center rounded-md border border-nex-border bg-white font-sans text-xs font-medium text-slate-600';
const normalize = plainLetters;

function matchesQuery(action: CommandCenterAction, query: string, otherNames = true) {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = normalize([
    action.title,
    action.description ?? '',
    action.disabledReason ?? '',
    action.group,
    action.keywords?.join(' ') ?? '',
    otherNames ? commandSynonyms(action.id) : '',
    action.shortcut ?? '',
  ].join(' '));

  return tokens.every((token) => haystack.includes(token));
}

function keepGroupsContiguous(actions: CommandCenterAction[]) {
  const groups: Array<{ group: string; actions: CommandCenterAction[] }> = [];
  const groupsByName = new Map<string, CommandCenterAction[]>();

  for (const action of actions) {
    let groupActions = groupsByName.get(action.group);
    if (!groupActions) {
      groupActions = [];
      groupsByName.set(action.group, groupActions);
      groups.push({ group: action.group, actions: groupActions });
    }
    groupActions.push(action);
  }

  return groups.flatMap((group) => [
    ...group.actions.filter((action) => !action.disabled),
    ...group.actions.filter((action) => action.disabled),
  ]);
}

function firstRunnableIndex(actions: CommandCenterAction[]) {
  const index = actions.findIndex((action) => !action.disabled);
  return index >= 0 ? index : 0;
}

function lastRunnableIndex(actions: CommandCenterAction[]) {
  for (let index = actions.length - 1; index >= 0; index -= 1) {
    if (!actions[index].disabled) return index;
  }
  return Math.max(actions.length - 1, 0);
}

function moveRunnableIndex(actions: CommandCenterAction[], currentIndex: number, direction: 1 | -1) {
  if (actions.length === 0) return 0;
  const clampedIndex = Math.min(Math.max(currentIndex, 0), actions.length - 1);
  const hasRunnableAction = actions.some((action) => !action.disabled);

  if (!hasRunnableAction) {
    return Math.min(Math.max(clampedIndex + direction, 0), actions.length - 1);
  }

  for (
    let index = clampedIndex + direction;
    index >= 0 && index < actions.length;
    index += direction
  ) {
    if (!actions[index].disabled) return index;
  }

  return clampedIndex;
}

function buildActionAssistiveLabel(action: CommandCenterAction, disabledLabel: string) {
  const parts = [action.title];
  if (action.shortcut) {
    parts.push(formatShortcutHint(action.shortcut, undefined, action.literalKey));
  }
  if (action.disabled && action.disabledReason) {
    parts.push(`${disabledLabel}: ${action.disabledReason}`);
  } else if (action.description) {
    parts.push(action.description);
  }
  return parts.join(' - ');
}

/**
 * Begins anew with every opening. An effect that empties the field afterwards would take away what
 * somebody types at once, and Enter would run the wrong command.
 */
export default function CommandCenter(props: Props) {
  return props.open ? <OpenCommandCenter {...props} /> : null;
}

function OpenCommandCenter({ open, actions, onClose, onSubmitQuery, shortcutsOnly = false }: Props) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [fileProblem, setFileProblem] = useState(false);
  const hasOwnKeys = Object.keys(getOwnKeys()).length > 0;
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const filteredActions = useMemo(() => {
    const visible = actions.filter((action) => (
      (!shortcutsOnly || action.shortcut || query.trim()) && matchesQuery(action, query)
    ));
    // The command of exactly that name comes first, then one that begins with it, then one that contains it, and its group with it:
    // Enter runs the first one.
    const wanted = normalize(query);
    const named = (action: CommandCenterAction) => Boolean(wanted) && normalize(action.title).startsWith(wanted) && !action.disabled;
    // What is found only under the name of another program comes last.
    const rank = (action: CommandCenterAction) => {
      if (wanted && normalize(action.title) === wanted && !action.disabled) return 0;
      if (named(action)) return 1;
      if (wanted && normalize(action.title).includes(wanted) && !action.disabled) return 2;
      return matchesQuery(action, query, false) ? 3 : 4;
    };
    return keepGroupsContiguous([0, 1, 2, 3, 4].flatMap((place) => visible.filter((action) => rank(action) === place)));
  }, [actions, query, shortcutsOnly]);

  useLayoutEffect(() => {
    returnFocusRef.current = typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    inputRef.current?.focus?.();
    // A menu that closes at the same time takes the focus back once more.
    const timer = window.setTimeout(() => inputRef.current?.focus?.(), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    restoreCommandCenterInertedElements();
    if (!open) return;
    const dialog = dialogRef.current;
    const parent = dialog?.parentElement;
    if (!dialog || !parent) return;

    const changedSiblings = Array.from(parent.children)
      .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== dialog)
      .map((element) => ({ element }));

    for (const { element } of changedSiblings) {
      element.setAttribute(PREV_ARIA_HIDDEN_ATTR, element.getAttribute('aria-hidden') ?? ABSENT_ATTR_VALUE);
      element.setAttribute(PREV_INERT_ATTR, String(element.inert));
      element.setAttribute(INERTED_ATTR, 'true');
      element.setAttribute('aria-hidden', 'true');
      element.inert = true;
    }

    return () => {
      restoreCommandCenterInertedElements(parent);
    };
  }, [open]);

  // Escape closes the palette even when focus has not reached the search field yet (the field is
  // focused from a timer, which a busy main thread can delay) or is on a button: the global note
  // editor shortcut handler consumes Escape in that case and the field's own handler never runs.
  useEffect(() => {
    if (!open || typeof window.addEventListener !== 'function') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.target === inputRef.current || isCapturingKey()) return;
      event.preventDefault();
      const returnTarget = returnFocusRef.current;
      onClose();
      window.setTimeout(() => {
        if (returnTarget && document.contains(returnTarget)) returnTarget.focus();
      }, 0);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex((index) => {
      if (filteredActions.length === 0) return 0;
      const clampedIndex = Math.min(index, filteredActions.length - 1);
      return filteredActions[clampedIndex]?.disabled ? firstRunnableIndex(filteredActions) : clampedIndex;
    });
  }, [filteredActions, open]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const element = document.getElementById(`command-center-action-${activeIndex}`);
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  if (!open) return null;

  const closeAndRestoreFocus = () => {
    const returnTarget = returnFocusRef.current;
    onClose();
    window.setTimeout(() => {
      if (returnTarget && typeof document !== 'undefined' && document.contains(returnTarget)) {
        returnTarget.focus();
      }
    }, 0);
  };

  const runAction = (action: CommandCenterAction | undefined) => {
    if (!action || action.disabled) return;
    action.onRun();
    onClose();
  };

  const groupedActions = filteredActions.reduce<Array<{ group: string; actions: CommandCenterAction[] }>>((groups, action) => {
    const current = groups[groups.length - 1];
    if (current?.group === action.group) {
      current.actions.push(action);
      return groups;
    }
    groups.push({ group: action.group, actions: [action] });
    return groups;
  }, []);

  let actionOffset = 0;

  return (
    <div ref={dialogRef} className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/25 px-4 pt-[10vh]" role="dialog" aria-modal="true" data-command-center>
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_90px_-24px_rgba(15,23,42,0.45)]">
        <div className="flex items-center gap-3 border-b border-nex-border p-4">
          <div className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-nex-accent bg-white px-3 ring-1 ring-nex-accent">
            <svg className="h-4 w-4 shrink-0 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14z" />
            </svg>
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault();
                  closeAndRestoreFocus();
                  return;
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setActiveIndex((index) => moveRunnableIndex(filteredActions, index, 1));
                  return;
                }
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setActiveIndex((index) => moveRunnableIndex(filteredActions, index, -1));
                  return;
                }
                if (event.key === 'Home') {
                  event.preventDefault();
                  setActiveIndex(firstRunnableIndex(filteredActions));
                  return;
                }
                if (event.key === 'End') {
                  event.preventDefault();
                  setActiveIndex(lastRunnableIndex(filteredActions));
                  return;
                }
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (onSubmitQuery?.(query)) {
                    onClose();
                    return;
                  }
                  runAction(filteredActions[activeIndex]);
                }
              }}
              placeholder={shortcutsOnly ? t('command.shortcuts.placeholder') : t('command.placeholder')}
              aria-label={shortcutsOnly ? t('command.shortcuts.title') : undefined}
              className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-slate-900 !outline-none placeholder:text-slate-600"
            />
          </div>
          <button type="button" tabIndex={-1} aria-label={t('panel.close')} onClick={closeAndRestoreFocus} className={`${KEYCAP} h-11 px-3`}>esc</button>
        </div>

        <div className="max-h-[58vh] overflow-auto p-2">
          {filteredActions.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-slate-600">{t('command.noMatches')}</div>
          ) : groupedActions.map((group) => {
            const start = actionOffset;
            actionOffset += group.actions.length;
            return (
              <section key={group.group} className="py-1">
                <p className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">{group.group}</p>
                <div className="space-y-1">
                  {group.actions.map((action, index) => {
                    const absoluteIndex = start + index;
                    const active = absoluteIndex === activeIndex;
                    const assistiveLabel = buildActionAssistiveLabel(action, t('command.disabledLabel'));
                    const detail = action.disabled && action.disabledReason && !shortcutsOnly
                      ? `${t('command.disabledLabel')}: ${action.disabledReason}`
                      : action.description;
                    const row = (
                      <button
                        key={action.id}
                        id={`command-center-action-${absoluteIndex}`}
                        type="button"
                        disabled={action.disabled}
                        aria-disabled={action.disabled || undefined}
                        aria-label={assistiveLabel}
                        title={assistiveLabel}
                        onPointerMove={() => {
                          if (activeIndex !== absoluteIndex && !action.disabled) setActiveIndex(absoluteIndex);
                        }}
                        onClick={() => runAction(action)}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                          action.disabled
                            ? shortcutsOnly ? 'cursor-default text-slate-700' : 'cursor-not-allowed opacity-40'
                            : active
                              ? 'bg-nex-accent-muted text-nex-ink'
                              : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <MenuIcon name={commandIcon(action.id)} className={`h-5 w-5 ${active && !action.disabled ? 'text-nex-accent' : ''}`} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{action.title}</span>
                          {detail && (
                            <span className={`block truncate text-xs text-slate-600`}>
                              {detail}
                            </span>
                          )}
                        </span>
                        {action.disabled && action.disabledReason && !shortcutsOnly && (
                          <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            {t('command.disabledPill')}
                          </span>
                        )}
                        {action.shortcut && !shortcutsOnly && (
                          <kbd className={`shrink-0 rounded-md border border-nex-border bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-600`}>
                            {shortcutLabel(action.shortcut, undefined, action.literalKey)}
                          </kbd>
                        )}
                        {active && !action.disabled && <kbd aria-hidden className={`${KEYCAP} h-7 w-8`}>↵</kbd>}
                      </button>
                    );
                    return shortcutsOnly
                      ? <div key={action.id} className="flex items-center gap-2 pr-2">{row}<OwnKeyButton command={action} commands={actions} /></div>
                      : row;
                  })}
                </div>
              </section>
            );
          })}
        </div>
        {shortcutsOnly && (
          <div className="flex flex-wrap items-center gap-2 border-t border-nex-border px-5 py-3 text-xs text-slate-600">
            <span className="min-w-0 flex-1">{fileProblem ? t('ownKeys.badFile') : t('ownKeys.hint')}</span>
            {hasOwnKeys && <button type="button" className="nex-panel-button px-3" onClick={() => setOwnKeys({})}>{t('ownKeys.resetAll')}</button>}
            {hasOwnKeys && <button type="button" className="nex-panel-button px-3" onClick={() => { void deliverFile(new Blob([ownKeysFile(getOwnKeys())], { type: 'application/json' }), 'nex-note-keys.json'); }}>{t('ownKeys.export')}</button>}
            <label className="nex-panel-button inline-flex cursor-pointer items-center px-3">{t('ownKeys.import')}
              <input type="file" accept="application/json,.json" className="sr-only" data-testid="own-keys-file" onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                void file?.text().then((text) => {
                  const keys = readOwnKeysFile(text);
                  setFileProblem(!keys);
                  if (keys) setOwnKeys(keys);
                });
              }} />
            </label>
          </div>
        )}
        <div className="flex items-center justify-between gap-4 border-t border-nex-border px-5 py-3 text-sm text-slate-600 max-sm:hidden" aria-hidden>
          <span className="flex items-center gap-1.5"><kbd className={`${KEYCAP} h-7 w-7`}>↑</kbd><kbd className={`${KEYCAP} mr-1.5 h-7 w-7`}>↓</kbd>{t('command.hint.select')}</span>
          <span className="flex items-center gap-3"><kbd className={`${KEYCAP} h-7 w-8`}>↵</kbd>{t('command.hint.run')}</span>
          <span className="flex items-center gap-3"><kbd className={`${KEYCAP} h-7 px-2`}>esc</kbd>{t('panel.close')}</span>
        </div>
      </div>
    </div>
  );
}
