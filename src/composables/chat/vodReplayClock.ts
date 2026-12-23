import { getNativePlayer, hasMethods } from '~/composables/usePlayerHost';

interface SyncPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getSyncTime: () => number;
}

export function createVodReplayClock(video: HTMLVideoElement, startedAt: number) {
  let player: SyncPlayer | null = null;
  let lastSample = 0;
  let offsetMs = 0;
  let seekDirection = 0;
  let settled = true;
  let stacked = false;
  let pending: { offset: number; position: number } | null = null;

  const sample = (): void => {
    if (video.seeking) return;
    try {
      if (player?.getHTMLVideoElement() !== video) return;
      const utc = player.getSyncTime();
      if (!Number.isFinite(utc) || utc <= 0 || utc === lastSample) return;
      lastSample = utc;
      const position = video.currentTime;
      const next = utc - startedAt - Math.floor(position) * 1_000;
      const shift = next - offsetMs;
      // After stacked seeks a stale sample can come from either side, so its direction proves nothing.
      if (Math.abs(shift) > 1_000 && (stacked || shift * seekDirection < 0)) {
        if (!pending || Math.abs(next - pending.offset) > 1_000) {
          pending = { offset: next, position };
          return;
        }
        if (position - pending.position < 1) return;
      }
      if (Math.abs(shift) > 1_000) offsetMs = next;
      seekDirection = 0;
      settled = true;
      stacked = false;
      pending = null;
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

  return {
    connect,
    sample,
    offset: (): number => offsetMs,
    seeking(): void {
      const target = startedAt + video.currentTime * 1_000 + offsetMs;
      seekDirection = lastSample ? Math.sign(target - lastSample) : 0;
      stacked = !settled;
      settled = false;
      pending = null;
    },
  };
}
