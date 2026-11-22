import { hasMethods } from '~/composables/usePlayerHost';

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

const adaptiveSpeedPlayerMethods = [
  'getHTMLVideoElement',
  'getDuration',
  'getLiveLatency',
  'getBufferDuration',
  'getPosition',
  'getPlaybackRate',
  'setPlaybackRate',
  'addEventListener',
  'removeEventListener',
] as const;

export function isAdaptiveSpeedPlayer(value: unknown): value is AdaptiveSpeedPlayer {
  return hasMethods<AdaptiveSpeedPlayer>(value, adaptiveSpeedPlayerMethods);
}
