import { getKickRoute } from '~/common/kickRoute';
import { watchReactHost } from '~/composables/UseReactHook';
import { getNativePlayer, getPlayerVideo } from '~/composables/usePlayerHost';
import { asRecord } from '~/common/objects';
import { mountComponent } from '~/modules/mountComponent';
import { createVodChatHeatmapStore } from '~/modules/vod-chat-heatmap/vodChatHeatmapStore';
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
  const store = createVodChatHeatmapStore();
  const stopVideo = watchReactHost(
    (props, fiber) =>
      fiber.type === 'video' &&
      props.id === 'video-player' &&
      getKickRoute(pageDocument.location.pathname).kind === 'vod',
    (host) => {
      const route = getKickRoute(pageDocument.location.pathname);
      if (!(host instanceof HTMLVideoElement) || route.kind !== 'vod') return (): void => {};
      const load = (): void => store.load(route.channelSlug, route.videoId, host.duration);
      host.addEventListener('durationchange', load);
      load();
      return (): void => {
        host.removeEventListener('durationchange', load);
        store.cancel();
      };
    },
    pageDocument,
  );
  const stopTrack = watchReactHost(
    (props) => props['aria-label'] === 'Loaded progress' && getKickRoute(pageDocument.location.pathname).kind === 'vod',
    (progress) => {
      const video = getPlayerVideo(progress);
      const route = getKickRoute(pageDocument.location.pathname);
      if (!video || !progress.parentElement || route.kind !== 'vod') return (): void => {};
      const player = getNativePlayer(video, isSeekPlayer);
      return mountComponent(
        progress.parentElement,
        <VodChatHeatmap
          store={store}
          video={video}
          progress={progress}
          videoId={route.videoId}
          channelSlug={route.channelSlug}
          onSeek={(seconds) => {
            if (player) player.seekTo(seconds);
            else video.currentTime = seconds;
          }}
        />,
      ).unmount;
    },
    pageDocument,
  );
  return (): void => {
    stopTrack();
    stopVideo();
    store.dispose();
  };
}
