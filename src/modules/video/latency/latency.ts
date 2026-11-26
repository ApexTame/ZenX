import { asRecord } from '~/common/objects';

export type LatencyPlacement = 'player' | 'chat';

import { formatLocaleDecimal } from '~/common/locale';

export interface LatencyPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
  getLiveLatency: () => number;
}

export function isLatencyPlayer(value: unknown): value is LatencyPlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    ['getHTMLVideoElement', 'getDuration', 'getLiveLatency'].every((name) => typeof player[name] === 'function')
  );
}

const badLatencyThreshold = 3;
export const LatencyUpdateInterval = 1_000;

export function readLatency(player: LatencyPlayer): number | null {
  try {
    if (player.getDuration() !== Infinity) return null;
    const latency = player.getLiveLatency();
    return Number.isFinite(latency) && latency >= 0 ? latency : null;
  } catch {
    return null;
  }
}

export function formatLatency(seconds: number): string {
  return `${formatLocaleDecimal(seconds, 2)}s`;
}

export function getLatencyTone(seconds: number): 'good' | 'bad' {
  return seconds >= badLatencyThreshold ? 'bad' : 'good';
}
