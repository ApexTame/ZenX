export type LatencyPlacement = 'player' | 'chat';

const badLatencyThreshold = 3;
export const LatencyUpdateInterval = 1_000;

export function readLatency(video: HTMLVideoElement): number | null {
  if (!video.buffered.length) return null;
  try {
    const latency = video.buffered.end(video.buffered.length - 1) - video.currentTime;
    return Number.isFinite(latency) ? Math.max(0, latency) : null;
  } catch {
    return null;
  }
}

export function formatLatency(seconds: number): string {
  return `${seconds.toFixed(2)}s`;
}

export function getLatencyTone(seconds: number): 'good' | 'bad' {
  return seconds >= badLatencyThreshold ? 'bad' : 'good';
}
