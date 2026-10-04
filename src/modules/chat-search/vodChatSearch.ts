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
          let oldest = Infinity;
          onMessages(
            page.messages.filter((message) => {
              const time = Date.parse(message.createdAt);
              if (Number.isFinite(time)) oldest = Math.min(oldest, time);
              return time >= range.from && time <= range.to;
            }),
          );
          // Kick truncates created_at to seconds. Drain the entire boundary second before stopping.
          range.done = !page.cursor || oldest < range.from;
          if (!range.done && (!/^\d+$/.test(page.cursor!) || BigInt(page.cursor!) >= BigInt(range.cursor))) {
            throw new Error('Kick repeated a chat page.');
          }
          if (page.cursor) range.cursor = page.cursor;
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
        await Promise.all(
          Array.from({ length: Math.min(concurrency, ranges.length) }, async () => {
            while (nextRange < ranges.length && !isFull()) {
              request.signal.throwIfAborted();
              const range = ranges[nextRange++];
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
