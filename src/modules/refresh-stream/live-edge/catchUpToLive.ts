import { createPlaybackController } from '~/modules/playback-speed/playbackController';
import type { PlaybackPlayer } from '~/modules/playback-speed/player';

const catchUpTimeout = 12_000;

export async function catchUpToLive(
  video: HTMLVideoElement,
  player: PlaybackPlayer,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const pageWindow = video.ownerDocument.defaultView;
  if (!pageWindow) return;
  const listeners = new AbortController();
  let controller: ReturnType<typeof createPlaybackController> | undefined;
  let timer = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      const complete = (): void => resolve();
      const abort = (): void => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true, signal: listeners.signal });
      for (const event of ['ended', 'error']) {
        video.addEventListener(event, complete, { signal: listeners.signal, passive: true });
      }
      timer = pageWindow.setTimeout(complete, catchUpTimeout);
      controller = createPlaybackController(video, player, complete);
      controller.configure('adaptive', 2);
    });
  } finally {
    listeners.abort();
    pageWindow.clearTimeout(timer);
    controller?.dispose();
  }
}
