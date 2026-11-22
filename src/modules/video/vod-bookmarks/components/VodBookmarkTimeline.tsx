import { useEffect, useId, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import BookmarkIcon from '~/assets/Icons/ModuleIcons/BookmarkIcon';
import { parsePlaybackTime } from '~/common/playbackTime';
import { clampVodSeekPreview } from '~/composables/clampVodSeekPreview';
import { findFiberParent, watchReactHost } from '~/composables/UseReactHook';
import { formatVodTime, resolveVodBookmarks } from '~/modules/video/vod-bookmarks/bookmarks';
import type { ResolvedVodBookmark, VodBookmarkStore } from '~/modules/video/vod-bookmarks/bookmarks';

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
    let width = track.clientWidth;
    const updates = new Set<() => void>();
    const refreshAll = (): void => updates.forEach((refresh) => refresh());
    const resize = new ResizeObserver(() => {
      width = track.clientWidth;
      refreshAll();
    });
    resize.observe(track);

    const stopLabel = watchReactHost(
      (props, fiber) =>
        fiber.type === 'span' &&
        props.role !== 'slider' &&
        Boolean(props.ref) &&
        fiber.stateNode instanceof HTMLElement &&
        track.contains(fiber.stateNode) &&
        Boolean(
          findFiberParent<Record<string, unknown>>(
            fiber.return,
            (parent) =>
              typeof parent.memoizedProps?.durationInMs === 'number' &&
              typeof parent.memoizedProps.handleSeekbarClick === 'function',
            8,
          ),
        ),
      (label) => {
        const unclamp = clampVodSeekPreview(label);
        const preview = label.parentElement;
        preview?.classList.add('zenx-vod-bookmark-native-preview');
        const suffix = label.ownerDocument.createElement('span');
        suffix.className = 'zenx-vod-bookmark-native-event';

        const refresh = (): void => {
          const text = label.firstChild;
          const timestamp = text instanceof Text ? text.data.match(/^\d+:\d{2}(?::\d{2})?/)?.[0] : undefined;
          const seconds = timestamp ? parsePlaybackTime(timestamp) : null;
          const maxDistance = width > 0 && Number.isFinite(duration) && duration > 0 ? (duration / width) * 8 + 0.5 : 0;
          let match: ResolvedVodBookmark | undefined;
          let best = maxDistance;
          if (seconds !== null && Number.isFinite(best)) {
            for (const entry of markers) {
              const offset = Math.abs(entry.seconds - seconds);
              if (offset > best) continue;
              best = offset;
              match = entry;
            }
          }
          if (!match) {
            suffix.remove();
            return;
          }
          const value = ' \u00b7 Bookmark';
          if (suffix.textContent !== value) suffix.textContent = value;
          if (suffix.parentNode !== label) label.append(suffix);
        };

        const observer = new MutationObserver(refresh);
        observer.observe(label, { childList: true, characterData: true, subtree: true });
        updates.add(refresh);
        refresh();

        return (): void => {
          updates.delete(refresh);
          observer.disconnect();
          unclamp();
          suffix.remove();
          preview?.classList.remove('zenx-vod-bookmark-native-preview');
        };
      },
      video.ownerDocument,
    );

    return (): void => {
      stopLabel();
      resize.disconnect();
    };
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
