import { getNativePlayer, hasMethods } from '~/composables/usePlayerHost';

interface SyncPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getSyncTime: () => number;
}

/** IVS reports UTC in whole seconds. Let the video clock pace messages between samples. */
export function createVodReplayClock(video: HTMLVideoElement, startedAt: number) {
  let player: SyncPlayer | null = null;
  let lastSample = 0;
  let offsetMs = 0;

  const sample = (): void => {
    if (video.seeking) return;
    try {
      if (player?.getHTMLVideoElement() !== video) return;
      const utc = player.getSyncTime();
      if (!Number.isFinite(utc) || utc <= 0 || utc === lastSample) return;
      lastSample = utc;
      const next = utc - startedAt - Math.floor(video.currentTime) * 1_000;
      // One second of disagreement is normal at a whole-second sample boundary.
      if (Math.abs(next - offsetMs) > 1_000) offsetMs = next;
    } catch {
      player = null;
    }
  };

  const connect = (): void => {
    player = getNativePlayer(video, (value): value is SyncPlayer =>
      hasMethods<SyncPlayer>(value, ['getHTMLVideoElement', 'getSyncTime']),
    );
    sample();
  };

  return { connect, sample, offset: (): number => offsetMs };
}
