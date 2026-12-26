import { MaxFutureSeconds, MaxPastSeconds, MaxTimeoutMinutes, parseDurationSeconds } from './settings';
import type { NukeAction, NukeDefaults, NukeEnteredTokens, NukeParsedCommand } from './types';

interface Token {
  raw: string;
  quoted: boolean;
  regex: boolean;
}

const DurationTokenPattern = /^\d+[smhd]$/iu;
const WindowTokenPattern = /^(?:\d+[smhd]|0)(?::(?:\d+[smhd]|0))?$/iu;

function isNukeAction(value: string): value is NukeAction {
  return value === 'ban' || value === 'delete' || value === 'timeout';
}

function tokenizeInput(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    while (i < input.length && /\s/u.test(input[i]!)) i += 1;
    if (i >= input.length) break;

    const start = i;
    const ch = input[i]!;

    if (ch === '"' || ch === "'") {
      i += 1;
      let closed = false;
      while (i < input.length) {
        if (input[i] === '\\' && i + 1 < input.length) {
          i += 2;
          continue;
        }
        if (input[i] === ch) {
          i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) throw new Error('Close the quoted phrase.');
      tokens.push({ raw: input.slice(start, i), quoted: true, regex: false });
      continue;
    }

    if (ch === '/') {
      i += 1;
      let inClass = false;
      let closed = false;
      while (i < input.length) {
        const cur = input[i]!;
        if (cur === '\\' && i + 1 < input.length) {
          i += 2;
          continue;
        }
        if (cur === '[') inClass = true;
        else if (cur === ']') inClass = false;
        else if (cur === '/' && !inClass) {
          i += 1;
          while (i < input.length && /[a-z]/iu.test(input[i]!)) i += 1;
          closed = true;
          break;
        }
        i += 1;
      }
      if (!closed) throw new Error('Close the regex with /flags.');
      tokens.push({ raw: input.slice(start, i), quoted: false, regex: true });
      continue;
    }

    while (i < input.length && !/\s/u.test(input[i]!)) i += 1;
    tokens.push({ raw: input.slice(start, i), quoted: false, regex: false });
  }

  return tokens;
}

function unquote(raw: string): string {
  if (raw.length >= 2 && (raw[0] === '"' || raw[0] === "'") && raw[raw.length - 1] === raw[0]) {
    return raw.slice(1, -1).replace(/\\(["'\\])/gu, '$1');
  }
  return raw;
}

function isPlainWindow(token: Token | undefined): token is Token {
  return Boolean(token && !token.quoted && !token.regex && WindowTokenPattern.test(token.raw));
}

function parseTimeoutMinutes(raw: string): number {
  const seconds = parseDurationSeconds(raw);
  if (seconds === null || seconds < 60 || seconds > MaxTimeoutMinutes * 60 || seconds % 60 !== 0) {
    throw new Error('Timeouts must be whole minutes from 1m to 7d.');
  }
  return seconds / 60;
}

function parseTimeWindow(raw: string, defaults: NukeDefaults): { pastSeconds: number; futureSeconds: number } {
  const parts = raw.split(':');
  if (parts.length > 2) throw new Error('Use 5m or 5m:2m for past:future.');

  const past = parseDurationSeconds(parts[0]!);
  const future = parts.length === 2 ? parseDurationSeconds(parts[1]!) : defaults.futureSeconds;

  if (past === null || past > MaxPastSeconds || future === null || future > MaxFutureSeconds) {
    throw new Error('Time window limit: up to 30m past and 30m follow-up (use 0 to disable either side).');
  }
  return { pastSeconds: past, futureSeconds: future };
}

function parseActionToken(token: Token): { action: NukeAction; timeoutMinutes: number | null } | null {
  if (token.quoted || token.regex) return null;
  const lower = token.raw.toLowerCase();
  if (isNukeAction(lower)) return { action: lower, timeoutMinutes: null };
  if (DurationTokenPattern.test(lower)) return { action: 'timeout', timeoutMinutes: parseTimeoutMinutes(lower) };
  return null;
}

function parseSubcommand(trimmed: string): NukeParsedCommand | null {
  const match = /^(stop|cancel|clear|status|list|undo)(?=$|[\s#])/iu.exec(trimmed);
  if (!match) return null;

  const verb = match[1]!.toLowerCase();
  const suffix = trimmed.slice(verb.length);
  const id = suffix ? Number(/^\s+#?(\d+)$/u.exec(suffix)?.[1]) : null;
  if (id !== null && (!Number.isSafeInteger(id) || id < 1)) {
    throw new Error('Use a positive numeric ID or quote the phrase to search for it.');
  }
  if (verb === 'stop' || verb === 'cancel' || verb === 'clear') return { kind: 'stop', id, error: null };
  if (verb === 'status' || verb === 'list') return { kind: 'status', error: null };
  return { kind: 'undo', id, error: null };
}

function consumeActionAndTail(
  tokens: Token[],
  startIndex: number,
  defaults: NukeDefaults,
  entered: NukeEnteredTokens,
): { action: NukeAction; timeoutMinutes: number; pastSeconds: number; futureSeconds: number; reason: string } {
  let action = defaults.action;
  let timeoutMinutes = defaults.timeoutMinutes;
  let pastSeconds = defaults.pastSeconds;
  let futureSeconds = defaults.futureSeconds;
  let reason = defaults.reason;
  let cursor = startIndex;

  const parsedAction = tokens[cursor] ? parseActionToken(tokens[cursor]!) : null;
  if (parsedAction) {
    action = parsedAction.action;
    entered.action = tokens[cursor]!.raw;
    cursor += 1;
    if (parsedAction.timeoutMinutes !== null) {
      timeoutMinutes = parsedAction.timeoutMinutes;
    } else if (action === 'timeout' && tokens[cursor] && DurationTokenPattern.test(tokens[cursor]!.raw)) {
      timeoutMinutes = parseTimeoutMinutes(tokens[cursor]!.raw);
      entered.action = `${action} ${tokens[cursor]!.raw}`;
      cursor += 1;
    }
  }

  if (isPlainWindow(tokens[cursor])) {
    ({ pastSeconds, futureSeconds } = parseTimeWindow(tokens[cursor]!.raw, defaults));
    entered.time = tokens[cursor]!.raw;
    cursor += 1;
  } else if (
    !tokens[0]!.quoted &&
    !tokens[0]!.regex &&
    tokens.slice(cursor).some((token) => isNukeAction(token.raw.toLowerCase()) || DurationTokenPattern.test(token.raw))
  ) {
    throw new Error('Quote the phrase to separate it from the action and reason.');
  }

  if (cursor < tokens.length) {
    reason = tokens
      .slice(cursor)
      .map((token) => unquote(token.raw))
      .join(' ');
  }

  return { action, timeoutMinutes, pastSeconds, futureSeconds, reason };
}

/**
 * Supports 7TV-style syntax (`/nuke <pattern> [action] [past:future] [reason]`)
 * and action-first shorthand (`/nuke <action> <pattern> [past:future] [reason]`).
 */
export function parseNukeCommand(argumentsText: string, defaults: NukeDefaults): NukeParsedCommand {
  const entered: NukeEnteredTokens = { pattern: '', action: '', time: '' };

  try {
    const trimmed = argumentsText.trim();
    if (trimmed.length > 4096) throw new Error('The command is too long.');

    const subcommand = parseSubcommand(trimmed);
    if (subcommand) return subcommand;

    const tokens = tokenizeInput(trimmed);
    if (!tokens.length) throw new Error('Enter a phrase or /regex/i to nuke.');

    let action = defaults.action;
    let timeoutMinutes = defaults.timeoutMinutes;
    let pastSeconds = defaults.pastSeconds;
    let futureSeconds = defaults.futureSeconds;
    let reason = defaults.reason;
    let pattern = '';

    const leadingAction = parseActionToken(tokens[0]!);
    if (leadingAction) {
      // Action-first shorthand: /nuke ban <pattern> [past:future] [reason]
      action = leadingAction.action;
      entered.action = tokens[0]!.raw;
      let cursor = 1;
      if (leadingAction.timeoutMinutes !== null) {
        timeoutMinutes = leadingAction.timeoutMinutes;
      } else if (action === 'timeout' && tokens[cursor] && DurationTokenPattern.test(tokens[cursor]!.raw)) {
        timeoutMinutes = parseTimeoutMinutes(tokens[cursor]!.raw);
        entered.action = `${action} ${tokens[cursor]!.raw}`;
        cursor += 1;
      }

      const rest = tokens.slice(cursor);
      const first = rest[0];
      if (!first || (first.raw !== '0' && isPlainWindow(first))) {
        throw new Error('Enter a phrase or /regex/i after the action.');
      }
      const windowIndex = rest.findIndex(
        (token, index) => index > 0 && (token.raw !== '0' || index === rest.length - 1) && isPlainWindow(token),
      );
      const end = first.quoted || first.regex ? 1 : windowIndex < 0 ? rest.length : windowIndex;
      pattern = rest
        .slice(0, end)
        .map((token) => token.raw)
        .join(' ');
      let next = end;
      if (isPlainWindow(rest[next])) {
        ({ pastSeconds, futureSeconds } = parseTimeWindow(rest[next]!.raw, defaults));
        entered.time = rest[next]!.raw;
        next += 1;
      }
      if (next < rest.length) {
        reason = rest
          .slice(next)
          .map((token) => unquote(token.raw))
          .join(' ');
      }
    } else if (tokens[0]!.quoted || tokens[0]!.regex) {
      // 7TV quoted/regex pattern-first: /nuke /regex/i [action] [past:future] [reason]
      pattern = tokens[0]!.raw;
      ({ action, timeoutMinutes, pastSeconds, futureSeconds, reason } = consumeActionAndTail(
        tokens,
        1,
        defaults,
        entered,
      ));
    } else {
      // 7TV plain phrase pattern-first: /nuke something bad [action] [past:future] [reason]
      // The first explicit suffix ends the phrase. Action words after its window belong to the reason.
      const tailIndex = tokens.findIndex(
        (token, index) =>
          index > 0 &&
          (isNukeAction(token.raw.toLowerCase()) ||
            DurationTokenPattern.test(token.raw) ||
            (token.raw.includes(':') && isPlainWindow(token))),
      );
      if (tailIndex >= 1) {
        pattern = tokens
          .slice(0, tailIndex)
          .map((token) => token.raw)
          .join(' ');
        ({ action, timeoutMinutes, pastSeconds, futureSeconds, reason } = consumeActionAndTail(
          tokens,
          tailIndex,
          defaults,
          entered,
        ));
      } else {
        pattern = tokens.map((token) => token.raw).join(' ');
      }
    }

    entered.pattern = pattern;
    if (!pattern) throw new Error('Enter a phrase or /regex/i to nuke.');
    if (pastSeconds === 0 && futureSeconds === 0) {
      throw new Error('Past and follow-up windows cannot both be 0.');
    }
    if (reason.length > 200) throw new Error('Reasons can contain at most 200 characters.');

    return {
      kind: 'run',
      request: {
        action,
        timeoutMinutes,
        pattern,
        pastSeconds,
        futureSeconds,
        reason,
        protectRoles: defaults.protectRoles,
      },
      entered,
      error: null,
    };
  } catch (error) {
    return {
      kind: 'error',
      error: error instanceof Error ? error.message : 'Invalid nuke command.',
      entered,
    };
  }
}
