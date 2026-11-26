import type {
  TranscriptHighlight,
  TranscriptIndex,
  TranscriptMatch,
  TranscriptSearchResult,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { normalizeQueryText } from '~/modules/chat/chat-search/core/transcript/vttParser';

const CoalesceWindowSeconds = 4;
const NearbyWindowChars = 150;
const SnippetPrefixChars = 56;
const SnippetSuffixChars = 96;
const MaxSearchMatches = 500;

function findChunkIndexForOffset(chunkOffsets: number[], offset: number): number {
  let low = 0;
  let high = chunkOffsets.length - 1;
  let result = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (chunkOffsets[mid]! <= offset) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return result;
}

function interpolateMatchTime(index: TranscriptIndex, rawStart: number): { time: number; end: number } {
  const chunkIndex = findChunkIndexForOffset(index.chunkOffsets, rawStart);
  const chunk = index.chunks[chunkIndex];
  if (!chunk) return { time: 0, end: 0 };

  const chunkOffset = index.chunkOffsets[chunkIndex] ?? 0;
  const charRatio = chunk.text.length > 0 ? Math.min(1, Math.max(0, (rawStart - chunkOffset) / chunk.text.length)) : 0;
  return {
    time: chunk.time + charRatio * Math.max(0, chunk.spokenEnd - chunk.time),
    end: chunk.end,
  };
}

function mapNormalizedSpanToRaw(
  normToRaw: Int32Array,
  fullTextLength: number,
  normStart: number,
  normEnd: number,
): { rawStart: number; rawEnd: number } {
  const safeStart = Math.max(0, Math.min(normStart, normToRaw.length - 1));
  const safeLast = Math.max(safeStart, Math.min(normEnd - 1, normToRaw.length - 1));
  const rawStart = normToRaw[safeStart] ?? 0;
  const rawEnd = Math.min(fullTextLength, (normToRaw[safeLast] ?? rawStart) + 1);
  return { rawStart, rawEnd };
}

function buildSnippetFromNormalized(
  index: TranscriptIndex,
  normStart: number,
  normEnd: number,
  terms: string[],
): { snippet: string; highlights: TranscriptHighlight[]; rawStart: number } {
  const { fullText, normText, normToRaw } = index;
  const { rawStart, rawEnd } = mapNormalizedSpanToRaw(normToRaw, fullText.length, normStart, normEnd);

  let sliceStart = Math.max(0, rawStart - SnippetPrefixChars);
  let sliceEnd = Math.min(fullText.length, rawEnd + SnippetSuffixChars);

  if (sliceStart > 0) {
    const nextSpace = fullText.indexOf(' ', sliceStart);
    if (nextSpace !== -1 && nextSpace < rawStart) sliceStart = nextSpace + 1;
  }

  if (sliceEnd < fullText.length) {
    const prevSpace = fullText.lastIndexOf(' ', sliceEnd);
    if (prevSpace > rawEnd) sliceEnd = prevSpace;
  }

  const prefix = sliceStart > 0 ? '…' : '';
  const suffix = sliceEnd < fullText.length ? '…' : '';
  const body = fullText.slice(sliceStart, sliceEnd);
  const snippet = `${prefix}${body}${suffix}`;

  let normWindowStart = normStart;
  while (normWindowStart > 0 && normToRaw[normWindowStart - 1]! >= sliceStart) normWindowStart -= 1;

  let normWindowEnd = normEnd;
  while (normWindowEnd < normToRaw.length && normToRaw[normWindowEnd]! < sliceEnd) normWindowEnd += 1;

  const normSlice = normText.slice(normWindowStart, normWindowEnd);
  const rawRanges: TranscriptHighlight[] = [];

  for (const term of terms) {
    if (!term) continue;
    let pos = normSlice.indexOf(term);
    while (pos !== -1) {
      const span = mapNormalizedSpanToRaw(
        normToRaw,
        fullText.length,
        normWindowStart + pos,
        normWindowStart + pos + term.length,
      );
      const start = Math.max(0, span.rawStart - sliceStart);
      const end = Math.min(body.length, span.rawEnd - sliceStart);
      if (end > start) rawRanges.push({ start: prefix.length + start, end: prefix.length + end });
      pos = normSlice.indexOf(term, pos + term.length);
    }
  }

  rawRanges.sort((a, b) => a.start - b.start || b.end - a.end);
  const highlights: TranscriptHighlight[] = [];
  for (const range of rawRanges) {
    const last = highlights[highlights.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
    } else {
      highlights.push({ ...range });
    }
  }

  return { snippet, highlights, rawStart };
}

function isWholeWordBoundary(text: string, start: number, end: number): boolean {
  return (start === 0 || text[start - 1] === ' ') && (end >= text.length || text[end] === ' ');
}

function searchExactMatches(index: TranscriptIndex, normalized: string, newestFirst: boolean): TranscriptMatch[] {
  const matches: TranscriptMatch[] = [];
  let lastTime = -Infinity;
  let pos = index.normText.indexOf(normalized);

  while (pos !== -1 && matches.length < MaxSearchMatches) {
    const endPos = pos + normalized.length;
    const wholeWord = isWholeWordBoundary(index.normText, pos, endPos);
    const { snippet, highlights, rawStart } = buildSnippetFromNormalized(index, pos, endPos, [normalized]);
    const timing = interpolateMatchTime(index, rawStart);

    if (timing.time - lastTime >= CoalesceWindowSeconds) {
      matches.push({ id: `exact-${pos}`, time: timing.time, end: timing.end, snippet, highlights, wholeWord });
      lastTime = timing.time;
    } else if (wholeWord && matches.length > 0 && !matches[matches.length - 1]!.wholeWord) {
      matches[matches.length - 1] = {
        id: `exact-${pos}`,
        time: timing.time,
        end: timing.end,
        snippet,
        highlights,
        wholeWord: true,
      };
      lastTime = timing.time;
    }

    pos = index.normText.indexOf(normalized, endPos);
  }

  const wholeWordMatches = matches.filter((match) => match.wholeWord);
  const partialMatches = matches.filter((match) => !match.wholeWord);
  if (newestFirst) {
    wholeWordMatches.reverse();
    partialMatches.reverse();
  }
  return [...wholeWordMatches, ...partialMatches];
}

function searchNearbyMatches(index: TranscriptIndex, normalized: string, newestFirst: boolean): TranscriptMatch[] {
  const terms = [...new Set(normalized.split(' ').filter((term) => term.length >= 2))];
  if (terms.length < 2) return [];

  const anchor = terms.reduce((longest, term) => (term.length > longest.length ? term : longest), terms[0]!);
  const otherTerms = terms.filter((term) => term !== anchor);
  const matches: TranscriptMatch[] = [];
  let lastTime = -Infinity;
  let pos = index.normText.indexOf(anchor);

  while (pos !== -1 && matches.length < MaxSearchMatches) {
    const windowStart = Math.max(0, pos - NearbyWindowChars);
    const windowEnd = Math.min(index.normText.length, pos + anchor.length + NearbyWindowChars);
    const slice = index.normText.slice(windowStart, windowEnd);

    if (otherTerms.every((term) => slice.includes(term))) {
      let minStart = pos;
      let maxEnd = pos + anchor.length;
      for (const term of otherTerms) {
        const rel = slice.indexOf(term);
        if (rel >= 0) {
          minStart = Math.min(minStart, windowStart + rel);
          maxEnd = Math.max(maxEnd, windowStart + rel + term.length);
        }
      }

      const { snippet, highlights, rawStart } = buildSnippetFromNormalized(index, minStart, maxEnd, terms);
      const timing = interpolateMatchTime(index, rawStart);
      if (timing.time - lastTime >= CoalesceWindowSeconds) {
        matches.push({ id: `nearby-${minStart}`, time: timing.time, end: timing.end, snippet, highlights });
        lastTime = timing.time;
      }
    }

    pos = index.normText.indexOf(anchor, pos + anchor.length);
  }

  if (newestFirst) matches.reverse();
  return matches;
}

export function searchTranscript(
  index: TranscriptIndex,
  rawQuery: string,
  newestFirst: boolean,
): TranscriptSearchResult {
  const normalized = normalizeQueryText(rawQuery);

  if (!normalized) {
    const ordered = newestFirst ? [...index.browseBlocks].reverse() : index.browseBlocks;
    return {
      mode: 'browse',
      matches: ordered.map((block) => ({
        id: block.id,
        time: block.time,
        end: block.end,
        snippet: block.text,
        highlights: [],
      })),
    };
  }

  if (!index.normText) return { mode: 'exact', matches: [] };

  const exactMatches = searchExactMatches(index, normalized, newestFirst);
  if (exactMatches.length > 0) return { mode: 'exact', matches: exactMatches };

  return { mode: 'nearby', matches: searchNearbyMatches(index, normalized, newestFirst) };
}
