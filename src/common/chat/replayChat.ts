import { getReplayChatHistory } from '~/lib/Kick/getChat';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

const historyWindowMs = 180_000;
const minimumHistoryMessages = 40;

interface ReplayWindow {
  start: number;
  end: number;
  messages: ChatMessage[];
  cursor: string | null;
}

interface ReplayRequest {
  target: number;
  controller: AbortController;
}

interface ReplayOptions {
  source: ReplaySource;
  channelId: number;
  historyLimit: number;
  onMessages: (messages: ChatMessage[]) => void;
  onError: (message: string) => void;
}

function messageTime(message: ChatMessage): number {
  return Date.parse(message.createdAt);
}

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const messages = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) {
    if (!messages.has(message.id)) messages.set(message.id, message);
  }
  return [...messages.values()].sort(
    (first, second) => messageTime(first) - messageTime(second) || first.id.localeCompare(second.id),
  );
}

/** Owns the replay timeline. Requests build a window before changing the visible feed. */
export class ReplayChat {
  private windows: ReplayWindow[] = [];
  private current: ReplayWindow | null = null;
  private request: ReplayRequest | null = null;
  private playhead = 0;
  private visible: ChatMessage[] | null = null;
  private limit: number;
  private retryAfter = 0;
  private disposed = false;
  private options: ReplayOptions;

  constructor(options: ReplayOptions) {
    this.options = options;
    this.limit = options.historyLimit;
  }

  update(seconds: number, seeking = false): void {
    if (this.disposed || !Number.isFinite(seconds)) return;
    this.playhead = this.options.source.startedAt + Math.max(0, seconds + this.options.source.offsetSeconds) * 1_000;
    if (seeking) {
      this.limit = this.options.historyLimit;
      this.retryAfter = 0;
      // Repeated arrow presses share nearby work instead of cancelling every response.
      if (this.request && Math.abs(this.request.target - this.playhead) > historyWindowMs) this.cancelRequest();
    }
    const cached = this.windows.find((window) => window.start <= this.playhead && window.end >= this.playhead);
    if (cached) this.current = cached;
    this.publish();
    this.synchronize();
  }

  async loadPrevious(): Promise<void> {
    const current = this.current;
    if (
      this.disposed ||
      this.request ||
      !current ||
      this.limit >= 1_000 ||
      current.start <= this.options.source.startedAt ||
      !this.coversPlayhead(current)
    )
      return;
    const controller = new AbortController();
    const request: ReplayRequest = { target: this.playhead, controller };
    this.request = request;
    this.limit = Math.min(1_000, this.limit + 150);
    try {
      let window = current;
      for (let pageIndex = 0; pageIndex < 3; pageIndex += 1) {
        const page = await getReplayChatHistory(
          this.options.channelId,
          window.cursor ? null : new Date(window.start).toISOString(),
          window.cursor,
          controller.signal,
        );
        controller.signal.throwIfAborted();
        const messages = mergeMessages(window.messages, page.messages)
          .filter((message) => messageTime(message) >= this.options.source.startedAt)
          .slice(-(this.limit + 100));
        const exhausted =
          !page.cursor ||
          page.cursor === window.cursor ||
          page.messages.some((message) => messageTime(message) <= this.options.source.startedAt);
        window = {
          ...window,
          messages,
          start: exhausted ? this.options.source.startedAt : messages[0] ? messageTime(messages[0]) : window.start,
          cursor: exhausted ? null : page.cursor,
        };
        if (exhausted) break;
      }
      window = this.remember(window, current);
      this.current = window;
      this.publish();
    } catch (error) {
      this.reportError(error, controller.signal);
    } finally {
      if (this.request === request) {
        this.request = null;
        this.synchronize();
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cancelRequest();
    this.windows = [];
    this.current = null;
    this.visible = null;
  }

  private cancelRequest(): void {
    this.request?.controller.abort();
    this.request = null;
  }

  private coversPlayhead(window: ReplayWindow): boolean {
    return window.start <= this.playhead && window.end >= this.playhead;
  }

  private hasHistory(window: ReplayWindow, count = minimumHistoryMessages): boolean {
    if (window.start <= Math.max(this.options.source.startedAt, this.playhead - historyWindowMs)) return true;
    return (
      window.messages.filter((message) => messageTime(message) <= this.playhead).length >= Math.min(count, this.limit)
    );
  }

  private publish(): void {
    const window = this.current;
    if (
      !window ||
      this.playhead < window.start ||
      this.playhead > window.end + historyWindowMs ||
      !this.hasHistory(window)
    )
      return;
    const messages = window.messages.filter((message) => messageTime(message) <= this.playhead).slice(-this.limit);
    if (
      this.visible &&
      messages.length === this.visible.length &&
      messages.every((message, index) => message.id === this.visible?.[index].id)
    )
      return;
    this.visible = messages;
    this.options.onMessages(messages);
  }

  private synchronize(): void {
    if (this.disposed || this.request || Date.now() < this.retryAfter) return;
    const current = this.current;
    const historyReady = current && this.hasHistory(current, this.limit);
    const covered = current && this.coversPlayhead(current) && historyReady;
    if (covered && current.end - this.playhead >= 6_000) return;
    const target = this.playhead + (covered ? 15_000 : 0);
    const adjacent = current && historyReady && target >= current.start && target <= current.end + historyWindowMs;
    const base = adjacent ? current : null;
    const controller = new AbortController();
    const request: ReplayRequest = { target, controller };
    this.request = request;
    void this.loadWindow(target, base, controller.signal)
      .catch((error: unknown) => this.reportError(error, controller.signal))
      .finally(() => {
        if (this.request !== request) return;
        this.request = null;
        this.synchronize();
      });
  }

  private async loadWindow(target: number, base: ReplayWindow | null, signal: AbortSignal): Promise<void> {
    const start = base?.end ?? Math.max(this.options.source.startedAt, target - historyWindowMs);
    let messages: ChatMessage[] = [];
    let cursor: string | null = null;
    let presented = false;
    const cursors = new Set<string>();
    // Cursor pages run backwards. Nothing from another destination enters this window.
    for (let pageIndex = 0; pageIndex < 50; pageIndex += 1) {
      const page = await getReplayChatHistory(
        this.options.channelId,
        cursor ? null : new Date(target).toISOString(),
        cursor,
        signal,
      );
      signal.throwIfAborted();
      messages = mergeMessages(messages, page.messages);
      cursor = page.cursor;
      const past = messages.filter((message) => messageTime(message) <= target);
      const oldest = past[0] ? messageTime(past[0]) : target;
      const enoughHistory = base !== null || past.length >= Math.min(minimumHistoryMessages, this.limit);
      const covered =
        (past.length > 0 && (oldest <= this.options.source.startedAt || (oldest <= start && enoughHistory))) || !cursor;
      const complete = covered || (!base && past.length >= this.limit) || cursors.has(cursor ?? '');
      let window = this.createWindow(target, start, messages, cursor, base, covered);
      // Fill the viewport once; further history is prepended above it without changing its rows.
      if (complete || (!base && !presented && past.length >= minimumHistoryMessages)) {
        window = this.remember(window, base);
        if (Math.abs(target - this.playhead) <= historyWindowMs) {
          this.current = window;
          this.publish();
        }
        presented = true;
      }
      if (complete) return;
      if (cursor) cursors.add(cursor);
    }
    throw new Error('Could not finish loading this replay window. Seek again to retry.');
  }

  private createWindow(
    target: number,
    start: number,
    incoming: ChatMessage[],
    cursor: string | null,
    base: ReplayWindow | null,
    complete: boolean,
  ): ReplayWindow {
    const messages = mergeMessages(base?.messages ?? [], incoming).filter(
      (message) => messageTime(message) >= (base?.start ?? this.options.source.startedAt),
    );
    const visibleEnd = Math.min(target, this.playhead);
    const past = messages.filter((message) => messageTime(message) <= visibleEnd);
    // Quiet chats need the last available messages, even beyond the usual three-minute window.
    const oldestHistory = past.at(-Math.min(minimumHistoryMessages, this.limit)) ?? past[0];
    const historyStart =
      base?.start ??
      (cursor ? Math.min(start, oldestHistory ? messageTime(oldestHistory) : start) : this.options.source.startedAt);
    const history = past.filter((message) => messageTime(message) >= historyStart);
    const retained = history.slice(-this.limit);
    const truncated = retained.length < past.length;
    return {
      start: (history.length > this.limit || !complete) && retained[0] ? messageTime(retained[0]) : historyStart,
      end: target,
      messages: [...retained, ...messages.filter((message) => messageTime(message) > visibleEnd)],
      cursor: truncated ? null : base ? base.cursor : cursor,
    };
  }

  private remember(window: ReplayWindow, base: ReplayWindow | null): ReplayWindow {
    const current = this.current;
    const overlaps = current && current.start <= window.end && window.start <= current.end;
    if (overlaps) {
      // A slower history response must not discard messages already loaded ahead of it.
      const messages = mergeMessages(current.messages, window.messages);
      const past = messages.filter((message) => messageTime(message) <= this.playhead);
      const retained = past.slice(-this.limit);
      const truncated = retained.length < past.length;
      const oldest = current.start < window.start ? current : window;
      window = {
        start: truncated && retained[0] ? messageTime(retained[0]) : oldest.start,
        end: Math.max(current.end, window.end),
        messages: [...retained, ...messages.filter((message) => messageTime(message) > this.playhead)],
        cursor: truncated ? null : oldest.cursor,
      };
    }
    this.windows = [window, ...this.windows.filter((cached) => cached !== base && cached.end !== window.end)].slice(
      0,
      4,
    );
    return window;
  }

  private reportError(error: unknown, signal: AbortSignal): void {
    if (signal.aborted || this.disposed) return;
    this.retryAfter = Date.now() + 2_000;
    this.options.onError(error instanceof Error ? error.message : 'Could not synchronize replay chat.');
  }
}
