import { findReactFiberParent, watchReactHost } from '~/composables/UseReactHook';
import { asRecord } from '~/common/objects';
import { getNativePlayer } from '~/composables/usePlayerHost';

export type ClickAction = 'pause-play' | 'mute-unmute';

interface PlaybackOwnerProps {
  toggleIsPlaying: () => void;
}

interface MutePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  isMuted: () => boolean;
  setMuted: (muted: boolean) => void;
}

function isMutePlayer(value: unknown): value is MutePlayer {
  const player = asRecord(value);
  return ['getHTMLVideoElement', 'isMuted', 'setMuted'].every((method) => typeof player?.[method] === 'function');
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
  const player = getNativePlayer(video, isMutePlayer);
  if (player) {
    player.setMuted(!player.isMuted());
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
