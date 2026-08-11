import { selectReplayMessages } from '~/common/playback';
import { getReplayChatHistory } from '~/lib/chat';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

const queryIntervalSeconds = 3;
const backfillBucketSeconds = 30;
const backfillWindowSeconds = 5 * 60;
const maximumBackfillPages = 6;
const initialHistoryLimit = 150;
const historyPageSize = 150;
const maximumHistoryLimit = 500;
const previousLoadPages = 3;
const maximumCachedMessages = 1_200;

export class ReplayChat {
  private messages = new Map<string, ChatMessage>();
  private loadedIntervals = new Set<number>();
  private loadedDestinations = new Set<number>();
  private pendingBackfills = new Map<number, Promise<void>>();
  private backfillCursors = new Map<number, string | null>();
  private activeDestination: number | null = null;
  private visibleLimit = initialHistoryLimit;
  private source: ReplaySource;
  private channelId: number;
  private signal: AbortSignal;

  constructor(source: ReplaySource, channelId: number, signal: AbortSignal) {
    this.source = source;
    this.channelId = channelId;
    this.signal = signal;
  }

  async getMessages(playbackSeconds: number, backfill: boolean): Promise<ChatMessage[]> {
    const absoluteSeconds = Math.max(0, playbackSeconds + this.source.offsetSeconds);
    const interval = Math.floor(absoluteSeconds / queryIntervalSeconds);
    const destination = Math.floor(absoluteSeconds / backfillBucketSeconds);
    const playhead = this.source.startedAt + absoluteSeconds * 1_000;

    if (backfill) {
      this.activeDestination = destination;
      await this.backfill(absoluteSeconds, destination);
    } else await this.loadInterval(absoluteSeconds, interval);

    const messages = selectReplayMessages(this.messages.values(), playhead, this.visibleLimit);
    this.prune(messages);
    return messages;
  }

  async getPreviousMessages(playbackSeconds: number): Promise<ChatMessage[]> {
    const absoluteSeconds = Math.max(0, playbackSeconds + this.source.offsetSeconds);
    const playhead = this.source.startedAt + absoluteSeconds * 1_000;
    this.visibleLimit = Math.min(maximumHistoryLimit, this.visibleLimit + historyPageSize);

    const destination = this.activeDestination;
    let cursor = destination === null ? null : (this.backfillCursors.get(destination) ?? null);

    for (let pageIndex = 0; cursor && pageIndex < previousLoadPages; pageIndex += 1) {
      const page = await getReplayChatHistory(this.channelId, null, cursor, this.signal);
      this.store(page.messages);
      cursor = page.cursor;
    }
    if (destination !== null) this.backfillCursors.set(destination, cursor);

    const messages = selectReplayMessages(this.messages.values(), playhead, this.visibleLimit);
    this.prune(messages);
    return messages;
  }

  private store(messages: ChatMessage[]): void {
    for (const message of messages) this.messages.set(message.id, message);
  }

  private async loadInterval(absoluteSeconds: number, interval: number): Promise<void> {
    if (this.loadedIntervals.has(interval)) return;
    const startTime = new Date(this.source.startedAt + absoluteSeconds * 1_000).toISOString();
    const page = await getReplayChatHistory(this.channelId, startTime, null, this.signal);
    this.store(page.messages);
    this.loadedIntervals.add(interval);
  }

  private async backfill(absoluteSeconds: number, destination: number): Promise<void> {
    if (this.loadedDestinations.has(destination)) return;
    const pending = this.pendingBackfills.get(destination);
    if (pending) return pending;

    const request = this.loadBackfillWindows(absoluteSeconds, destination).finally(() => {
      this.pendingBackfills.delete(destination);
    });
    this.pendingBackfills.set(destination, request);
    return request;
  }

  private async loadBackfillWindows(absoluteSeconds: number, destination: number): Promise<void> {
    const playhead = this.source.startedAt + absoluteSeconds * 1_000;
    const oldestWanted = Math.max(this.source.startedAt, playhead - backfillWindowSeconds * 1_000);
    let cursor: string | null = null;
    const seenCursors = new Set<string>();

    for (let pageIndex = 0; pageIndex < maximumBackfillPages; pageIndex += 1) {
      const page = await getReplayChatHistory(
        this.channelId,
        cursor ? null : new Date(playhead).toISOString(),
        cursor,
        this.signal,
      );
      this.store(page.messages);

      const available = selectReplayMessages(this.messages.values(), playhead, this.visibleLimit);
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
      if (Math.abs(loadedDestination - destination) > 10) {
        this.loadedDestinations.delete(loadedDestination);
        this.backfillCursors.delete(loadedDestination);
      }
    }
  }

  private prune(visibleMessages: ChatMessage[]): void {
    if (this.messages.size <= maximumCachedMessages) return;
    const retained = visibleMessages.slice(-maximumCachedMessages);
    this.messages = new Map(retained.map((message) => [message.id, message]));
    this.loadedIntervals.clear();
    this.loadedDestinations.clear();
  }
}
