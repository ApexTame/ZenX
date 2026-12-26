import { MaxFutureSeconds, MaxPastSeconds, MaxTimeoutMinutes, parseDurationSeconds } from './settings';
import type { NukeAction, NukeDefaults, NukeEnteredTokens, NukeParsedCommand } from './types';

interface Token {
  raw: string;
  plain: boolean;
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
      tokens.push({ raw: input.slice(start, i), plain: false });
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
      tokens.push({ raw: input.slice(start, i), plain: false });
      continue;
    }

    while (i < input.length && !/\s/u.test(input[i]!)) i += 1;
    tokens.push({ raw: input.slice(start, i), plain: true });
  }

  return tokens;
}

export function unquote(raw: string): string {
  if (raw.length >= 2 && (raw[0] === '"' || raw[0] === "'") && raw[raw.length - 1] === raw[0]) {
    return raw.slice(1, -1).replace(/\\(["'\\])/gu, '$1');
  }
  return raw;
}

function isPlainWindow(token: Token | undefined): token is Token {
  return Boolean(token?.plain && WindowTokenPattern.test(token.raw));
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

  const past = parseDurationSeconds(parts[0]!);
  const future = parts.length === 2 ? parseDurationSeconds(parts[1]!) : defaults.futureSeconds;

  if (past === null || past > MaxPastSeconds || future === null || future > MaxFutureSeconds) {
    throw new Error('Time window limit: up to 30m past and 30m follow-up (use 0 to disable either side).');
  }
  return { pastSeconds: past, futureSeconds: future };
}

function isActionOrDuration(token: Token): boolean {
  return isNukeAction(token.raw.toLowerCase()) || DurationTokenPattern.test(token.raw);
}

function findPatternEnd(tokens: Token[], start: number): number {
  if (!tokens[start]!.plain) return start + 1;
  // The first explicit suffix ends the phrase. Action words after its window belong to the reason.
  for (let i = start + 1; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    if (start === 0) {
      if (isActionOrDuration(token) || (token.raw.includes(':') && isPlainWindow(token))) return i;
    } else if ((token.raw !== '0' || i === tokens.length - 1) && isPlainWindow(token)) {
      return i;
    }
  }
  return tokens.length;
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
  if (verb === 'stop' || verb === 'cancel' || verb === 'clear') return { kind: 'stop', id };
  if (verb === 'status' || verb === 'list') return { kind: 'status' };
  return { kind: 'undo', id };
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

    let { action, timeoutMinutes, pastSeconds, futureSeconds, reason } = defaults;

    const consumeAction = (index: number): number => {
      const token = tokens[index];
      if (!token?.plain) return index;
      const lower = token.raw.toLowerCase();
      if (isNukeAction(lower)) {
        action = lower;
        entered.action = token.raw;
        const duration = tokens[index + 1];
        if (action === 'timeout' && duration && DurationTokenPattern.test(duration.raw)) {
          timeoutMinutes = parseTimeoutMinutes(duration.raw);
          entered.action = `${action} ${duration.raw}`;
          return index + 2;
        }
      } else if (DurationTokenPattern.test(lower)) {
        action = 'timeout';
        timeoutMinutes = parseTimeoutMinutes(lower);
        entered.action = token.raw;
      } else {
        return index;
      }
      return index + 1;
    };

    const start = consumeAction(0);
    const actionFirst = start > 0;
    const first = tokens[start];
    if (!first || (actionFirst && first.raw !== '0' && isPlainWindow(first))) {
      throw new Error('Enter a phrase or /regex/i after the action.');
    }

    const end = findPatternEnd(tokens, start);
    const pattern = tokens
      .slice(start, end)
      .map((token) => token.raw)
      .join(' ');
    let cursor = actionFirst ? end : consumeAction(end);
    const windowToken = tokens[cursor];
    const hasWindow = isPlainWindow(windowToken);
    if (hasWindow) {
      ({ pastSeconds, futureSeconds } = parseTimeWindow(windowToken.raw, defaults));
      entered.time = windowToken.raw;
      cursor += 1;
    }
    if (cursor < tokens.length) {
      const tail = tokens.slice(cursor);
      if (!actionFirst && first.plain && !hasWindow && tail.some(isActionOrDuration)) {
        throw new Error('Quote the phrase to separate it from the action and reason.');
      }
      reason = tail.map((token) => unquote(token.raw)).join(' ');
    }

    entered.pattern = pattern;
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
    };
  } catch (error) {
    return {
      kind: 'error',
      error: error instanceof Error ? error.message : 'Invalid nuke command.',
      entered,
    };
  }
}
