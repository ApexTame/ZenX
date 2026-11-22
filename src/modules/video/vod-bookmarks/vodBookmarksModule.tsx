import { getKickRoute } from '~/common/kickRoute';
import { watchReactHost } from '~/composables/UseReactHook';
import { getNativePlayer, getPlayerVideo, hasMethods } from '~/composables/usePlayerHost';
import { getChannel } from '~/lib/Kick/getChannel';
import { getVodReplaySource } from '~/lib/Kick/getVideo';
import { log } from '~/lib/logger';
import { defineModule } from '~/modules/moduleDefinition';
import { mountComponent, mountControl } from '~/modules/mountComponent';
import { createVodBookmarkStore } from '~/modules/video/vod-bookmarks/bookmarks';
import { VodBookmarkButton } from '~/modules/video/vod-bookmarks/components/VodBookmarkButton';
import { VodBookmarkTimeline } from '~/modules/video/vod-bookmarks/components/VodBookmarkTimeline';

interface SeekPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  seekTo: (seconds: number) => void;
}

const seekPlayerMethods = ['getHTMLVideoElement', 'seekTo'] as const;

function seekVod(video: HTMLVideoElement, seconds: number): void {
  if (!Number.isFinite(seconds) || !Number.isFinite(video.duration) || video.duration <= 0) return;
  const target = Math.max(0, Math.min(seconds, video.duration));
  try {
    const player = getNativePlayer<SeekPlayer>(video, (value): value is SeekPlayer =>
      hasMethods<SeekPlayer>(value, seekPlayerMethods),
    );
    if (player) {
      player.seekTo(target);
      return;
    }
  } catch (error: unknown) {
    log.warn('Could not seek to the VOD bookmark', error);
  }
  video.currentTime = target;
}

function startVodBookmarks(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  const store = createVodBookmarkStore();
  const startedAtCache = new Map<string, number>();

  const currentRoute = () =>
    getKickRoute(pageWindow.location.pathname, pageWindow.location.search, pageWindow.location.hostname);

  const unmountButton = mountControl(pageDocument, {
    id: 'vod-bookmark',
    target: 'player',
    order: 10,
    visible: () => {
      const route = currentRoute();
      return route.kind === 'channel' || route.kind === 'vod';
    },
    content: (host) => (
      <VodBookmarkButton
        onBookmark={() => {
          const route = currentRoute();
          const video = getPlayerVideo(host);
          if (!video) return;
          if (route.kind === 'channel') {
            store.addLiveBookmark(route.channelSlug, video);
          } else if (route.kind === 'vod') {
            store.addVodBookmark(
              route.channelSlug,
              route.videoId,
              video.currentTime,
              startedAtCache.get(route.videoId) ?? null,
            );
          }
        }}
      />
    ),
  });

  const stopTimeline = watchReactHost(
    (props, fiber) => {
      if (props['aria-label'] !== 'Loaded progress' || currentRoute().kind !== 'vod') return false;
      if (!(fiber.stateNode instanceof HTMLElement) || !fiber.stateNode.isConnected) return false;
      const video = getPlayerVideo(fiber.stateNode);
      return video?.isConnected === true && fiber.stateNode.parentElement !== null;
    },
    (progress) => {
      const route = currentRoute();
      const video = getPlayerVideo(progress);
      const track = progress.parentElement;
      if (!video || !track || route.kind !== 'vod') return (): void => undefined;

      const { channelSlug, videoId } = route;
      const controller = new AbortController();
      const renderTimeline = (startedAt: number | null) => (
        <VodBookmarkTimeline
          store={store}
          video={video}
          progress={progress}
          track={track}
          channelSlug={channelSlug}
          videoId={videoId}
          startedAt={startedAt}
          onSeek={(seconds) => seekVod(video, seconds)}
        />
      );

      const cached = startedAtCache.get(videoId) ?? null;
      const mount = mountComponent(track, renderTimeline(cached));

      if (cached === null) {
        void getChannel(channelSlug, controller.signal)
          .then((channel) => getVodReplaySource(videoId, channel.id, channel.slug, controller.signal))
          .then((source) => {
            if (controller.signal.aborted) return;
            startedAtCache.set(videoId, source.startedAt);
            mount.render(renderTimeline(source.startedAt));
          })
          .catch(() => undefined);
      }

      return (): void => {
        controller.abort();
        mount.unmount();
      };
    },
    pageDocument,
  );

  return (): void => {
    unmountButton();
    stopTimeline();
    store.dispose();
  };
}

export default defineModule('vod-bookmarks', ['Video', 'VODs & Clips'], {
  label: 'VOD Bookmarks',
  description: 'Bookmarks live and VOD moments and marks them on the seek bar.',
  start: () => startVodBookmarks(),
});
