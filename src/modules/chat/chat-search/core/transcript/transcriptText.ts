const MusicTagPattern = /[♪♫]|[[(]\s*(?:music|singing|song|lyrics|instrumental)\s*[\])]/iu;

function foldTranscriptText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ');
}

export function normalizeTranscriptText(value: string): string {
  return foldTranscriptText(value).trim();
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
  // Fold the entire string for contextual casing. Each source cluster contributes its own
  // number of UTF-16 units, even when NFKD expands it into several words (e.g. ¼ → "1 4").
  const norm = normalizeTranscriptText(raw);
  const normToRawStart = new Int32Array(norm.length);
  const normToRawEnd = new Int32Array(norm.length);
  let cursor = 0;
  for (const { 0: cluster, index } of raw.matchAll(/.\p{M}*/gsu)) {
    const folded = /^[A-Za-z0-9 ]$/u.test(cluster) ? cluster : foldTranscriptText(cluster);
    const end = index + cluster.length;
    for (let i = 0; i < folded.length; i += 1) {
      if (folded[i] === ' ') {
        if (!cursor || cursor === norm.length) continue;
        if (norm[cursor - 1] === ' ') {
          normToRawEnd[cursor - 1] = end;
          continue;
        }
      }
      normToRawStart[cursor] = index;
      normToRawEnd[cursor] = end;
      cursor += 1;
    }
  }

  return { norm, normToRawStart, normToRawEnd };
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
