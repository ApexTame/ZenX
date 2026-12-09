import { watchReactHost } from '~/composables/UseReactHook';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { mountComponent, mountControl } from '~/modules/mountComponent';
import { StreamStatsControl } from '~/modules/video/stream-stats/components/StreamStatsControl';
import { StreamStatsOverlayHost } from '~/modules/video/stream-stats/components/StreamStatsOverlay';
import '~/assets/Scss/modules/stream-stats.scss';

export interface StreamStatsState {
  isOpen: () => boolean;
  subscribe: (listener: () => void) => () => void;
  toggle: () => void;
  close: () => void;
}

function createStreamStatsState(): StreamStatsState {
  let open = false;
  const listeners = new Set<() => void>();
  const setOpen = (next: boolean): void => {
    if (open === next) return;
    open = next;
    listeners.forEach((listener) => listener());
  };
  return {
    isOpen: () => open,
    subscribe: (listener) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    toggle: () => setOpen(!open),
    close: () => setOpen(false),
  };
}

export function mountStreamStats(pageDocument: Document = document): () => void {
  const states = new WeakMap<HTMLVideoElement, StreamStatsState>();
  const getState = (video: HTMLVideoElement): StreamStatsState => {
    let state = states.get(video);
    if (!state) {
      state = createStreamStatsState();
      states.set(video, state);
    }
    return state;
  };

  // Mount the overlay against the video host so auto-hiding Kick's controls does not close it.
  const stopVideos = watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => {
      if (!(host instanceof HTMLVideoElement)) return (): void => undefined;
      const state = getState(host);
      const mount = mountComponent(pageDocument.body, <StreamStatsOverlayHost video={host} state={state} />);
      return (): void => {
        state.close();
        mount.unmount();
      };
    },
    { document: pageDocument, id: 'video-player' },
  );

  const stopControls = mountControl(pageDocument, {
    id: 'stream-stats',
    target: 'player',
    order: 30,
    content: (host) => {
      const video = getPlayerVideo(host);
      return video ? <StreamStatsControl state={getState(video)} /> : null;
    },
  });

  return (): void => {
    stopControls();
    stopVideos();
  };
}
