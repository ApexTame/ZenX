import { anchorChapterEvents } from '~/modules/chat/chat-search/core/transcript/chapterEvents';
import { labelSectionSpans } from '~/modules/chat/chat-search/core/transcript/sectionLabeler';
import {
  foldInflection,
  isLexicalToken,
  wordsShareRoot,
} from '~/modules/chat/chat-search/core/transcript/transcriptText';
import type {
  SectionSpan,
  TranscriptCue,
  TranscriptLine,
  TranscriptSection,
  TranscriptSectionKind,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

const MinVodDurationForSections = 180;
const MinLinesForSections = 8;
const BlockSeconds = 20;
const HashDims = 64;
const MinCandidateSpacingSeconds = 45;
const MaxLookbackCandidates = 28;
const DispersionWeight = 0.25;
const MajorLyricsRunSeconds = 50;
const IntroLyricsRunSeconds = 30;
const ShortLyricsSpanMinSeconds = 35;
const StrongEdgeShortSpanSeconds = 60;
const StrongEdgeEvidenceThreshold = 1.15;

interface SpeechBlock {
  start: number;
  end: number;
  firstLine: number;
  lastLine: number;
  wordCount: number;
  lyricRatio: number;
  termCounts: Map<string, number>;
}

interface CutCandidate {
  blockIndex: number;
  time: number;
  lineIndex: number;
  evidence: number;
  isLyricsBoundary: boolean;
}

function addCount(counts: Map<string, number>, key: string, delta = 1): void {
  counts.set(key, (counts.get(key) ?? 0) + delta);
}

/** Deterministic FNV-1a signed feature hash into 64 dimensions for O(1) prefix-sum dispersion. */
function hashTermToBucket(term: string): { bucket: number; sign: number } {
  let hash = 2_166_136_261;
  for (let i = 0; i < term.length; i += 1) {
    hash ^= term.charCodeAt(i);
    hash = Math.imul(hash, 16_777_619);
  }
  const bucket = (hash >>> 0) & (HashDims - 1);
  const sign = (hash & HashDims) === 0 ? 1 : -1;
  return { bucket, sign };
}

function buildSpeechBlocks(lines: TranscriptLine[], lineTokens: string[][]): SpeechBlock[] {
  const blocks: SpeechBlock[] = [];
  if (!lines.length) return blocks;

  let currentStart = lines[0]!.start;
  let firstLine = 0;
  let lastLine = 0;
  let wordCount = 0;
  let lyricWords = 0;
  let termCounts = new Map<string, number>();

  const flush = (): void => {
    if (lastLine < firstLine) return;
    blocks.push({
      start: lines[firstLine]!.start,
      end: lines[lastLine]!.end,
      firstLine,
      lastLine,
      wordCount,
      lyricRatio: wordCount > 0 ? lyricWords / wordCount : 0,
      termCounts,
    });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    const prevLine = i > 0 ? lines[i - 1]! : null;
    const lyricsFlip = prevLine !== null && (line.kind === 'lyrics') !== (prevLine.kind === 'lyrics');

    if (i > firstLine && (lyricsFlip || line.start - currentStart >= BlockSeconds)) {
      flush();
      currentStart = line.start;
      firstLine = i;
      lastLine = i;
      wordCount = 0;
      lyricWords = 0;
      termCounts = new Map();
    }

    const tokens = lineTokens[i] ?? [];
    wordCount += tokens.length;
    if (line.kind === 'lyrics') lyricWords += tokens.length;

    let prevRoot: string | null = null;
    for (const token of tokens) {
      if (!isLexicalToken(token)) {
        prevRoot = null;
        continue;
      }
      const root = foldInflection(token);
      addCount(termCounts, root);
      if (prevRoot && !wordsShareRoot(prevRoot, root)) addCount(termCounts, `${prevRoot} ${root}`, 1.4);
      prevRoot = root;
    }

    lastLine = i;
  }

  flush();
  return blocks;
}

/**
 * Builds unit-normalized 64-dim feature-hash vectors per speech block plus prefix sums
 * so multi-scale cosine similarity and within-span dispersion both evaluate in O(HashDims) = O(1).
 */
function buildBlockVectorPrefixSums(
  blocks: SpeechBlock[],
  idf: Map<string, number>,
): { prefixVecs: Float64Array; prefixWeights: Float64Array } {
  const n = blocks.length;
  const prefixVecs = new Float64Array((n + 1) * HashDims);
  const prefixWeights = new Float64Array(n + 1);
  const tmp = new Float64Array(HashDims);

  for (let i = 0; i < n; i += 1) {
    tmp.fill(0);
    const block = blocks[i]!;
    for (const [term, count] of block.termCounts) {
      const weight = idf.get(term) ?? 0;
      if (weight <= 0) continue;
      const { bucket, sign } = hashTermToBucket(term);
      tmp[bucket] = tmp[bucket]! + sign * (1 + Math.log(count)) * weight;
    }

    let normSq = 0;
    for (let d = 0; d < HashDims; d += 1) normSq += tmp[d]! * tmp[d]!;
    const norm = Math.sqrt(normSq);
    const blockWeight = norm > 0 && block.wordCount >= 4 ? Math.min(2.0, Math.sqrt(block.wordCount / 25)) : 0;
    prefixWeights[i + 1] = prefixWeights[i]! + blockWeight;

    const prevOffset = i * HashDims;
    const nextOffset = (i + 1) * HashDims;
    if (blockWeight > 0 && norm > 0) {
      const scale = blockWeight / norm;
      for (let d = 0; d < HashDims; d += 1) {
        prefixVecs[nextOffset + d] = prefixVecs[prevOffset + d]! + tmp[d]! * scale;
      }
    } else {
      for (let d = 0; d < HashDims; d += 1) {
        prefixVecs[nextOffset + d] = prefixVecs[prevOffset + d]!;
      }
    }
  }

  return { prefixVecs, prefixWeights };
}

function rangeCosine(prefixVecs: Float64Array, aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  const a0 = aStart * HashDims;
  const a1 = aEnd * HashDims;
  const b0 = bStart * HashDims;
  const b1 = bEnd * HashDims;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let d = 0; d < HashDims; d += 1) {
    const va = prefixVecs[a1 + d]! - prefixVecs[a0 + d]!;
    const vb = prefixVecs[b1 + d]! - prefixVecs[b0 + d]!;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA <= 1e-9 || normB <= 1e-9) return 0;
  return Math.max(0, dot / Math.sqrt(normA * normB));
}

/**
 * Within-span angular dispersion using O(1) prefix sums of unit-normalized block vectors:
 * sum_i w_i * ||v_i - mean||^2 = W - ||sum_i w_i v_i||^2 / W.
 */
function spanDispersion(prefixVecs: Float64Array, prefixWeights: Float64Array, start: number, end: number): number {
  const totalWeight = prefixWeights[end]! - prefixWeights[start]!;
  if (totalWeight <= 1e-6) return 0;

  const s0 = start * HashDims;
  const s1 = end * HashDims;
  let sumNormSq = 0;
  for (let d = 0; d < HashDims; d += 1) {
    const vd = prefixVecs[s1 + d]! - prefixVecs[s0 + d]!;
    sumNormSq += vd * vd;
  }
  return Math.max(0, totalWeight - sumNormSq / totalWeight);
}

function findCueGapNear(
  cues: TranscriptCue[],
  lines: TranscriptLine[],
  lineIndex: number,
  tightOnly: boolean,
): { gap: number; resumeTime: number; resumeLine: number } {
  const center = lines[lineIndex];
  if (!center || !cues.length) return { gap: 0, resumeTime: center?.start ?? 0, resumeLine: lineIndex };

  const startLine = tightOnly ? lineIndex : Math.max(0, lineIndex - 1);
  const endLine = tightOnly ? lineIndex : Math.min(lines.length - 1, lineIndex + 1);
  const startCue = Math.max(1, lines[startLine]!.firstCue);
  const endCue = Math.min(cues.length - 1, lines[endLine]!.lastCue);

  let maxGap = 0;
  let resumeCueIndex = center.firstCue;
  for (let i = startCue; i <= endCue; i += 1) {
    const gap = cues[i]!.start - cues[i - 1]!.end;
    if (gap > maxGap) {
      maxGap = gap;
      resumeCueIndex = i;
    }
  }

  let resumeLine = lineIndex;
  for (let i = startLine; i <= endLine; i += 1) {
    if (resumeCueIndex >= lines[i]!.firstCue && resumeCueIndex <= lines[i]!.lastCue) {
      resumeLine = i;
      break;
    }
  }

  return { gap: maxGap, resumeTime: cues[resumeCueIndex]?.start ?? center.start, resumeLine };
}

function buildCutCandidates(
  blocks: SpeechBlock[],
  prefixVecs: Float64Array,
  prefixWeights: Float64Array,
  lines: TranscriptLine[],
  cues: TranscriptCue[],
): CutCandidate[] {
  const n = blocks.length;
  const novelty = new Float64Array(n);

  // Multi-scale novelty: short (~40s), medium (~80s), and long (~160s) context windows.
  for (let i = 1; i < n; i += 1) {
    const leftW = prefixWeights[i]! - prefixWeights[Math.max(0, i - 4)]!;
    const rightW = prefixWeights[Math.min(n, i + 4)]! - prefixWeights[i]!;
    if (leftW < 0.35 || rightW < 0.35) continue;

    const shortSim = rangeCosine(prefixVecs, Math.max(0, i - 2), i, i, Math.min(n, i + 2));
    const medSim = rangeCosine(prefixVecs, Math.max(0, i - 4), i, i, Math.min(n, i + 4));
    const longSim = rangeCosine(prefixVecs, Math.max(0, i - 8), i, i, Math.min(n, i + 8));

    // Downweight brief tangents where the long-scale context still strongly matches across the boundary.
    const persistenceFactor = longSim > 0.42 ? 0.68 : 1.0;
    novelty[i] = ((1 - shortSim) * 0.28 + (1 - medSim) * 0.44 + (1 - longSim) * 0.28) * persistenceFactor;
  }

  const smoothed = new Float64Array(n);
  for (let i = 1; i < n; i += 1) {
    const prev = i > 1 ? novelty[i - 1]! : novelty[i]!;
    const next = i + 1 < n ? novelty[i + 1]! : novelty[i]!;
    smoothed[i] = (prev + novelty[i]! * 2 + next) / 4;
  }

  const candidates: CutCandidate[] = [
    { blockIndex: 0, time: lines[0]!.start, lineIndex: 0, evidence: 0, isLyricsBoundary: false },
  ];

  for (let i = 1; i < n; i += 1) {
    const cur = blocks[i]!;
    const prev = blocks[i - 1]!;
    const val = smoothed[i]!;

    // Never split mid-song between two consecutive lyrics blocks; only cut on lyrics <-> speech shifts or speech peaks.
    if (cur.lyricRatio >= 0.5 && prev.lyricRatio >= 0.5) continue;

    const isLocalPeak = val >= smoothed[i - 1]! && (i + 1 >= n || val >= smoothed[i + 1]!);
    let isMajorLyricsShift = false;
    if (cur.lyricRatio >= 0.5 !== prev.lyricRatio >= 0.5) {
      const enteringLyrics = cur.lyricRatio >= 0.5;
      let runEnd = enteringLyrics ? i : i - 1;
      let runStart = runEnd;
      if (enteringLyrics) {
        while (runEnd + 1 < n && blocks[runEnd + 1]!.lyricRatio >= 0.5) runEnd += 1;
      } else {
        while (runStart > 0 && blocks[runStart - 1]!.lyricRatio >= 0.5) runStart -= 1;
      }
      const lyricRunDuration = blocks[runEnd]!.end - blocks[runStart]!.start;
      isMajorLyricsShift =
        lyricRunDuration >= MajorLyricsRunSeconds || (runStart === 0 && lyricRunDuration >= IntroLyricsRunSeconds);
    }

    if (!isLocalPeak && !isMajorLyricsShift) continue;

    let leftValley = val;
    for (let j = i - 1; j >= Math.max(1, i - 5); j -= 1) leftValley = Math.min(leftValley, smoothed[j]!);
    let rightValley = val;
    for (let j = i + 1; j <= Math.min(n - 1, i + 5); j += 1) rightValley = Math.min(rightValley, smoothed[j]!);
    const prominence = Math.max(0, val - leftValley) + Math.max(0, val - rightValley);

    const { gap, resumeTime, resumeLine } = findCueGapNear(cues, lines, cur.firstLine, isMajorLyricsShift);
    const pauseBoost = gap >= 20 ? 0.35 : gap >= 8 ? 0.22 : gap >= 4 ? 0.1 : 0;
    const lyricsBoost = isMajorLyricsShift ? 1.85 : 0;

    const evidence = prominence * 1.6 + val * 0.65 + pauseBoost + lyricsBoost;
    if (evidence < 0.42 && !isMajorLyricsShift) continue;

    let time = cur.start;
    let lineIndex = cur.firstLine;
    if (isMajorLyricsShift) {
      time = lines[cur.firstLine]!.start;
      lineIndex = cur.firstLine;
    } else if (gap >= 3.5) {
      time = resumeTime;
      lineIndex = resumeLine;
    } else if (
      cur.firstLine > 0 &&
      cur.firstLine < cur.lastLine &&
      !/[.!?]$/u.test(lines[cur.firstLine - 1]!.text.trim()) &&
      /[.!?]$/u.test(lines[cur.firstLine]!.text.trim())
    ) {
      // Snap non-pause cuts cleanly to the next sentence start inside the same block (never crossing a lyrics edge).
      time = lines[cur.firstLine + 1]!.start;
      lineIndex = cur.firstLine + 1;
    }

    const lastCandidate = candidates[candidates.length - 1]!;
    if (lineIndex <= lastCandidate.lineIndex) continue;

    if (
      candidates.length > 1 &&
      time - lastCandidate.time < MinCandidateSpacingSeconds &&
      !isMajorLyricsShift &&
      !lastCandidate.isLyricsBoundary
    ) {
      if (evidence > lastCandidate.evidence) {
        candidates[candidates.length - 1] = {
          blockIndex: i,
          time,
          lineIndex,
          evidence,
          isLyricsBoundary: isMajorLyricsShift,
        };
      }
      continue;
    }

    candidates.push({
      blockIndex: i,
      time,
      lineIndex,
      evidence,
      isLyricsBoundary: isMajorLyricsShift,
    });
  }

  return candidates;
}

/**
 * Bounded Dynamic Programming over candidate cut points:
 * maximizes cumulative boundary evidence minus per-cut complexity penalty minus within-span
 * topic dispersion, allowing coherent sections to run naturally without rigid greedy suppression.
 */
function selectOptimalSpans(
  candidates: CutCandidate[],
  blocks: SpeechBlock[],
  prefixVecs: Float64Array,
  prefixWeights: Float64Array,
  lines: TranscriptLine[],
  effectiveDuration: number,
): SectionSpan[] {
  const n = blocks.length;
  const nodes: CutCandidate[] = [
    ...candidates,
    { blockIndex: n, time: effectiveDuration, lineIndex: lines.length, evidence: 0, isLyricsBoundary: false },
  ];
  const m = nodes.length;
  if (m < 2) return [];

  const minSpanSeconds = effectiveDuration < 1_800 ? 60 : effectiveDuration < 7_200 ? 90 : 120;
  const idealSpanSeconds = effectiveDuration < 1_800 ? 240 : effectiveDuration < 7_200 ? 450 : 510;
  const cutPenalty = effectiveDuration < 3_600 ? 1.38 : 1.7;

  const dp = new Float64Array(m);
  const back = new Int32Array(m);
  dp.fill(-Infinity);
  dp[0] = 0;
  back[0] = -1;

  const getSpanRule = (i: number, j: number): { minSec: number; minLines: number; allowShort: boolean } => {
    const startNode = nodes[i]!;
    const endNode = nodes[j]!;
    // Allow a short leading speech intro (e.g. 0:00–0:09) before an opening song so it is not folded into lyrics.
    if (i === 0 && endNode.isLyricsBoundary) return { minSec: 5, minLines: 1, allowShort: true };
    const allowLyricsShort = startNode.isLyricsBoundary || endNode.isLyricsBoundary;
    const allowStrongShort =
      !allowLyricsShort &&
      (i === 0 || startNode.evidence >= StrongEdgeEvidenceThreshold) &&
      (j === m - 1 || endNode.evidence >= StrongEdgeEvidenceThreshold);
    if (allowLyricsShort) return { minSec: ShortLyricsSpanMinSeconds, minLines: 2, allowShort: true };
    if (allowStrongShort) return { minSec: StrongEdgeShortSpanSeconds, minLines: 3, allowShort: true };
    return { minSec: minSpanSeconds, minLines: 5, allowShort: false };
  };

  const scoreTransition = (i: number, j: number): number | null => {
    if (dp[i] === -Infinity) return null;
    const startNode = nodes[i]!;
    const endNode = nodes[j]!;
    const duration = endNode.time - startNode.time;
    const { minSec, minLines, allowShort } = getSpanRule(i, j);
    if (duration < minSec || endNode.lineIndex - startNode.lineIndex < minLines) return null;

    const dispersion = spanDispersion(prefixVecs, prefixWeights, startNode.blockIndex, endNode.blockIndex);
    const ratio = duration / idealSpanSeconds;
    const durationPenalty = ratio > 2.2 ? (ratio - 2.2) * 0.85 : ratio < 0.45 && !allowShort ? (0.45 - ratio) * 1.1 : 0;
    const boundaryReward = i === 0 ? 0 : startNode.evidence - cutPenalty;
    return dp[i]! + boundaryReward - dispersion * DispersionWeight - durationPenalty;
  };

  for (let j = 1; j < m; j += 1) {
    const minPrev = Math.max(0, j - MaxLookbackCandidates);

    for (let i = j - 1; i >= minPrev; i -= 1) {
      const score = scoreTransition(i, j);
      if (score !== null && score > dp[j]!) {
        dp[j] = score;
        back[j] = i;
      }
    }

    // If the lookback window missed all eligible predecessors, scan farther back using the exact same eligibility & score.
    if (dp[j] === -Infinity && minPrev > 0) {
      for (let i = minPrev - 1; i >= 0; i -= 1) {
        const score = scoreTransition(i, j);
        if (score !== null) {
          dp[j] = score;
          back[j] = i;
          break;
        }
      }
    }

    // Only the terminal sentinel needs an unconditional fallback (absorbing a tiny tail into an eligible earlier anchor).
    if (dp[j] === -Infinity && j === m - 1) {
      let bestFallback = 0;
      for (let i = j - 1; i >= 0; i -= 1) {
        if (dp[i] === -Infinity) continue;
        const { minSec, minLines } = getSpanRule(i, j);
        const meetsMin =
          nodes[j]!.time - nodes[i]!.time >= minSec && nodes[j]!.lineIndex - nodes[i]!.lineIndex >= minLines;
        if (meetsMin || i === 0) {
          bestFallback = i;
          break;
        }
      }
      dp[j] = dp[bestFallback]! - cutPenalty;
      back[j] = bestFallback;
    }
  }

  const cutIndices: number[] = [];
  let cursor = m - 1;
  while (cursor > 0 && back[cursor] !== -1) {
    cutIndices.push(cursor);
    cursor = back[cursor]!;
  }
  cutIndices.push(0);
  cutIndices.reverse();

  const spans: SectionSpan[] = [];
  for (let k = 0; k < cutIndices.length - 1; k += 1) {
    const startNode = nodes[cutIndices[k]!]!;
    const endNode = nodes[cutIndices[k + 1]!]!;
    const firstLine = startNode.lineIndex;
    const lastLine = Math.min(lines.length - 1, endNode.lineIndex - 1);
    if (lastLine < firstLine) continue;

    let lyricLines = 0;
    const spanLines = lastLine - firstLine + 1;
    for (let li = firstLine; li <= lastLine; li += 1) {
      if (lines[li]?.kind === 'lyrics') lyricLines += 1;
    }
    const kind: TranscriptSectionKind = lyricLines / spanLines >= 0.55 ? 'lyrics' : 'speech';

    spans.push({
      start: startNode.time,
      end: Math.max(startNode.time, endNode.time),
      firstLine,
      lastLine,
      kind,
    });
  }

  return spans;
}

/**
 * Partitions the VOD timeline by each section's `start` timestamp so interior silence gaps
 * belong to the preceding section and times before the first / after the last clamp cleanly.
 */
export function findSectionIndexAtTime(sections: TranscriptSection[], seconds: number): number {
  if (!sections.length) return -1;
  if (seconds < sections[0]!.start) return 0;

  let low = 0;
  let high = sections.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (sections[mid]!.start <= seconds) low = mid;
    else high = mid - 1;
  }
  return low;
}

export function findSectionAtTime(sections: TranscriptSection[], seconds: number): TranscriptSection | null {
  const index = findSectionIndexAtTime(sections, seconds);
  return index >= 0 ? (sections[index] ?? null) : null;
}

/**
 * Pure on-device VOD topic segmentation using 20s speech blocks, corpus block-IDF vectors,
 * multi-scale contextual novelty, cue-level lyrics transitions, and bounded DP span selection.
 */
export function detectTranscriptSections(
  lines: TranscriptLine[],
  cues: TranscriptCue[],
  lineTokens: string[][],
  invertedIndex: Map<string, number[]>,
  durationSeconds: number,
): TranscriptSection[] {
  if (lines.length < MinLinesForSections) return [];

  const effectiveDuration = Math.max(durationSeconds, lines[lines.length - 1]?.end ?? 0);
  if (effectiveDuration < MinVodDurationForSections) return [];

  const blocks = buildSpeechBlocks(lines, lineTokens);
  if (blocks.length < 4) return [];

  // Downweight globally ubiquitous terms using block spread (never dropping concentrated short-VOD topics).
  const docFreq = new Map<string, number>();
  for (const block of blocks) {
    for (const term of block.termCounts.keys()) addCount(docFreq, term);
  }
  const idf = new Map<string, number>();
  for (const [term, df] of docFreq) {
    const blockRatio = df / blocks.length;
    if (blocks.length >= 16 && blockRatio > 0.3) continue;
    idf.set(term, Math.log((blocks.length + 1) / (df + 0.5)) + 0.5);
  }

  const { prefixVecs, prefixWeights } = buildBlockVectorPrefixSums(blocks, idf);
  const candidates = buildCutCandidates(blocks, prefixVecs, prefixWeights, lines, cues);
  const spans = selectOptimalSpans(candidates, blocks, prefixVecs, prefixWeights, lines, effectiveDuration);

  const chapterSpans = anchorChapterEvents(spans, lines, lineTokens, cues);
  return chapterSpans.length >= 2 ? labelSectionSpans(chapterSpans, lines, lineTokens, invertedIndex) : [];
}
