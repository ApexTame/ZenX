import { getBackgroundReplayChatHistory } from '~/lib/Kick/getChat';
import type { VodSearchProgress } from '~/modules/chat/chat-search/core/searchTypes';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

const ProgressThrottleMs = 200;
const MaxSplitRanges = 96;
const SmallLaneCount = 3;
const LargeLaneCount = 24;
const MaxConcurrency = 16;

interface VodLoaderOptions {
  onMessages: (messages: ChatMessage[]) => void;
  onProgress: (progress: Partial<VodSearchProgress>) => void;
  isFull: () => boolean;
}

interface TimeSlice {
  from: number;
  to: number;
  cursor: string;
  loadedFrom: number;
  done: boolean;
}

interface CompletedSpan {
  channelId: number;
  from: number;
  to: number;
}

function createSlice(from: number, to: number): TimeSlice {
  return { from, to, cursor: String(to * 1_000), loadedFrom: to, done: false };
}

function computeProgress(slices: TimeSlice[], spanMs: number): number {
  const covered = slices.reduce((sum, slice) => sum + slice.to - slice.loadedFrom, 0);
  return Math.min(1, covered / Math.max(1, spanMs));
}

function splitInitialSlice(probe: TimeSlice, beginning: number, ending: number): TimeSlice[] {
  const remaining = probe.loadedFrom - beginning;
  const span = ending - beginning;
  const firstStep = ending - probe.loadedFrom;
  if (probe.done || remaining <= 3_000 || probe.loadedFrom >= ending || firstStep >= span / 12) return [];

  // Large VODs fan out into smaller slices; short or sparse VODs keep a conservative pool.
  const laneCount = firstStep < span / 120 ? LargeLaneCount : SmallLaneCount;
  const extra: TimeSlice[] = [];
  let boundary = beginning;

  for (let i = 1; i < laneCount; i += 1) {
    const end = Math.floor((beginning + (remaining * i) / laneCount) / 1_000) * 1_000;
    if (end <= boundary) continue;
    extra.push(createSlice(boundary, end));
    boundary = end;
  }

  probe.from = boundary;
  return extra;
}

function stealWork(slices: TimeSlice[]): TimeSlice | undefined {
  if (slices.length <= SmallLaneCount || slices.length >= MaxSplitRanges) return undefined;

  let widest: TimeSlice | undefined;
  for (const slice of slices) {
    const remaining = slice.loadedFrom - slice.from;
    if (!slice.done && remaining > 2_000 && (!widest || remaining > widest.loadedFrom - widest.from)) {
      widest = slice;
    }
  }
  if (!widest) return undefined;

  // Idle worker steals half of the largest unfinished slice, including its boundary second.
  const boundary = Math.floor((widest.from + widest.loadedFrom) / 2_000) * 1_000;
  const stolen = createSlice(widest.from, boundary);
  widest.from = boundary;
  slices.push(stolen);
  return stolen;
}

/** Bounded, resumable VOD chat loader that stays isolated from playback replay state. */
export class VodChatLoader {
  private readonly options: VodLoaderOptions;
  private controller: AbortController | null = null;
  private resumeState: { key: string; slices: TimeSlice[] } | null = null;
  private readonly completed: CompletedSpan[] = [];
  private lastProgressAt = 0;

  constructor(options: VodLoaderOptions) {
    this.options = options;
  }

  cancel(): void {
    if (!this.controller) return;
    this.controller.abort();
    this.controller = null;
    this.options.onProgress({ loading: false });
  }

  reset(): void {
    this.cancel();
    this.resumeState = null;
    this.completed.length = 0;
  }

  async load(channelId: number, source: ReplaySource, from: number, to: number): Promise<void> {
    this.cancel();
    const request = new AbortController();
    this.controller = request;

    const beginning = source.startedAt + (source.offsetSeconds + from) * 1_000;
    const ending = source.startedAt + (source.offsetSeconds + to) * 1_000;
    const key = `${channelId}:${beginning}:${ending}`;

    if (this.isCompleted(channelId, beginning, ending)) {
      this.controller = null;
      this.options.onProgress({ loading: false, progress: 1, error: null, range: { from: beginning, to: ending } });
      return;
    }

    const fresh = this.resumeState?.key !== key;
    const slices = fresh ? [createSlice(beginning, ending)] : this.resumeState!.slices;
    // Retain per-slice cursors so retries or paused loads resume where they left off.
    this.resumeState = { key, slices };

    const span = ending - beginning;
    this.lastProgressAt = performance.now();
    this.options.onProgress({ loading: true, progress: computeProgress(slices, span), error: null, range: null });

    try {
      if (fresh && !this.options.isFull()) {
        await this.readPage(channelId, slices[0], slices, span, request.signal);
        if (!this.options.isFull()) {
          const split = splitInitialSlice(slices[0], beginning, ending);
          if (split.length) slices.unshift(...split);
        }
      }

      await this.drainSlices(channelId, slices, span, request.signal);
      request.signal.throwIfAborted();

      const complete = slices.every((slice) => slice.done) && !this.options.isFull();
      if (complete) {
        this.completed.push({ channelId, from: beginning, to: ending });
        this.resumeState = null;
      }

      this.options.onProgress({
        loading: false,
        progress: computeProgress(slices, span),
        ...(complete ? { range: { from: beginning, to: ending } } : {}),
      });
    } catch (error) {
      if (!request.signal.aborted) {
        request.abort();
        this.options.onProgress({
          loading: false,
          error: error instanceof Error ? error.message : 'Could not load VOD chat.',
        });
      }
    } finally {
      if (this.controller === request) this.controller = null;
    }
  }

  private async drainSlices(channelId: number, slices: TimeSlice[], span: number, signal: AbortSignal): Promise<void> {
    let cursor = 0;
    const takeNext = (): TimeSlice | undefined => {
      if (cursor < slices.length) return slices[cursor++];
      const stolen = stealWork(slices);
      if (stolen) cursor += 1;
      return stolen;
    };

    const lanes = Math.min(slices.length > SmallLaneCount ? MaxConcurrency : SmallLaneCount, slices.length);
    await Promise.all(
      Array.from({ length: lanes }, async () => {
        while (!this.options.isFull()) {
          signal.throwIfAborted();
          const slice = takeNext();
          if (!slice) break;
          while (!slice.done && !this.options.isFull()) {
            signal.throwIfAborted();
            await this.readPage(channelId, slice, slices, span, signal);
          }
        }
      }),
    );
  }

  private async readPage(
    channelId: number,
    slice: TimeSlice,
    allSlices: TimeSlice[],
    span: number,
    signal: AbortSignal,
  ): Promise<void> {
    const page = await getBackgroundReplayChatHistory(channelId, slice.cursor, signal);
    signal.throwIfAborted();
    if (page.cursor && !/^\d+$/.test(page.cursor)) throw new Error('Kick returned an invalid chat cursor.');

    const cursor = page.cursor ? BigInt(page.cursor) : null;
    const oldest = cursor === null ? slice.from : Number(cursor) / 1_000;

    this.options.onMessages(
      page.messages.filter((message) => {
        const time = Date.parse(message.createdAt);
        return time >= slice.from && time <= slice.to;
      }),
    );

    // Coverage tracks Kick's microsecond cursor because created_at only has whole-second precision.
    slice.done = cursor === null || oldest < slice.from;
    if (!slice.done) {
      // Kick excludes the cursor timestamp itself; +1 ensures tied messages on that tick are not skipped.
      const nextCursor = cursor! + 1n;
      if (nextCursor >= BigInt(slice.cursor)) throw new Error('Kick repeated a chat page.');
      slice.cursor = String(nextCursor);
    }

    slice.loadedFrom = slice.done ? slice.from : Math.max(slice.from, Math.min(slice.loadedFrom, oldest));

    const now = performance.now();
    if (now - this.lastProgressAt >= ProgressThrottleMs) {
      this.lastProgressAt = now;
      this.options.onProgress({ progress: computeProgress(allSlices, span) });
    }
  }

  private isCompleted(channelId: number, beginning: number, ending: number): boolean {
    return this.completed.some((span) => span.channelId === channelId && span.from <= beginning && span.to >= ending);
  }
}
