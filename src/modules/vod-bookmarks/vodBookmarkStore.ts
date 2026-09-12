import { asRecord } from '~/common/objects';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { normalizeBookmarkTimestamp } from '~/modules/vod-bookmarks/vodBookmarkTime';

export interface VodBookmark {
  id: string;
  channelSlug: string;
  timestamp: number;
  createdAt: number;
}

export interface VodBookmarkStore {
  getBookmarks: () => VodBookmark[];
  addBookmark: (channelSlug: string, timestamp: number) => void;
  removeBookmark: (id: string) => void;
  subscribe: (listener: () => void) => () => void;
  destroy: () => void;
}

const BookmarkSettingId = 'vod-bookmarks-data';
const MaxBookmarks = 200;

export function parseVodBookmarks(value: unknown): VodBookmark[] {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    const bookmark = asRecord(item);
    const id = bookmark?.id;
    const channelSlug = normalizeChannelSlug(typeof bookmark?.channelSlug === 'string' ? bookmark.channelSlug : '');
    const timestamp = Number(bookmark?.timestamp);
    const createdAt = Number(bookmark?.createdAt);
    if (
      typeof id !== 'string' ||
      !id ||
      !channelSlug ||
      !Number.isFinite(timestamp) ||
      timestamp <= 0 ||
      !Number.isFinite(createdAt) ||
      createdAt <= 0
    ) {
      return [];
    }
    return [{ id, channelSlug, timestamp: normalizeBookmarkTimestamp(timestamp, createdAt), createdAt }];
  });
}

function createBookmarkId(timestamp: number): string {
  return `${Math.round(timestamp)}-${globalThis.crypto.randomUUID()}`;
}

export function createVodBookmarkStore(): VodBookmarkStore {
  let bookmarks = parseVodBookmarks(readModuleSetting(BookmarkSettingId));
  const listeners = new Set<() => void>();

  const notify = (): void => listeners.forEach((listener) => listener());
  const write = (nextBookmarks: VodBookmark[]): void => {
    bookmarks = nextBookmarks.slice(-MaxBookmarks);
    notify();
    void setModuleSetting(BookmarkSettingId, JSON.stringify(bookmarks));
  };
  const unsubscribeSetting = subscribeModuleSetting(BookmarkSettingId, (value): void => {
    bookmarks = parseVodBookmarks(value);
    notify();
  });

  return {
    getBookmarks: (): VodBookmark[] => bookmarks,
    addBookmark: (channelSlug, timestamp): void => {
      const normalizedSlug = normalizeChannelSlug(channelSlug);
      if (!normalizedSlug || !Number.isFinite(timestamp) || timestamp <= 0) return;

      const createdAt = Date.now();
      write([...bookmarks, { id: createBookmarkId(timestamp), channelSlug: normalizedSlug, timestamp, createdAt }]);
    },
    removeBookmark: (id): void => write(bookmarks.filter((bookmark) => bookmark.id !== id)),
    subscribe: (listener): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    destroy: (): void => {
      unsubscribeSetting();
      listeners.clear();
    },
  };
}
