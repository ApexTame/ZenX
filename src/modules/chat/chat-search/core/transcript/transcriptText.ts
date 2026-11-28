// Strictly closed-class English grammar glue (articles, pronouns, prepositions, auxiliaries, conjunctions)
// that cannot serve as standalone topic anchors or phrase edges, especially on short/sparse VODs.
const GrammarFunctionWords = new Set([
  'a',
  'about',
  'after',
  'all',
  'also',
  'am',
  'an',
  'and',
  'any',
  'are',
  'arent',
  'as',
  'at',
  'be',
  'because',
  'been',
  'before',
  'being',
  'between',
  'both',
  'but',
  'by',
  'can',
  'cant',
  'could',
  'couldnt',
  'did',
  'didnt',
  'do',
  'does',
  'doesnt',
  'dont',
  'down',
  'during',
  'each',
  'either',
  'for',
  'from',
  'had',
  'hadnt',
  'has',
  'hasnt',
  'have',
  'havent',
  'he',
  'her',
  'here',
  'hers',
  'him',
  'his',
  'how',
  'i',
  'id',
  'if',
  'ill',
  'im',
  'in',
  'into',
  'is',
  'isnt',
  'it',
  'its',
  'ive',
  'just',
  'me',
  'might',
  'more',
  'most',
  'much',
  'must',
  'my',
  'neither',
  'no',
  'nor',
  'not',
  'now',
  'of',
  'off',
  'on',
  'only',
  'onto',
  'or',
  'other',
  'our',
  'ours',
  'out',
  'over',
  'own',
  'same',
  'she',
  'should',
  'shouldnt',
  'since',
  'so',
  'some',
  'such',
  'than',
  'that',
  'thats',
  'the',
  'their',
  'theirs',
  'them',
  'then',
  'there',
  'theres',
  'these',
  'they',
  'theyd',
  'theyll',
  'theyre',
  'theyve',
  'this',
  'those',
  'though',
  'through',
  'to',
  'too',
  'under',
  'until',
  'up',
  'us',
  'very',
  'was',
  'wasnt',
  'we',
  'wed',
  'well',
  'were',
  'werent',
  'weve',
  'what',
  'whats',
  'when',
  'where',
  'which',
  'while',
  'who',
  'whom',
  'whose',
  'why',
  'will',
  'with',
  'without',
  'wont',
  'would',
  'wouldnt',
  'yet',
  'you',
  'youd',
  'youll',
  'your',
  'youre',
  'yours',
  'youve',
]);

// Light grammatical connectors permitted strictly inside multi-word phrases.
export const PhraseConnectors = new Set([
  'and',
  'or',
  'of',
  'for',
  'with',
  'about',
  'on',
  'in',
  'to',
  'the',
  'a',
  'my',
]);

// Caption tags denoting sung/musical vocals vs. non-vocal sound-effect markers like [applause].
const SingingMusicTagPattern =
  /[♪♫]+|\[\s*(?:music|singing|song|lyrics|instrumental)\s*\]|\(\s*(?:music|singing|song|lyrics|instrumental)\s*\)/giu;
const StandaloneMarkerTagPattern =
  /[♪♫]+|\[\s*(?:music|singing|song|lyrics|instrumental|applause|laughter|cheering)\s*\]|\(\s*(?:music|singing|song|lyrics|instrumental|applause|laughter|cheering)\s*\)/giu;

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

export function isGrammarWord(token: string): boolean {
  return GrammarFunctionWords.has(token);
}

export function isLexicalToken(token: string): boolean {
  return token.length >= 3 && !/^\d+$/u.test(token) && !GrammarFunctionWords.has(token);
}

/** Conservative suffix-only inflection folding (no hardcoded irregular dictionary). */
export function foldInflection(token: string): string {
  if (token.length <= 4) return token;
  if (token.endsWith('ies') && token.length > 5) return `${token.slice(0, -3)}y`;
  if (token.endsWith('ing') && token.length > 6) {
    const base = token.slice(0, -3);
    return base.length >= 4 && base[base.length - 1] === base[base.length - 2] ? base.slice(0, -1) : base;
  }
  if (token.endsWith('ers') && token.length > 5) return token.slice(0, -1);
  if (token.endsWith('ed') && token.length > 5) {
    const base = token.slice(0, -2);
    return base.length >= 4 && base[base.length - 1] === base[base.length - 2] ? base.slice(0, -1) : base;
  }
  if (token.endsWith('es') && token.length > 5 && !token.endsWith('ies')) return token.slice(0, -2);
  if (token.endsWith('s') && !token.endsWith('ss') && token.length > 4) return token.slice(0, -1);
  return token;
}

export function wordsShareRoot(a: string, b: string): boolean {
  if (a === b) return true;
  const minLen = Math.min(a.length, b.length);
  return minLen >= 4 && (a.startsWith(b) || b.startsWith(a));
}

export function classifyCaptionMusicMarker(rawText: string): { hasMusicTag: boolean; markerOnly: boolean } {
  const trimmed = rawText.trim();
  if (!trimmed) return { hasMusicTag: false, markerOnly: false };

  StandaloneMarkerTagPattern.lastIndex = 0;
  const hasAnyTag = StandaloneMarkerTagPattern.test(trimmed);
  if (!hasAnyTag) return { hasMusicTag: false, markerOnly: false };

  const strippedAll = trimmed.replace(StandaloneMarkerTagPattern, ' ').replace(/[\s\p{P}\p{S}]+/gu, '');
  if (strippedAll.length === 0) return { hasMusicTag: true, markerOnly: true };

  // Non-vocal sound effects like "[applause] Thank you for coming." do not tag the remaining speech as sung lyrics.
  SingingMusicTagPattern.lastIndex = 0;
  return { hasMusicTag: SingingMusicTagPattern.test(trimmed), markerOnly: false };
}

export interface ClauseTokenPair {
  norm: string;
  raw: string;
  midSentence: boolean;
}

/**
 * Splits a raw caption line into punctuation-delimited clauses while keeping each token's
 * normalized key paired with its observed raw surface form and mid-sentence position.
 */
export function extractRawClauses(rawText: string): ClauseTokenPair[][] {
  const clauses: ClauseTokenPair[][] = [];

  for (const segment of rawText.split(/[.!?,;]+/u)) {
    const tokens: ClauseTokenPair[] = [];
    const rawWords = segment.trim().split(/\s+/u).filter(Boolean);
    for (let i = 0; i < rawWords.length; i += 1) {
      const cleanedRaw = rawWords[i]!.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      const norm = normalizeWord(cleanedRaw);
      if (!norm) continue;
      tokens.push({ norm, raw: cleanedRaw, midSentence: i > 0 });
    }
    if (tokens.length) clauses.push(tokens);
  }

  return clauses;
}

export function capitalizeFirstLetter(phrase: string): string {
  const trimmed = phrase.trim();
  if (!trimmed) return '';
  // Preserve intentional leading camelCase/mixed-case brand names (e.g. "iPhone", "eBay").
  if (/^\p{Ll}\p{Lu}/u.test(trimmed)) return trimmed;
  return `${trimmed[0]!.toUpperCase()}${trimmed.slice(1)}`;
}
