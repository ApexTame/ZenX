import { useVodBookmarkMarkers } from '~/modules/vod-bookmarks/useVodBookmarkMarkers';
import type { VodBookmarkStore } from '~/modules/vod-bookmarks/vodBookmarkStore';

interface VodBookmarkMarkersProps {
  store: VodBookmarkStore;
  video: HTMLVideoElement;
  channelSlug: string;
  videoId: string;
}

export function VodBookmarkMarkers({ store, video, channelSlug, videoId }: VodBookmarkMarkersProps) {
  const markers = useVodBookmarkMarkers(store, video, channelSlug, videoId);
  return (
    <span className="zenx-vod-bookmark-track">
      {markers.map(({ bookmark, seconds, percent }) => {
        const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(
          bookmark.timestamp,
        );
        const label = `Bookmark at ${time}. Right-click to remove.`;
        return (
          <button
            key={bookmark.id}
            className="zenx-vod-bookmark-marker"
            style={{ left: `${percent}%` }}
            aria-label={label}
            title={label}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              video.currentTime = seconds;
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              store.removeBookmark(bookmark.id);
            }}
          />
        );
      })}
    </span>
  );
}
