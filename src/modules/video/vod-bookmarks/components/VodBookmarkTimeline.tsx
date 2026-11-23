import { useEffect, useId, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import BookmarkIcon from '~/assets/Icons/ModuleIcons/BookmarkIcon';
import { watchNativeVodSeekLabel } from '~/composables/clampVodSeekPreview';
import { formatVodTime, resolveVodBookmarks } from '~/modules/video/vod-bookmarks/bookmarks';
import type { VodBookmarkStore } from '~/modules/video/vod-bookmarks/bookmarks';

interface VodBookmarkTimelineProps {
  store: VodBookmarkStore;
  video: HTMLVideoElement;
  progress: HTMLElement;
  track: HTMLElement;
  channelSlug: string;
  videoId: string;
  startedAt: number | null;
  onSeek: (seconds: number) => void;
}

const clockFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

export function VodBookmarkTimeline({
  store,
  video,
  progress,
  track,
  channelSlug,
  videoId,
  startedAt,
  onSeek,
}: VodBookmarkTimelineProps): React.JSX.Element | null {
  const bookmarks = useSyncExternalStore(store.subscribe, store.getBookmarks, store.getBookmarks);
  const [duration, setDuration] = useState(video.duration);
  const [trackHeight, setTrackHeight] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const previewId = useId();

  useEffect(() => {
    const update = (): void => setDuration(video.duration);
    update();
    video.addEventListener('durationchange', update);
    video.addEventListener('loadedmetadata', update);
    return (): void => {
      video.removeEventListener('durationchange', update);
      video.removeEventListener('loadedmetadata', update);
    };
  }, [video]);

  useLayoutEffect(() => {
    const update = (): void => setTrackHeight(progress.getBoundingClientRect().height);
    const observer = new ResizeObserver(update);
    observer.observe(progress);
    update();
    return (): void => observer.disconnect();
  }, [progress]);

  const markers = useMemo(
    () => resolveVodBookmarks(bookmarks, channelSlug, videoId, duration, startedAt),
    [bookmarks, channelSlug, duration, startedAt, videoId],
  );

  useEffect(() => {
    if (!markers.length) return;
    return watchNativeVodSeekLabel(video, track, 'zenx-vod-bookmark-native-preview', (seconds, width) => {
      const maxDistance = width > 0 && Number.isFinite(duration) && duration > 0 ? (duration / width) * 8 + 0.5 : 0;
      if (!Number.isFinite(maxDistance)) return null;
      return markers.some((entry) => Math.abs(entry.seconds - seconds) <= maxDistance) ? ' \u00b7 Bookmark' : null;
    }).stop;
  }, [duration, markers, track, video]);

  if (!markers.length) return null;

  const active = markers.find((entry) => entry.bookmark.id === activeId) ?? null;

  return (
    <div className="zenx-vod-bookmark-timeline">
      {active && (
        <span
          className="zenx-vod-bookmark-cursor"
          style={{ left: `${active.fraction * 100}%`, bottom: trackHeight }}
          aria-hidden="true"
        />
      )}

      {markers.map(({ bookmark, seconds, fraction }) => {
        const selected = bookmark.id === active?.bookmark.id;
        const formatted = formatVodTime(seconds);
        const label = `Jump to bookmark at ${formatted}. Right-click or press Delete to remove.`;

        return (
          <button
            key={bookmark.id}
            type="button"
            className="zenx-vod-bookmark-marker"
            data-selected={selected || undefined}
            aria-label={label}
            aria-describedby={selected ? previewId : undefined}
            style={{ left: `${fraction * 100}%`, bottom: trackHeight }}
            onPointerEnter={() => setActiveId(bookmark.id)}
            onPointerLeave={() => setActiveId((current) => (current === bookmark.id ? null : current))}
            onFocus={() => setActiveId(bookmark.id)}
            onBlur={() => setActiveId((current) => (current === bookmark.id ? null : current))}
            onPointerDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onSeek(seconds);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setActiveId((current) => (current === bookmark.id ? null : current));
              store.removeBookmark(bookmark.id);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Delete' && event.key !== 'Backspace') return;
              event.preventDefault();
              event.stopPropagation();
              setActiveId(null);
              store.removeBookmark(bookmark.id);
            }}
          >
            <BookmarkIcon aria-hidden="true" />
          </button>
        );
      })}

      {active && (
        <div
          id={previewId}
          role="tooltip"
          className="zenx-vod-bookmark-preview"
          style={{ left: `clamp(0px, calc(${active.fraction * 100}% - 102px), max(0px, 100% - 204px))` }}
        >
          <span className="zenx-vod-bookmark-preview-time">
            <span>{formatVodTime(active.seconds)}</span>
            <span>{clockFormat.format(active.bookmark.createdAt)}</span>
          </span>
          <div className="zenx-vod-bookmark-preview-row">
            <span className="zenx-vod-bookmark-preview-fill" aria-hidden="true" />
            <BookmarkIcon aria-hidden="true" />
            <span className="zenx-vod-bookmark-preview-label">Bookmarked moment</span>
          </div>
          <span className="zenx-vod-bookmark-preview-hint">Right-click to remove</span>
        </div>
      )}
    </div>
  );
}
