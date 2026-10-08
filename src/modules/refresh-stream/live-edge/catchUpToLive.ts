export interface LiveEdgePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getBufferDuration: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
}

const targetBuffer = 0.8;
const catchUpTimeout = 8_000;

export async function catchUpToLive(
  video: HTMLVideoElement,
  player: LiveEdgePlayer,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const pageWindow = video.ownerDocument.defaultView;
  const previousRate = player.getPlaybackRate();
  if (!pageWindow || !Number.isFinite(previousRate) || previousRate < 1 || video.paused) return;
  const previousPitch = video.preservesPitch;
  const listeners = new AbortController();
  let ownedRate: number | null = null;
  let timer = 0;

  try {
    await new Promise<void>((resolve, reject) => {
      const complete = (): void => resolve();
      const abort = (): void => reject(signal.reason);
      const sample = (): void => {
        try {
          if (!video.isConnected || player.getHTMLVideoElement() !== video || video.paused || video.seeking) {
            complete();
            return;
          }
          if (ownedRate !== null && Math.abs(player.getPlaybackRate() - ownedRate) > 0.002) {
            complete();
            return;
          }
          if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
          const buffer = player.getBufferDuration();
          if (!Number.isFinite(buffer) || buffer <= targetBuffer + 0.1) {
            complete();
            return;
          }
          const rate = 1 + Math.min(0.5, (buffer - targetBuffer) / 0.5);
          if (ownedRate !== rate) {
            player.setPlaybackRate(rate);
            ownedRate = rate;
          }
        } catch (error) {
          reject(error);
        }
      };
      signal.addEventListener('abort', abort, { once: true, signal: listeners.signal });
      for (const event of ['timeupdate', 'playing']) {
        video.addEventListener(event, sample, { signal: listeners.signal, passive: true });
      }
      for (const event of ['waiting', 'stalled', 'pause', 'seeking', 'ended', 'error']) {
        video.addEventListener(event, complete, { signal: listeners.signal, passive: true });
      }
      video.preservesPitch = true;
      timer = pageWindow.setTimeout(complete, catchUpTimeout);
      sample();
    });
  } finally {
    listeners.abort();
    pageWindow.clearTimeout(timer);
    try {
      if (
        ownedRate !== null &&
        player.getHTMLVideoElement() === video &&
        Math.abs(player.getPlaybackRate() - ownedRate) <= 0.002
      )
        player.setPlaybackRate(previousRate);
    } finally {
      video.preservesPitch = previousPitch;
    }
  }
}
