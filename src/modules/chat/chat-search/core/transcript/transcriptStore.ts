import { detectTranscriptSections } from '~/modules/chat/chat-search/core/transcript/sectionDetector';
import { EmptyTranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type {
  RawVttCue,
  SubtitleSegment,
  TranscriptCue,
  TranscriptIndex,
  TranscriptLine,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import {
  normalizeTranscriptText,
  normalizeWord,
  tokenizeNormalized,
} from '~/modules/chat/chat-search/core/transcript/vttParser';

const LineWindowSeconds = 18;
const LineGapBreakSeconds = 3.5;
const LineMaxChars = 240;
const LineSentenceBreakChars = 130;
const MaxChainGapSeconds = 6;

function splitWords(text: string): string[] {
  return text.split(' ').filter(Boolean);
}

function isExactPrefixContinuation(prev: RawVttCue, next: RawVttCue): boolean {
  return (
    next.start - prev.end <= MaxChainGapSeconds &&
    next.text.length > prev.text.length &&
    next.text.startsWith(prev.text)
  );
}

function isNormalizedPrefixContinuation(prev: RawVttCue, next: RawVttCue): boolean {
  if (next.start - prev.end > MaxChainGapSeconds) return false;
  const prevWords = splitWords(prev.text).map(normalizeWord).filter(Boolean);
  const nextWords = splitWords(next.text).map(normalizeWord).filter(Boolean);
  if (prevWords.length === 0 || nextWords.length < prevWords.length) return false;

  // Match all preceding words verbatim, allowing the final word to be a partial prefix completion.
  for (let i = 0; i < prevWords.length - 1; i += 1) {
    if (prevWords[i] !== nextWords[i]) return false;
  }

  const lastPrev = prevWords[prevWords.length - 1]!;
  const matchingNext = nextWords[prevWords.length - 1]!;
  return matchingNext === lastPrev ? nextWords.length > prevWords.length : matchingNext.startsWith(lastPrev);
}

/**
 * Deduplicates Kick's rolling IVS live-ASR WebVTT cues:
 * 1. Sorts cues chronologically across segment boundaries and collapses exact duplicates.
 * 2. Walks growing prefix chains, holding back any unfinished trailing word so partial words
 *    (e.g. `the en` -> `the ending`) emit cleanly once completed without losing timing.
 * 3. Preserves exact per-cue start timestamps and avoids eating repeated words across sentence resets.
 */
export function deduplicateVttCues(rawCues: RawVttCue[]): TranscriptCue[] {
  if (!rawCues.length) return [];

  const sorted = [...rawCues].sort((a, b) => a.start - b.start || a.end - b.end);
  const unique: RawVttCue[] = [];

  for (const cue of sorted) {
    const prev = unique[unique.length - 1];
    if (prev && prev.text === cue.text) {
      prev.end = Math.max(prev.end, cue.end);
    } else {
      unique.push({ start: cue.start, end: cue.end, text: cue.text });
    }
  }

  const result: TranscriptCue[] = [];
  let i = 0;

  while (i < unique.length) {
    let end = i;
    while (
      end + 1 < unique.length &&
      (isExactPrefixContinuation(unique[end]!, unique[end + 1]!) ||
        isNormalizedPrefixContinuation(unique[end]!, unique[end + 1]!))
    ) {
      end += 1;
    }

    if (end === i) {
      const only = unique[i]!;
      result.push({ start: only.start, end: only.end, text: only.text });
      i += 1;
      continue;
    }

    // Check whether the entire chain is strict character-prefix growth (the common Kick IVS case).
    let allExact = true;
    for (let k = i; k < end; k += 1) {
      if (!isExactPrefixContinuation(unique[k]!, unique[k + 1]!)) {
        allExact = false;
        break;
      }
    }

    if (allExact) {
      let charCursor = 0;
      for (let k = i; k <= end; k += 1) {
        const cur = unique[k]!;
        const next = k < end ? unique[k + 1] : undefined;
        let cutEnd = cur.text.length;

        // Hold back an incomplete trailing word if the next cue continues it without whitespace.
        if (next && !/\s/u.test(next.text[cur.text.length] ?? ' ') && !/\s$/u.test(cur.text)) {
          const lastSpace = cur.text.lastIndexOf(' ');
          cutEnd = lastSpace > charCursor ? lastSpace : charCursor;
        }

        const piece = cur.text.slice(charCursor, cutEnd).trim();
        if (piece) result.push({ start: cur.start, end: cur.end, text: piece });
        charCursor = cutEnd;
      }
    } else {
      let wordCursor = 0;
      for (let k = i; k <= end; k += 1) {
        const cur = unique[k]!;
        const next = k < end ? unique[k + 1] : undefined;
        const curWords = splitWords(cur.text);
        let cutWord = curWords.length;

        if (next && curWords.length > wordCursor) {
          const nextWords = splitWords(next.text);
          const lastWordNorm = normalizeWord(curWords[curWords.length - 1]!);
          const nextAlignedNorm = normalizeWord(nextWords[curWords.length - 1] ?? '');
          if (
            lastWordNorm &&
            nextAlignedNorm &&
            nextAlignedNorm !== lastWordNorm &&
            nextAlignedNorm.startsWith(lastWordNorm)
          ) {
            cutWord = Math.max(wordCursor, curWords.length - 1);
          }
        }

        const piece = curWords.slice(wordCursor, cutWord).join(' ').trim();
        if (piece) result.push({ start: cur.start, end: cur.end, text: piece });
        wordCursor = cutWord;
      }
    }

    i = end + 1;
  }

  // Strip Kick ASR's single-word echo across speech pauses (e.g. "...note of that" -> "that oh god").
  for (let k = 1; k < result.length; k += 1) {
    const prev = result[k - 1]!;
    const cur = result[k]!;
    if (cur.start - prev.end < 1.2) continue;
    const prevWords = splitWords(prev.text);
    const curWords = splitWords(cur.text);
    if (!prevWords.length || curWords.length < 2) continue;
    const lastPrevNorm = normalizeWord(prevWords[prevWords.length - 1]!);
    const firstCurNorm = normalizeWord(curWords[0]!);
    if (lastPrevNorm && lastPrevNorm === firstCurNorm) {
      cur.text = curWords.slice(1).join(' ').trim();
    }
  }

  const cleaned = result.filter((cue) => cue.text.length > 0);

  for (let k = 0; k < cleaned.length - 1; k += 1) {
    const cur = cleaned[k]!;
    const next = cleaned[k + 1]!;
    if (cur.end > next.start || cur.end <= cur.start) {
      cur.end = Math.max(cur.start, next.start);
    }
  }

  return cleaned;
}

export function buildTranscriptLines(cues: TranscriptCue[]): TranscriptLine[] {
  if (!cues.length) return [];

  const lines: TranscriptLine[] = [];
  let start = cues[0]!.start;
  let end = cues[0]!.end;
  let firstCue = 0;
  let lastCue = 0;
  let parts: string[] = [cues[0]!.text];
  let length = cues[0]!.text.length;

  const flush = (): void => {
    lines.push({
      id: lines.length,
      start,
      end,
      text: parts.join(' '),
      firstCue,
      lastCue,
    });
  };

  for (let i = 1; i < cues.length; i += 1) {
    const cue = cues[i]!;
    const endedSentence = /[.!?]$/u.test(parts[parts.length - 1] ?? '');
    const shouldBreak =
      cue.start - end >= LineGapBreakSeconds ||
      cue.start - start >= LineWindowSeconds ||
      length + cue.text.length + 1 > LineMaxChars ||
      (endedSentence && length >= LineSentenceBreakChars);

    if (shouldBreak) {
      flush();
      start = cue.start;
      end = cue.end;
      firstCue = i;
      lastCue = i;
      parts = [cue.text];
      length = cue.text.length;
    } else {
      parts.push(cue.text);
      length += cue.text.length + 1;
      end = Math.max(end, cue.end);
      lastCue = i;
    }
  }

  flush();
  return lines;
}

export function buildTranscriptIndexFromCues(
  cues: TranscriptCue[],
  durationSeconds = 0,
  includeSections = true,
): TranscriptIndex {
  if (!cues.length) return EmptyTranscriptIndex;

  const lines = buildTranscriptLines(cues);
  const normLines = new Array<string>(lines.length);
  const invertedIndex = new Map<string, number[]>();
  const termDocFreq = new Map<string, number>();
  const lineTokenCounts = new Uint16Array(lines.length);
  let totalTokens = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const norm = normalizeTranscriptText(lines[i]!.text);
    normLines[i] = norm;
    const tokens = tokenizeNormalized(norm);
    lineTokenCounts[i] = Math.min(65_535, tokens.length);
    totalTokens += tokens.length;

    const seen = new Set<string>();
    for (const token of tokens) {
      if (token.length < 2 || seen.has(token)) continue;
      seen.add(token);
      let postings = invertedIndex.get(token);
      if (!postings) {
        postings = [];
        invertedIndex.set(token, postings);
      }
      postings.push(i);
    }
  }

  for (const [token, postings] of invertedIndex) {
    termDocFreq.set(token, postings.length);
  }

  const lastCueEnd = cues[cues.length - 1]?.end ?? 0;
  const duration = Math.max(durationSeconds, lastCueEnd);
  const sections = includeSections ? detectTranscriptSections(lines, cues, duration) : [];

  return {
    cues,
    lines,
    normLines,
    sections,
    duration,
    invertedIndex,
    termDocFreq,
    avgLineTokens: lines.length ? totalTokens / lines.length : 0,
    lineTokenCounts,
  };
}

/**
 * Buffers segment WebVTT cues during high-concurrency streaming and emits clean deduplicated
 * snapshots progressively while loading, followed by a full-accuracy final index with sections.
 */
export class IncrementalTranscriptStore {
  readonly segments: SubtitleSegment[];
  readonly duration: number;
  private readonly cuesBySegment = new Map<number, RawVttCue[]>();
  private cachedSnapshot: TranscriptIndex = EmptyTranscriptIndex;
  private dirty = false;
  private finalized = false;

  constructor(segments: SubtitleSegment[], duration = 0) {
    this.segments = segments;
    this.duration = duration;
  }

  hasSegment(index: number): boolean {
    return this.cuesBySegment.has(index);
  }

  get loadedCount(): number {
    return this.cuesBySegment.size;
  }

  setSegmentCues(index: number, cues: RawVttCue[]): void {
    this.cuesBySegment.set(index, cues);
    this.dirty = true;
  }

  getSnapshot(finalize = false): TranscriptIndex {
    if (!this.dirty && (!finalize || this.finalized)) return this.cachedSnapshot;
    this.dirty = false;
    if (finalize) this.finalized = true;

    const rawCues: RawVttCue[] = [];
    for (let i = 0; i < this.segments.length; i += 1) {
      const cues = this.cuesBySegment.get(i);
      if (!cues) {
        if (!finalize) break;
        continue;
      }
      for (const cue of cues) rawCues.push(cue);
    }

    if (!rawCues.length) {
      this.cachedSnapshot = EmptyTranscriptIndex;
      return this.cachedSnapshot;
    }

    const deduped = deduplicateVttCues(rawCues);
    this.cachedSnapshot = buildTranscriptIndexFromCues(deduped, this.duration, finalize);
    return this.cachedSnapshot;
  }
}
