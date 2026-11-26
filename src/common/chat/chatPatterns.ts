export function escapePattern(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&');
}

const Lookalikes: Record<string, string> = {
  а: 'a',
  α: 'a',
  с: 'c',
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
  һ: 'h',
  к: 'k',
  м: 'm',
  т: 't',
};

export function normalizeChatText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\u034f|[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/gu, '')
    .replace(/[аαсеεоοрρхχуіιјѕһкмт]/gu, (character) => Lookalikes[character] ?? character)
    .replace(/\s+/gu, ' ')
    .trim();
}

function readQuantifier(source: string, index: number): { unbounded: boolean; variable: boolean; end: number } | null {
  const ch = source[index];
  if (ch === '*' || ch === '+') {
    const lazy = source[index + 1] === '?' ? 1 : 0;
    return { unbounded: true, variable: true, end: index + 1 + lazy };
  }
  if (ch === '?') {
    const lazy = source[index + 1] === '?' ? 1 : 0;
    return { unbounded: false, variable: true, end: index + 1 + lazy };
  }
  if (ch !== '{') return null;

  const match = /^\{(\d+)(?:,(\d*))?\}(\?)?/u.exec(source.slice(index));
  if (!match) return null;

  const min = Number(match[1]);
  const max = match[2] === undefined ? min : match[2] === '' ? Infinity : Number(match[2]);
  if (min > 128 || (max !== Infinity && max > 128) || max < min) {
    throw new Error('Quantifier bounds must be between 0 and 128.');
  }
  return { unbounded: max === Infinity, variable: max !== min || max > 1, end: index + match[0].length };
}

/** Rejects nested quantifiers (catastrophic backtracking) and backreferences while allowing practical chat regexes. */
function guardAgainstBacktracking(source: string): void {
  const groupStack: Array<{ hasQuantifier: boolean; hasAlternation: boolean }> = [];
  let inCharClass = false;
  let lastClosedGroup: { hasQuantifier: boolean; hasAlternation: boolean } | null = null;
  let i = 0;

  while (i < source.length) {
    const ch = source[i]!;

    if (ch === '\\') {
      const next = source[i + 1];
      if (!inCharClass && next && /[1-9k]/u.test(next)) {
        throw new Error('Backreferences are not supported.');
      }
      lastClosedGroup = null;
      i += 2;
      continue;
    }

    if (inCharClass) {
      if (ch === ']') inCharClass = false;
      i += 1;
      continue;
    }

    if (ch === '[') {
      inCharClass = true;
      lastClosedGroup = null;
      i += 1;
      continue;
    }

    if (ch === '(') {
      if (source[i + 1] === '?' && source.slice(i, i + 3) !== '(?:') {
        const look = source[i + 2];
        if (look === '<' && source[i + 3] !== '=' && source[i + 3] !== '!') {
          throw new Error('Named capture groups are not supported.');
        }
      }
      groupStack.push({ hasQuantifier: false, hasAlternation: false });
      lastClosedGroup = null;
      i += 1;
      continue;
    }

    if (ch === ')') {
      const closed = groupStack.pop();
      if (!closed) throw new Error('Unmatched closing parenthesis.');
      if (closed.hasQuantifier && groupStack.length > 0) {
        groupStack[groupStack.length - 1]!.hasQuantifier = true;
      }
      lastClosedGroup = closed;
      i += 1;
      continue;
    }

    if (ch === '|') {
      if (groupStack.length > 0) groupStack[groupStack.length - 1]!.hasAlternation = true;
      lastClosedGroup = null;
      i += 1;
      continue;
    }

    const quant = readQuantifier(source, i);
    if (quant) {
      if (lastClosedGroup && (lastClosedGroup.hasQuantifier || (lastClosedGroup.hasAlternation && quant.unbounded))) {
        throw new Error('Nested or ambiguous group repetition is not allowed.');
      }
      if (quant.variable && groupStack.length > 0) {
        groupStack[groupStack.length - 1]!.hasQuantifier = true;
      }
      lastClosedGroup = null;
      i = quant.end;
      continue;
    }

    lastClosedGroup = null;
    i += 1;
  }

  if (inCharClass) throw new Error('Close the character class with ].');
  if (groupStack.length > 0) throw new Error('Close every regex group.');
}

function buildSafeRegex(source: string, flags: string): RegExp {
  if (!source) throw new Error('Enter a regex pattern.');
  if (source.length > 256) throw new Error('Regex patterns can contain at most 256 characters.');
  if (!/^[gimsu]*$/u.test(flags) || new Set(flags).size !== flags.length) {
    throw new Error('Supported flags: i, m, s, u, and g.');
  }

  guardAgainstBacktracking(source);

  let regex: RegExp;
  try {
    regex = new RegExp(source, flags.replace(/g/gu, ''));
  } catch {
    throw new Error('Invalid regex pattern or flags.');
  }

  if (regex.test('')) throw new Error('The pattern must not match an empty message.');
  return regex;
}

/** Compiles a slash-delimited `/pattern/flags` regex with ReDoS safety checks. */
export function compileChatRegex(pattern: string): RegExp {
  const closingSlash = pattern.lastIndexOf('/');
  if (!pattern.startsWith('/') || closingSlash < 2) throw new Error('Use /pattern/flags for regex.');
  return buildSafeRegex(pattern.slice(1, closingSlash), pattern.slice(closingSlash + 1));
}

/** Compiles either `/pattern/flags` or a raw pattern string (defaulting to `iu` flags) with ReDoS safety checks. */
export function compileFlexibleChatRegex(input: string, defaultFlags = 'iu'): RegExp {
  const trimmed = input.trim();
  if (trimmed.startsWith('/') && trimmed.lastIndexOf('/') >= 2) {
    return compileChatRegex(trimmed);
  }
  return buildSafeRegex(trimmed, defaultFlags);
}
