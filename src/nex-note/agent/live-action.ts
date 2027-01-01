/** What an agent can do in an open window besides editing: each is one tool of the agent interface. */
export const WINDOW_ACTIONS = [
  'list_library',
  'open_library_score',
  'create_score',
  'list_recordings',
  'write_down_recording',
  'copy_score',
  'save_score',
  'export_file',
  'control_playback',
  'show_in_score',
  'see_page',
  'undo_last_change',
] as const;
export type WindowActionName = (typeof WINDOW_ACTIONS)[number];

/** The actions that need no open score. The others name the score they are meant for. */
export const ACTIONS_WITHOUT_SCORE: readonly WindowActionName[] = ['list_library', 'open_library_score', 'create_score', 'list_recordings', 'write_down_recording'];

export interface LiveAction {
  id: string;
  action: WindowActionName;
  args: Record<string, unknown>;
  /** The score the action is meant for; the window refuses it when it has another one by then. */
  scoreKey?: string;
}

export type LiveActionAnswer =
  | { status: 'done'; result: Record<string, unknown> }
  | { status: 'refused'; reason: string };

/** Something the agent is to be told in these words. */
export class ActionRefused extends Error {}

export const isWindowAction = (name: unknown): name is WindowActionName => WINDOW_ACTIONS.includes(name as WindowActionName);

export function textArg(args: Record<string, unknown>, name: string, longest = 200) {
  const value = args[name];
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new ActionRefused(`${name} must be a text.`);
  return value.trim().slice(0, longest);
}

export function numberArg(args: Record<string, unknown>, name: string, from: number, to: number) {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < from || value > to) {
    throw new ActionRefused(`${name} must be a number from ${from} to ${to}.`);
  }
  return value;
}

export function choiceArg<Choice extends string>(args: Record<string, unknown>, name: string, choices: readonly Choice[]) {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (!choices.includes(value as Choice)) throw new ActionRefused(`${name} must be one of: ${choices.join(', ')}.`);
  return value as Choice;
}
