type AtomKind = 'digit' | 'space' | 'letter' | 'hex' | 'query' | 'literal';
interface FormatAtom {
  kind: AtomKind;
  text: string;
  variable: boolean;
}

function contains(kind: AtomKind, text: string): boolean {
  if (kind === 'digit') return /\d/u.test(text);
  if (kind === 'space') return /\s/u.test(text);
  if (kind === 'letter') return /[a-z]/iu.test(text);
  if (kind === 'hex') return /[a-f0-9]/iu.test(text);
  return /[^&#\s]/u.test(text);
}

function overlaps(left: FormatAtom, right: FormatAtom): boolean {
  if (right.kind === 'literal') return contains(left.kind, right.text);
  if (left.kind === 'space' || right.kind === 'space') return left.kind === right.kind;
  if (left.kind === 'query' || right.kind === 'query') return true;
  return !((left.kind === 'digit' && right.kind === 'letter') || (left.kind === 'letter' && right.kind === 'digit'));
}

/** Repeated fields must end at a character they cannot consume, so matching stays linear. */
export function isLinearFormatRegex(source: string, flags: string): boolean {
  if (!source.startsWith('^') || !source.endsWith('$') || /[ms]/u.test(flags)) return false;
  const atoms: FormatAtom[] = [];
  const body = source.slice(1, -1);
  for (let index = 0; index < body.length;) {
    let kind: AtomKind = 'literal';
    let text = body[index];
    const field = [
      ['\\d', 'digit'],
      ['\\s', 'space'],
      ['[a-z]', 'letter'],
      ['[a-f0-9]', 'hex'],
      ['[^&#\\s]', 'query'],
    ] as const;
    const match = field.find(([token]) => body.startsWith(token, index));
    if (match) {
      [text, kind] = match;
      index += text.length;
    } else if (text === '\\') {
      text = body[index + 1];
      if (!text || !/[.*+?^${}()|[\]\\/]/u.test(text)) return false;
      index += 2;
    } else {
      if (/[.*+?^${}()|[\]\\/]/u.test(text)) return false;
      index += 1;
    }
    let variable = false;
    if (kind !== 'literal') {
      if (body[index] === '+') {
        variable = true;
        index += 1;
      } else if (body[index] === '{') {
        const count = body.slice(index).match(/^\{([1-9]\d?)\}/u);
        if (!count || Number(count[1]) > 64) return false;
        index += count[0].length;
      }
    }
    atoms.push({ kind, text, variable });
  }
  return (
    atoms.length > 0 &&
    atoms.every((atom, index) => !atom.variable || !atoms[index + 1] || !overlaps(atom, atoms[index + 1]))
  );
}
