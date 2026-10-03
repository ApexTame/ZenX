import { getKickRoute } from '~/common/kickRoute';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { VodBookmarkMarkers } from '~/modules/vod-bookmarks/components/VodBookmarkMarkers';
import { mountControl, mountComponent } from '~/modules/mountComponent';
import { watchReactHost } from '~/composables/UseReactHook';
import VodBookmarkControl from '~/modules/vod-bookmarks/components/VodBookmarkControl';
import { createVodBookmarkStore } from '~/modules/vod-bookmarks/vodBookmarkStore';
import type { VodBookmarkStore } from '~/modules/vod-bookmarks/vodBookmarkStore';
import { getBookmarkedMoment } from '~/modules/vod-bookmarks/vodBookmarkTime';

interface MarkerRendererOptions {
  pageDocument: Document;
  store: VodBookmarkStore;
}

function startVodBookmarkMarkers({ pageDocument, store }: MarkerRendererOptions): () => void {
  return watchReactHost(
    (props) => props['aria-label'] === 'Loaded progress' && getKickRoute(pageDocument.location.pathname).kind === 'vod',
    (progress) => {
      const route = getKickRoute(pageDocument.location.pathname);
      const video = getPlayerVideo(progress);
      if (!progress.parentElement || !video || route.kind !== 'vod') return (): void => undefined;
      const component = mountComponent(
        progress.parentElement,
        <VodBookmarkMarkers store={store} video={video} channelSlug={route.channelSlug} videoId={route.videoId} />,
      );
      return component.unmount;
    },
    pageDocument,
  );
}

export function startVodBookmarks(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  const store = createVodBookmarkStore();
  const unmountControl = mountControl(pageDocument, {
    id: 'vod-bookmark',
    target: 'player',
    order: 10,
    visible: (): boolean => {
      const route = getKickRoute(
        pageWindow.location.pathname,
        pageWindow.location.search,
        pageWindow.location.hostname,
      );
      return route.kind === 'channel';
    },
    content: (host) => (
      <VodBookmarkControl
        onBookmark={(): void => {
          const route = getKickRoute(
            pageWindow.location.pathname,
            pageWindow.location.search,
            pageWindow.location.hostname,
          );
          const video = getPlayerVideo(host);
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
