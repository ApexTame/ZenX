import { getKickRoute } from '~/common/kickRoute';
import { matchesKeyboardShortcut } from '~/common/shortcut';
import { watchReactHost } from '~/composables/UseReactHook';
import { getActivePlayerVideo } from '~/composables/usePlayerHost';

const playerShortcuts = new WeakMap<Document, Set<() => string>>();

export function bindPlayerShortcut(
  pageDocument: Document,
  getShortcut: () => string,
  onMatch: (event: KeyboardEvent) => void,
): () => void {
  const shortcuts = playerShortcuts.get(pageDocument) ?? new Set<() => string>();
  shortcuts.add(getShortcut);
  playerShortcuts.set(pageDocument, shortcuts);
  const onKeyDown = (event: KeyboardEvent): void => {
    if (matchesKeyboardShortcut(event, getShortcut())) onMatch(event);
  };
  pageDocument.addEventListener('keydown', onKeyDown, true);
  return (): void => {
    pageDocument.removeEventListener('keydown', onKeyDown, true);
    shortcuts.delete(getShortcut);
    if (!shortcuts.size) playerShortcuts.delete(pageDocument);
  };
}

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

  const videos = new Set<HTMLVideoElement>();
  const stopVideo = watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => {
      if (!(host instanceof HTMLVideoElement)) return (): void => undefined;
      videos.add(host);
      return (): void => {
        videos.delete(host);
      };
    },
    { document: pageDocument, id: 'video-player' },
  );

  const seek = (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || isInteractiveTarget(event.target)) return;

    const route = getKickRoute(pageWindow.location.pathname, pageWindow.location.search, pageWindow.location.hostname);
    if (route.kind !== 'vod') return;

    // Window capture runs before the configured shortcuts on document, including held arrows.
    const key = event.key.toLowerCase();
    for (const shortcut of playerShortcuts.get(pageDocument) ?? []) {
      if (shortcut() === key) return;
    }
    const video = getActivePlayerVideo(videos, pageDocument);
    if (!video) return;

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
