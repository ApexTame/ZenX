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
      if ((next - offsetMs) * seekDirection < -1_000) {
        if (!pending || Math.abs(next - pending.offset) > 1_000) {
          pending = { offset: next, position };
          return;
        }
        if (position - pending.position < 1) return;
      }
      if (Math.abs(next - offsetMs) > 1_000) offsetMs = next;
      seekDirection = 0;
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
      pending = null;
    },
  };
}
