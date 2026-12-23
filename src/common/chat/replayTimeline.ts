import type { ChatMessage } from '~/types/chat';

export interface ReplayEntry {
  message: ChatMessage;
  time: number;
  displayAt: number;
}

export interface ReplaySegment {
  start: number;
  end: number;
  entries: ReplayEntry[];
  nextCursor: string | null;
  exhausted: boolean;
}

export interface ReplaySegmentInput {
  start: number;
  end: number;
  /** Oldest first, in Kick's order. */
  messages: ChatMessage[];
  nextCursor: string | null;
  exhausted: boolean;
}

export function parseReplayTime(createdAt: string): number {
  const time = Date.parse(createdAt);
  return Number.isFinite(time) ? time : 0;
}

/** Kick pages run newest first. created_at ties cannot be sorted later, so page order is the only record of them. */
export function toOldestFirst(messages: readonly ChatMessage[]): ChatMessage[] {
  const first = messages[0];
  const last = messages.at(-1);
  if (first && last && parseReplayTime(first.createdAt) < parseReplayTime(last.createdAt)) return [...messages];
  return messages.toReversed();
}

/**
 * Kick history timestamps have 1-second resolution. Spreading tied messages
 * deterministically across [t, t + 950ms) lets rAF stream rows smoothly instead of bursting.
 */
function assignDisplayTimes(entries: ReplayEntry[]): void {
  let index = 0;
  while (index < entries.length) {
    const baseTime = entries[index]!.time;
    let end = index + 1;
    while (end < entries.length && entries[end]!.time === baseTime) end += 1;
    const count = end - index;
    if (count === 1) {
      entries[index]!.displayAt = baseTime;
    } else {
      // A page can add messages to a second that is already on screen. Never push a shown row back into the future.
      let latest = Infinity;
      for (let offset = count - 1; offset >= 0; offset -= 1) {
        const entry = entries[index + offset]!;
        latest = Math.min(latest, entry.displayAt, baseTime + Math.floor((offset * 950) / count));
        entry.displayAt = latest;
      }
    }
    index = end;
  }
}

/** Count of entries with displayAt <= playhead. */
export function upperBoundDisplayAt(entries: readonly ReplayEntry[], playhead: number): number {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (entries[mid]!.displayAt <= playhead) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** Count of entries with raw message time <= target. */
export function upperBoundTime(entries: readonly ReplayEntry[], target: number): number {
  let low = 0;
  let high = entries.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (entries[mid]!.time <= target) low = mid + 1;
    else high = mid;
  }
  return low;
}

function segmentDistance(segment: ReplaySegment, playhead: number): number {
  if (playhead < segment.start) return segment.start - playhead;
  if (playhead > segment.end) return playhead - segment.end;
  return 0;
}

/** Merged, memory-bounded interval cache for VOD and clip chat playback. */
export function createReplayBuffer(vodStart: number, maxCachedMessages = 4_000) {
  let segments: ReplaySegment[] = [];

  const enforceBudget = (active: ReplaySegment, playhead: number): ReplaySegment => {
    let total = segments.reduce((sum, segment) => sum + segment.entries.length, 0);
    if (total <= maxCachedMessages) return active;

    while (total > maxCachedMessages && segments.length > 1) {
      let evictIndex = -1;
      let maxDistance = -1;
      for (let index = 0; index < segments.length; index += 1) {
        const segment = segments[index]!;
        if (segment === active) continue;
        const distance = segmentDistance(segment, playhead);
        if (distance > maxDistance) {
          maxDistance = distance;
          evictIndex = index;
        }
      }
      if (evictIndex < 0) break;
      const [removed] = segments.splice(evictIndex, 1);
      total -= removed!.entries.length;
    }

    if (active.entries.length > maxCachedMessages) {
      const pivot = upperBoundDisplayAt(active.entries, playhead);
      const keepBehind = Math.min(pivot, Math.floor(maxCachedMessages * 0.65));
      const sliceStart = Math.max(0, pivot - keepBehind);
      const sliceEnd = Math.min(active.entries.length, sliceStart + maxCachedMessages);
      const trimmedStart = sliceStart > 0;
      const trimmedEnd = sliceEnd < active.entries.length;
      const kept = active.entries.slice(sliceStart, sliceEnd);

      active.entries = kept;
      if (trimmedStart && kept[0]) {
        active.start = kept[0].time;
        active.exhausted = false;
        active.nextCursor = null;
      }
      if (trimmedEnd) {
        const last = kept.at(-1);
        if (last) active.end = Math.min(active.end, last.time);
      }
    }

    return active;
  };

  return {
    findCovering(time: number): ReplaySegment | null {
      return segments.find((segment) => segment.start <= time && time <= segment.end) ?? null;
    },

    hasHistoryAt(segment: ReplaySegment, playhead: number, minCount: number, fallbackSpanMs: number): boolean {
      if (segment.exhausted || segment.start <= vodStart) return true;
      if (segment.start <= Math.max(vodStart, playhead - fallbackSpanMs)) return true;
      return upperBoundTime(segment.entries, playhead) >= minCount;
    },

    merge(input: ReplaySegmentInput, playhead: number): ReplaySegment {
      const rangeStart = Math.max(vodStart, input.start);
      const rangeEnd = Math.max(rangeStart, input.end);

      const overlapping: ReplaySegment[] = [];
      const remaining: ReplaySegment[] = [];
      for (const segment of segments) {
        if (segment.start <= rangeEnd + 1 && segment.end >= rangeStart - 1) overlapping.push(segment);
        else remaining.push(segment);
      }

      // Preserve existing ChatMessage references so React memo and row-height caches stay warm.
      const cached = new Map<string, ReplayEntry>();
      for (const segment of overlapping) {
        for (const entry of segment.entries) cached.set(entry.message.id, entry);
      }
      const incoming: ReplayEntry[] = [];
      for (const message of input.messages) {
        const time = parseReplayTime(message.createdAt);
        if (time < vodStart) continue;
        incoming.push(cached.get(message.id) ?? { message, time, displayAt: Infinity });
      }

      // Each run is already in Kick's order. Adding the earliest run first and sorting stably keeps ties in that order.
      const runs = [{ start: rangeStart, entries: incoming }, ...overlapping].sort(
        (first, second) => first.start - second.start,
      );
      const entriesById = new Map<string, ReplayEntry>();
      for (const run of runs) {
        for (const entry of run.entries) {
          if (!entriesById.has(entry.message.id)) entriesById.set(entry.message.id, entry);
        }
      }
      const entries = [...entriesById.values()].sort((first, second) => first.time - second.time);
      assignDisplayTimes(entries);

      let mergedStart = rangeStart;
      let mergedEnd = rangeEnd;
      let exhausted = input.exhausted || mergedStart <= vodStart;
      let oldestCursor = input.nextCursor;
      let oldestStart = rangeStart;

      for (const segment of overlapping) {
        mergedEnd = Math.max(mergedEnd, segment.end);
        if (segment.start < oldestStart || (segment.start === oldestStart && segment.exhausted)) {
          oldestStart = segment.start;
          oldestCursor = segment.nextCursor;
        }
        if (segment.exhausted) exhausted = true;
        mergedStart = Math.min(mergedStart, segment.start);
      }

      if (mergedStart <= vodStart) exhausted = true;

      const merged: ReplaySegment = {
        start: mergedStart,
        end: mergedEnd,
        entries,
        nextCursor: exhausted ? null : oldestCursor,
        exhausted,
      };

      segments = [...remaining, merged].sort((first, second) => first.start - second.start);
      return enforceBudget(merged, playhead);
    },

    clear(): void {
      segments = [];
    },
  };
}
