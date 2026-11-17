import type { ChatMessage } from '~/types/chat';
import { isLinearFormatRegex } from '~/modules/custom-commands/commands/regex/regexFormat';

export type NukeAction = 'delete' | 'timeout' | 'ban';

export interface NukeDefaults {
  action: NukeAction;
  timeoutMinutes: number;
  pastSeconds: number;
  watchSeconds: number;
}

export interface NukeArguments extends NukeDefaults {
  pattern: string;
  target: 'message' | 'username';
  mode: 'contains' | 'exact' | 'word';
  normalize: boolean;
}

export const NUKE_HISTORY_SECONDS = 15 * 60;
const MAX_TIMEOUT_SECONDS = 7 * 24 * 60 * 60;
const MAX_WATCH_SECONDS = 10 * 60;
const MAX_TEXT_LENGTH = 2000;
const MAX_PATTERN_LENGTH = 256;
const HOMOGLYPHS: Record<string, string> = {
  а: 'a',
  α: 'a',
  с: 'c',
  ϲ: 'c',
  е: 'e',
  ε: 'e',
  о: 'o',
  ο: 'o',
  р: 'p',
  ρ: 'p',
  х: 'x',
  χ: 'x',
  у: 'y',
  і: 'i',
  ι: 'i',
  ј: 'j',
  ѕ: 's',
  ԁ: 'd',
  һ: 'h',
  к: 'k',
  κ: 'k',
  м: 'm',
  т: 't',
  τ: 't',
  ν: 'v',
  ѵ: 'v',
  ζ: 'z',
};

/** Literal matching folds common evasion characters; --raw preserves the original text. */
export function normalizeNukeText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\u034F|[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu, '')
    .replace(/[аαсϲеεоοрρхχуіιјѕԁһкκмтτνѵζ]/gu, (character) => HOMOGLYPHS[character])
    .replace(/\s+/gu, ' ')
    .trim();
}

export function parseNukeDuration(value: string): number | null {
  const match = value.match(/^(\d+)(s|m|h|d)$/iu);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multiplier = unit === 'd' ? 86400 : unit === 'h' ? 3600 : unit === 'm' ? 60 : 1;
  const seconds = amount * multiplier;
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}

function timeoutMinutes(value: string): number {
  const seconds = /^\d+$/u.test(value) ? parseNukeDuration(`${value}m`) : parseNukeDuration(value);
  if (seconds === null || seconds < 60 || seconds % 60 !== 0 || seconds > MAX_TIMEOUT_SECONDS)
    throw new Error('Kick timeouts must be whole minutes from 1m to 7d.');
  return seconds / 60;
}

export function parseNukeArguments(value: string, defaults: NukeDefaults): NukeArguments {
  let rest = value.trim();
  const result: NukeArguments = {
    ...defaults,
    pattern: '',
    target: 'message',
    mode: 'contains',
    normalize: true,
  };
  const action = rest.match(/^(delete|ban|timeout)(?:\s+|$)/iu);
  if (action) {
    result.action = action[1].toLowerCase() as NukeAction;
    rest = rest.slice(action[0].length).trimStart();
    if (result.action === 'timeout') {
      const first = rest.match(/^(\S+)(?:\s+|$)/u);
      if (first && (/^\d/u.test(first[1]) || /^[+-]\d/u.test(first[1]))) {
        result.timeoutMinutes = timeoutMinutes(first[1]);
        rest = rest.slice(first[0].length).trimStart();
      }
    }
  }

  const seen = new Set<string>();
  while (rest.startsWith('--')) {
    const option = rest.match(/^(--[\w-]+)(?:\s+|$)/u);
    if (!option) throw new Error('Put flags before the pattern. Quote a literal phrase that starts with --.');
    const flag = option[1].toLowerCase();
    if (seen.has(flag)) throw new Error(`Use ${flag} only once.`);
    seen.add(flag);
    rest = rest.slice(option[0].length).trimStart();
    if (flag === '--user') result.target = 'username';
    else if (flag === '--raw') result.normalize = false;
    else if (flag === '--exact' || flag === '--word') {
      if (seen.has('--exact') && seen.has('--word')) throw new Error('Choose either --exact or --word.');
      result.mode = flag === '--exact' ? 'exact' : 'word';
    } else if (flag === '--past' || flag === '--watch') {
      const duration = rest.match(/^(\S+)(?:\s+|$)/u);
      const seconds =
        duration && /^(?:0|0s)$/iu.test(duration[1]) ? 0 : duration ? parseNukeDuration(duration[1]) : null;
      const maximum = flag === '--watch' ? MAX_WATCH_SECONDS : NUKE_HISTORY_SECONDS;
      if (seconds === null || seconds > maximum)
        throw new Error(`${flag} needs a duration such as 30s or 5m (maximum ${flag === '--watch' ? '10m' : '15m'}).`);
      if (flag === '--past') result.pastSeconds = seconds;
      else result.watchSeconds = seconds;
      rest = rest.slice(duration![0].length).trimStart();
    } else throw new Error(`Unknown flag ${flag}. Use /help nuke for supported flags.`);
  }
  if (!rest) throw new Error('Enter a phrase or /regex/flags. Use /help nuke for examples.');
  result.pattern = rest;
  // Reject invalid patterns before any moderation is queued.
  createNukeMatcher(result);
  return result;
}

function safeRegex(pattern: string): RegExp {
  const parts = pattern.match(/^\/([\s\S]+)\/([a-z]*)$/iu);
  if (!parts) throw new Error('Use /pattern/flags for regex, or quote a literal phrase that starts with /.');
  const [, source, flags] = parts;
  if (source.length > MAX_PATTERN_LENGTH) throw new Error('Regex patterns can contain at most 256 characters.');
  if (!/^[gimsu]*$/u.test(flags) || new Set(flags).size !== flags.length)
    throw new Error('Supported regex flags are i, m, s, u and g, each used once.');

  // Multiple variable fields are allowed only in anchored formats with disjoint
  // delimiters. Other patterns retain the single-repetition limit.
  const linearFormat = isLinearFormatRegex(source, flags);
  let inClass = false;
  let depth = 0;
  let previous = '';
  let repetitions = 0;
  let variableEnd = -1;
  let hasAlternation = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '\\') {
      const next = source[++index];
      if (!next || /[1-9k]/u.test(next)) throw new Error('Backreferences are not supported in nuke patterns.');
      if ((next === 'p' || next === 'P') && source[index + 1] === '{') {
        const end = source.indexOf('}', index + 2);
        if (end < 0) throw new Error('Invalid Unicode character class.');
        index = end;
      }
      previous = 'atom';
      continue;
    }
    if (inClass) {
      if (character === ']') {
        inClass = false;
        previous = 'atom';
      }
      continue;
    }
    if (character === '[') {
      inClass = true;
      continue;
    }
    if (character === '(') {
      if (source[index + 1] === '?') {
        if (source[index + 2] !== ':')
          throw new Error('Lookarounds and named groups are not supported in nuke patterns.');
        index += 2;
      }
      depth += 1;
      previous = '(';
      continue;
    }
    if (character === ')') {
      depth -= 1;
      previous = ')';
      continue;
    }
    if (character === '*' || character === '+' || character === '?' || character === '{') {
      if (depth !== 0 || previous !== 'atom')
        throw new Error('Repeat a character or character class, not a group. Nested repetition is not supported.');
      if (character === '{') {
        const repetition = source.slice(index).match(/^\{(\d+)(?:,(\d*))?\}/u);
        if (!repetition) throw new Error('Invalid regex repetition. Escape a literal brace with \\{.');
        const minimum = Number(repetition[1]);
        const maximum = repetition[2] === undefined ? minimum : repetition[2] === '' ? Infinity : Number(repetition[2]);
        if (minimum > 64 || (maximum !== Infinity && maximum > 64))
          throw new Error('Bounded regex repetition can be at most 64 characters.');
        if (maximum !== minimum) repetitions += 1;
        index += repetition[0].length - 1;
        if (maximum !== minimum) variableEnd = index;
      } else {
        repetitions += 1;
        variableEnd = index;
      }
      if (repetitions > 1 && !linearFormat)
        throw new Error('Use separate fields with distinct separators, or at most one variable repetition.');
      previous = 'repetition';
      continue;
    }
    if (character === '|') {
      if (depth > 0)
        throw new Error('Use top-level foo|bar alternatives. Alternatives inside groups are not supported.');
      hasAlternation = true;
    }
    previous = character === '|' || character === '^' || character === '$' ? character : 'atom';
  }
  // An unanchored repeat followed by a failing suffix retries at every position.
  // Require a true start anchor or a terminal repetition to avoid quadratic scans.
  if (
    variableEnd >= 0 &&
    !(source.startsWith('^') && !flags.includes('m') && !hasAlternation) &&
    source.slice(variableEnd + 1) !== ''
  )
    throw new Error('Anchor repeated patterns with ^, or put the repetition at the end of the regex.');
  let expression: RegExp;
  try {
    expression = new RegExp(source, flags);
  } catch {
    throw new Error('Invalid regex pattern or flags.');
  }
  if (expression.test('')) throw new Error('The regex must not match an empty message.');
  return expression;
}

function literalPattern(pattern: string): string | null {
  if (pattern.startsWith('"') || pattern.startsWith("'")) {
    if (pattern.length < 2 || pattern.at(-1) !== pattern[0]) throw new Error('Close the quoted phrase.');
    return pattern.slice(1, -1);
  }
  return pattern.startsWith('/') ? null : pattern;
}

export function createNukeMatcher(args: NukeArguments): (message: ChatMessage) => boolean {
  const literal = literalPattern(args.pattern);
  const select = (message: ChatMessage): string =>
    args.target === 'username' ? message.sender.username : message.content;
  if (literal === null) {
    if (args.mode !== 'contains')
      throw new Error('Use regex anchors or boundaries instead of --exact or --word with regex.');
    const expression = safeRegex(args.pattern);
    return (message): boolean => {
      const content = select(message);
      if (content.length > MAX_TEXT_LENGTH) return false;
      expression.lastIndex = 0;
      return expression.test(content);
    };
  }
  const normalize = args.normalize ? normalizeNukeText : (text: string): string => text;
  const needle = normalize(literal);
  if (needle.length < (args.target === 'username' ? 2 : 3))
    throw new Error(`Enter at least ${args.target === 'username' ? 'two' : 'three'} characters after normalization.`);
  if (needle.length > MAX_PATTERN_LENGTH) throw new Error('Literal patterns can contain at most 256 characters.');
  const isWordCharacter = (character: string): boolean => /[\p{L}\p{N}_]/u.test(character);
  return (message): boolean => {
    const raw = select(message);
    if (raw.length > MAX_TEXT_LENGTH) return false;
    const content = normalize(raw);
    if (args.mode === 'exact') return content === needle;
    if (args.mode === 'contains') return content.includes(needle);
    let position = content.indexOf(needle);
    while (position >= 0) {
      const before = content.slice(Math.max(0, position - 2), position).match(/.$/u)?.[0] ?? '';
      const after = String.fromCodePoint(content.codePointAt(position + needle.length) ?? 0);
      if (!isWordCharacter(before) && !isWordCharacter(after)) return true;
      position = content.indexOf(needle, position + 1);
    }
    return false;
  };
}

export function isNukeProtectedMessage(message: ChatMessage): boolean {
  const protectedBadge = (type: string): boolean =>
    /^(?:moderator|mod|broadcaster|staff|admin|super_admin)$/iu.test(type);
  return (
    message.sender.identity.badges.some((badge) => protectedBadge(badge.type)) ||
    (message.sender.identity.badges_v2?.some((badge) => protectedBadge(badge.badge_type)) ?? false)
  );
}

export function selectNukeMessages(
  messages: ChatMessage[],
  args: NukeArguments,
  now: number,
  canModerate: (message: ChatMessage) => boolean,
): ChatMessage[] {
  const matches = createNukeMatcher(args);
  const seen = new Set<string>();
  const cutoff = now - Math.min(args.pastSeconds || NUKE_HISTORY_SECONDS, NUKE_HISTORY_SECONDS) * 1000;
  const result: ChatMessage[] = [];
  for (const message of messages) {
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    const timestamp = Date.parse(message.createdAt);
    if (
      !Number.isFinite(timestamp) ||
      timestamp < cutoff ||
      timestamp > now ||
      message.moderationState ||
      isNukeProtectedMessage(message) ||
      !canModerate(message) ||
      !matches(message)
    )
      continue;
    result.push(message);
  }
  return result;
}
