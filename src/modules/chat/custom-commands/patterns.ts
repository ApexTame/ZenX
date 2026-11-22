export function escapePattern(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/]/gu, '\\$&');
}

const LOOKALIKES: Record<string, string> = {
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
    .replace(/[аαсеεоοрρхχуіιјѕһкмт]/gu, (character) => LOOKALIKES[character])
    .replace(/\s+/gu, ' ')
    .trim();
}

const CHARACTER_GROUP = {
  digit: 1,
  letter: 2,
  whitespace: 4,
  unknown: 15,
};

interface RegexAtom {
  source: string;
  literal: string | null;
  characterGroups: number;
  variableLength: boolean;
}

interface RegexAnalysis {
  atoms: RegexAtom[];
  simpleSequence: boolean;
  variableFields: number;
  lastUnboundedEnd: number;
  hasAlternatives: boolean;
}

function characterGroups(source: string): number {
  switch (source) {
    case '\\d':
    case '[0-9]':
      return CHARACTER_GROUP.digit;
    case '[a-z]':
    case '[A-Z]':
    case '[a-zA-Z]':
      return CHARACTER_GROUP.letter;
    case '\\s':
      return CHARACTER_GROUP.whitespace;
    case '[a-z0-9]':
    case '[a-f0-9]':
      return CHARACTER_GROUP.letter | CHARACTER_GROUP.digit;
    default:
      return CHARACTER_GROUP.unknown;
  }
}

function readUnicodeEscape(source: string, start: number, unicode: boolean): number {
  if (source[start] === '{') {
    const closing = source.indexOf('}', start);
    const digits = source.slice(start + 1, closing);
    if (!unicode || closing < 0 || !/^[\da-f]+$/iu.test(digits)) {
      throw new Error('Use a valid Unicode escape and the u flag.');
    }

    const point = Number.parseInt(digits, 16);
    if (point >= 0xd800 && point <= 0xdfff) {
      throw new Error('Use a whole Unicode character, not a surrogate escape.');
    }
    return closing + 1;
  }

  const digits = source.slice(start, start + 4);
  if (!/^[\da-f]{4}$/iu.test(digits)) throw new Error('Invalid Unicode escape.');

  const point = Number.parseInt(digits, 16);
  if (unicode && point >= 0xd800 && point <= 0xdfff) {
    throw new Error('Use the emoji itself or a whole \\u{codepoint} escape.');
  }
  return start + 4;
}

function readEscape(source: string, start: number, unicode: boolean) {
  const escaped = source[start + 1];
  const end = start + 2;
  if (!escaped || /[1-9k]/u.test(escaped)) throw new Error('Backreferences are not supported.');

  const literal = /[\\^$.*+?()[\]{}|/]/u.test(escaped) ? escaped : null;
  if ((escaped === 'p' || escaped === 'P') && source[end] === '{') {
    if (!unicode) throw new Error('Unicode character classes require the u flag.');
    const closing = source.indexOf('}', end);
    if (closing < 0) throw new Error('Invalid Unicode character class.');
    return { literal, end: closing + 1 };
  }

  switch (escaped) {
    case 'u':
      return { literal, end: readUnicodeEscape(source, end, unicode) };
    case 'x':
      if (!/^[\da-f]{2}$/iu.test(source.slice(end, end + 2))) {
        throw new Error('Invalid hexadecimal escape.');
      }
      return { literal, end: end + 2 };
    case 'c':
      if (!/^[a-z]$/iu.test(source[end] ?? '')) throw new Error('Invalid control-character escape.');
      return { literal, end: end + 1 };
    default:
      return { literal, end };
  }
}

function readCharacterClass(source: string, start: number): number {
  let end = start + 1;
  while (end < source.length) {
    const character = source[end++];
    if (character === '\\' && end < source.length) end += 1;
    else if (character === ']') break;
  }
  return end;
}

function readAtom(source: string, start: number, unicode: boolean) {
  const character = source[start];
  let end = start + 1;
  let literal: string | null = character;

  if (character === '\\') {
    ({ end, literal } = readEscape(source, start, unicode));
  } else if (character === '[') {
    literal = null;
    end = readCharacterClass(source, start);
  } else if (character === '.') {
    literal = null;
  } else if (character === ']' || character === '}') {
    throw new Error('Escape literal brackets and braces.');
  } else if (unicode && (source.codePointAt(start) ?? 0) > 0xffff) {
    end += 1;
    literal = source.slice(start, end);
  } else if (unicode && /[\ud800-\udfff]/u.test(character)) {
    throw new Error('Use a whole Unicode character.');
  }

  const token = source.slice(start, end);
  const atom: RegexAtom = {
    source: token,
    literal,
    characterGroups: characterGroups(token),
    variableLength: false,
  };
  return { atom, end };
}

function readRepetition(source: string, start: number) {
  const character = source[start];
  if (character === '*') return { minimum: 0, maximum: Infinity, end: start + 1 };
  if (character === '+') return { minimum: 1, maximum: Infinity, end: start + 1 };
  if (character === '?') return { minimum: 0, maximum: 1, end: start + 1 };

  const match = source.slice(start).match(/^\{(\d+)(?:,(\d*))?\}/u);
  if (!match) throw new Error('Invalid repetition. Escape a literal brace with \\{.');

  const minimum = Number(match[1]);
  let maximum = minimum;
  if (match[2] === '') maximum = Infinity;
  else if (match[2] !== undefined) maximum = Number(match[2]);

  if (minimum > 64 || (maximum !== Infinity && maximum > 64) || maximum < minimum) {
    throw new Error('Bounded repetition must be between 0 and 64 characters.');
  }
  return { minimum, maximum, end: start + match[0].length };
}

function analyzeRegex(source: string, flags: string): RegexAnalysis {
  const analysis: RegexAnalysis = {
    atoms: [],
    simpleSequence: true,
    variableFields: 0,
    lastUnboundedEnd: -1,
    hasAlternatives: false,
  };
  let previous: RegexAtom | null = null;
  let groupDepth = 0;
  let index = 0;

  while (index < source.length) {
    const character = source[index];
    if (character === '^' || character === '$') {
      const outerAnchor = (character === '^' && index === 0) || (character === '$' && index === source.length - 1);
      if (!outerAnchor) analysis.simpleSequence = false;
      previous = null;
      index += 1;
      continue;
    }

    if (character === '(' || character === ')' || character === '|') {
      if (character === '(') {
        const nonCapturing = source.slice(index, index + 3) === '(?:';
        if (source[index + 1] === '?' && !nonCapturing) {
          throw new Error('Lookarounds and named groups are not supported.');
        }
        groupDepth += 1;
        index += nonCapturing ? 3 : 1;
      } else if (character === ')') {
        groupDepth -= 1;
        index += 1;
      } else {
        if (groupDepth) throw new Error('Use separate top-level alternatives, such as spam|scam.');
        analysis.hasAlternatives = true;
        index += 1;
      }
      analysis.simpleSequence = false;
      previous = null;
      continue;
    }

    if ('*+?{'.includes(character)) {
      if (!previous) throw new Error('Repeat a character or character class, not a group.');

      const repetition = readRepetition(source, index);
      if (repetition.minimum !== repetition.maximum) {
        previous.variableLength = true;
        analysis.variableFields += 1;
      }
      if (repetition.maximum === Infinity) analysis.lastUnboundedEnd = repetition.end;
      index = repetition.end;
      previous = null;
      continue;
    }

    const { atom, end } = readAtom(source, index, flags.includes('u'));
    analysis.atoms.push(atom);
    previous = atom;
    index = end;
  }

  if (groupDepth !== 0) throw new Error('Close every regex group.');
  return analysis;
}

function hasDistinctSeparators(atoms: RegexAtom[], flags: string): boolean {
  return atoms.every((atom, index) => {
    const next = atoms[index + 1];
    if (!atom.variableLength || !next) return true;
    if (next.literal === null) return (atom.characterGroups & next.characterGroups) === 0;

    const singleCharacter = new RegExp('^(?:' + atom.source + ')$', flags.replace(/[gm]/gu, ''));
    return !singleCharacter.test(next.literal);
  });
}

function validateRepetition(source: string, flags: string, analysis: RegexAnalysis): void {
  if (analysis.variableFields > 1) {
    const fullMessage = source.startsWith('^') && source.endsWith('$') && !/[ms]/u.test(flags);
    const separated = analysis.simpleSequence && hasDistinctSeparators(analysis.atoms, flags);
    if (!fullMessage || !separated) {
      throw new Error('Repeated fields need a full-message pattern and distinct separators.');
    }
    return;
  }

  const unboundedMiddle = analysis.lastUnboundedEnd >= 0 && analysis.lastUnboundedEnd !== source.length;
  if (analysis.variableFields && (analysis.hasAlternatives || (unboundedMiddle && !source.startsWith('^')))) {
    throw new Error('Start repeated patterns with ^, or keep the repeated field at the end.');
  }
}

export function compileChatRegex(pattern: string): RegExp {
  const closingSlash = pattern.lastIndexOf('/');
  if (!pattern.startsWith('/') || closingSlash < 2) throw new Error('Use /pattern/flags for regex.');

  const source = pattern.slice(1, closingSlash);
  const flags = pattern.slice(closingSlash + 1);
  if (source.length > 256) throw new Error('Regex patterns can contain at most 256 characters.');
  if (!/^[gimsu]*$/u.test(flags) || new Set(flags).size !== flags.length) {
    throw new Error('Supported flags: i, m, s, u and g.');
  }

  // JavaScript has no regex deadline; reject ambiguous repetition before matching chat.
  validateRepetition(source, flags, analyzeRegex(source, flags));

  let regex: RegExp;
  try {
    // A shared matcher must not retain lastIndex between messages.
    regex = new RegExp(source, flags.replace(/g/gu, ''));
  } catch {
    throw new Error('Invalid regex pattern or flags.');
  }
  if (regex.test('')) throw new Error('The pattern must not match an empty message.');
  return regex;
}
