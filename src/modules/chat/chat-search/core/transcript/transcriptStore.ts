import { EmptyTranscriptIndex } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type {
  RawVttCue,
  SubtitleSegment,
  TranscriptBrowseBlock,
  TranscriptChunk,
  TranscriptIndex,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { appendNormalizedText, normalizeWord } from '~/modules/chat/chat-search/core/transcript/vttParser';

// Kick live auto-captions emit ~2s after speech begins; shifting timestamps aligns displayed times and seeks with audio.
const AsrLeadInSeconds = 2;
const MaxChunkInterpolationSeconds = 4;
const MaxOverlapWords = 16;
const BrowseGapBreakSeconds = 3;
const BrowseMaxDurationSeconds = 10;
const BrowseMaxChars = 140;
const BrowseSentenceBreakChars = 80;

function splitWords(text: string): string[] {
  return text.split(' ').filter(Boolean);
}

function normalizedPrefixMatches(prevNorm: string[], nextNorm: string[], length: number): boolean {
  for (let i = 0; i < length; i += 1) {
    if (prevNorm[i] !== nextNorm[i]) return false;
  }
  return true;
}

function countPrefixMismatches(prevNorm: string[], nextNorm: string[], length: number): number {
  let mismatches = 0;
  for (let i = 0; i < length; i += 1) {
    if (prevNorm[i] !== nextNorm[i]) mismatches += 1;
  }
  return mismatches;
}

function containsSubsequence(haystack: string[], needle: string[]): boolean {
  if (!needle.length || needle.length > haystack.length) return false;
  const limit = haystack.length - needle.length;
  for (let start = 0; start <= limit; start += 1) {
    let matches = true;
    for (let i = 0; i < needle.length; i += 1) {
      if (haystack[start + i] !== needle[i]) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

function findFuzzyWordOverlap(prevNorm: string[], nextNorm: string[]): number {
  const maxOverlap = Math.min(MaxOverlapWords, prevNorm.length, nextNorm.length);
  for (let len = maxOverlap; len >= 2; len -= 1) {
    let mismatches = 0;
    const allowedMismatches = len >= 5 ? 1 : 0;
    for (let i = 0; i < len; i += 1) {
      if (prevNorm[prevNorm.length - len + i] !== nextNorm[i]) {
        mismatches += 1;
        if (mismatches > allowedMismatches) break;
      }
    }
    if (mismatches <= allowedMismatches) return len;
  }

  const lastPrev = prevNorm[prevNorm.length - 1];
  const firstNext = nextNorm[0];
  if (lastPrev && firstNext && lastPrev.length >= 6 && lastPrev === firstNext) return 1;

  return 0;
}

function buildBrowseBlocks(chunks: TranscriptChunk[]): TranscriptBrowseBlock[] {
  if (!chunks.length) return [];

  const blocks: TranscriptBrowseBlock[] = [];
  let start = chunks[0]!.time;
  let end = chunks[0]!.end;
  let parts: string[] = [chunks[0]!.text];
  let length = chunks[0]!.text.length;

  const flush = (): void => {
    blocks.push({ id: `block-${blocks.length}`, time: start, end, text: parts.join(' ') });
  };

  for (let i = 1; i < chunks.length; i += 1) {
    const chunk = chunks[i]!;
    const endedSentence = /[.!?]$/u.test(parts[parts.length - 1] ?? '');
    const shouldBreak =
      chunk.time - end > BrowseGapBreakSeconds ||
      chunk.time - start >= BrowseMaxDurationSeconds ||
      length + chunk.text.length + 1 > BrowseMaxChars ||
      (endedSentence && length >= BrowseSentenceBreakChars);

    if (shouldBreak) {
      flush();
      start = chunk.time;
      end = chunk.end;
      parts = [chunk.text];
      length = chunk.text.length;
    } else {
      parts.push(chunk.text);
      length += chunk.text.length + 1;
      end = Math.max(end, chunk.end);
    }
  }

  flush();
  return blocks;
}

/**
 * Incrementally merges contiguous WebVTT segments, deduplicating Kick's rolling ASR captions
 * (including punctuation changes, partial-word completions, and mid-sentence self-corrections).
 */
export class IncrementalTranscriptStore {
  readonly segments: SubtitleSegment[];
  private readonly cuesBySegment = new Map<number, RawVttCue[]>();

  private flushedSegment = 0;
  private prevNorm: string[] = [];
  private prevJoinedNorm = '';
  private readonly chunks: TranscriptChunk[] = [];
  private readonly chunkOffsets: number[] = [];
  private readonly chunkNormStarts: number[] = [];
  private readonly normChars: string[] = [];
  private readonly normRawIndices: number[] = [];
  private normalizedChunkCount = 0;
  private textLength = 0;
  private cachedSnapshot: TranscriptIndex = EmptyTranscriptIndex;
  private dirty = false;

  constructor(segments: SubtitleSegment[]) {
    this.segments = segments;
  }

  hasSegment(index: number): boolean {
    return this.cuesBySegment.has(index);
  }

  get loadedCount(): number {
    return this.cuesBySegment.size;
  }

  setSegmentCues(index: number, cues: RawVttCue[]): void {
    this.cuesBySegment.set(index, cues);
    this.flushContiguous();
  }

  flushContiguous(): void {
    while (this.flushedSegment < this.segments.length && this.cuesBySegment.has(this.flushedSegment)) {
      const cues = this.cuesBySegment.get(this.flushedSegment);
      this.flushedSegment += 1;
      if (cues?.length) {
        for (const cue of cues) this.ingestCue(cue);
      }
    }
  }

  flushRemaining(): void {
    while (this.flushedSegment < this.segments.length) {
      const cues = this.cuesBySegment.get(this.flushedSegment);
      this.flushedSegment += 1;
      if (cues?.length) {
        for (const cue of cues) this.ingestCue(cue);
      }
    }
  }

  getSnapshot(): TranscriptIndex {
    if (!this.dirty) return this.cachedSnapshot;
    this.dirty = false;

    this.syncNormalizedIndex();
    const chunks = this.chunks.slice();
    const chunkOffsets = this.chunkOffsets.slice();
    const fullText = chunks.map((chunk) => chunk.text).join(' ');
    const trimmedLength =
      this.normChars.length > 0 && this.normChars[this.normChars.length - 1] === ' '
        ? this.normChars.length - 1
        : this.normChars.length;
    const normText =
      trimmedLength === this.normChars.length
        ? this.normChars.join('')
        : this.normChars.slice(0, trimmedLength).join('');

    this.cachedSnapshot = {
      chunks,
      browseBlocks: buildBrowseBlocks(chunks),
      fullText,
      normText,
      normToRaw: Int32Array.from(this.normRawIndices.slice(0, trimmedLength)),
      chunkOffsets,
    };
    return this.cachedSnapshot;
  }

  private syncNormalizedIndex(): void {
    for (let i = this.normalizedChunkCount; i < this.chunks.length; i += 1) {
      this.chunkNormStarts[i] = this.normChars.length;
      const chunk = this.chunks[i]!;
      const offset = this.chunkOffsets[i]!;
      if (i > 0 && this.normChars.length > 0 && this.normChars[this.normChars.length - 1] !== ' ') {
        this.normChars.push(' ');
        this.normRawIndices.push(Math.max(0, offset - 1));
      }
      appendNormalizedText(chunk.text, offset, this.normChars, this.normRawIndices);
    }
    this.normalizedChunkCount = this.chunks.length;
  }

  private pushChunk(time: number, end: number, text: string): void {
    const adjustedStart = Math.max(0, time - AsrLeadInSeconds);
    const adjustedEnd = Math.max(adjustedStart, end - AsrLeadInSeconds);
    const offset = this.chunks.length === 0 ? 0 : this.textLength + 1;

    this.chunkOffsets.push(offset);
    this.chunks.push({
      id: this.chunks.length,
      time: adjustedStart,
      spokenEnd: Math.min(adjustedStart + MaxChunkInterpolationSeconds, Math.max(adjustedStart + 1.5, adjustedEnd)),
      end: adjustedEnd,
      text,
    });
    this.textLength = offset + text.length;
    this.dirty = true;
  }

  private replaceLastChunkWord(previousPartialNorm: string, completedWord: string, cueEnd: number): void {
    const lastIndex = this.chunks.length - 1;
    const last = this.chunks[lastIndex];
    if (!last) return;
    const lastWords = splitWords(last.text);
    const tail = lastWords[lastWords.length - 1];
    if (!tail || normalizeWord(tail) !== previousPartialNorm) return;

    lastWords[lastWords.length - 1] = completedWord;
    last.text = lastWords.join(' ');
    last.end = Math.max(last.end, Math.max(0, cueEnd - AsrLeadInSeconds));
    this.textLength += completedWord.length - tail.length;

    if (this.normalizedChunkCount > lastIndex) {
      const rewindTo = this.chunkNormStarts[lastIndex] ?? 0;
      this.normChars.length = rewindTo;
      this.normRawIndices.length = rewindTo;
      this.normalizedChunkCount = lastIndex;
    }

    this.dirty = true;
  }

  private ingestCue(cue: RawVttCue): void {
    const words = splitWords(cue.text);
    if (!words.length) return;

    const normWords = words.map(normalizeWord);
    const joinedNorm = normWords.join(' ');
    const adjustedEnd = Math.max(0, cue.end - AsrLeadInSeconds);

    if (joinedNorm && joinedNorm === this.prevJoinedNorm) {
      const last = this.chunks[this.chunks.length - 1];
      if (last) last.end = Math.max(last.end, adjustedEnd);
      return;
    }

    const prevLen = this.prevNorm.length;
    let emittedText: string | null;

    if (prevLen > 0 && normWords.length >= prevLen && normalizedPrefixMatches(this.prevNorm, normWords, prevLen)) {
      const added = words.slice(prevLen);
      emittedText = added.length ? added.join(' ') : null;
    } else if (
      prevLen >= 1 &&
      normWords.length >= prevLen &&
      normalizedPrefixMatches(this.prevNorm, normWords, prevLen - 1) &&
      this.prevNorm[prevLen - 1]!.length > 0 &&
      normWords[prevLen - 1]!.startsWith(this.prevNorm[prevLen - 1]!)
    ) {
      this.replaceLastChunkWord(this.prevNorm[prevLen - 1]!, words[prevLen - 1]!, cue.end);
      const added = words.slice(prevLen);
      emittedText = added.length ? added.join(' ') : null;
    } else if (
      prevLen >= 4 &&
      normWords.length >= prevLen &&
      normWords[0] === this.prevNorm[0] &&
      normWords[1] === this.prevNorm[1]
    ) {
      const mismatches = countPrefixMismatches(this.prevNorm, normWords, prevLen);
      if (mismatches <= 2 || (prevLen - mismatches) / prevLen >= 0.72) {
        const added = words.slice(prevLen);
        emittedText = added.length ? added.join(' ') : null;
      } else {
        const overlap = findFuzzyWordOverlap(this.prevNorm, normWords);
        const added = overlap > 0 ? words.slice(overlap) : words;
        emittedText = added.length ? added.join(' ') : null;
      }
    } else if (prevLen > 0) {
      if (normWords.length >= 3 && containsSubsequence(this.prevNorm, normWords)) {
        const last = this.chunks[this.chunks.length - 1];
        if (last) last.end = Math.max(last.end, adjustedEnd);
        return;
      }
      const overlap = findFuzzyWordOverlap(this.prevNorm, normWords);
      const added = overlap > 0 ? words.slice(overlap) : words;
      emittedText = added.length ? added.join(' ') : null;
    } else {
      emittedText = cue.text;
    }

    if (emittedText) {
      this.pushChunk(cue.start, cue.end, emittedText);
    } else {
      const last = this.chunks[this.chunks.length - 1];
      if (last) last.end = Math.max(last.end, adjustedEnd);
    }

    this.prevNorm = normWords;
    this.prevJoinedNorm = joinedNorm;
  }
}
