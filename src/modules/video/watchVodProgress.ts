import { watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId, getPlayerVideo } from '~/composables/usePlayerHost';

interface VodProgressHost {
  progress: HTMLElement;
  track: HTMLElement;
  video: HTMLVideoElement;
}

interface VodProgressOptions {
  document: Document;
  enabled: () => boolean;
  mount: (host: VodProgressHost) => () => void;
}

export function watchVodProgress({ document: pageDocument, enabled, mount }: VodProgressOptions): () => void {
  const identify = createObjectId();
  return watchReactComponents<Record<string, unknown>, VodProgressHost>({
    document: pageDocument,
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
    hook: (_fiber, host) => mount(host),
  });
}
