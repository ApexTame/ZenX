import { findChapterSpans } from '~/modules/chat/chat-search/core/transcript/chapterBoundaries';
import {
  createChapterTitle,
  findActionMentions,
  rankTopics,
} from '~/modules/chat/chat-search/core/transcript/chapterTitles';
import type { RankedTopic } from '~/modules/chat/chat-search/core/transcript/chapterTitles';
import { findTopicMentions, readSpokenWords } from '~/modules/chat/chat-search/core/transcript/chapterTopics';
import type { StreamNames, Topic, TopicMention } from '~/modules/chat/chat-search/core/transcript/chapterTopics';
import { learnVocabulary } from '~/modules/chat/chat-search/core/transcript/chapterVocabulary';
import type {
  SectionSpan,
  TranscriptCue,
  TranscriptLine,
  TranscriptSection,
  TranscriptSectionMoment,
} from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

const MinStreamSeconds = 180;
const MinLines = 8;
const MaxMoments = 3;
const MinMomentGapSeconds = 20;
const MinMomentCharacters = 24;
const MaxMomentCharacters = 120;
const UntitledChapter = 'General conversation';

function truncate(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

function countTopicLines(mentions: TopicMention[], lineOfWord: (word: number) => number): Map<Topic, number> {
  const lines = new Map<Topic, Set<number>>();
  for (const { topic, from } of mentions) {
    const seen = lines.get(topic);
    if (seen) seen.add(lineOfWord(from));
    else lines.set(topic, new Set([lineOfWord(from)]));
  }
  return new Map([...lines].map(([topic, seen]) => [topic, seen.size]));
}

/** Picks the lines that mention the chapter's own topics, spread over the chapter. */
function pickMoments(
  span: SectionSpan,
  lines: TranscriptLine[],
  topics: RankedTopic[],
  mentions: TopicMention[],
  lineOfWord: (word: number) => number,
): TranscriptSectionMoment[] {
  const topicScores = new Map(topics.slice(0, 8).map(({ topic, score }) => [topic, Math.sqrt(score)]));
  const topicsByLine = new Map<number, Set<Topic>>();
  for (const { topic, from } of mentions) {
    if (!topicScores.has(topic)) continue;
    const line = lineOfWord(from);
    const seen = topicsByLine.get(line);
    if (seen) seen.add(topic);
    else topicsByLine.set(line, new Set([topic]));
  }

  const ranked = [...topicsByLine]
    .filter(([line]) => lines[line]!.text.length >= MinMomentCharacters)
    .map(([line, seen]) => ({
      line: lines[line]!,
      score: [...seen].reduce((sum, topic) => sum + topicScores.get(topic)!, 0),
    }))
    .sort((a, b) => b.score - a.score || a.line.start - b.line.start);

  const picked: TranscriptLine[] = [];
  for (const { line } of ranked) {
    if (picked.length === MaxMoments) break;
    if (picked.every((other) => Math.abs(other.start - line.start) >= MinMomentGapSeconds)) picked.push(line);
  }
  if (!picked.length) picked.push(lines[span.firstLine]!);
  return picked.map((line) => ({ time: line.start, text: truncate(line.text, MaxMomentCharacters) }));
}

/**
 * Finds the chapter that covers a time. Silence belongs to the chapter before it, and times outside
 * the captions belong to the first or last chapter.
 */
export function findSectionIndexAtTime(sections: TranscriptSection[], seconds: number): number {
  if (!sections.length) return -1;
  let low = 0;
  let high = sections.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (sections[middle]!.start <= seconds) low = middle;
    else high = middle - 1;
  }
  return low;
}

export function findSectionAtTime(sections: TranscriptSection[], seconds: number): TranscriptSection | null {
  return sections[findSectionIndexAtTime(sections, seconds)] ?? null;
}

/** Splits a VOD transcript into chapters and names each one after what was said in it. */
export function createChapters(
  lines: TranscriptLine[],
  cues: TranscriptCue[],
  duration: number,
  names: StreamNames,
): TranscriptSection[] {
  if (lines.length < MinLines || duration < MinStreamSeconds) return [];

  const words = readSpokenWords(cues, lines);
  const lineOfWord = (word: number): number => words[word]!.line;
  const vocabulary = learnVocabulary(words);
  const mentions = findTopicMentions(words, vocabulary, names);
  const actions = findActionMentions(words, mentions, vocabulary);
  const spans = findChapterSpans(lines, mentions, lineOfWord, duration);
  if (spans.length < 2) return [];

  const streamCounts = countTopicLines(mentions, lineOfWord);
  const speechLines = Math.max(1, lines.filter((line) => line.kind !== 'lyrics').length);

  const usedTitles = new Set<string>();
  return spans.map((span, index) => {
    const isInside = (time: number): boolean => time >= span.start && time < span.end;
    const chapterMentions = mentions.filter(({ from }) => {
      const line = lineOfWord(from);
      return line >= span.firstLine && line <= span.lastLine;
    });
    const share = (span.lastLine - span.firstLine + 1) / speechLines;
    const topics = rankTopics(countTopicLines(chapterMentions, lineOfWord), streamCounts, share);
    const isSong = span.kind === 'lyrics';
    const named = isSong
      ? null
      : createChapterTitle(
          topics,
          actions.filter(({ time }) => isInside(time)),
          vocabulary,
          usedTitles,
        );
    const moments = pickMoments(span, lines, topics, chapterMentions, lineOfWord);

    return {
      id: `section-${index}`,
      index,
      start: span.start,
      end: span.end,
      kind: span.kind,
      title: named?.title ?? (isSong ? 'Song' : UntitledChapter),
      preview: moments[0]?.text ?? '',
      keywords: named?.keywords ?? [],
      moments: [...moments].sort((a, b) => a.time - b.time),
      firstLine: span.firstLine,
      lastLine: span.lastLine,
    };
  });
}
