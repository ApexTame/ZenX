import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId, getPlayerVideo, seekPlayerVideo } from '~/composables/usePlayerHost';
import { sleepAbortable } from '~/lib/http';
import { getChannel, normalizeChannelSlug } from '~/lib/Kick/getChannel';
import type { KickChannel } from '~/lib/Kick/getChannel';
import { getVodReplaySource } from '~/lib/Kick/getVideo';
import { log } from '~/lib/logger';
import { defineModule } from '~/modules/moduleDefinition';
import { mountComponent, mountControl } from '~/modules/mountComponent';
import { createVodBookmarkStore } from '~/modules/video/vod-bookmarks/bookmarks';
import { VodBookmarkButton } from '~/modules/video/vod-bookmarks/components/VodBookmarkButton';
import { VodBookmarkTimeline } from '~/modules/video/vod-bookmarks/components/VodBookmarkTimeline';

function seekVod(video: HTMLVideoElement, seconds: number): void {
  try {
    seekPlayerVideo(video, seconds);
  } catch (error: unknown) {
    log.warn('Could not seek to the VOD bookmark', error);
    if (Number.isFinite(seconds) && Number.isFinite(video.duration) && video.duration > 0) {
      video.currentTime = Math.max(0, Math.min(seconds, video.duration));
    }
  }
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
        onBookmark={async () => {
          const route = currentRoute();
          const video = getPlayerVideo(host);
          if (!video?.isConnected) return false;
          if (route.kind === 'channel') return store.addLiveBookmark(route.channelSlug, video);
          if (route.kind !== 'vod') return false;
          return store.addVodBookmark(
            route.channelSlug,
            route.videoId,
            video.currentTime,
            startedAtCache.get(route.videoId) ?? null,
          );
        }}
      />
    ),
  });

  const identify = createObjectId();
  const stopTimeline = watchReactComponents<
    Record<string, unknown>,
    { progress: HTMLElement; track: HTMLElement; video: HTMLVideoElement }
  >({
    document: pageDocument,
    filter: 'host',
    prop: 'aria-label',
    enabled: () => currentRoute().kind === 'vod',
    identify: (fiber) => {
      if (typeof fiber.type !== 'string' || fiber.memoizedProps?.['aria-label'] !== 'Loaded progress') return null;
      const progress = fiber.stateNode;
      if (!(progress instanceof HTMLElement) || !progress.isConnected) return null;
      const track = progress.parentElement;
      const video = getPlayerVideo(progress);
      if (!track || !video?.isConnected) return null;
      return {
        key: `${pageWindow.location.pathname}:${identify(video)}:${identify(track)}:${identify(progress)}`,
        data: { progress, track, video },
      };
    },
    hook: (_fiber, { progress, track, video }) => {
      const route = currentRoute();
      if (route.kind !== 'vod') return (): void => undefined;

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
        const { signal } = controller;
        const slug = normalizeChannelSlug(channelSlug);
        let channel: KickChannel | undefined;
        const lookup = async () => {
          channel ??= await getChannel(channelSlug, signal);
          return getVodReplaySource(videoId, channel.id, channel.slug, signal);
        };
        lookup()
          .catch(async (error: unknown) => {
            if (signal.aborted || !store.getBookmarks().some((entry) => !entry.videoId && entry.channelSlug === slug))
              throw error;
            // A successful listing without this VOD stays cached for 30 seconds.
            await sleepAbortable(channel ? 30_000 : 1_200, signal);
            return lookup();
          })
          .then((source) => {
            if (signal.aborted) return;
            startedAtCache.set(videoId, source.startedAt);
            mount.render(renderTimeline(source.startedAt));
          })
          .catch((error: unknown) => {
            if (!signal.aborted) log.warn('Could not match live bookmarks to the VOD', error);
          });
      }

      return (): void => {
        controller.abort();
        mount.unmount();
      };
    },
  });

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
