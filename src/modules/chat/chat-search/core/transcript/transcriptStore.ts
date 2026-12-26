import { decodeRollUpCaptions } from '~/modules/chat/chat-search/core/transcript/captionDecoder';
import { createChapters } from '~/modules/chat/chat-search/core/transcript/chapters';
import type { StreamNames } from '~/modules/chat/chat-search/core/transcript/chapterTopics';
import { classifySongCues } from '~/modules/chat/chat-search/core/transcript/songDetector';
import {
  CueKindLyrics,
  CueKindSpeech,
  decodeCueKind,
  EmptyTranscriptIndex,
  LineGapBreakSeconds,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import type {
  RawVttCue,
  SubtitleSegment,
  TranscriptCue,
  TranscriptIndex,
  TranscriptLine,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { normalizeTranscriptText, tokenizeNormalized } from '~/modules/chat/chat-search/core/transcript/transcriptText';

const LineWindowSeconds = 18;
const LineMaxChars = 240;
const LineSentenceBreakChars = 130;

export function buildTranscriptLines(cues: TranscriptCue[], cueKinds?: Uint8Array): TranscriptLine[] {
  if (!cues.length) return [];

  const lines: TranscriptLine[] = [];
  let start = cues[0]!.start;
  let end = cues[0]!.end;
  let firstCue = 0;
  let lastCue = 0;
  let lineKindCode = cueKinds?.[0] ?? CueKindSpeech;
  let parts: string[] = [cues[0]!.text];
  let length = cues[0]!.text.length;

  const flush = (): void => {
    lines.push({
      id: lines.length,
      start,
      end,
      text: parts.join(' '),
      kind: decodeCueKind(lineKindCode),
      firstCue,
      lastCue,
    });
  };

  for (let i = 1; i < cues.length; i += 1) {
    const cue = cues[i]!;
    const cueKindCode = cueKinds?.[i] ?? CueKindSpeech;
    const endedSentence = /[.!?]$/u.test(parts[parts.length - 1] ?? '');
    // Always break display rows when transitioning into or out of detected song lyrics.
    const lyricsBoundary = (cueKindCode === CueKindLyrics) !== (lineKindCode === CueKindLyrics);

    const shouldBreak =
      lyricsBoundary ||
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
      lineKindCode = cueKindCode;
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
  durationSeconds: number,
  names: StreamNames,
): TranscriptIndex {
  if (!cues.length) return EmptyTranscriptIndex;

  const cueKinds = classifySongCues(cues);
  const lines = buildTranscriptLines(cues, cueKinds);
  const normLines = new Array<string>(lines.length);
  const invertedIndex = new Map<string, number[]>();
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

  const lastCueEnd = cues[cues.length - 1]?.end ?? 0;
  const duration = Math.max(durationSeconds, lastCueEnd);
  const sections = createChapters(lines, cues, duration, names);

  return {
    cues,
    cueKinds,
    lines,
    normLines,
    sections,
    duration,
    invertedIndex,
    avgLineTokens: lines.length ? totalTokens / lines.length : 0,
    lineTokenCounts,
  };
}

/**
 * Buffers segment WebVTT cues during high-concurrency fetching and builds the full
 * decoded index with chapters once all segments are available.
 */
export class IncrementalTranscriptStore {
  readonly segments: SubtitleSegment[];
  readonly duration: number;
  private readonly names: StreamNames;
  private cuesBySegment: Map<number, RawVttCue[]> | null = new Map();
  private cachedSnapshot: TranscriptIndex = EmptyTranscriptIndex;
  private dirty = false;

  constructor(
    segments: SubtitleSegment[],
    duration: number,
    names: StreamNames,
    previous?: IncrementalTranscriptStore,
  ) {
    this.segments = segments;
    this.duration = duration;
    this.names = names;
    if (!previous?.cuesBySegment) return;

    // A refreshed playlist may replace URLs or shift the playback timeline at the same index.
    for (const segment of segments) {
      const old = previous.segments[segment.index];
      const cues = previous.cuesBySegment.get(segment.index);
      if (
        cues &&
        old?.url === segment.url &&
        old.start === segment.start &&
        old.end === segment.end &&
        old.gap === segment.gap
      ) {
        this.setSegmentCues(segment.index, cues);
      }
    }
  }

  hasSegment(index: number): boolean {
    return this.cuesBySegment?.has(index) ?? this.segments[index] !== undefined;
  }

  get loadedCount(): number {
    return this.cuesBySegment?.size ?? this.segments.length;
  }

  get complete(): boolean {
    return this.cuesBySegment === null;
  }

  setSegmentCues(index: number, cues: RawVttCue[]): void {
    if (!this.cuesBySegment || !this.segments[index]) return;
    this.cuesBySegment.set(index, cues);
    this.dirty = true;
  }

  getSnapshot(): TranscriptIndex {
    if (!this.dirty || !this.cuesBySegment) return this.cachedSnapshot;

    const rawCues: RawVttCue[] = [];
    for (let i = 0; i < this.segments.length; i += 1) {
      const cues = this.cuesBySegment.get(i);
      if (!cues) continue;
      for (const cue of cues) rawCues.push(cue);
    }

    this.cachedSnapshot = rawCues.length
      ? buildTranscriptIndexFromCues(decodeRollUpCaptions(rawCues), this.duration, this.names)
      : EmptyTranscriptIndex;
    this.dirty = false;
    // Seal only a successfully indexed, complete track. Late writes must not replace it with a partial index.
    if (this.loadedCount === this.segments.length) this.cuesBySegment = null;
    return this.cachedSnapshot;
  }
}
