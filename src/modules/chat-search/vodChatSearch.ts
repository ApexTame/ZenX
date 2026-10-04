import { getBackgroundReplayChatHistory } from '~/lib/Kick/getChat';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

export interface VodSearchProgress {
  loading: boolean;
  progress: number;
  status: string;
  error: string | null;
  range: { from: number; to: number } | null;
}

interface VodChatSearchOptions {
  onMessages: (messages: ChatMessage[]) => void;
  onProgress: (progress: Partial<VodSearchProgress>) => void;
  isFull: () => boolean;
}

interface SearchRange {
  from: number;
  to: number;
  cursor: string;
  loadedFrom: number;
  done: boolean;
}

/** Bounded, resumable VOD indexing never changes the playback chat's window. */
export function createVodChatSearch({ onMessages, onProgress, isFull }: VodChatSearchOptions) {
  let controller: AbortController | null = null;
  let resume: { key: string; ranges: SearchRange[] } | null = null;
  const completed: { channelId: number; from: number; to: number }[] = [];

  const cancel = (): void => {
    if (!controller) return;
    controller.abort();
    controller = null;
    onProgress({ loading: false, status: 'VOD loading paused.' });
  };

  return {
    cancel,
    async load(channelId: number, source: ReplaySource, from: number, to: number): Promise<void> {
      cancel();
      const request = new AbortController();
      controller = request;
      const beginning = source.startedAt + (source.offsetSeconds + from) * 1_000;
      const ending = source.startedAt + (source.offsetSeconds + to) * 1_000;
      const key = `${channelId}:${beginning}:${ending}`;
      if (completed.some((range) => range.channelId === channelId && range.from <= beginning && range.to >= ending)) {
        controller = null;
        onProgress({
          loading: false,
          progress: 1,
          status: 'VOD chat loaded.',
          error: null,
          range: { from: beginning, to: ending },
        });
        return;
      }
      const ranges: SearchRange[] =
        resume?.key === key
          ? resume.ranges
          : [{ from: beginning, to: ending, cursor: String(ending * 1_000), loadedFrom: ending, done: false }];
      const fresh = resume?.key !== key;
      // Each range retains its cursor, including when another request fails or loading is paused.
      resume = { key, ranges };
      const progress = (): number =>
        Math.min(
          1,
          ranges.reduce((covered, range) => covered + range.to - range.loadedFrom, 0) / Math.max(1, ending - beginning),
        );
      let lastPublished = performance.now();
      onProgress({ loading: true, progress: progress(), status: 'Loading VOD chat.', error: null, range: null });

      try {
        const readPage = async (range: SearchRange): Promise<void> => {
          const page = await getBackgroundReplayChatHistory(channelId, range.cursor, request.signal);
          request.signal.throwIfAborted();
          if (page.cursor && !/^\d+$/.test(page.cursor)) throw new Error('Kick returned an invalid chat cursor.');
          const cursor = page.cursor ? BigInt(page.cursor) : null;
          const oldest = cursor === null ? range.from : Number(cursor) / 1_000;
          onMessages(
            page.messages.filter((message) => {
              const time = Date.parse(message.createdAt);
              return time >= range.from && time <= range.to;
            }),
          );
          // Coverage follows Kick's precise cursor; created_at only has whole-second precision.
          range.done = cursor === null || oldest < range.from;
          if (!range.done) {
            // Kick excludes the cursor timestamp. Include it again so tied messages cannot be skipped.
            const next = cursor! + 1n;
            if (next >= BigInt(range.cursor)) throw new Error('Kick repeated a chat page.');
            range.cursor = String(next);
          }
          range.loadedFrom = range.done ? range.from : Math.max(range.from, Math.min(range.loadedFrom, oldest));
          const now = performance.now();
          if (now - lastPublished >= 200) {
            lastPublished = now;
            onProgress({ progress: progress() });
          }
        };

        if (fresh && !isFull()) {
          const range = ranges[0];
          await readPage(range);
          // Probe once: sparse/short ranges keep one request chain.
          const remaining = range.loadedFrom - beginning;
          if (
            !range.done &&
            !isFull() &&
            remaining > 3_000 &&
            range.loadedFrom < ending &&
            ending - range.loadedFrom < (ending - beginning) / 12
          ) {
            // Large VODs use smaller ranges; short and sparse VODs keep a conservative pool.
            const count = ending - range.loadedFrom < (ending - beginning) / 120 ? 24 : 3;
            const queued: SearchRange[] = [];
            let boundary = beginning;
            for (let index = 1; index < count; index += 1) {
              const end = Math.floor((beginning + (remaining * index) / count) / 1_000) * 1_000;
              if (end <= boundary) continue;
              queued.push({ from: boundary, to: end, cursor: String(end * 1_000), loadedFrom: end, done: false });
              boundary = end;
            }
            range.from = boundary;
            ranges.unshift(...queued);
          }
        }
        let nextRange = 0;
        const concurrency = ranges.length > 3 ? 16 : 3;
        const takeRange = (): SearchRange | undefined => {
          if (nextRange < ranges.length) return ranges[nextRange++];
          if (ranges.length <= 3 || ranges.length >= 96) return;
          let remaining: SearchRange | undefined;
          for (const range of ranges) {
            if (
              !range.done &&
              range.loadedFrom - range.from > 2_000 &&
              (!remaining || range.loadedFrom - range.from > remaining.loadedFrom - remaining.from)
            )
              remaining = range;
          }
          if (!remaining) return;
          // An idle lane takes half the unfinished time span, including its full boundary second.
          const boundary = Math.floor((remaining.from + remaining.loadedFrom) / 2_000) * 1_000;
          const range = {
            from: remaining.from,
            to: boundary,
            cursor: String(boundary * 1_000),
            loadedFrom: boundary,
            done: false,
          };
          remaining.from = boundary;
          ranges.push(range);
          nextRange += 1;
          return range;
        };
        await Promise.all(
          Array.from({ length: Math.min(concurrency, ranges.length) }, async () => {
            while (!isFull()) {
              request.signal.throwIfAborted();
              const range = takeRange();
              if (!range) break;
              while (!range.done && !isFull()) {
                request.signal.throwIfAborted();
                await readPage(range);
              }
            }
          }),
        );
        request.signal.throwIfAborted();
        const complete = ranges.every((range) => range.done) && !isFull();
        if (complete) {
          completed.push({ channelId, from: beginning, to: ending });
          resume = null;
        }
        onProgress({
          loading: false,
          progress: progress(),
          ...(complete ? { range: { from: beginning, to: ending } } : {}),
          status: isFull() ? 'Index limit reached. Search the messages already loaded.' : 'VOD chat loaded.',
        });
      } catch (error) {
        if (!request.signal.aborted) {
          // Stop sibling lanes before exposing a retry; their completed pages remain resumable.
          request.abort();
          onProgress({
            loading: false,
            error: error instanceof Error ? error.message : 'Could not load VOD chat.',
            status: 'Could not load VOD chat. Retry to continue where it stopped.',
          });
        }
      } finally {
        if (controller === request) controller = null;
      }
    },
  };
}
