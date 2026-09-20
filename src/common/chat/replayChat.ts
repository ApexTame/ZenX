import type { ChatMessage } from '~/types/chat';
import { getReplayChatHistory } from '~/lib/Kick/getChat';
import type { ReplaySource } from '~/types/playback';

function getReplayMessageTime(message: ChatMessage): number {
  return Date.parse(message.createdAt);
}

function findReplayMessageEnd(messages: ChatMessage[], playhead: number): number {
  let low = 0;
  let high = messages.length;

  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (getReplayMessageTime(messages[middle]) <= playhead) low = middle + 1;
    else high = middle;
  }

  return low;
}

function findReplayMessageStart(messages: ChatMessage[], startTime: number): number {
  let low = 0;
  let high = messages.length;

  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (getReplayMessageTime(messages[middle]) < startTime) low = middle + 1;
    else high = middle;
  }

  return low;
}

export function sortReplayMessages(messages: Iterable<ChatMessage>): ChatMessage[] {
  return [...messages].sort((first, second) => {
    const timeDifference = getReplayMessageTime(first) - getReplayMessageTime(second);
    return timeDifference || first.id.localeCompare(second.id);
  });
}

export function selectSortedReplayMessages(
  messages: ChatMessage[],
  playhead: number,
  limit: number,
  startTime = Number.NEGATIVE_INFINITY,
): ChatMessage[] {
  const end = findReplayMessageEnd(messages, playhead);
  const start = Math.max(findReplayMessageStart(messages, startTime), end - Math.max(1, Math.floor(limit)));
  return messages.slice(start, end);
}

export function selectReplayMessages(messages: Iterable<ChatMessage>, playhead: number, limit: number): ChatMessage[] {
  return selectSortedReplayMessages(sortReplayMessages(messages), playhead, limit);
}

const queryIntervalSeconds = 3;
const prefetchIntervals = 3;

const backfillBucketSeconds = 30;

const seekHistorySeconds = 3 * 60;

const seekPreviewSeconds = 30;

const seekPreviewPages = 2;

const maximumBackfillPages = 8;

const initialHistoryLimit = 150;

const historyPageSize = 150;

const maximumHistoryLimit = 500;

const previousLoadPages = 3;

const minimumCachedMessages = 600;

const cacheLimitMultiplier = 6;

const trackedDestinationRadius = Math.ceil((seekHistorySeconds * 2) / backfillBucketSeconds);

interface ReplayRequest {
  controller: AbortController;
  cleanup: () => void;
}

export class ReplayChat {
  private messages = new Map<string, ChatMessage>();
  private sortedMessages: ChatMessage[] = [];
  private messagesChanged = false;
  private loadedIntervals = new Set<number>();
  private pendingIntervals = new Map<number, Promise<void>>();
  private loadedDestinations = new Set<number>();
  private pendingBackfills = new Map<number, Promise<void>>();
  private backfillCursors = new Map<number, string | null>();
  private activeDestination: number | null = null;
  private visibleLimit = initialHistoryLimit;
  private visibleStartTime: number;
  private source: ReplaySource;
  private channelId: number;
  private signal: AbortSignal;
  private activeRequests = new Set<ReplayRequest>();
  private prefetchRequest: Promise<void> | null = null;

  constructor(source: ReplaySource, channelId: number, signal: AbortSignal) {
    this.source = source;
    this.channelId = channelId;
    this.signal = signal;
    this.visibleStartTime = source.startedAt;
  }

  public cancelPendingRequests(): void {
    for (const request of this.activeRequests) {
      request.controller.abort();
      request.cleanup();
    }
    this.activeRequests.clear();
    this.pendingIntervals.clear();
    this.pendingBackfills.clear();
    this.prefetchRequest = null;
  }

  getVisibleMessages(playbackSeconds: number): ChatMessage[] {
    const absoluteSeconds = Math.max(0, playbackSeconds + this.source.offsetSeconds);
    const playhead = this.source.startedAt + absoluteSeconds * 1_000;
    return this.selectVisibleMessages(playhead);
  }

  async getSeekPreview(playbackSeconds: number): Promise<ChatMessage[]> {
    const absoluteSeconds = Math.max(0, playbackSeconds + this.source.offsetSeconds);
    const playhead = this.source.startedAt + absoluteSeconds * 1_000;
    const previewStart = Math.max(this.source.startedAt, playhead - seekPreviewSeconds * 1_000);
    const startTime = new Date(previewStart).toISOString();
    const request = this.startRequest();

    try {
      const messages: ChatMessage[] = [];
      let cursor: string | null = null;

      for (let pageIndex = 0; pageIndex < seekPreviewPages; pageIndex += 1) {
        const page = await getReplayChatHistory(
          this.channelId,
          cursor ? null : startTime,
          cursor,
          request.controller.signal,
        );
        request.controller.signal.throwIfAborted();
        messages.push(...page.messages);
        cursor = page.cursor;
        if (!cursor) break;
      }

      return selectSortedReplayMessages(sortReplayMessages(messages), playhead, initialHistoryLimit, previewStart);
    } finally {
      this.finishRequest(request);
    }
  }

  private prefetch(interval: number): void {
    if (this.prefetchRequest || this.signal.aborted) return;
    const request = this.startRequest();
    const pending = (async (): Promise<void> => {
      for (let next = interval + 1; next <= interval + prefetchIntervals; next += 1) {
        request.controller.signal.throwIfAborted();
        await this.loadInterval(next * queryIntervalSeconds, next, request.controller.signal);
      }
    })()
      .catch((): void => {
        // A failed preload stays uncached so foreground playback can retry it.
      })
      .finally((): void => {
        this.finishRequest(request);
        if (this.prefetchRequest === pending) this.prefetchRequest = null;
      });
    this.prefetchRequest = pending;
  }

  async getMessages(
    playbackSeconds: number,
    backfill: boolean,
    onMessages?: (messages: ChatMessage[]) => void,
  ): Promise<ChatMessage[]> {
    const absoluteSeconds = Math.max(0, playbackSeconds + this.source.offsetSeconds);
    const interval = Math.floor(absoluteSeconds / queryIntervalSeconds);
    const destination = Math.floor(absoluteSeconds / backfillBucketSeconds);
    const playhead = this.source.startedAt + absoluteSeconds * 1_000;
    const request = this.startRequest();

    try {
      const intervalStart = interval * queryIntervalSeconds;
      if (backfill) {
        this.setSeekWindow(playhead);
        this.activeDestination = destination;
        await this.backfill(absoluteSeconds, destination, request.controller.signal, () => {
          onMessages?.(this.selectVisibleMessages(playhead));
        });
      }
      await this.loadInterval(intervalStart, interval, request.controller.signal);

      if (request.controller.signal.aborted) throw createAbortError();
      this.prune(playhead, interval, destination);
      this.prefetch(interval);
      return this.selectVisibleMessages(playhead);
    } finally {
      this.finishRequest(request);
    }
  }

  async getPreviousMessages(playbackSeconds: number): Promise<ChatMessage[]> {
    const absoluteSeconds = Math.max(0, playbackSeconds + this.source.offsetSeconds);
    const playhead = this.source.startedAt + absoluteSeconds * 1_000;
    this.visibleLimit = Math.min(maximumHistoryLimit, this.visibleLimit + historyPageSize);

    const destination = this.activeDestination;
    let cursor = destination === null ? null : (this.backfillCursors.get(destination) ?? null);
    let visibleStartTime = this.visibleStartTime;

    for (let pageIndex = 0; cursor && pageIndex < previousLoadPages; pageIndex += 1) {
      const page = await getReplayChatHistory(this.channelId, null, cursor, this.signal);
      this.store(page.messages);
      for (const message of page.messages) {
        visibleStartTime = Math.min(visibleStartTime, getReplayMessageTime(message));
      }
      cursor = page.cursor;
    }
    if (destination !== null) this.backfillCursors.set(destination, cursor);
    this.visibleStartTime = visibleStartTime;

    this.prune(
      playhead,
      Math.floor(absoluteSeconds / queryIntervalSeconds),
      Math.floor(absoluteSeconds / backfillBucketSeconds),
    );
    return this.selectVisibleMessages(playhead);
  }

  private selectVisibleMessages(playhead: number): ChatMessage[] {
    return selectSortedReplayMessages(this.getSortedMessages(), playhead, this.visibleLimit, this.visibleStartTime);
  }

  private setSeekWindow(playhead: number): void {
    this.visibleLimit = initialHistoryLimit;
    this.visibleStartTime = Math.max(this.source.startedAt, playhead - seekHistorySeconds * 1_000);
  }

  private store(messages: ChatMessage[]): void {
    for (const message of messages) {
      if (this.messages.has(message.id)) continue;
      this.messages.set(message.id, message);
      this.messagesChanged = true;
    }
  }

  private getSortedMessages(): ChatMessage[] {
    if (!this.messagesChanged) return this.sortedMessages;
    this.sortedMessages = sortReplayMessages(this.messages.values());
    this.messagesChanged = false;
    return this.sortedMessages;
  }

  private async loadInterval(absoluteSeconds: number, interval: number, signal: AbortSignal): Promise<void> {
    if (this.loadedIntervals.has(interval)) return;
    const pending = this.pendingIntervals.get(interval);
    if (pending) return pending;

    const startTime = new Date(this.source.startedAt + absoluteSeconds * 1_000).toISOString();
    const request = getReplayChatHistory(this.channelId, startTime, null, signal)
      .then((page) => {
        if (signal.aborted) throw createAbortError();
        this.store(page.messages);
        this.loadedIntervals.add(interval);
      })
      .finally(() => {
        if (this.pendingIntervals.get(interval) === request) this.pendingIntervals.delete(interval);
      });
    this.pendingIntervals.set(interval, request);
    return request;
  }

  private async backfill(
    absoluteSeconds: number,
    destination: number,
    signal: AbortSignal,
    onPage: () => void,
  ): Promise<void> {
    if (this.loadedDestinations.has(destination)) return;
    const pending = this.pendingBackfills.get(destination);
    if (pending) return pending;

    const request = this.loadBackfillWindows(absoluteSeconds, destination, signal, onPage).finally(() => {
      if (this.pendingBackfills.get(destination) === request) this.pendingBackfills.delete(destination);
    });
    this.pendingBackfills.set(destination, request);
    return request;
  }

  private async loadBackfillWindows(
    absoluteSeconds: number,
    destination: number,
    signal: AbortSignal,
    onPage: () => void,
  ): Promise<void> {
    const playhead = this.source.startedAt + absoluteSeconds * 1_000;
    const oldestWanted = Math.max(this.source.startedAt, playhead - seekHistorySeconds * 1_000);
    let cursor: string | null = null;
    const seenCursors = new Set<string>();
    const destinationMessages = new Map<string, ChatMessage>();

    for (let pageIndex = 0; pageIndex < maximumBackfillPages; pageIndex += 1) {
      const page = await getReplayChatHistory(
        this.channelId,
        cursor ? null : new Date(playhead).toISOString(),
        cursor,
        signal,
      );
      if (signal.aborted) throw createAbortError();
      this.store(page.messages);
      for (const message of page.messages) destinationMessages.set(message.id, message);
      onPage();

      const available = selectReplayMessages(destinationMessages.values(), playhead, this.visibleLimit);
      const oldestLoaded = available[0] ? Date.parse(available[0].createdAt) : Number.POSITIVE_INFINITY;
      cursor = page.cursor;
      if (available.length >= this.visibleLimit || oldestLoaded <= oldestWanted) break;
      if (!cursor || seenCursors.has(cursor)) break;
      seenCursors.add(cursor);
    }

    this.loadedIntervals.add(Math.floor(absoluteSeconds / queryIntervalSeconds));
    this.loadedDestinations.add(destination);
    this.backfillCursors.set(destination, cursor);
    for (const loadedDestination of this.loadedDestinations) {
      if (Math.abs(loadedDestination - destination) > trackedDestinationRadius) {
        this.loadedDestinations.delete(loadedDestination);
        this.backfillCursors.delete(loadedDestination);
      }
    }
  }

  private startRequest(): ReplayRequest {
    const controller = new AbortController();
    const abortFromSession = (): void => controller.abort();
    if (this.signal.aborted) controller.abort();
    else this.signal.addEventListener('abort', abortFromSession, { once: true });

    const request: ReplayRequest = {
      controller,
      cleanup: () => this.signal.removeEventListener('abort', abortFromSession),
    };
    this.activeRequests.add(request);
    return request;
  }

  private finishRequest(request: ReplayRequest): void {
    request.cleanup();
    this.activeRequests.delete(request);
  }

  private prune(playhead: number, currentInterval: number, currentDestination: number): void {
    const cacheLimit = Math.max(minimumCachedMessages, this.visibleLimit * cacheLimitMultiplier);
    const sortedMessages = this.getSortedMessages();
    const cachePruned = this.messages.size > cacheLimit;
    if (cachePruned) {
      const playheadIndex = findReplayMessageEnd(sortedMessages, playhead);
      const futureCount = Math.min(sortedMessages.length - playheadIndex, Math.floor(cacheLimit / 3));
      const start = Math.max(0, playheadIndex - (cacheLimit - futureCount));
      const retained = sortedMessages.slice(start, start + cacheLimit);
      this.messages = new Map(retained.map((message) => [message.id, message]));
      this.sortedMessages = retained;
      this.messagesChanged = false;
    }

    const newestMessage = this.sortedMessages.at(-1);
    const newestInterval = newestMessage
      ? Math.floor((Date.parse(newestMessage.createdAt) - this.source.startedAt) / 1_000 / queryIntervalSeconds)
      : currentInterval;
    const oldestMessage = this.sortedMessages[0];
    const oldestInterval = oldestMessage
      ? Math.floor((Date.parse(oldestMessage.createdAt) - this.source.startedAt) / 1_000 / queryIntervalSeconds)
      : currentInterval;
    for (const interval of this.loadedIntervals) {
      if (
        (cachePruned && (interval <= oldestInterval || interval >= newestInterval)) ||
        interval < currentInterval - 200 ||
        interval > currentInterval + prefetchIntervals
      )
        this.loadedIntervals.delete(interval);
    }
    for (const destination of this.loadedDestinations) {
      if (
        (cachePruned && destination * backfillBucketSeconds <= oldestInterval * queryIntervalSeconds) ||
        Math.abs(destination - currentDestination) > trackedDestinationRadius
      ) {
        this.loadedDestinations.delete(destination);
        this.backfillCursors.delete(destination);
      }
    }
  }
}

function createAbortError(): DOMException {
  return new DOMException('Replay request was cancelled.', 'AbortError');
}
