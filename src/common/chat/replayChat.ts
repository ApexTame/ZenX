import { getReplayChatHistory, getReplayRetryDelayMs, isRetryableReplayError } from '~/lib/Kick/getChat';
import { createReplayBuffer, parseReplayTime, upperBoundDisplayAt } from '~/common/chat/replayTimeline';
import type { ReplaySegment } from '~/common/chat/replayTimeline';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

interface ReplayChatOptions {
  source: ReplaySource;
  channelId: number;
  historyLimit: number;
  getClockOffsetMs?: () => number;
  onAppend: (messages: ChatMessage[], limit: number) => void;
  onReplace: (messages: ChatMessage[]) => void;
  onLoadingChange: (loading: boolean) => void;
  onError: (message: string) => void;
}

interface PublishedWindow {
  start: number;
  end: number;
  count: number;
  firstId: string | null;
  lastId: string | null;
}

type TimerKey = 'scrub' | 'loading' | 'retry';

function toCursorUs(ms: number): string {
  return String(BigInt(Math.max(0, Math.floor(ms))) * 1_000n);
}

function nextCursor(raw: string | null, current: bigint): string | null {
  if (!raw || !/^\d+$/u.test(raw)) return null;
  // Kick excludes the exact cursor microsecond; +1 keeps boundary ties without repeating pages.
  const next = BigInt(raw) + 1n;
  return next < current ? String(next) : null;
}

function pageOldestMs(messages: readonly ChatMessage[], cursorUs: string | null): number | null {
  // Prefer Kick's exact microsecond cursor because message.createdAt is truncated to whole seconds.
  if (cursorUs && /^\d+$/u.test(cursorUs)) return Number(BigInt(cursorUs) / 1_000n);
  let oldest: number | null = null;
  for (const message of messages) {
    const time = parseReplayTime(message.createdAt);
    if (oldest === null || time < oldest) oldest = time;
  }
  return oldest;
}

function clampLimit(limit: number): number {
  return Math.max(1, Math.min(1_000, Math.floor(limit)));
}

/** Coordinates VOD and clip chat replay with merged interval caching, sub-second pacing, and O(k) appends. */
export function createReplayChat(options: ReplayChatOptions) {
  const vodStart = options.source.startedAt;
  const buffer = createReplayBuffer(vodStart);
  const timers: Partial<Record<TimerKey, ReturnType<typeof setTimeout>>> = {};
  const playback = {
    playhead: vodStart + Math.max(0, options.source.offsetSeconds) * 1_000,
    rate: 1,
    vodEnd: options.source.durationSeconds
      ? vodStart + (options.source.offsetSeconds + options.source.durationSeconds) * 1_000
      : null,
  };
  const limits = { base: clampLimit(options.historyLimit), active: clampLimit(options.historyLimit) };
  const retry = { attempts: 0, after: 0 };

  let segment: ReplaySegment | null = null;
  let request: { kind: 'seek' | 'prefetch' | 'previous'; playhead: number; controller: AbortController } | null = null;
  let published: PublishedWindow | null = null;
  let rateEstimate = 2;
  let loading = true;
  let disposed = false;

  const clearTimer = (key?: TimerKey): void => {
    const keys: TimerKey[] = key ? [key] : ['scrub', 'loading', 'retry'];
    for (const name of keys) {
      if (!timers[name]) continue;
      clearTimeout(timers[name]);
      delete timers[name];
    }
  };

  const setLoading = (next: boolean): void => {
    if (loading === next) return;
    loading = next;
    options.onLoadingChange(next);
  };

  const cancelRequest = (): void => {
    request?.controller.abort();
    request = null;
  };

  const updateMeta = (seconds: number, rate: number, durationSeconds?: number): void => {
    const origin = vodStart + (options.getClockOffsetMs?.() ?? 0);
    playback.playhead = Math.max(vodStart, origin + (seconds + options.source.offsetSeconds) * 1_000);
    if (Number.isFinite(rate) && rate > 0) playback.rate = rate;
    const duration =
      durationSeconds !== undefined && Number.isFinite(durationSeconds) && durationSeconds > 0
        ? durationSeconds
        : options.source.durationSeconds;
    if (duration) {
      playback.vodEnd = Math.max(playback.playhead, origin + (options.source.offsetSeconds + duration) * 1_000);
    }
  };

  const currentSegment = (): ReplaySegment | null =>
    segment && segment.start <= playback.playhead && playback.playhead <= segment.end
      ? segment
      : buffer.findCovering(playback.playhead);

  // Playback can pass the end of a window while its history pages are in flight.
  const playbackSegment = (): ReplaySegment | null =>
    currentSegment() ?? (segment && playback.playhead > segment.end ? segment : null);

  const publish = (target: ReplaySegment, forceReplace: boolean): void => {
    const entries = target.entries;
    const end = upperBoundDisplayAt(entries, playback.playhead);
    const start = Math.max(0, end - limits.active);
    const count = end - start;
    const firstId = count > 0 ? entries[start]!.message.id : null;
    const lastId = count > 0 ? entries[end - 1]!.message.id : null;

    if (published && published.count === count && published.firstId === firstId && published.lastId === lastId) return;

    const canAppend =
      !forceReplace &&
      published !== null &&
      published.count > 0 &&
      end > published.end &&
      start >= published.start &&
      entries[published.end - 1]?.message.id === published.lastId &&
      (start > published.start || entries[published.start]?.message.id === published.firstId);

    const prevEnd = published?.end ?? 0;
    published = { start, end, count, firstId, lastId };

    if (canAppend) {
      options.onAppend(
        entries.slice(prevEnd, end).map((entry) => entry.message),
        limits.active,
      );
      return;
    }

    options.onReplace(entries.slice(start, end).map((entry) => entry.message));
  };

  const handleError = (error: unknown, signal: AbortSignal): void => {
    if (signal.aborted || disposed) return;
    const delay = getReplayRetryDelayMs(error, retry.attempts);
    retry.attempts += 1;
    retry.after = Date.now() + delay;

    if (isRetryableReplayError(error) && retry.attempts <= 3) {
      clearTimer('retry');
      timers.retry = setTimeout(() => {
        delete timers.retry;
        if (!disposed) sync(false);
      }, delay);
      return;
    }

    clearTimer('loading');
    setLoading(false);
    options.onError(error instanceof Error ? error.message : 'Could not synchronize replay chat.');
  };

  const commitWindow = (
    start: number,
    end: number,
    messages: ChatMessage[],
    cursor: string | null,
    exhausted: boolean,
    forceReplace: boolean,
    updateRate: boolean,
  ): void => {
    const merged = buffer.merge(
      { start, end, messages, nextCursor: exhausted ? null : cursor, exhausted },
      playback.playhead,
    );
    if (updateRate) {
      const span = end - Math.max(vodStart, start);
      if (span >= 1_000) rateEstimate = rateEstimate * 0.65 + (messages.length / (span / 1_000)) * 0.35;
      retry.attempts = 0;
    }
    if (merged.start <= playback.playhead && (playback.playhead <= merged.end || request?.kind !== 'previous')) {
      segment = merged;
      clearTimer('loading');
      setLoading(false);
      publish(merged, forceReplace);
    }
  };

  const runFetch = (kind: 'seek' | 'prefetch', target: number, stopAt: number, base: ReplaySegment | null): void => {
    const controller = new AbortController();
    const active = { kind, playhead: playback.playhead, controller };
    request = active;

    (async () => {
      const collected: ChatMessage[] = [];
      let cursor: string | null = toCursorUs(target);
      let oldest = target;
      let exhausted = false;
      let painted = base !== null;
      let countAtPlayhead = 0;

      for (let pageIndex = 0; pageIndex < 24; pageIndex += 1) {
        if (!cursor) {
          exhausted = true;
          break;
        }
        const currentCursor = BigInt(cursor);
        const page = await getReplayChatHistory(options.channelId, cursor, controller.signal);
        controller.signal.throwIfAborted();

        collected.push(...page.messages);
        for (const message of page.messages) {
          const time = parseReplayTime(message.createdAt);
          if (time >= vodStart && time <= playback.playhead) countAtPlayhead += 1;
        }

        const rawOldest = pageOldestMs(page.messages, page.cursor);
        if (rawOldest !== null && rawOldest < oldest) oldest = rawOldest;

        const next = nextCursor(page.cursor, currentCursor);
        if (!next || page.messages.length === 0 || (rawOldest !== null && rawOldest <= vodStart)) {
          exhausted = true;
          cursor = null;
        } else {
          cursor = next;
        }

        const enough = base !== null || countAtPlayhead >= Math.min(limits.active, 40);
        const done = exhausted || (oldest <= stopAt && enough) || (base === null && countAtPlayhead >= limits.active);
        const earlyPaint =
          !done && !painted && oldest <= playback.playhead && countAtPlayhead >= Math.min(40, limits.active);

        if (done || earlyPaint) {
          const start = exhausted ? vodStart : Math.max(vodStart, oldest);
          commitWindow(start, target, collected, cursor, exhausted, kind === 'seek' || !painted, done);
          painted = true;
        }
        if (done) return;
      }

      // Reached page budget (e.g., mega-raid): commit what loaded instead of failing chat.
      commitWindow(exhausted ? vodStart : Math.max(vodStart, oldest), target, collected, cursor, exhausted, true, true);
    })()
      .catch((error: unknown) => handleError(error, controller.signal))
      .finally(() => {
        if (request !== active) return;
        request = null;
        if (!disposed && !timers.scrub) sync(false);
      });
  };

  const sync = (forceSeek: boolean): void => {
    if (disposed || request || Date.now() < retry.after) return;

    const current = playbackSegment();
    const covered =
      current !== null && buffer.hasHistoryAt(current, playback.playhead, Math.min(40, limits.active), 180_000);

    if (covered) {
      if (forceSeek || (playback.vodEnd !== null && current.end >= playback.vodEnd)) return;
      const horizon = Math.round(Math.min(90_000, Math.max(12_000, (120 / Math.max(0.05, rateEstimate)) * 1_000)));
      const threshold = Math.min(
        horizon * 0.75,
        Math.max(8_000, Math.min(horizon * 0.45, 25_000) * Math.max(1, playback.rate)),
      );
      if (current.end - playback.playhead >= threshold) return;

      const target = Math.min(
        playback.vodEnd ?? Infinity,
        Math.max(current.end + horizon, playback.playhead + horizon),
      );
      if (target <= current.end) return;

      // Overlap 1 full second into the existing segment so whole-second ties at the boundary are never skipped.
      runFetch('prefetch', target, Math.max(vodStart, current.end - 1_000), current);
      return;
    }

    // Start seek fetches just ahead of playhead so page 1 reaches the current second immediately.
    const target = Math.min(playback.vodEnd ?? Infinity, playback.playhead + 1_000);
    runFetch('seek', target, Math.max(vodStart, playback.playhead - 180_000), null);
  };

  return {
    tick(seconds: number, rate = 1, durationSeconds?: number): void {
      if (disposed || !Number.isFinite(seconds)) return;
      updateMeta(seconds, rate, durationSeconds);
      const current = playbackSegment();
      if (current) {
        segment = current;
        publish(current, false);
      }
      if (!timers.scrub) sync(false);
    },

    seek(seconds: number, dragging: boolean, durationSeconds?: number): void {
      if (disposed || !Number.isFinite(seconds)) return;
      updateMeta(seconds, playback.rate, durationSeconds);
      limits.active = limits.base;
      retry.attempts = 0;
      retry.after = 0;
      clearTimer('retry');

      const cached = buffer.findCovering(playback.playhead);
      if (cached && buffer.hasHistoryAt(cached, playback.playhead, Math.min(40, limits.active), 180_000)) {
        clearTimer('scrub');
        clearTimer('loading');
        if (cached !== segment || request?.kind === 'seek') cancelRequest();
        segment = cached;
        setLoading(false);
        publish(cached, true);
        sync(false);
        return;
      }

      segment = null;
      if (request && (request.kind !== 'seek' || request.playhead !== playback.playhead)) cancelRequest();

      // Keep existing messages visible while loading so seeking swaps cleanly instead of wiping chat blank.
      if (!loading && !timers.loading) {
        timers.loading = setTimeout(() => {
          delete timers.loading;
          if (!disposed && !buffer.findCovering(playback.playhead)) setLoading(true);
        }, 150);
      }

      clearTimer('scrub');
      if (dragging) {
        timers.scrub = setTimeout(() => {
          delete timers.scrub;
          if (!disposed) sync(true);
        }, 120);
        return;
      }
      sync(true);
    },

    setHistoryLimit(nextLimit: number): void {
      const normalized = clampLimit(nextLimit);
      if (normalized === limits.base) return;
      limits.base = normalized;
      limits.active = normalized;
      if (segment && segment.start <= playback.playhead && playback.playhead <= segment.end) {
        publish(segment, true);
        if (!buffer.hasHistoryAt(segment, playback.playhead, limits.active, 180_000)) sync(false);
      }
    },

    async loadPrevious(): Promise<void> {
      if (disposed || limits.active >= 1_000) return;
      const current = currentSegment();
      if (!current) return;

      const nextLimit = Math.min(1_000, limits.active + 150);
      if (
        upperBoundDisplayAt(current.entries, playback.playhead) >= nextLimit ||
        current.exhausted ||
        current.start <= vodStart
      ) {
        if (nextLimit !== limits.active) {
          limits.active = nextLimit;
          publish(current, true);
        }
        return;
      }

      if (request) {
        if (request.kind !== 'prefetch') return;
        cancelRequest();
      }

      limits.active = nextLimit;
      const controller = new AbortController();
      const active = { kind: 'previous' as const, playhead: playback.playhead, controller };
      request = active;

      try {
        let cursor: string | null = current.nextCursor ?? toCursorUs(current.start);
        const collected: ChatMessage[] = [];
        let oldest = current.start;
        let exhausted = false;

        for (let pageIndex = 0; pageIndex < 4; pageIndex += 1) {
          if (!cursor) {
            exhausted = true;
            break;
          }
          const currentCursor = BigInt(cursor);
          const page = await getReplayChatHistory(options.channelId, cursor, controller.signal);
          controller.signal.throwIfAborted();
          collected.push(...page.messages);

          const rawOldest = pageOldestMs(page.messages, page.cursor);
          if (rawOldest !== null && rawOldest < oldest) oldest = rawOldest;

          const next = nextCursor(page.cursor, currentCursor);
          if (!next || page.messages.length === 0 || (rawOldest !== null && rawOldest <= vodStart)) {
            exhausted = true;
            cursor = null;
            break;
          }
          cursor = next;
        }

        commitWindow(exhausted ? vodStart : oldest, current.end, collected, cursor, exhausted, true, false);
      } catch (error) {
        handleError(error, controller.signal);
      } finally {
        if (request === active) {
          request = null;
          sync(false);
        }
      }
    },

    dispose(): void {
      disposed = true;
      cancelRequest();
      clearTimer();
      buffer.clear();
      segment = null;
      published = null;
    },
  };
}

export type ReplayChat = ReturnType<typeof createReplayChat>;
