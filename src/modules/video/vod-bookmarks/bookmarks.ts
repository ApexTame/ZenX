import { asRecord } from '~/common/objects';
import { readModuleSetting, subscribeModuleSetting, updateModuleSetting } from '~/db/moduleSettings';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { log } from '~/lib/logger';

export interface VodBookmark {
  id: string;
  channelSlug: string;
  timestamp: number;
  createdAt: number;
  videoId?: string;
  seconds?: number;
}

export interface ResolvedVodBookmark {
  bookmark: VodBookmark;
  seconds: number;
  fraction: number;
}

export interface VodBookmarkStore {
  getBookmarks: () => VodBookmark[];
  addLiveBookmark: (channelSlug: string, video: HTMLVideoElement) => Promise<boolean>;
  addVodBookmark: (
    channelSlug: string,
    videoId: string,
    seconds: number,
    startedAt?: number | null,
  ) => Promise<boolean>;
  removeBookmark: (id: string) => void;
  subscribe: (listener: () => void) => () => void;
  dispose: () => void;
}

const BookmarkSettingId = 'vod-bookmarks-data';
const MaxBookmarks = 200;
const MaxLiveDelaySeconds = 24 * 60 * 60;
const VodMatchMarginMs = 2_000;

function normalizeLiveTimestamp(timestamp: number, createdAt: number): number {
  const delaySeconds = (createdAt - timestamp) / 1_000;
  return Number.isFinite(delaySeconds) && delaySeconds >= -5 && delaySeconds <= MaxLiveDelaySeconds
    ? timestamp
    : createdAt;
}

export function getLiveBookmarkTimestamp(video: HTMLVideoElement, now = Date.now()): number {
  if (!video.seekable.length) return now;
  try {
    const liveEdge = video.seekable.end(video.seekable.length - 1);
    const delaySeconds = liveEdge - video.currentTime;
    return Number.isFinite(delaySeconds) && delaySeconds >= 0 && delaySeconds <= MaxLiveDelaySeconds
      ? now - delaySeconds * 1_000
      : now;
  } catch {
    return now;
  }
}

export function formatVodTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
    : `${minutes}:${String(total % 60).padStart(2, '0')}`;
}

export function parseVodBookmarks(value: unknown): VodBookmark[] {
  let raw = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];

  const parsed: VodBookmark[] = [];
  for (const item of raw) {
    const record = asRecord(item);
    const id = record?.id;
    const channelSlug = normalizeChannelSlug(typeof record?.channelSlug === 'string' ? record.channelSlug : '');
    const timestamp = Number(record?.timestamp);
    const createdAt = Number(record?.createdAt);
    if (
      typeof id !== 'string' ||
      !id ||
      !channelSlug ||
      !Number.isFinite(timestamp) ||
      timestamp <= 0 ||
      !Number.isFinite(new Date(createdAt).getTime()) ||
      createdAt <= 0
    ) {
      continue;
    }

    const videoId = typeof record?.videoId === 'string' && record.videoId ? record.videoId : undefined;
    const rawSeconds = record?.seconds === undefined ? undefined : Number(record.seconds);
    const seconds = rawSeconds !== undefined && Number.isFinite(rawSeconds) && rawSeconds >= 0 ? rawSeconds : undefined;
    parsed.push({
      id,
      channelSlug,
      timestamp: videoId ? timestamp : normalizeLiveTimestamp(timestamp, createdAt),
      createdAt,
      ...(videoId && seconds !== undefined ? { videoId, seconds } : {}),
    });
  }
  return parsed;
}

export function resolveVodBookmarks(
  bookmarks: VodBookmark[],
  channelSlug: string,
  videoId: string,
  duration: number,
  startedAt: number | null,
): ResolvedVodBookmark[] {
  if (!Number.isFinite(duration) || duration <= 0) return [];
  const slug = normalizeChannelSlug(channelSlug);
  const resolved: ResolvedVodBookmark[] = [];

  for (const bookmark of bookmarks) {
    let seconds: number | null = null;
    if (bookmark.videoId === videoId && bookmark.seconds !== undefined) {
      seconds = bookmark.seconds;
    } else if (
      !bookmark.videoId &&
      startedAt !== null &&
      bookmark.channelSlug === slug &&
      bookmark.timestamp >= startedAt - VodMatchMarginMs &&
      bookmark.timestamp <= startedAt + duration * 1_000 + VodMatchMarginMs
    ) {
      seconds = (bookmark.timestamp - startedAt) / 1_000;
    }
    if (seconds === null) continue;
    const clamped = Math.min(duration, Math.max(0, seconds));
    resolved.push({ bookmark, seconds: clamped, fraction: clamped / duration });
  }

  return resolved.sort(
    (left, right) => left.seconds - right.seconds || left.bookmark.createdAt - right.bookmark.createdAt,
  );
}

export function createVodBookmarkStore(): VodBookmarkStore {
  let bookmarks = parseVodBookmarks(readModuleSetting(BookmarkSettingId));
  const listeners = new Set<() => void>();

  const notify = (): void => {
    listeners.forEach((listener) => listener());
  };

  const commit = async (update: (current: VodBookmark[]) => VodBookmark[]): Promise<boolean> => {
    try {
      await updateModuleSetting(BookmarkSettingId, (value) =>
        JSON.stringify(update(parseVodBookmarks(value)).slice(-MaxBookmarks)),
      );
      return true;
    } catch (error) {
      log.warn('Could not update VOD bookmarks', error);
      return false;
    }
  };

  const unsubscribe = subscribeModuleSetting(BookmarkSettingId, (value) => {
    bookmarks = parseVodBookmarks(value);
    notify();
  });

  return {
    getBookmarks: () => bookmarks,
    addLiveBookmark: async (channelSlug, video) => {
      const slug = normalizeChannelSlug(channelSlug);
      const timestamp = getLiveBookmarkTimestamp(video);
      if (!slug || !Number.isFinite(timestamp) || timestamp <= 0) return false;
      const createdAt = Date.now();
      const id = `${Math.round(timestamp)}-${globalThis.crypto.randomUUID()}`;
      return commit((current) => [...current, { id, channelSlug: slug, timestamp, createdAt }]);
    },
    addVodBookmark: async (channelSlug, videoId, seconds, startedAt = null) => {
      const slug = normalizeChannelSlug(channelSlug);
      if (!slug || !videoId || !Number.isFinite(seconds) || seconds < 0) return false;
      const createdAt = Date.now();
      const timestamp = startedAt !== null ? startedAt + seconds * 1_000 : createdAt;
      const id = `${Math.round(timestamp)}-${globalThis.crypto.randomUUID()}`;
      return commit((current) => [...current, { id, channelSlug: slug, timestamp, createdAt, videoId, seconds }]);
    },
    removeBookmark: (id) => {
      commit((current) => current.filter((entry) => entry.id !== id));
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      unsubscribe();
      listeners.clear();
    },
  };
}
