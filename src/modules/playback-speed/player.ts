import { asRecord } from '~/common/objects';

export const playbackEvents = ['PlayerTimeUpdate', 'PlayerBufferUpdate', 'PlayerRebuffering'] as const;
type PlaybackEvent = (typeof playbackEvents)[number];

export interface PlaybackPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
  getLiveLatency: () => number;
  getBufferDuration: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
  getPosition?: () => number;
  addEventListener?: (event: PlaybackEvent, listener: () => void) => void;
  removeEventListener?: (event: PlaybackEvent, listener: () => void) => void;
}

export interface PlaybackSample {
  time: number;
  position: number;
  buffer: number;
  edge: number;
  latency: number;
  hidden: boolean;
}

export function isPlaybackPlayer(value: unknown): value is PlaybackPlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    [
      'getHTMLVideoElement',
      'getDuration',
      'getLiveLatency',
      'getBufferDuration',
      'getPlaybackRate',
      'setPlaybackRate',
    ].every((key) => typeof player[key] === 'function')
  );
}

export function readPlayback(video: HTMLVideoElement, player: PlaybackPlayer): PlaybackSample | null {
  const hidden = video.ownerDocument.hidden;
  const position = hidden && player.getPosition ? player.getPosition() : video.currentTime;
  const nativeBuffer = player.getBufferDuration();
  let htmlBuffer = hidden ? nativeBuffer : 0;
  if (!hidden) {
    for (let index = 0; index < video.buffered.length; index += 1) {
      if (video.buffered.start(index) <= position && video.buffered.end(index) >= position) {
        htmlBuffer = video.buffered.end(index) - position;
        break;
      }
    }
  }
  const latency = player.getLiveLatency();
  if (![position, nativeBuffer, htmlBuffer, latency].every((value) => Number.isFinite(value) && value >= 0))
    return null;
  return {
    time: performance.now(),
    position,
    buffer: Math.min(nativeBuffer, htmlBuffer),
    edge: position + htmlBuffer,
    latency,
    hidden,
  };
}
