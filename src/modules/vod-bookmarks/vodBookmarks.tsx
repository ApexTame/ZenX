import { getKickRoute } from '~/common/kickRoute';
import { getChannel } from '~/lib/Kick/getChannel';
import { getVodReplaySource } from '~/lib/Kick/getVideo';
import { mountModuleControl } from '~/modules/mountModuleControl';
import VodBookmarkControl from '~/modules/vod-bookmarks/VodBookmarkControl';
import { createVodBookmarkStore } from '~/modules/vod-bookmarks/vodBookmarkStore';
import type { VodBookmark, VodBookmarkStore } from '~/modules/vod-bookmarks/vodBookmarkStore';
import { getBookmarkedMoment } from '~/modules/vod-bookmarks/vodBookmarkTime';

function findPlayerVideo(pageDocument: Document): HTMLVideoElement | null {
  return pageDocument.querySelector<HTMLVideoElement>('video#video-player, #video-player video, video');
}

function findPlayerTimeline(pageDocument: Document, video: HTMLVideoElement): HTMLElement | null {
  const player = video.closest<HTMLElement>('[data-theatre]') ?? pageDocument;
  return player.querySelector<HTMLElement>("[aria-label='Loaded progress']")?.parentElement ?? null;
}

function formatBookmarkLabel(bookmark: VodBookmark): string {
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(bookmark.timestamp);
  return `Bookmark at ${time}. Right-click to remove.`;
}

interface MarkerRendererOptions {
  pageDocument: Document;
  store: VodBookmarkStore;
}

function startVodBookmarkMarkers({ pageDocument, store }: MarkerRendererOptions): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  const controller = new AbortController();
  let routeKey = '';
  let request = 0;
  let startedAt: number | null = null;
  let host: HTMLSpanElement | null = null;
  let timeline: HTMLElement | null = null;
  let markerSignature = '';
  let frame = 0;
  let stopped = false;

  const removeHost = (): void => {
    host?.remove();
    host = null;
    timeline = null;
    markerSignature = '';
  };

  const render = (): void => {
    const route = getKickRoute(pageWindow.location.pathname, pageWindow.location.search, pageWindow.location.hostname);
    if (route.kind !== 'vod' || startedAt === null) {
      removeHost();
      return;
    }

    const video = findPlayerVideo(pageDocument);
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) {
      removeHost();
      return;
    }
    const replayStartedAt = startedAt;

    const nextTimeline = findPlayerTimeline(pageDocument, video);
    if (!nextTimeline) {
      removeHost();
      return;
    }
    if (timeline !== nextTimeline || !host?.isConnected) {
      removeHost();
      timeline = nextTimeline;
      host = pageDocument.createElement('span');
      host.className = 'zenx-vod-bookmark-track';
      timeline.append(host);
    }

    const endAt = replayStartedAt + video.duration * 1_000;
    const matchingBookmarks = store
      .getBookmarks()
      .filter(
        (bookmark) =>
          bookmark.channelSlug === route.channelSlug.toLocaleLowerCase() &&
          bookmark.timestamp >= replayStartedAt - 2_000 &&
          bookmark.timestamp <= endAt + 2_000,
      );
    const nextMarkerSignature = matchingBookmarks.map((bookmark) => bookmark.id).join('|');
    if (markerSignature === nextMarkerSignature) return;

    markerSignature = nextMarkerSignature;
    const fragment = pageDocument.createDocumentFragment();

    matchingBookmarks.forEach((bookmark) => {
      const seconds = Math.min(video.duration, Math.max(0, (bookmark.timestamp - replayStartedAt) / 1_000));
      const marker = pageDocument.createElement('button');
      marker.className = 'zenx-vod-bookmark-marker';
      marker.style.left = `${(seconds / video.duration) * 100}%`;
      marker.ariaLabel = formatBookmarkLabel(bookmark);
      marker.title = formatBookmarkLabel(bookmark);
      marker.addEventListener('click', (event): void => {
        event.preventDefault();
        event.stopPropagation();
        video.currentTime = seconds;
      });
      marker.addEventListener('contextmenu', (event): void => {
        event.preventDefault();
        event.stopPropagation();
        store.removeBookmark(bookmark.id);
      });
      fragment.append(marker);
    });
    host.replaceChildren(fragment);
  };

  const loadVod = async (videoId: string, channelSlug: string, token: number): Promise<void> => {
    try {
      const channel = await getChannel(channelSlug, controller.signal);
      const source = await getVodReplaySource(videoId, channel.id, channel.slug, controller.signal);
      if (stopped || controller.signal.aborted || token !== request) return;
      startedAt = source.startedAt;
      render();
    } catch {
      if (!controller.signal.aborted && token === request) removeHost();
    }
  };

  const synchronize = (): void => {
    frame = 0;
    const route = getKickRoute(pageWindow.location.pathname, pageWindow.location.search, pageWindow.location.hostname);
    const nextRouteKey = route.kind === 'vod' ? route.videoId : '';
    if (nextRouteKey !== routeKey) {
      routeKey = nextRouteKey;
      startedAt = null;
      request += 1;
      removeHost();
      if (route.kind === 'vod') void loadVod(route.videoId, route.channelSlug, request);
    }
    render();
  };
  const schedule = (): void => {
    if (!stopped && !frame) frame = pageWindow.requestAnimationFrame(synchronize);
  };

  const unsubscribeStore = store.subscribe(schedule);
  synchronize();
  const observer = new pageWindow.MutationObserver(schedule);
  observer.observe(pageDocument.documentElement, { childList: true, subtree: true });
  pageWindow.addEventListener('popstate', schedule);

  return (): void => {
    stopped = true;
    request += 1;
    controller.abort();
    observer.disconnect();
    unsubscribeStore();
    pageWindow.removeEventListener('popstate', schedule);
    if (frame) pageWindow.cancelAnimationFrame(frame);
    removeHost();
  };
}

export function startVodBookmarks(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  const store = createVodBookmarkStore();
  const unmountControl = mountModuleControl(pageDocument, {
    id: 'zenx-vod-bookmark-root',
    getAnchor: (): HTMLElement | null => {
      const route = getKickRoute(
        pageWindow.location.pathname,
        pageWindow.location.search,
        pageWindow.location.hostname,
      );
      if (route.kind !== 'channel' || !findPlayerVideo(pageDocument)) return null;
      const pictureButton = pageDocument.querySelector<HTMLElement>('[data-testid="video-player-pip"]');
      if (!pictureButton?.parentElement) return null;
      return (
        [
          pageDocument.getElementById('zenx-screenshot-button-root'),
          pageDocument.getElementById('zenx-adaptive-speed-root'),
          pageDocument.getElementById('zenx-audio-compressor-root'),
        ].find((button) => button?.parentElement === pictureButton.parentElement) ?? pictureButton
      );
    },
    render: () => (
      <VodBookmarkControl
        onBookmark={(): void => {
          const route = getKickRoute(
            pageWindow.location.pathname,
            pageWindow.location.search,
            pageWindow.location.hostname,
          );
          const video = findPlayerVideo(pageDocument);
          if (route.kind === 'channel' && video) store.addBookmark(route.channelSlug, getBookmarkedMoment(video));
        }}
      />
    ),
  });
  const stopMarkers = startVodBookmarkMarkers({ pageDocument, store });

  return (): void => {
    unmountControl();
    stopMarkers();
    store.destroy();
  };
}
