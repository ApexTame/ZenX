import { startNativeVodTimelinePreview } from '~/modules/vod-chat-heatmap/nativeVodTimelinePreview';
import { getKickRoute } from '~/common/kickRoute';
import { watchReactHost } from '~/composables/UseReactHook';
import { getNativePlayer, getPlayerVideo } from '~/composables/usePlayerHost';
import { asRecord } from '~/common/objects';
import { log } from '~/lib/logger';
import { mountComponent } from '~/modules/mountComponent';
import { createVodChatHeatmapStore } from '~/modules/vod-chat-heatmap/vodChatHeatmapStore';
import type { VodChatHeatmapStore } from '~/modules/vod-chat-heatmap/vodChatHeatmapStore';
import { VodChatHeatmap } from '~/modules/vod-chat-heatmap/components/VodChatHeatmap';

interface SeekPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  seekTo: (seconds: number) => void;
}

function isSeekPlayer(value: unknown): value is SeekPlayer {
  const player = asRecord(value);
  return typeof player?.getHTMLVideoElement === 'function' && typeof player.seekTo === 'function';
}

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
  const stopVideo = watchReactHost(
    (props, fiber) =>
      fiber.type === 'video' &&
      props.id === 'video-player' &&
      getKickRoute(pageDocument.location.pathname).kind === 'vod',
    (host) => {
      const route = getKickRoute(pageDocument.location.pathname);
      if (!(host instanceof HTMLVideoElement) || route.kind !== 'vod') return (): void => {};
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
    pageDocument,
  );
  const stopTrack = watchReactHost(
    (props, fiber) => {
      if (props['aria-label'] !== 'Loaded progress' || getKickRoute(pageDocument.location.pathname).kind !== 'vod')
        return false;
      if (!(fiber.stateNode instanceof HTMLElement) || !fiber.stateNode.isConnected) return false;
      const video = getPlayerVideo(fiber.stateNode);
      return video?.isConnected === true && fiber.stateNode.parentElement !== null;
    },
    (progress) => {
      const video = getPlayerVideo(progress);
      const route = getKickRoute(pageDocument.location.pathname);
      const track = progress.parentElement;
      if (!video || !track || route.kind !== 'vod') return (): void => {};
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
            if (!Number.isFinite(seconds) || !Number.isFinite(video.duration)) return;
            // Kick may replace its IVS player while keeping the seek track mounted.
            try {
              const player = getNativePlayer(video, isSeekPlayer);
              player?.seekTo(Math.max(0, Math.min(seconds, video.duration)));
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
    pageDocument,
  );
  return (): void => {
    stopTrack();
    stopVideo();
    players.forEach(({ store }) => store.dispose());
    players.clear();
  };
}
