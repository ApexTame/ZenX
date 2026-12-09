import { asRecord } from '~/common/objects';

export interface StreamCardIdentity {
  streamId: string | null;
  channelId: string | null;
  channelSlug: string;
  directStartedAt: number | null;
}

export interface StreamStartTimeEntry {
  streamId: string | null;
  channelId: string | null;
  channelSlug: string | null;
  startedAt: number;
}

interface StoredStartTime {
  startedAt: number;
  updatedAt: number;
}

interface ParentChannelContext {
  id: string | null;
  slug: string | null;
}

const MaxTraversalDepth = 12;
const MaxVisitedNodes = 8_000;
const ClockSkewToleranceMs = 5 * 60_000;
const SqlUtcTimestampPattern = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/;
const ExcludedQueryPrefixPattern = /video|clip|vod/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function toStreamIdentifier(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  return null;
}

export function normalizeChannelSlug(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed ? trimmed : null;
}

export function normalizeCardHref(href: unknown): string | null {
  if (typeof href !== 'string') return null;
  const trimmed = href.trim();
  if (!trimmed) return null;
  let pathname = trimmed;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      return null;
    }
  } else {
    const queryIndex = trimmed.search(/[?#]/);
    if (queryIndex >= 0) pathname = trimmed.slice(0, queryIndex);
  }
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  return normalized || '/';
}

export function parseStreamStartTime(value: unknown, now = Date.now()): number | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Kick's Channel.info returns SQL-style UTC timestamps ("YYYY-MM-DD HH:MM:SS") without a timezone suffix.
  const normalized = SqlUtcTimestampPattern.test(trimmed) ? `${trimmed.replace(' ', 'T')}Z` : trimmed;
  const timestamp = Date.parse(normalized);
  if (!Number.isFinite(timestamp) || timestamp > now + ClockSkewToleranceMs) return null;
  return timestamp;
}

export function extractDirectStartTime(record: Record<string, unknown> | null, now = Date.now()): number | null {
  if (!record) return null;
  return (
    parseStreamStartTime(record.start_time, now) ??
    parseStreamStartTime(record.startTime, now) ??
    parseStreamStartTime(record.started_at, now) ??
    parseStreamStartTime(record.startedAt, now)
  );
}

export function formatUptime(startedAt: number, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - startedAt) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

export function isExcludedStreamQueryKey(queryKey: readonly unknown[]): boolean {
  const first = queryKey[0];
  return typeof first === 'string' && ExcludedQueryPrefixPattern.test(first);
}

function isNonLiveRecord(record: Record<string, unknown>): boolean {
  if (record.is_live === false || record.isLive === false) return true;
  if (record.end_time != null || record.endTime != null) return true;
  if (typeof record.duration === 'number') return true;
  if (typeof record.recording_url === 'string' || typeof record.clip_url === 'string') return true;
  if (typeof record.video_url === 'string' || typeof record.vod_id === 'string') return true;
  return false;
}

export function collectStreamStartTimes(value: unknown, now = Date.now()): StreamStartTimeEntry[] {
  const entries: StreamStartTimeEntry[] = [];
  const visiting = new WeakSet<object>();
  const visitedUnscoped = new WeakSet<object>();
  let visitedNodes = 0;

  const visit = (current: unknown, depth: number, parentChannel: ParentChannelContext | null): void => {
    if (
      depth > MaxTraversalDepth ||
      visitedNodes >= MaxVisitedNodes ||
      typeof current !== 'object' ||
      current === null
    ) {
      return;
    }
    if (visiting.has(current) || (!parentChannel && visitedUnscoped.has(current))) return;
    visitedNodes += 1;

    if (Array.isArray(current)) {
      visiting.add(current);
      for (const item of current) {
        visit(item, depth + 1, null);
        if (visitedNodes >= MaxVisitedNodes) break;
      }
      visiting.delete(current);
      visitedUnscoped.add(current);
      return;
    }

    if (!isPlainObject(current)) return;

    visiting.add(current);
    const startedAt = isNonLiveRecord(current) ? null : extractDirectStartTime(current, now);
    if (startedAt !== null) {
      const channel = asRecord(current.channel);
      const streamId = toStreamIdentifier(current.id);
      const channelId = toStreamIdentifier(channel?.id ?? current.channel_id ?? current.channelId ?? parentChannel?.id);
      const channelSlug = normalizeChannelSlug(channel?.slug ?? parentChannel?.slug);
      if (streamId || channelId || channelSlug) {
        entries.push({ streamId, channelId, channelSlug, startedAt });
      }
    }

    const ownChannelContext: ParentChannelContext | null =
      typeof current.slug === 'string'
        ? { id: toStreamIdentifier(current.id), slug: normalizeChannelSlug(current.slug) }
        : null;

    for (const [key, entry] of Object.entries(current)) {
      if (typeof entry !== 'object' || entry === null) continue;
      visit(entry, depth + 1, key === 'livestream' ? ownChannelContext : null);
      if (visitedNodes >= MaxVisitedNodes) break;
    }
    visiting.delete(current);
    if (!parentChannel) visitedUnscoped.add(current);
  };

  visit(value, 0, null);
  return entries;
}

export interface StreamStartTimeIndex {
  indexQuery: (queryKey: readonly unknown[], data: unknown, updatedAt?: number, now?: number) => boolean;
  resolve: (identity: StreamCardIdentity) => number | null;
  clear: () => void;
}

export function createStreamStartTimeIndex(): StreamStartTimeIndex {
  const byStreamId = new Map<string, StoredStartTime>();
  const byChannelId = new Map<string, StoredStartTime>();
  const byChannelSlug = new Map<string, StoredStartTime>();

  const upsert = (
    map: Map<string, StoredStartTime>,
    key: string | null,
    startedAt: number,
    updatedAt: number,
  ): boolean => {
    if (!key) return false;
    const previous = map.get(key);
    if (previous) {
      if (updatedAt < previous.updatedAt) return false;
      if (updatedAt === previous.updatedAt && previous.startedAt === startedAt) return false;
    }
    map.set(key, { startedAt, updatedAt });
    return previous?.startedAt !== startedAt;
  };

  return {
    indexQuery(queryKey, data, updatedAt = 0, now = Date.now()): boolean {
      if (data === undefined || data === null || isExcludedStreamQueryKey(queryKey)) return false;
      const entries = collectStreamStartTimes(data, now);
      let changed = false;
      for (const entry of entries) {
        if (upsert(byStreamId, entry.streamId, entry.startedAt, updatedAt)) changed = true;
        if (upsert(byChannelId, entry.channelId, entry.startedAt, updatedAt)) changed = true;
        if (upsert(byChannelSlug, entry.channelSlug, entry.startedAt, updatedAt)) changed = true;
      }
      return changed;
    },

    resolve(identity): number | null {
      if (identity.directStartedAt !== null) return identity.directStartedAt;
      if (identity.streamId) {
        const match = byStreamId.get(identity.streamId);
        if (match) return match.startedAt;
      }
      if (identity.channelId) {
        const match = byChannelId.get(identity.channelId);
        if (match) return match.startedAt;
      }
      return byChannelSlug.get(identity.channelSlug)?.startedAt ?? null;
    },

    clear(): void {
      byStreamId.clear();
      byChannelId.clear();
      byChannelSlug.clear();
    },
  };
}
