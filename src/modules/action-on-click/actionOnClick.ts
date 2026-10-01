import { findReactFiberParent, watchReactHost } from '~/composables/UseReactHook';

export type ClickAction = 'pause-play' | 'mute-unmute';

interface PlaybackOwnerProps {
  toggleIsPlaying: () => void;
}

function togglePlayback(video: HTMLVideoElement): void {
  const owner = findReactFiberParent<PlaybackOwnerProps>(
    video,
    (fiber) => typeof fiber.memoizedProps?.toggleIsPlaying === 'function',
    40,
  );
  if (owner?.memoizedProps?.toggleIsPlaying) {
    owner.memoizedProps.toggleIsPlaying();
    return;
  }

  if (video.paused) void video.play().catch(() => undefined);
  else video.pause();
}

function toggleMute(video: HTMLVideoElement): void {
  const player = video.closest<HTMLElement>('#injected-channel-player');
  const control = player?.querySelector<HTMLButtonElement>('button[aria-label="Mute"], button[aria-label="Unmute"]');
  if (control) {
    control.click();
    return;
  }

  video.muted = !video.muted;
}

export function startActionOnClick(action: ClickAction, pageDocument: Document = document): () => void {
  return watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (element) => {
      if (!(element instanceof HTMLVideoElement)) return (): void => undefined;
      const onClick = (event: MouseEvent): void => {
        if (event.button !== 0 || event.defaultPrevented) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (action === 'pause-play') togglePlayback(element);
        else toggleMute(element);
      };
      element.addEventListener('click', onClick, true);
      return (): void => element.removeEventListener('click', onClick, true);
    },
    pageDocument,
  );
}
