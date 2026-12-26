import { startNativeVodTimelinePreview } from '~/modules/video/vod-chat-heatmap/nativeVodTimelinePreview';
import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId, getPlayerVideo, seekPlayerVideo } from '~/composables/usePlayerHost';
import { log } from '~/lib/logger';
import { mountComponent } from '~/modules/mountComponent';
import { createVodChatHeatmapStore } from '~/modules/video/vod-chat-heatmap/vodChatHeatmapStore';
import type { VodChatHeatmapStore } from '~/modules/video/vod-chat-heatmap/vodChatHeatmapStore';
import { VodChatHeatmap } from '~/modules/video/vod-chat-heatmap/components/VodChatHeatmap';

export function startVodChatHeatmap(pageDocument: Document = document): () => void {
  const players = new Map<HTMLVideoElement, { store: VodChatHeatmapStore; owners: number }>();
  const acquire = (video: HTMLVideoElement) => {
    let entry = players.get(video);
    if (!entry) {
      entry = { store: createVodChatHeatmapStore(), owners: 0 };
      players.set(video, entry);
    }
    entry.owners += 1;
    const owner = entry;
    return {
      entry: owner,
      release: (): void => {
        owner.owners -= 1;
        if (owner.owners) return;
        owner.store.dispose();
        players.delete(video);
      },
    };
  };
  const identify = createObjectId();
  const enabled = () => getKickRoute(pageDocument.location.pathname).kind === 'vod';
  const stopVideo = watchReactComponents<Record<string, unknown>, HTMLVideoElement>({
    document: pageDocument,
    filter: 'host',
    hostId: 'video-player',
    enabled,
    identify: (fiber) => {
      const video = fiber.stateNode;
      if (fiber.type !== 'video' || !(video instanceof HTMLVideoElement) || !video.isConnected) return null;
      return { key: `${pageDocument.location.pathname}:${identify(video)}`, data: video };
    },
    hook: (_fiber, host) => {
      const route = getKickRoute(pageDocument.location.pathname);
      if (route.kind !== 'vod') return (): void => {};
      const { entry, release } = acquire(host);
      const { store } = entry;
      const load = (): void => store.load(route.channelSlug, route.videoId, host.duration);
      host.addEventListener('durationchange', load);
      host.addEventListener('loadedmetadata', load);
      load();
      return (): void => {
        host.removeEventListener('durationchange', load);
        host.removeEventListener('loadedmetadata', load);
        release();
      };
    },
  });
  const stopTrack = watchReactComponents<
    Record<string, unknown>,
    { progress: HTMLElement; track: HTMLElement; video: HTMLVideoElement }
  >({
    document: pageDocument,
    filter: 'host',
    prop: 'aria-label',
    enabled,
    identify: (fiber) => {
      if (typeof fiber.type !== 'string' || fiber.memoizedProps?.['aria-label'] !== 'Loaded progress') return null;
      const progress = fiber.stateNode;
      if (!(progress instanceof HTMLElement) || !progress.isConnected) return null;
      const track = progress.parentElement;
      const video = getPlayerVideo(progress);
      if (!track || !video?.isConnected) return null;
      return {
        key: `${pageDocument.location.pathname}:${identify(video)}:${identify(track)}:${identify(progress)}`,
        data: { progress, track, video },
      };
    },
    hook: (_fiber, { progress, track, video }) => {
      const route = getKickRoute(pageDocument.location.pathname);
      if (route.kind !== 'vod') return (): void => {};
      const { entry, release } = acquire(video);
      const { store } = entry;
      store.load(route.channelSlug, route.videoId, video.duration);
      // The native track owns the fade, visibility, and position of the timeline.
      const mount = mountComponent(
        track,
        <VodChatHeatmap
          store={store}
          video={video}
          progress={progress}
          videoId={route.videoId}
          channelSlug={route.channelSlug}
          onSeek={(seconds) => {
            // Kick may replace its IVS player while keeping the seek track mounted.
            try {
              seekPlayerVideo(video, seconds, false);
            } catch (error) {
              log.warn('Could not seek to the VOD timeline moment', error);
            }
          }}
        />,
      );
      const stopPreview = startNativeVodTimelinePreview(video, track, store);
      return (): void => {
        stopPreview();
        mount.unmount();
        release();
      };
    },
  });
  return (): void => {
    stopTrack();
    stopVideo();
    players.forEach(({ store }) => store.dispose());
    players.clear();
  };
}
