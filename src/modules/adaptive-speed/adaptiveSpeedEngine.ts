import type { AdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';

const targetLatency = 0.6;
const latencyTolerance = 0.035;
const bufferReserve = 0.3;
const recoveryBuffer = 0.65;
const recoverySeconds = 0.75;

export function createAdaptiveSpeedEngine() {
  let recovering = true;
  let healthySeconds = 0;
  let filteredLatency: number | null = null;
  let previousPosition: number | null = null;
  let previousTime: number | null = null;
  let stationarySeconds = 0;
  let extraBuffer = 0;
  let buffering = false;
  let resumedSeconds = 0;

  const reset = (): void => {
    recovering = true;
    healthySeconds = 0;
    filteredLatency = null;
    previousPosition = null;
    previousTime = null;
    stationarySeconds = 0;
    resumedSeconds = 0;
  };

  const recover = (): void => {
    if (!buffering) extraBuffer = Math.min(0.9, extraBuffer + 0.25);
    buffering = true;
    reset();
  };

  return {
    reset,
    recover,
    decide(sample: AdaptiveSpeedSample, now: number, strength: number): number {
      const { bufferSeconds, liveLatencySeconds, position } = sample;
      const elapsed = previousTime === null ? 0 : (now - previousTime) / 1000;
      const advanced = previousPosition !== null && position > previousPosition + Math.max(0.01, elapsed * 0.8);
      const discontinuity =
        previousPosition !== null && (position < previousPosition || position - previousPosition > elapsed * 2 + 0.5);
      if (!Number.isFinite(position) || elapsed < 0 || elapsed > 2 || discontinuity) {
        reset();
        return 1;
      }
      previousTime = now;
      previousPosition = position;
      const interval = Math.min(0.5, Math.max(0, elapsed));
      stationarySeconds = advanced ? 0 : stationarySeconds + interval;
      if (stationarySeconds >= 0.75) {
        recover();
        return 1;
      }

      if (elapsed > 0 && !advanced) {
        recovering = true;
        healthySeconds = 0;
        filteredLatency = null;
        resumedSeconds = 0;
        return 1;
      }

      if (!Number.isFinite(bufferSeconds) || bufferSeconds <= bufferReserve) {
        recovering = true;
        healthySeconds = 0;
        filteredLatency = null;
        resumedSeconds = 0;
        return 1;
      }

      // Playback recovery is independent of having enough buffer to catch up.
      resumedSeconds = advanced ? resumedSeconds + interval : 0;
      if (resumedSeconds >= recoverySeconds) buffering = false;
      if (advanced) extraBuffer = Math.max(0, extraBuffer - interval / 480);
      const target = targetLatency + extraBuffer;
      if (recovering) {
        const threshold = Math.max(recoveryBuffer, target + 0.05);
        healthySeconds = advanced && bufferSeconds >= threshold ? healthySeconds + interval : 0;
        if (healthySeconds < recoverySeconds) return 1;
        recovering = false;
      }

      // The native estimate can be unavailable after resuming. Contiguous live
      // buffer also measures the playback delay shown by ZenX's latency display.
      const latency = Math.max(
        bufferSeconds,
        liveLatencySeconds !== null && Number.isFinite(liveLatencySeconds) ? liveLatencySeconds : 0,
      );
      // Smooth acceleration, but react immediately when a lower latency arrives.
      filteredLatency =
        filteredLatency === null
          ? latency
          : Math.min(latency, filteredLatency + (latency - filteredLatency) * (1 - Math.exp(-interval / 0.6)));
      const delay = filteredLatency - target;
      if (delay <= latencyTolerance) return 1;

      // Never spend the requested live buffer to chase the native estimate.
      // Segment appends are deliberately not treated as a bandwidth trend.
      const safeIncrease = Math.max(0, bufferSeconds - target) / 3;
      const increase = Math.min(delay * 0.18 * strength, safeIncrease, 0.12 * strength);
      return 1 + increase;
    },
  };
}
