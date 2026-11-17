export type NukeAction = 'ban' | 'delete' | 'timeout';

export interface NukeDefaults {
  action: NukeAction;
  minutes: number;
  future: number;
}

export interface NukeRequest {
  action: NukeAction;
  minutes: number;
  pattern: string;
  past: number;
  future: number;
  reason: string;
}

export interface NukeInput {
  request: NukeRequest;
  entered: { action: string; duration: string; pattern: string; time: string };
  error: string | null;
}

const DURATION_PATTERN = /^\d+[smhd]$/iu;
const WINDOW_ERROR = 'Use 5m or 5m:2m. Maximum past 15m, future 10m; 0 disables either side.';

export function isNukeAction(value: string): value is NukeAction {
  return value === 'ban' || value === 'delete' || value === 'timeout';
}

export function durationSeconds(text: string): number | null {
  if (text === '0') return 0;

  const match = text.match(/^(\d+)([smhd])$/iu);
  if (!match) return null;

  let multiplier = 1;
  switch (match[2].toLowerCase()) {
    case 'm':
      multiplier = 60;
      break;
    case 'h':
      multiplier = 3600;
      break;
    case 'd':
      multiplier = 86400;
      break;
  }

  const seconds = Number(match[1]) * multiplier;
  return Number.isSafeInteger(seconds) ? seconds : null;
}

function takeToken(text: string) {
  const match = text.match(/^(\S+)(?:\s+([\s\S]*))?$/u);
  return { token: match?.[1] ?? '', remaining: match?.[2] ?? '' };
}

function timeoutMinutes(text: string): number {
  const seconds = durationSeconds(text);
  if (seconds === null || seconds < 60 || seconds > 604800 || seconds % 60 !== 0) {
    throw new Error('Timeouts must be whole minutes from 1m to 7d.');
  }
  return seconds / 60;
}

function readAction(text: string, input: NukeInput): string {
  const first = takeToken(text);
  const action = first.token.toLowerCase();

  if (isNukeAction(action)) {
    input.entered.action = action;
    input.request.action = action;

    const duration = takeToken(first.remaining);
    if (action === 'timeout' && DURATION_PATTERN.test(duration.token)) {
      input.entered.duration = duration.token;
      input.request.minutes = timeoutMinutes(duration.token);
      return duration.remaining;
    }
    return first.remaining;
  }

  if (DURATION_PATTERN.test(action)) {
    input.entered.action = action;
    input.entered.duration = action;
    input.request.minutes = timeoutMinutes(action);
    input.request.action = 'timeout';
    return first.remaining;
  }

  const incompleteAction = ['ban', 'delete', 'timeout'].some((name) => name.startsWith(action));
  if (action && !first.remaining && incompleteAction) {
    input.entered.action = action;
    throw new Error('Complete the action, then enter a pattern.');
  }
  return text;
}

function findPatternEnd(text: string): number {
  const delimiter = text[0];
  if (delimiter !== '/' && delimiter !== '"' && delimiter !== "'") return -1;

  let inCharacterClass = false;
  for (let index = 1; index < text.length; index += 1) {
    const character = text[index];
    if (character === '\\') {
      index += 1;
      continue;
    }
    if (delimiter === '/' && character === '[') {
      inCharacterClass = true;
    } else if (delimiter === '/' && character === ']') {
      inCharacterClass = false;
    } else if (character === delimiter && !inCharacterClass) {
      let end = index + 1;
      if (delimiter === '/') {
        while (end < text.length && /[a-z]/iu.test(text[end])) end += 1;
      }
      return end;
    }
  }
  throw new Error(delimiter === '/' ? 'Close the regex with /flags.' : 'Close the quoted phrase.');
}

function readPattern(text: string) {
  const end = findPatternEnd(text);
  if (end >= 0) {
    return { pattern: text.slice(0, end), remaining: text.slice(end).trim() };
  }

  // A time value within an unquoted phrase is text; only the final token is a window.
  const trailingWindow = text.match(/^([\s\S]*\S)\s+((?:\d+[smhd]|0)(?::\S*)?)$/iu);
  if (trailingWindow) {
    return { pattern: trailingWindow[1], remaining: trailingWindow[2] };
  }
  return { pattern: text, remaining: '' };
}

function readWindowAndReason(text: string, input: NukeInput): void {
  const { token, remaining } = takeToken(text);
  input.entered.time = token;

  const bounds = token.split(':');
  const past = durationSeconds(bounds[0]);
  const future = bounds.length === 2 ? durationSeconds(bounds[1]) : input.request.future;
  if (bounds.length > 2 || past === null || past > 900 || future === null || future > 600) {
    throw new Error(WINDOW_ERROR);
  }

  input.request.past = past;
  input.request.future = future;
  input.request.reason = remaining.replace(/^(['"])([\s\S]*)\1$/u, '$2');
  if (input.request.reason.length > 200) {
    throw new Error('Reasons can contain at most 200 characters.');
  }
}

export function readNukeInput(text: string, defaults: NukeDefaults): NukeInput {
  const input: NukeInput = {
    request: {
      action: defaults.action,
      minutes: defaults.minutes,
      pattern: '',
      past: 900,
      future: defaults.future,
      reason: '',
    },
    entered: { action: '', duration: '', pattern: '', time: '' },
    error: null,
  };

  try {
    const trimmed = text.trim();
    if (trimmed.length > 4096) throw new Error('The command is too long.');

    const remaining = readAction(trimmed, input);
    if (!remaining) throw new Error('Enter a phrase or /regex/flags.');
    if (remaining.startsWith('--')) throw new Error('Use /nuke <action> <pattern> [past:future].');

    const { pattern, remaining: windowAndReason } = readPattern(remaining);
    input.request.pattern = pattern;
    input.entered.pattern = pattern;

    if (windowAndReason) readWindowAndReason(windowAndReason, input);
    if (!pattern) throw new Error('Enter a phrase or /regex/flags.');
  } catch (error) {
    input.error = error instanceof Error ? error.message : 'Invalid nuke command.';
  }
  return input;
}
