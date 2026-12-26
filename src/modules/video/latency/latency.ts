import { formatLocaleDecimal } from '~/common/locale';
import { hasMethods } from '~/composables/usePlayerHost';

export type LatencyPlacement = 'player' | 'chat';

export interface LatencyPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
  getLiveLatency: () => number;
}

export function isLatencyPlayer(value: unknown): value is LatencyPlayer {
  return hasMethods<LatencyPlayer>(value, ['getHTMLVideoElement', 'getDuration', 'getLiveLatency']);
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
