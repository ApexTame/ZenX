import type { TopicMention } from '~/modules/chat/chat-search/core/transcript/chapterTopics';
import type { SectionSpan, TranscriptLine } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

interface Block {
  start: number;
  firstLine: number;
  isLyrics: boolean;
  topics: Map<string, number>;
}

const BlockSeconds = 30;
const MinSpeechBlocks = 5;
const MaxChapterSeconds = 1_320;
const TopicSmoothing = 0.35;
const LongPauseSeconds = 12;
const LongPauseBonus = 2;

function buildBlocks(lines: TranscriptLine[], mentions: TopicMention[], lineOfWord: (word: number) => number): Block[] {
  const blocks: Block[] = [];
  const blockOfLine = new Uint32Array(lines.length);
  for (const [index, line] of lines.entries()) {
    const current = blocks[blocks.length - 1];
    const isLyrics = line.kind === 'lyrics';
    if (!current || current.isLyrics !== isLyrics || line.start - current.start >= BlockSeconds) {
      blocks.push({ start: line.start, firstLine: index, isLyrics, topics: new Map() });
    }
    blockOfLine[index] = blocks.length - 1;
  }
  for (const { topic, from } of mentions) {
    const { topics } = blocks[blockOfLine[lineOfWord(from)]!]!;
    topics.set(topic.id, (topics.get(topic.id) ?? 0) + 1);
  }
  return blocks;
}

/**
 * Splits speech where the topics change. Each candidate chapter is scored by how well its own topic
 * counts explain it, and every chapter adds a fixed cost, so a split must earn its place.
 */
function splitSpeech(blocks: Block[], lines: TranscriptLine[], topicCount: number, streamSeconds: number): number[] {
  const total = blocks.length;
  const chapterCost = Math.log(Math.max(2, topicCount)) * (streamSeconds > 7_200 ? 2.2 : 1.7);
  const cost = new Float64Array(total + 1).fill(Infinity);
  const previous = new Int32Array(total + 1).fill(-1);
  cost[0] = 0;

  for (let start = 0; start < total; start += 1) {
    if (cost[start] === Infinity) continue;
    const counts = new Map<string, number>();
    let mentions = 0;
    // sum(count * log(count + smoothing)), kept up to date as the chapter grows.
    let countLogs = 0;
    const firstLine = blocks[start]!.firstLine;
    const pause = firstLine > 0 ? lines[firstLine]!.start - lines[firstLine - 1]!.end : 0;
    const pauseBonus = start > 0 && pause >= LongPauseSeconds ? LongPauseBonus : 0;

    for (let end = start + 1; end <= total; end += 1) {
      const isTooLong = blocks[end - 1]!.start - blocks[start]!.start > MaxChapterSeconds;
      if (isTooLong && end - start > MinSpeechBlocks * 2) break;
      for (const [topic, count] of blocks[end - 1]!.topics) {
        const before = counts.get(topic) ?? 0;
        const after = before + count;
        counts.set(topic, after);
        mentions += count;
        countLogs += after * Math.log(after + TopicSmoothing);
        if (before) countLogs -= before * Math.log(before + TopicSmoothing);
      }
      const length = end - start;
      const isWholeRun = start === 0 && end === total;
      if (length < MinSpeechBlocks && !isWholeRun) continue;
      if (total - end > 0 && total - end < MinSpeechBlocks) continue;
      const fit = mentions * Math.log(mentions + TopicSmoothing * topicCount) - countLogs;
      const next = cost[start]! + fit + chapterCost - pauseBonus;
      if (next < cost[end]!) {
        cost[end] = next;
        previous[end] = start;
      }
    }
  }

  const starts: number[] = [];
  for (let end = total; end > 0; end = previous[end]!) starts.push(previous[end]!);
  return starts.reverse();
}

export function findChapterSpans(
  lines: TranscriptLine[],
  mentions: TopicMention[],
  lineOfWord: (word: number) => number,
  duration: number,
): SectionSpan[] {
  const blocks = buildBlocks(lines, mentions, lineOfWord);
  const topicCount = new Set(mentions.map(({ topic }) => topic.id)).size;
  const starts: Array<{ block: Block; isLyrics: boolean }> = [];

  for (let first = 0; first < blocks.length;) {
    let end = first + 1;
    while (end < blocks.length && blocks[end]!.isLyrics === blocks[first]!.isLyrics) end += 1;
    const run = blocks.slice(first, end);
    const { isLyrics } = run[0]!;
    const cuts = isLyrics || topicCount === 0 ? [0] : splitSpeech(run, lines, topicCount, duration);
    for (const cut of cuts) starts.push({ block: run[cut]!, isLyrics });
    first = end;
  }

  return starts.map(({ block, isLyrics }, index) => {
    const next = starts[index + 1]?.block;
    return {
      start: block.start,
      end: next?.start ?? Math.max(duration, block.start),
      firstLine: block.firstLine,
      lastLine: next ? next.firstLine - 1 : lines.length - 1,
      kind: isLyrics ? 'lyrics' : 'speech',
    };
  });
}
