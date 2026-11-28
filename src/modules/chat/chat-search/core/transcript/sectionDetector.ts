import { labelSectionSpans } from '~/modules/chat/chat-search/core/transcript/sectionLabeler';
import type { SectionSpan } from '~/modules/chat/chat-search/core/transcript/sectionLabeler';
import {
  classifySectionKind,
  isContentToken,
  isGreetingLine,
  isTransitionLine,
  scoreLyricsLikelihood,
  stemsOverlap,
  stemWord,
} from '~/modules/chat/chat-search/core/transcript/transcriptLexicon';
import type {
  TranscriptCue,
  TranscriptLine,
  TranscriptSection,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';
import { normalizeTranscriptText, tokenizeNormalized } from '~/modules/chat/chat-search/core/transcript/vttParser';

const MinVodDurationForSections = 180;
const MinLinesForSections = 8;
const TileComparisonRadius = 3;

interface TopicWindow {
  start: number;
  end: number;
  firstLine: number;
  lastLine: number;
  termCounts: Map<string, number>;
  lyricScore: number;
  transitionTime: number | null;
  transitionLine: number | null;
  greetingTime: number | null;
  greetingLine: number | null;
}

interface BoundaryCandidate {
  time: number;
  lineIndex: number;
  score: number;
  isGreeting: boolean;
}

function addCount(counts: Map<string, number>, key: string, delta = 1): void {
  counts.set(key, (counts.get(key) ?? 0) + delta);
}

function extractTermVector(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  let prevStem: string | null = null;

  for (const token of tokenizeNormalized(normalizeTranscriptText(text))) {
    if (!isContentToken(token)) {
      prevStem = null;
      continue;
    }
    const stem = stemWord(token);
    addCount(counts, stem);
    if (prevStem && !stemsOverlap(prevStem, stem)) addCount(counts, `${prevStem} ${stem}`, 1.5);
    prevStem = stem;
  }

  return counts;
}

function buildTopicWindows(lines: TranscriptLine[], windowSeconds: number): TopicWindow[] {
  const windows: TopicWindow[] = [];
  if (!lines.length) return windows;

  let currentStart = lines[0]!.start;
  let firstLine = 0;
  let lastLine = 0;
  let textParts: string[] = [];
  let transitionTime: number | null = null;
  let transitionLine: number | null = null;
  let greetingTime: number | null = null;
  let greetingLine: number | null = null;

  const flush = (): void => {
    if (!textParts.length) return;
    const joined = textParts.join(' ');
    windows.push({
      start: lines[firstLine]!.start,
      end: lines[lastLine]!.end,
      firstLine,
      lastLine,
      termCounts: extractTermVector(joined),
      lyricScore: scoreLyricsLikelihood(joined),
      transitionTime,
      transitionLine,
      greetingTime,
      greetingLine,
    });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (textParts.length > 0 && line.start - currentStart >= windowSeconds) {
      flush();
      currentStart = line.start;
      firstLine = i;
      lastLine = i;
      textParts = [];
      transitionTime = null;
      transitionLine = null;
      greetingTime = null;
      greetingLine = null;
    }

    if (transitionLine === null && line.start - currentStart <= 28 && isTransitionLine(line.text)) {
      transitionTime = line.start;
      transitionLine = i;
    }
    if (greetingLine === null && line.start >= 45 && line.start <= 600 && isGreetingLine(line.text)) {
      greetingTime = line.start;
      greetingLine = i;
    }

    textParts.push(line.text);
    lastLine = i;
  }

  flush();
  return windows;
}

function computeCosineSimilarity(
  leftWindows: TopicWindow[],
  rightWindows: TopicWindow[],
  idf: Map<string, number>,
): number {
  const left = new Map<string, number>();
  const right = new Map<string, number>();

  for (const win of leftWindows) {
    for (const [term, count] of win.termCounts) addCount(left, term, count);
  }
  for (const win of rightWindows) {
    for (const [term, count] of win.termCounts) addCount(right, term, count);
  }
  if (!left.size || !right.size) return 0;

  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;

  for (const [term, count] of left) {
    const weight = (1 + Math.log(count)) * (idf.get(term) ?? 1);
    leftNorm += weight * weight;
    const rightCount = right.get(term);
    if (rightCount !== undefined) dot += weight * (1 + Math.log(rightCount)) * (idf.get(term) ?? 1);
  }
  for (const [term, count] of right) {
    const weight = (1 + Math.log(count)) * (idf.get(term) ?? 1);
    rightNorm += weight * weight;
  }

  return leftNorm > 0 && rightNorm > 0 ? dot / Math.sqrt(leftNorm * rightNorm) : 0;
}

function findBestCueGapNear(
  cues: TranscriptCue[],
  lines: TranscriptLine[],
  lineIndex: number,
  tightOnly = false,
): { gap: number; resumeTime: number; resumeLine: number } {
  const centerLine = lines[lineIndex];
  if (!centerLine || !cues.length) return { gap: 0, resumeTime: centerLine?.start ?? 0, resumeLine: lineIndex };

  const startLine = tightOnly ? lineIndex : Math.max(0, lineIndex - 2);
  const endLine = tightOnly ? lineIndex : Math.min(lines.length - 1, lineIndex + 1);
  const startCue = Math.max(1, lines[startLine]!.firstCue);
  const endCue = Math.min(cues.length - 1, lines[endLine]!.lastCue);

  let maxGap = 0;
  let resumeCueIndex = centerLine.firstCue;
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

  return { gap: maxGap, resumeTime: cues[resumeCueIndex]?.start ?? centerLine.start, resumeLine };
}

function scoreBoundaryCandidates(
  windows: TopicWindow[],
  lines: TranscriptLine[],
  cues: TranscriptCue[],
): BoundaryCandidate[] {
  const docFreq = new Map<string, number>();
  for (const win of windows) {
    for (const term of win.termCounts.keys()) addCount(docFreq, term);
  }
  const idf = new Map<string, number>();
  for (const [term, df] of docFreq) idf.set(term, Math.log((windows.length + 1) / (df + 0.5)) + 1);

  const similarities = new Float64Array(windows.length);
  for (let i = 1; i < windows.length; i += 1) {
    similarities[i] = computeCosineSimilarity(
      windows.slice(Math.max(0, i - TileComparisonRadius), i),
      windows.slice(i, Math.min(windows.length, i + TileComparisonRadius)),
      idf,
    );
  }

  const smoothed = new Float64Array(windows.length);
  for (let i = 1; i < windows.length; i += 1) {
    const prev = i > 1 ? similarities[i - 1]! : similarities[i]!;
    const next = i + 1 < windows.length ? similarities[i + 1]! : similarities[i]!;
    smoothed[i] = (prev + similarities[i]! * 2 + next) / 4;
  }

  const candidates: BoundaryCandidate[] = [];
  for (let i = 1; i < windows.length; i += 1) {
    const sim = smoothed[i]!;
    let leftPeak = sim;
    for (let j = i - 1; j >= 1 && smoothed[j]! >= leftPeak; j -= 1) leftPeak = smoothed[j]!;
    let rightPeak = sim;
    for (let j = i + 1; j < windows.length && smoothed[j]! >= rightPeak; j += 1) rightPeak = smoothed[j]!;

    const depth = Math.max(0, leftPeak - sim) + Math.max(0, rightPeak - sim);
    const win = windows[i]!;
    const prevWin = windows[i - 1]!;
    const isEarlyGreeting = win.greetingLine !== null && win.start >= 45 && win.start <= 360;
    const lyricsShiftBonus = Math.abs(win.lyricScore - prevWin.lyricScore) >= 0.45 ? 0.55 : 0;

    const anchorLine = isEarlyGreeting ? win.greetingLine! : win.firstLine;
    const { gap, resumeTime, resumeLine } = findBestCueGapNear(cues, lines, anchorLine, isEarlyGreeting);
    const pauseBonus = gap >= 30 ? 0.5 : gap >= 12 ? 0.34 : gap >= 7 ? 0.22 : gap >= 4.5 ? 0.1 : 0;

    const score =
      depth * 1.2 +
      (1 - sim) * 0.32 +
      pauseBonus +
      lyricsShiftBonus +
      (isEarlyGreeting ? 0.95 : 0) +
      (win.transitionLine !== null ? 0.16 : 0);

    let time = win.start;
    let lineIndex = win.firstLine;
    if (isEarlyGreeting && win.greetingTime !== null && win.greetingLine !== null) {
      time = gap >= 4 ? resumeTime : win.greetingTime;
      lineIndex = gap >= 4 ? resumeLine : win.greetingLine;
    } else if (gap >= 4.5) {
      time = resumeTime;
      lineIndex = resumeLine;
    } else if (win.transitionTime !== null && win.transitionLine !== null) {
      time = win.transitionTime;
      lineIndex = win.transitionLine;
    }

    candidates.push({ time, lineIndex, score, isGreeting: isEarlyGreeting });
  }

  return candidates;
}

function spanCosine(lines: TranscriptLine[], a: SectionSpan, b: SectionSpan): number {
  const vecA = extractTermVector(
    lines
      .slice(a.firstLine, a.lastLine + 1)
      .map((line) => line.text)
      .join(' '),
  );
  const vecB = extractTermVector(
    lines
      .slice(b.firstLine, b.lastLine + 1)
      .map((line) => line.text)
      .join(' '),
  );
  if (!vecA.size || !vecB.size) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [term, count] of vecA) {
    normA += count * count;
    const other = vecB.get(term);
    if (other !== undefined) dot += count * other;
  }
  for (const count of vecB.values()) normB += count * count;
  return normA > 0 && normB > 0 ? dot / Math.sqrt(normA * normB) : 0;
}

function selectSectionSpans(
  candidates: BoundaryCandidate[],
  lines: TranscriptLine[],
  effectiveDuration: number,
): SectionSpan[] {
  const durationMinutes = effectiveDuration / 60;
  const targetSections = Math.min(52, Math.max(3, Math.round(durationMinutes / 8.5) + 1));
  const maxSplitCap = Math.min(68, Math.max(targetSections + 8, Math.ceil(durationMinutes / 6)));
  const minSectionGap = effectiveDuration < 1_800 ? 75 : effectiveDuration < 7_200 ? 150 : 195;
  const maxSectionDuration = effectiveDuration < 3_600 ? 660 : effectiveDuration < 14_400 ? 900 : 1_020;

  const mean = candidates.reduce((sum, entry) => sum + entry.score, 0) / candidates.length;
  const variance = candidates.reduce((sum, entry) => sum + (entry.score - mean) ** 2, 0) / candidates.length;
  const threshold = mean + Math.sqrt(variance) * 0.32;

  const ranked = [...candidates].sort((a, b) => b.score - a.score);
  const chosen: BoundaryCandidate[] = [];
  const firstStart = lines[0]!.start;

  for (const candidate of ranked) {
    if (chosen.length >= targetSections - 1) break;
    if (candidate.score < threshold && chosen.length >= Math.min(4, targetSections - 1)) break;
    const minFromStart = candidate.isGreeting ? 60 : minSectionGap;
    if (candidate.time - firstStart < minFromStart || effectiveDuration - candidate.time < minSectionGap * 0.75) {
      continue;
    }
    if (chosen.some((existing) => Math.abs(existing.time - candidate.time) < minSectionGap)) continue;
    chosen.push(candidate);
  }

  let splitAdded = true;
  while (splitAdded && chosen.length < maxSplitCap) {
    splitAdded = false;
    chosen.sort((a, b) => a.time - b.time);
    const edges = [firstStart, ...chosen.map((entry) => entry.time), effectiveDuration];

    for (let i = 0; i < edges.length - 1; i += 1) {
      const spanStart = edges[i]!;
      const spanEnd = edges[i + 1]!;
      if (spanEnd - spanStart <= maxSectionDuration) continue;

      const bestInside = ranked.find(
        (candidate) => candidate.time - spanStart >= minSectionGap && spanEnd - candidate.time >= minSectionGap,
      );
      if (bestInside) {
        chosen.push(bestInside);
        splitAdded = true;
        break;
      }
    }
  }

  chosen.sort((a, b) => a.time - b.time);

  const rawSpans: SectionSpan[] = [];
  let spanStart = firstStart;
  let spanFirstLine = 0;

  const pushSpan = (end: number, lastLine: number): void => {
    const { kind } = classifySectionKind(lines, spanFirstLine, lastLine);
    rawSpans.push({ start: spanStart, end: Math.max(spanStart, end), firstLine: spanFirstLine, lastLine, kind });
  };

  for (const split of chosen) {
    if (split.lineIndex <= spanFirstLine) continue;
    pushSpan(split.time, split.lineIndex - 1);
    spanStart = split.time;
    spanFirstLine = split.lineIndex;
  }
  pushSpan(effectiveDuration, lines.length - 1);

  // Consolidate overly similar adjacent spans of the same kind without merging song lyrics into live speech.
  const spans: SectionSpan[] = [];
  for (const current of rawSpans) {
    const prev = spans[spans.length - 1];
    if (
      prev &&
      prev.kind === current.kind &&
      current.end - prev.start <= maxSectionDuration &&
      (current.lastLine - current.firstLine < 4 || spanCosine(lines, prev, current) >= 0.34)
    ) {
      prev.end = current.end;
      prev.lastLine = current.lastLine;
    } else {
      spans.push({ ...current });
    }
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
 * Pure on-device VOD topic segmentation using TextTiling lexical valleys, speech pauses,
 * song-lyrics vs live-speech classification, and line-spread phrase/collocation labeling.
 */
export function detectTranscriptSections(
  lines: TranscriptLine[],
  cues: TranscriptCue[],
  durationSeconds: number,
): TranscriptSection[] {
  if (lines.length < MinLinesForSections) return [];

  const effectiveDuration = Math.max(durationSeconds, lines[lines.length - 1]?.end ?? 0);
  if (effectiveDuration < MinVodDurationForSections) return [];

  const windowSeconds = effectiveDuration < 1_200 ? 30 : effectiveDuration < 5_400 ? 40 : 45;
  const windows = buildTopicWindows(lines, windowSeconds);
  if (windows.length < 4) return [];

  const candidates = scoreBoundaryCandidates(windows, lines, cues);
  if (!candidates.length) return [];

  const spans = selectSectionSpans(candidates, lines, effectiveDuration);
  return spans.length >= 2 ? labelSectionSpans(spans, lines) : [];
}
