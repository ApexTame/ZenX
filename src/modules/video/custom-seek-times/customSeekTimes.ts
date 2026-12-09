import { getKickRoute } from '~/common/kickRoute';
import { watchReactHost } from '~/composables/UseReactHook';

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('input, textarea, select, button, [contenteditable="true"], [role="slider"], [role="separator"]'),
  );
}

export function getSeekDestination(currentTime: number, duration: number, offset: number): number {
  const maximum = Number.isFinite(duration) ? duration : Number.POSITIVE_INFINITY;
  return Math.min(maximum, Math.max(0, currentTime + offset));
}

export function startCustomSeekTimes(seconds: number, pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  let video: HTMLVideoElement | null = null;
  const stopVideo = watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => {
      if (!(host instanceof HTMLVideoElement)) return (): void => undefined;
      video = host;
      return (): void => {
        if (video === host) video = null;
      };
    },
    { document: pageDocument, id: 'video-player' },
  );

  const seek = (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || isInteractiveTarget(event.target)) return;

    const route = getKickRoute(pageWindow.location.pathname, pageWindow.location.search, pageWindow.location.hostname);
    if (route.kind !== 'vod') return;

    if (!video?.isConnected) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    const direction = event.key === 'ArrowLeft' ? -1 : 1;
    video.currentTime = getSeekDestination(video.currentTime, video.duration, seconds * direction);
  };

  pageWindow.addEventListener('keydown', seek, { capture: true });
  return (): void => {
    stopVideo();
    pageWindow.removeEventListener('keydown', seek, { capture: true });
  };
}
