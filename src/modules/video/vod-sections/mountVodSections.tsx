import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { mountComponent } from '~/modules/mountComponent';
import { VodSectionsTimeline } from '~/modules/video/vod-sections/components/VodSectionsTimeline';

interface VodSectionsHostData {
  progress: HTMLElement;
  track: HTMLElement;
  video: HTMLVideoElement;
  channelSlug: string;
  videoId: string;
}

const elementIds = new WeakMap<Element, number>();
let nextElementId = 1;

function getElementId(element: Element): number {
  let id = elementIds.get(element);
  if (id === undefined) {
    id = nextElementId++;
    elementIds.set(element, id);
  }
  return id;
}

export function startVodSections(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  const currentRoute = () =>
    getKickRoute(pageWindow.location.pathname, pageWindow.location.search, pageWindow.location.hostname);

  // Reconcile on route, video, and track identity so replaced players cleanly rebind listeners.
  return watchReactComponents<Record<string, unknown>, VodSectionsHostData>({
    document: pageDocument,
    filter: 'host',
    prop: 'aria-label',
    enabled: () => currentRoute().kind === 'vod',
    identify(fiber) {
      if (typeof fiber.type !== 'string' || fiber.memoizedProps?.['aria-label'] !== 'Loaded progress') return null;
      const route = currentRoute();
      if (route.kind !== 'vod') return null;

      const progress = fiber.stateNode;
      if (!(progress instanceof HTMLElement) || !progress.isConnected) return null;

      const track = progress.parentElement;
      const video = getPlayerVideo(progress);
      if (!track || !video?.isConnected) return null;

      return {
        key: `${route.channelSlug}:${route.videoId}:${getElementId(video)}:${getElementId(track)}`,
        data: { progress, track, video, channelSlug: route.channelSlug, videoId: route.videoId },
      };
    },
    hook(_fiber, { progress, track, video, channelSlug, videoId }) {
      const mount = mountComponent(
        track,
        <VodSectionsTimeline
          video={video}
          progress={progress}
          track={track}
          channelSlug={channelSlug}
          videoId={videoId}
        />,
      );

      return (): void => {
        mount.unmount();
      };
    },
  });
}
