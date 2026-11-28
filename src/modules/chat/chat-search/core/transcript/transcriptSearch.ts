import { decodeCueKind } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type {
  TranscriptCue,
  TranscriptHighlight,
  TranscriptIndex,
  TranscriptLine,
  TranscriptMatch,
  TranscriptSearchResult,
  TranscriptSpeechKind,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import {
  buildNormalizedMap,
  normalizeTranscriptText,
  tokenizeNormalized,
} from '~/modules/chat/chat-search/core/transcript/transcriptText';

const CoalesceWindowSeconds = 3;
const SnippetMaxChars = 164;
const MaxSearchMatches = 400;
const MaxFuzzyMatches = 80;
const Bm25K1 = 1.2;
const Bm25B = 0.75;

function isWholeWordBoundary(text: string, start: number, end: number): boolean {
  return (start === 0 || text[start - 1] === ' ') && (end >= text.length || text[end] === ' ');
}

/**
 * Maps an already-matched character offset inside `normLines[line.id]` (or `norm + ' ' + nextNorm`)
 * directly to the owning deduplicated cue so cross-line matches and repeated words never jump backward.
 */
function pinCueAtNormOffset(
  cues: TranscriptCue[],
  cueKinds: Uint8Array,
  line: TranscriptLine,
  nextLine: TranscriptLine | null,
  normOffset: number,
): { time: number; speechKind: TranscriptSpeechKind } {
  const lastCue = nextLine ? Math.min(cues.length - 1, nextLine.lastCue) : Math.min(cues.length - 1, line.lastCue);
  const firstCue = Math.max(0, line.firstCue);
  if (firstCue > lastCue || !cues.length) return { time: line.start, speechKind: line.kind };

  let cursor = 0;
  let matchedCueIdx = firstCue;
  for (let idx = firstCue; idx <= lastCue; idx += 1) {
    const cueNorm = normalizeTranscriptText(cues[idx]!.text);
    if (!cueNorm) continue;
    if (cursor > 0) cursor += 1; // Single space between normalized cues.
    const cueEnd = cursor + cueNorm.length;
    matchedCueIdx = idx;
    if (normOffset < cueEnd) break;
    cursor = cueEnd;
  }

  return {
    time: cues[matchedCueIdx]!.start,
    speechKind: cueKinds.length ? decodeCueKind(cueKinds[matchedCueIdx]) : line.kind,
  };
}

function findWholeTokenOffset(normLine: string, token: string): number {
  if (!token) return 0;
  let pos = normLine.indexOf(token);
  while (pos !== -1) {
    if (isWholeWordBoundary(normLine, pos, pos + token.length)) return pos;
    pos = normLine.indexOf(token, pos + 1);
  }
  const fallback = normLine.indexOf(token);
  return fallback >= 0 ? fallback : 0;
}

function isLowSurrogate(codeUnit: number): boolean {
  return codeUnit >= 0xdc00 && codeUnit <= 0xdfff;
}

function buildHighlightedSnippet(
  rawText: string,
  terms: string[],
  anchorTerm?: string,
): { snippet: string; highlights: TranscriptHighlight[] } {
  const { norm, normToRawStart, normToRawEnd } = buildNormalizedMap(rawText);
  if (!norm || !normToRawStart.length) return { snippet: rawText, highlights: [] };

  const rawRanges: TranscriptHighlight[] = [];
  let firstMatchRaw = -1;

  for (const term of terms) {
    if (!term) continue;
    let pos = norm.indexOf(term);
    while (pos !== -1) {
      const rawStart = normToRawStart[pos] ?? 0;
      const lastNormIdx = Math.min(normToRawEnd.length - 1, pos + term.length - 1);
      const rawEnd = Math.min(rawText.length, normToRawEnd[lastNormIdx] ?? rawStart);
      if (rawEnd > rawStart) {
        rawRanges.push({ start: rawStart, end: rawEnd });
        if (firstMatchRaw === -1 || (anchorTerm && term === anchorTerm && rawStart < firstMatchRaw)) {
          firstMatchRaw = rawStart;
        }
      }
      pos = norm.indexOf(term, pos + term.length);
    }
  }

  rawRanges.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: TranscriptHighlight[] = [];
  for (const range of rawRanges) {
    const prev = merged[merged.length - 1];
    if (prev && range.start <= prev.end) {
      prev.end = Math.max(prev.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }

  if (rawText.length <= SnippetMaxChars) {
    return { snippet: rawText, highlights: merged };
  }

  const focus = firstMatchRaw >= 0 ? firstMatchRaw : 0;
  let sliceStart = Math.max(0, focus - Math.floor(SnippetMaxChars / 3));
  if (sliceStart > 0 && isLowSurrogate(rawText.charCodeAt(sliceStart))) sliceStart -= 1;
  if (sliceStart > 0) {
    const nextSpace = rawText.indexOf(' ', sliceStart);
    if (nextSpace !== -1 && nextSpace < focus) sliceStart = nextSpace + 1;
  }

  let sliceEnd = Math.min(rawText.length, sliceStart + SnippetMaxChars);
  if (sliceEnd < rawText.length && isLowSurrogate(rawText.charCodeAt(sliceEnd))) sliceEnd += 1;
  if (sliceEnd < rawText.length) {
    const prevSpace = rawText.lastIndexOf(' ', sliceEnd);
    if (prevSpace > focus + 12) sliceEnd = prevSpace;
  }

  const prefix = sliceStart > 0 ? '…' : '';
  const suffix = sliceEnd < rawText.length ? '…' : '';
  const body = rawText.slice(sliceStart, sliceEnd).trim();
  const trimLead = rawText.slice(sliceStart, sliceEnd).length - rawText.slice(sliceStart, sliceEnd).trimStart().length;
  const effectiveStart = sliceStart + trimLead;

  const highlights: TranscriptHighlight[] = [];
  for (const range of merged) {
    const start = Math.max(0, range.start - effectiveStart);
    const end = Math.min(body.length, range.end - effectiveStart);
    if (end > start) {
      highlights.push({ start: prefix.length + start, end: prefix.length + end });
    }
  }

  return { snippet: `${prefix}${body}${suffix}`, highlights };
}

function boundedEditDistance(a: string, b: string, maxDistance: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDistance) return maxDistance + 1;
  if (a === b) return 0;

  let prev = new Array<number>(lenB + 1);
  let curr = new Array<number>(lenB + 1);
  for (let j = 0; j <= lenB; j += 1) prev[j] = j;

  for (let i = 1; i <= lenA; i += 1) {
    curr[0] = i;
    let rowMin = i;
    const chA = a[i - 1]!;
    for (let j = 1; j <= lenB; j += 1) {
      const cost = chA === b[j - 1]! ? 0 : 1;
      const val = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDistance) return maxDistance + 1;
    const swap = prev;
    prev = curr;
    curr = swap;
  }

  return prev[lenB]!;
}

function searchExactLines(
  index: TranscriptIndex,
  normalizedQuery: string,
  newestFirst: boolean,
): { matches: TranscriptMatch[]; matchedLineIds: Set<number> } {
  const { lines, normLines, cues, cueKinds } = index;
  const wholeMatches: TranscriptMatch[] = [];
  const partialMatches: TranscriptMatch[] = [];
  const matchedLineIds = new Set<number>();
  let lastTime = -Infinity;

  for (let i = 0; i < lines.length && wholeMatches.length + partialMatches.length < MaxSearchMatches; i += 1) {
    const norm = normLines[i]!;
    const nextNorm = i + 1 < lines.length ? normLines[i + 1]! : '';
    const combined = nextNorm ? `${norm} ${nextNorm}` : norm;
    const pos = combined.indexOf(normalizedQuery);
    if (pos === -1 || pos >= norm.length) continue;

    const line = lines[i]!;
    const spansNext = pos + normalizedQuery.length > norm.length && i + 1 < lines.length;
    const nextLine = spansNext ? lines[i + 1]! : null;
    const displayText = nextLine ? `${line.text} ${nextLine.text}` : line.text;
    const wholeWord = isWholeWordBoundary(combined, pos, pos + normalizedQuery.length);
    const { time, speechKind } = pinCueAtNormOffset(cues, cueKinds, line, nextLine, pos);

    if (time - lastTime < CoalesceWindowSeconds) {
      if (!(wholeWord && partialMatches.length > 0 && lastTime >= time - CoalesceWindowSeconds)) {
        continue;
      }
    }

    lastTime = time;
    matchedLineIds.add(line.id);
    const { snippet, highlights } = buildHighlightedSnippet(displayText, [normalizedQuery], normalizedQuery);
    const entry: TranscriptMatch = {
      id: `exact-${line.id}`,
      kind: 'exact',
      speechKind,
      time,
      end: spansNext ? lines[i + 1]!.end : line.end,
      snippet,
      highlights,
      wholeWord,
    };

    if (wholeWord) wholeMatches.push(entry);
    else partialMatches.push(entry);
  }

  if (newestFirst) {
    wholeMatches.reverse();
    partialMatches.reverse();
  }

  return { matches: [...wholeMatches, ...partialMatches], matchedLineIds };
}

function searchFuzzyBm25(
  index: TranscriptIndex,
  queryTerms: string[],
  excludedLineIds: Set<number>,
  limit: number,
): TranscriptMatch[] {
  if (!queryTerms.length || !index.lines.length || limit <= 0) return [];

  const totalDocs = index.lines.length;
  const avgDocLen = Math.max(1, index.avgLineTokens);

  const termCandidates = queryTerms.map((term, termIdx) => {
    const isLast = termIdx === queryTerms.length - 1;
    const maxDist = term.length >= 7 ? 2 : term.length >= 4 ? 1 : 0;
    const matchedTokens: Array<{ token: string; boost: number }> = [];

    if (index.invertedIndex.has(term)) {
      matchedTokens.push({ token: term, boost: 1 });
    }

    if (term.length >= 2) {
      for (const vocabToken of index.invertedIndex.keys()) {
        if (vocabToken === term) continue;
        if ((isLast || term.length >= 3) && vocabToken.startsWith(term)) {
          matchedTokens.push({ token: vocabToken, boost: 0.65 });
          continue;
        }
        if (maxDist > 0 && Math.abs(vocabToken.length - term.length) <= maxDist) {
          if (term.length === 4 && vocabToken[0] !== term[0] && vocabToken[1] !== term[0]) continue;
          const dist = boundedEditDistance(term, vocabToken, maxDist);
          if (dist <= maxDist) {
            matchedTokens.push({ token: vocabToken, boost: dist === 1 ? 0.48 : 0.32 });
          }
        }
      }
    }

    return matchedTokens;
  });

  const lineScores = new Map<
    number,
    { score: number; matchedQueryCount: number; matchedTokens: Set<string>; bestToken: string; bestTokenScore: number }
  >();

  for (let termIdx = 0; termIdx < termCandidates.length; termIdx += 1) {
    const expansions = termCandidates[termIdx]!;
    if (!expansions.length) continue;

    const perTermBest = new Map<number, { score: number; token: string }>();
    for (const { token, boost } of expansions) {
      const postings = index.invertedIndex.get(token);
      if (!postings) continue;
      const df = postings.length;
      const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));

      for (const lineId of postings) {
        if (excludedLineIds.has(lineId)) continue;
        const docLen = index.lineTokenCounts[lineId] ?? avgDocLen;
        const bm25 = idf * ((1 + Bm25K1) / (1 + Bm25K1 * (1 - Bm25B + Bm25B * (docLen / avgDocLen)))) * boost;
        const prev = perTermBest.get(lineId);
        if (!prev || bm25 > prev.score) {
          perTermBest.set(lineId, { score: bm25, token });
        }
      }
    }

    for (const [lineId, best] of perTermBest) {
      let acc = lineScores.get(lineId);
      if (!acc) {
        acc = {
          score: 0,
          matchedQueryCount: 0,
          matchedTokens: new Set(),
          bestToken: best.token,
          bestTokenScore: best.score,
        };
        lineScores.set(lineId, acc);
      }
      acc.score += best.score;
      acc.matchedQueryCount += 1;
      acc.matchedTokens.add(best.token);
      if (best.score > acc.bestTokenScore) {
        acc.bestToken = best.token;
        acc.bestTokenScore = best.score;
      }
    }
  }

  const requiredTerms = queryTerms.length <= 3 ? queryTerms.length : Math.ceil(queryTerms.length * 0.65);
  let ranked = [...lineScores.entries()]
    .filter(([, meta]) => meta.matchedQueryCount === queryTerms.length)
    .sort((a, b) => b[1].score - a[1].score);

  if (!ranked.length && requiredTerms < queryTerms.length) {
    ranked = [...lineScores.entries()]
      .filter(([, meta]) => meta.matchedQueryCount >= requiredTerms)
      .sort((a, b) => b[1].matchedQueryCount - a[1].matchedQueryCount || b[1].score - a[1].score);
  }

  const results: TranscriptMatch[] = [];
  for (const [lineId, meta] of ranked) {
    if (results.length >= limit) break;
    const line = index.lines[lineId];
    if (!line) continue;

    const termsToHighlight = [...meta.matchedTokens];
    const tokenOffset = findWholeTokenOffset(index.normLines[lineId] ?? '', meta.bestToken);
    const { time, speechKind } = pinCueAtNormOffset(index.cues, index.cueKinds, line, null, tokenOffset);
    const { snippet, highlights } = buildHighlightedSnippet(line.text, termsToHighlight, meta.bestToken);

    results.push({
      id: `fuzzy-${line.id}`,
      kind: 'fuzzy',
      speechKind,
      time,
      end: line.end,
      snippet,
      highlights,
      score: meta.score,
    });
  }

  return results;
}

export function searchTranscript(
  index: TranscriptIndex,
  rawQuery: string,
  newestFirst: boolean,
): TranscriptSearchResult {
  const normalized = normalizeTranscriptText(rawQuery);

  if (!normalized) {
    const ordered = newestFirst ? [...index.lines].reverse() : index.lines;
    return {
      mode: 'browse',
      exactCount: 0,
      fuzzyCount: 0,
      matches: ordered.map((line) => ({
        id: `line-${line.id}`,
        kind: 'browse',
        speechKind: line.kind,
        time: line.start,
        end: line.end,
        snippet: line.text,
        highlights: [],
      })),
    };
  }

  if (!index.lines.length) {
    return { mode: 'search', exactCount: 0, fuzzyCount: 0, matches: [] };
  }

  const { matches: exactMatches, matchedLineIds } = searchExactLines(index, normalized, newestFirst);
  const queryTerms = [...new Set(tokenizeNormalized(normalized).filter((term) => term.length >= 2))];
  const remainingSlots = Math.min(MaxFuzzyMatches, Math.max(0, MaxSearchMatches - exactMatches.length));
  const fuzzyMatches =
    queryTerms.length > 0 && remainingSlots > 0
      ? searchFuzzyBm25(index, queryTerms, matchedLineIds, remainingSlots)
      : [];

  return {
    mode: 'search',
    exactCount: exactMatches.length,
    fuzzyCount: fuzzyMatches.length,
    matches: [...exactMatches, ...fuzzyMatches],
  };
}
