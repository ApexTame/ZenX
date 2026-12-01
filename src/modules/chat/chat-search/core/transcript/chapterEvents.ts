import {
  extractActionVerbs,
  extractWindowObjects,
  findChapterPhrases,
} from '~/modules/chat/chat-search/core/transcript/chapterPhrases';
import type { ObjectPhraseMention } from '~/modules/chat/chat-search/core/transcript/chapterPhrases';
import { isProfaneToken } from '~/modules/chat/chat-search/core/transcript/profanityFilter';
import {
  capitalizeFirstLetter,
  foldInflection,
  isLexicalToken,
  normalizeTranscriptText,
  tokenizeNormalized,
  wordsShareRoot,
} from '~/modules/chat/chat-search/core/transcript/transcriptText';
import type {
  SectionSpan,
  TranscriptCue,
  TranscriptLine,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

interface ChapterEvent {
  line: number;
  time: number;
  title: string;
  score: number;
  canAnchor: boolean;
  direct: boolean;
}

interface VerbCluster {
  root: string;
  gerund: string;
  spatial: boolean;
  firstLine: number;
  lastLine: number;
  startTime: number;
  endTime: number;
  lines: Set<number>;
  count: number;
}

const MinChapterSeconds = 55;
const ContextLines = 8;
const ContextSeconds = 100;
const ReplyWindowSeconds = 45;
const OpeningTitleWindowSeconds = 45;
const MaxVerbClusterGapSeconds = 80;
const MaxVerbClusterDurationSeconds = 150;
const ObjectLookBehindSeconds = 18;
const ObjectLookAheadSeconds = 18;
const AffirmativeReply = /^(?:yeah |yes )?(?:i (?:definitely |actually )?am|we (?:definitely |actually )?are)[.!]?$/iu;
const InspectionCue =
  /\b(?:look the same|prefer|difference between|primary|secondary|original|default|which one|look good)\b/iu;

function cueTime(line: TranscriptLine, cues: TranscriptCue[], offset: number): number {
  for (let i = line.firstCue; i <= line.lastCue; i += 1) {
    const cue = cues[i]!;
    if (offset < cue.text.length) return cue.start;
    offset -= cue.text.length + 1;
  }
  return line.start;
}

function pluralizeNoun(word: string): string {
  const lower = word.toLowerCase();
  if (lower.endsWith('s')) return word;
  if (/(?:ch|sh|x|z)$/iu.test(word)) return `${word}es`;
  if (/[^aeiou]y$/iu.test(word)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}

function countTopicSupport(
  span: SectionSpan,
  lines: TranscriptLine[],
  rootsAtLine: (index: number) => string[],
  lineIndex: number,
  time: number,
  topics: Set<string>,
): { support: number; after: number; observedCount: number } {
  const observed = new Set<string>();
  let support = 0;
  let after = 0;
  const start = Math.max(span.firstLine, lineIndex - ContextLines);
  const end = Math.min(span.lastLine, lineIndex + ContextLines);

  for (let j = start; j <= end; j += 1) {
    const neighbor = lines[j]!;
    if (lineIndex === j || neighbor.kind === 'lyrics' || Math.abs(neighbor.start - time) > ContextSeconds) continue;
    const roots = rootsAtLine(j);
    let shared = 0;
    for (const topic of topics) {
      if (!roots.some((root) => wordsShareRoot(root, topic))) continue;
      observed.add(topic);
      shared += 1;
    }
    if (!shared) continue;
    support += shared === topics.size ? 2 : 1;
    if (j > lineIndex) after += 1;
  }

  return { support, after, observedCount: observed.size };
}

function collectSpanTopRoots(
  span: SectionSpan,
  lines: TranscriptLine[],
  rootsAtLine: (index: number) => string[],
): Set<string> {
  const counts = new Map<string, number>();
  for (let i = span.firstLine; i <= span.lastLine; i += 1) {
    if (lines[i]?.kind === 'lyrics') continue;
    for (const root of rootsAtLine(i)) counts.set(root, (counts.get(root) ?? 0) + 1);
  }
  return new Set(
    [...counts.entries()]
      .filter(([, count]) => count >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([root]) => root),
  );
}

/**
 * Links recurring concrete action verbs across nearby cues to high-specificity objects
 * inside the same bounded window, rejecting locative-only callouts on manipulation verbs
 * and discounting vocabulary carried over from the previous chapter.
 */
function collectWindowActivities(
  span: SectionSpan,
  lines: TranscriptLine[],
  cues: TranscriptCue[],
  getRootLineFreq: () => Map<string, number>,
  prevSpanRoots: Set<string>,
): ChapterEvent[] {
  const clustersByRoot = new Map<string, VerbCluster[]>();

  for (let i = span.firstLine; i <= span.lastLine; i += 1) {
    const line = lines[i]!;
    if (line.kind === 'lyrics') continue;
    for (const verb of extractActionVerbs(line.text)) {
      const time = cueTime(line, cues, verb.offset);
      if (time < span.start || time >= span.end) continue;
      let list = clustersByRoot.get(verb.root);
      if (!list) {
        list = [];
        clustersByRoot.set(verb.root, list);
      }
      const last = list[list.length - 1];
      if (
        last &&
        time - last.endTime <= MaxVerbClusterGapSeconds &&
        time - last.startTime <= MaxVerbClusterDurationSeconds
      ) {
        last.lastLine = i;
        last.endTime = time;
        last.lines.add(i);
        last.count += 1;
      } else {
        list.push({
          root: verb.root,
          gerund: verb.gerund,
          spatial: verb.spatial,
          firstLine: i,
          lastLine: i,
          startTime: time,
          endTime: time,
          lines: new Set([i]),
          count: 1,
        });
      }
    }
  }

  const eligibleClusters: VerbCluster[] = [];
  for (const clusters of clustersByRoot.values()) {
    for (const cluster of clusters) {
      if (cluster.lines.size >= 2) eligibleClusters.push(cluster);
    }
  }
  if (!eligibleClusters.length) return [];

  // Cache per-line object mentions so overlapping verb windows parse each caption at most once.
  const objectsByLine = new Map<number, ObjectPhraseMention[]>();
  const getLineObjects = (index: number): ObjectPhraseMention[] => {
    let cached = objectsByLine.get(index);
    if (!cached) {
      cached = extractWindowObjects(lines[index]!.text);
      objectsByLine.set(index, cached);
    }
    return cached;
  };

  const rootLineFreq = getRootLineFreq();
  const totalVodLines = Math.max(1, lines.length);
  const events: ChapterEvent[] = [];

  for (const cluster of eligibleClusters) {
    const winStart = cluster.startTime - ObjectLookBehindSeconds;
    const winEnd = cluster.endTime + ObjectLookAheadSeconds;
    const verbLineList = [...cluster.lines];

    let inspectionHits = 0;
    const objectStats = new Map<
      string,
      {
        phrase: string;
        roots: string[];
        proximity: number;
        minDist: number;
        lineCount: number;
        nonLocative: number;
        locative: number;
        contrasted: boolean;
        seenLines: Set<number>;
      }
    >();

    for (let i = span.firstLine; i <= span.lastLine; i += 1) {
      const line = lines[i]!;
      if (line.kind === 'lyrics' || line.end < winStart || line.start > winEnd) continue;
      if (InspectionCue.test(line.text)) inspectionHits += 1;

      let minLineDist = Infinity;
      for (const vl of verbLineList) {
        const dist = Math.abs(vl - i);
        if (dist < minLineDist) minLineDist = dist;
      }
      const proximityWeight = 1 / (1 + minLineDist * 0.65);

      for (const obj of getLineObjects(i)) {
        if (obj.roots.some((root) => wordsShareRoot(root, cluster.root) || isProfaneToken(root))) continue;
        const key = obj.roots.join(' ');
        let entry = objectStats.get(key);
        if (!entry) {
          entry = {
            phrase: obj.phrase,
            roots: obj.roots,
            proximity: 0,
            minDist: minLineDist,
            lineCount: 0,
            nonLocative: 0,
            locative: 0,
            contrasted: false,
            seenLines: new Set(),
          };
          objectStats.set(key, entry);
        }
        if (minLineDist < entry.minDist) entry.minDist = minLineDist;
        if (!entry.seenLines.has(i)) {
          entry.seenLines.add(i);
          entry.lineCount += 1;
          entry.proximity += proximityWeight;
        }
        if (obj.locative) entry.locative += 1;
        else entry.nonLocative += 1;
        if (obj.contrasted) entry.contrasted = true;
      }
    }

    let bestObj: { label: string; score: number } | null = null;
    for (const entry of objectStats.values()) {
      // Manipulation verbs (e.g. "changing", "buying") cannot take a locative-only callout (e.g. "on the roof").
      if (!cluster.spatial && entry.nonLocative === 0) continue;
      // Require either repetition (>= 2 lines) or an explicitly contrasted 2-word phrase near the verb.
      if (entry.roots.length === 1 && entry.lineCount < 2) continue;
      if (entry.roots.length >= 2 && entry.lineCount < 2 && !(entry.contrasted && entry.minDist <= 2)) continue;

      // Require the object's head noun to be genuinely specific in the VOD (not ubiquitous background speech).
      const headRoot = entry.roots[entry.roots.length - 1]!;
      const globalLines = rootLineFreq.get(headRoot) ?? entry.lineCount;
      const globalRate = globalLines / totalVodLines;
      if (totalVodLines >= 80 && globalRate > 0.05 && entry.roots.length === 1) continue;
      const idfFactor = Math.min(2.2, Math.log((totalVodLines + 1) / (globalLines + 1)) * 0.35 + 0.5);

      const carryoverPenalty = entry.roots.every((root) => prevSpanRoots.has(root)) ? 0.4 : 1;
      const multiWordBonus = entry.roots.length >= 2 ? 1.45 : 1;
      const contrastBonus = entry.contrasted ? 1.4 : 1;
      const locativePenalty = !cluster.spatial && entry.locative > entry.nonLocative ? 0.5 : 1;
      const objScore =
        (entry.proximity * 1.35 + entry.lineCount * 0.55) *
        idfFactor *
        multiWordBonus *
        contrastBonus *
        carryoverPenalty *
        locativePenalty;

      if (!bestObj || objScore > bestObj.score) {
        const words = entry.phrase.split(/\s+/u);
        const label = entry.contrasted && words.length === 2 ? pluralizeNoun(words[1]!) : entry.phrase;
        bestObj = { label, score: objScore };
      }
    }

    if (!bestObj || bestObj.score < 2.1) continue;

    const title = capitalizeFirstLetter(`${cluster.gerund} ${bestObj.label}`);
    if (title.length > 68 || tokenizeNormalized(normalizeTranscriptText(title)).some(isProfaneToken)) continue;

    // Cross-cue activities score below verified single-line phrases, and only split a chapter on strong evidence.
    const activityScore =
      1.8 +
      Math.min(3.5, cluster.lines.size * 0.9) +
      Math.min(2.5, bestObj.score * 0.65) +
      Math.min(1.8, inspectionHits);
    const canAnchor = cluster.lines.size >= 3 && (bestObj.score >= 3.0 || inspectionHits >= 2);
    events.push({
      line: cluster.firstLine,
      time: cluster.startTime,
      title,
      score: activityScore,
      canAnchor,
      direct: false,
    });
  }

  return events;
}

function collectEvents(
  span: SectionSpan,
  lines: TranscriptLine[],
  rootsAtLine: (index: number) => string[],
  cues: TranscriptCue[],
  getRootLineFreq: () => Map<string, number>,
  prevSpanRoots: Set<string>,
): ChapterEvent[] {
  const events: ChapterEvent[] = [];
  for (let i = span.firstLine; i <= span.lastLine; i += 1) {
    const line = lines[i]!;
    if (line.kind === 'lyrics') continue;

    for (const phrase of findChapterPhrases(line.text)) {
      const time = cueTime(line, cues, phrase.offset);
      if (time < span.start || time >= span.end) continue;
      if (tokenizeNormalized(normalizeTranscriptText(phrase.title)).some(isProfaneToken)) continue;

      const reply = i < span.lastLine ? lines[i + 1] : undefined;
      const confirmedReply =
        phrase.needsReply &&
        reply !== undefined &&
        reply.kind !== 'lyrics' &&
        reply.start - line.end < ReplyWindowSeconds &&
        AffirmativeReply.test(reply.text.trim());
      if (phrase.needsReply && !confirmedReply) continue;

      const topics = new Set(phrase.topic.map(foldInflection));
      const { support, after, observedCount } = countTopicSupport(span, lines, rootsAtLine, i, time, topics);
      if (!confirmedReply && (support < 2 || observedCount < Math.ceil(topics.size / 2))) continue;

      const openingBonus = time - span.start < OpeningTitleWindowSeconds ? 2 : 0;
      events.push({
        line: i,
        time,
        title: phrase.title,
        score: phrase.weight + Math.min(7, support) + openingBonus + (confirmedReply ? 5 : 0),
        canAnchor: phrase.canAnchor && (confirmedReply || (after >= 2 && support >= 4)),
        direct: true,
      });
    }
  }

  for (const activity of collectWindowActivities(span, lines, cues, getRootLineFreq, prevSpanRoots)) {
    const overlapsDirect = events.some(
      (existing) => existing.direct && Math.abs(existing.time - activity.time) < MinChapterSeconds,
    );
    if (!overlapsDirect) events.push(activity);
  }

  // Prefer verified direct same-line phrases over cross-cue synthesis at comparable scores.
  return events.sort((a, b) => Number(b.direct) - Number(a.direct) || b.score - a.score || a.time - b.time);
}

function selectAnchors(span: SectionSpan, events: ChapterEvent[]): ChapterEvent[] {
  const anchors: ChapterEvent[] = [];
  for (const event of events) {
    if (
      !event.canAnchor ||
      event.line <= span.firstLine + 1 ||
      event.line >= span.lastLine ||
      event.time - span.start < MinChapterSeconds ||
      span.end - event.time < MinChapterSeconds
    ) {
      continue;
    }
    const title = event.title.toLowerCase();
    const conflicts = anchors.some(
      (anchor) =>
        anchor.line === event.line ||
        Math.abs(anchor.time - event.time) < MinChapterSeconds ||
        anchor.title.toLowerCase() === title,
    );
    if (!conflicts) anchors.push(event);
  }
  return anchors.sort((a, b) => a.time - b.time);
}

export function anchorChapterEvents(
  spans: SectionSpan[],
  lines: TranscriptLine[],
  tokens: string[][],
  cues: TranscriptCue[],
): SectionSpan[] {
  const vocabulary = new Array<string[] | undefined>(lines.length);
  const rootsAtLine = (index: number): string[] =>
    (vocabulary[index] ??= [...new Set(tokens[index]!.filter(isLexicalToken).map(foldInflection))]);
  let cachedRootLineFreq: Map<string, number> | null = null;
  const getRootLineFreq = (): Map<string, number> => {
    if (cachedRootLineFreq) return cachedRootLineFreq;
    const freq = new Map<string, number>();
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i]?.kind === 'lyrics') continue;
      for (const root of rootsAtLine(i)) freq.set(root, (freq.get(root) ?? 0) + 1);
    }
    cachedRootLineFreq = freq;
    return freq;
  };
  const output: SectionSpan[] = [];
  let prevSpanRoots = new Set<string>();

  for (const span of spans) {
    if (span.kind === 'lyrics') {
      output.push(span);
      prevSpanRoots = new Set();
      continue;
    }

    const events = collectEvents(span, lines, rootsAtLine, cues, getRootLineFreq, prevSpanRoots);
    const anchors = selectAnchors(span, events);
    const [firstAnchor] = anchors;
    if (!firstAnchor) {
      const winner = events[0];
      output.push({
        ...span,
        actionTitle: span.actionTitle ?? winner?.title,
        actionDirect: span.actionDirect ?? winner?.direct,
      });
      prevSpanRoots = collectSpanTopRoots(span, lines, rootsAtLine);
      continue;
    }

    const firstTitle = firstAnchor.title.toLowerCase();
    const leadEvent = events.find((event) => event.line < firstAnchor.line && event.title.toLowerCase() !== firstTitle);
    output.push({
      ...span,
      lastLine: firstAnchor.line - 1,
      end: firstAnchor.time,
      actionTitle: span.actionTitle ?? leadEvent?.title,
      actionDirect: span.actionDirect ?? leadEvent?.direct,
    });
    for (const [index, anchor] of anchors.entries()) {
      const next = anchors[index + 1];
      output.push({
        ...span,
        firstLine: anchor.line,
        start: anchor.time,
        lastLine: next ? next.line - 1 : span.lastLine,
        end: next?.time ?? span.end,
        actionTitle: anchor.title,
        actionDirect: anchor.direct,
      });
    }
    prevSpanRoots = collectSpanTopRoots(span, lines, rootsAtLine);
  }
  return output;
}
