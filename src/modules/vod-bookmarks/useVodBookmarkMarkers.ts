import { useEffect, useState, useSyncExternalStore } from 'react';
import { getChannel } from '~/lib/Kick/getChannel';
import { getVodReplaySource } from '~/lib/Kick/getVideo';
import type { VodBookmarkStore } from '~/modules/vod-bookmarks/vodBookmarkStore';

export function useVodBookmarkMarkers(
  store: VodBookmarkStore,
  video: HTMLVideoElement,
  channelSlug: string,
  videoId: string,
) {
  const bookmarks = useSyncExternalStore(store.subscribe, store.getBookmarks);
  const [source, setSource] = useState<{ videoId: string; startedAt: number } | null>(null);
  const [duration, setDuration] = useState(video.duration);

  useEffect(() => {
    const controller = new AbortController();
    void getChannel(channelSlug, controller.signal)
      .then((channel) => getVodReplaySource(videoId, channel.id, channel.slug, controller.signal))
      .then((source) => {
        if (!controller.signal.aborted) setSource({ videoId, startedAt: source.startedAt });
      })
      .catch(() => undefined);
    return (): void => controller.abort();
  }, [channelSlug, videoId]);

  useEffect(() => {
    const update = (): void => setDuration(video.duration);
    update();
    video.addEventListener('durationchange', update);
    return (): void => video.removeEventListener('durationchange', update);
  }, [video]);

  const startedAt = source?.videoId === videoId ? source.startedAt : null;
  if (startedAt === null || !Number.isFinite(duration) || duration <= 0) return [];
  return bookmarks
    .filter(
      (bookmark) =>
        bookmark.channelSlug === channelSlug.toLowerCase() &&
        bookmark.timestamp >= startedAt - 2_000 &&
        bookmark.timestamp <= startedAt + duration * 1_000 + 2_000,
    )
    .map((bookmark) => {
      const seconds = Math.min(duration, Math.max(0, (bookmark.timestamp - startedAt) / 1_000));
      return { bookmark, seconds, percent: (seconds / duration) * 100 };
    });
}
