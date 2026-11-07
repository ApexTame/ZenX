import { asRecord } from '~/common/objects';

export interface AdaptiveSpeedPlayer {
  isPaused?: unknown;
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
  getLiveLatency: () => number;
  getBufferDuration: () => number;
  getPosition: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener: (event: string, listener: () => void) => void;
}

export function isAdaptiveSpeedPlayer(value: unknown): value is AdaptiveSpeedPlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    [
      'getHTMLVideoElement',
      'getDuration',
      'getLiveLatency',
      'getBufferDuration',
      'getPosition',
      'getPlaybackRate',
      'setPlaybackRate',
      'addEventListener',
      'removeEventListener',
    ].every((method) => typeof player[method] === 'function')
  );
}
