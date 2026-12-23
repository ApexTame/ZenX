const MusicTagPattern = /[♪♫]|[[(]\s*(?:music|singing|song|lyrics|instrumental)\s*[\])]/iu;

export function normalizeTranscriptText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function normalizeWord(word: string): string {
  if (/^[a-z0-9]+$/u.test(word)) return word;
  return word
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function tokenizeNormalized(norm: string): string[] {
  return norm ? norm.split(' ').filter(Boolean) : [];
}

/**
 * Builds a normalized string identical to `normalizeTranscriptText(raw)` alongside exact
 * UTF-16 `[start, end)` maps back into `raw`, preserving Greek final-sigma casing, combining
 * marks (`cafe\u0301`), and astral surrogate pairs (`𐐀`).
 */
export function buildNormalizedMap(raw: string): {
  norm: string;
  normToRawStart: Int32Array;
  normToRawEnd: Int32Array;
} {
  const chars: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  let lastWasSpace = true;

  const tokenRunPattern = /[\p{L}\p{N}\p{M}'’]+/gu;
  let lastIndex = 0;

  for (const match of raw.matchAll(tokenRunPattern)) {
    const runStart = match.index;
    const run = match[0];
    const runEnd = runStart + run.length;

    if (runStart > lastIndex && !lastWasSpace) {
      chars.push(' ');
      starts.push(lastIndex);
      ends.push(runStart);
      lastWasSpace = true;
    }

    // Collect base code-point clusters inside this word run so combining marks attach to their base character.
    const clusters: Array<{ start: number; end: number; text: string }> = [];
    for (let i = 0; i < run.length;) {
      const cp = run.codePointAt(i)!;
      const step = cp > 0xffff ? 2 : 1;
      const ch = String.fromCodePoint(cp);
      if (ch === "'" || ch === '’') {
        i += step;
        continue;
      }
      if (/\p{M}/u.test(ch)) {
        if (clusters.length > 0) clusters[clusters.length - 1]!.end = runStart + i + step;
        i += step;
        continue;
      }
      clusters.push({ start: runStart + i, end: runStart + i + step, text: ch });
      i += step;
    }

    // Lowercase the full word (handles context-sensitive casing like Greek final sigma ΟΣ -> ος).
    const foldedWord = clusters
      .map((c) => c.text)
      .join('')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .replace(/[^\p{L}\p{N}]+/gu, '');

    if (foldedWord.length > 0) {
      const foldedPoints = [...foldedWord];
      if (foldedPoints.length === clusters.length) {
        for (let k = 0; k < foldedPoints.length; k += 1) {
          const point = foldedPoints[k]!;
          const cluster = clusters[k]!;
          for (let u = 0; u < point.length; u += 1) {
            chars.push(point[u]!);
            starts.push(cluster.start);
            ends.push(cluster.end);
          }
        }
      } else {
        for (let k = 0; k < foldedWord.length; k += 1) {
          const clusterIdx = Math.min(clusters.length - 1, Math.floor((k * clusters.length) / foldedWord.length));
          const cluster = clusters[clusterIdx]!;
          chars.push(foldedWord[k]!);
          starts.push(cluster.start);
          ends.push(cluster.end);
        }
      }
      lastWasSpace = false;
    }

    lastIndex = runEnd;
  }

  if (chars.length > 0 && chars[chars.length - 1] === ' ') {
    chars.pop();
    starts.pop();
    ends.pop();
  }

  return {
    norm: chars.join(''),
    normToRawStart: Int32Array.from(starts),
    normToRawEnd: Int32Array.from(ends),
  };
}

/** Checks for caption tags such as "[music]" or "♪" that mark sung words. */
export function hasMusicTag(text: string): boolean {
  return MusicTagPattern.test(text);
}

export function capitalizeFirstLetter(phrase: string): string {
  const trimmed = phrase.trim();
  if (!trimmed) return '';
  // Preserve intentional leading camelCase/mixed-case brand names (e.g. "iPhone", "eBay").
  if (/^\p{Ll}\p{Lu}/u.test(trimmed)) return trimmed;
  return `${trimmed[0]!.toUpperCase()}${trimmed.slice(1)}`;
}
