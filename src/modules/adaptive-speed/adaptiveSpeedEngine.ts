import type { AdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';

const policy = {
  targetLatency: 0.6,
  catchUpStartDelay: 0.4,
  catchUpReleaseDelay: 0.05,
  catchUpSeconds: 1,
  bufferReserve: 0.3,
  recoveryBuffer: 0.65,
  recoverySeconds: 0.75,
};

interface EngineState {
  phase: 'recovering' | 'ready' | 'catching-up';
  phaseSeconds: number;
  filteredLatency: number | null;
  previousPosition: number | null;
  previousTime: number | null;
  stationarySeconds: number;
  extraBuffer: number;
  buffering: boolean;
  resumedSeconds: number;
}

export function createAdaptiveSpeedEngine() {
  const state: EngineState = {
    phase: 'recovering',
    phaseSeconds: 0,
    filteredLatency: null,
    previousPosition: null,
    previousTime: null,
    stationarySeconds: 0,
    extraBuffer: 0,
    buffering: false,
    resumedSeconds: 0,
  };

  const protectBuffer = (): void => {
    state.phase = 'recovering';
    state.phaseSeconds = 0;
    state.filteredLatency = null;
    state.resumedSeconds = 0;
  };

  const reset = (): void => {
    protectBuffer();
    state.previousPosition = null;
    state.previousTime = null;
    state.stationarySeconds = 0;
  };

  const recover = (): void => {
    if (!state.buffering) state.extraBuffer = Math.min(0.9, state.extraBuffer + 0.25);
    state.buffering = true;
    reset();
  };

  return {
    reset,
    recover,
    decide(sample: AdaptiveSpeedSample, now: number, strength: number): number {
      const { bufferSeconds, liveLatencySeconds, position } = sample;
      const elapsed = state.previousTime === null ? 0 : (now - state.previousTime) / 1000;
      const advanced =
        state.previousPosition !== null && position > state.previousPosition + Math.max(0.01, elapsed * 0.8);
      const discontinuity =
        state.previousPosition !== null &&
        (position < state.previousPosition || position - state.previousPosition > elapsed * 2 + 0.5);
      if (!Number.isFinite(position) || elapsed < 0 || elapsed > 2 || discontinuity) {
        reset();
        return 1;
      }
      state.previousTime = now;
      state.previousPosition = position;
      const interval = Math.min(0.5, Math.max(0, elapsed));
      state.stationarySeconds = advanced ? 0 : state.stationarySeconds + interval;
      if (state.stationarySeconds >= 0.75) {
        recover();
        return 1;
      }

      if (elapsed > 0 && !advanced) {
        protectBuffer();
        return 1;
      }

      if (!Number.isFinite(bufferSeconds) || bufferSeconds <= policy.bufferReserve) {
        protectBuffer();
        return 1;
      }

      state.resumedSeconds = advanced ? state.resumedSeconds + interval : 0;
      if (state.resumedSeconds >= policy.recoverySeconds) state.buffering = false;
      if (advanced) state.extraBuffer = Math.max(0, state.extraBuffer - interval / 480);
      const target = policy.targetLatency + state.extraBuffer;
      if (state.phase === 'recovering') {
        state.phaseSeconds =
          advanced && bufferSeconds >= Math.max(policy.recoveryBuffer, target + 0.05)
            ? state.phaseSeconds + interval
            : 0;
        if (state.phaseSeconds < policy.recoverySeconds) return 1;
        state.phase = 'ready';
        state.phaseSeconds = 0;
      }

      const latency = Math.max(
        bufferSeconds,
        liveLatencySeconds !== null && Number.isFinite(liveLatencySeconds) ? liveLatencySeconds : 0,
      );
      // Smooth acceleration, but react immediately when a lower latency arrives.
      state.filteredLatency =
        state.filteredLatency === null
          ? latency
          : Math.min(
              latency,
              state.filteredLatency + (latency - state.filteredLatency) * (1 - Math.exp(-interval / 0.6)),
            );
      const delay = state.filteredLatency - target;
      const bufferHeadroom = bufferSeconds - target;
      if (Math.min(delay, bufferHeadroom) <= policy.catchUpReleaseDelay) {
        state.phase = 'ready';
        state.phaseSeconds = 0;
        return 1;
      }
      if (state.phase !== 'catching-up') {
        state.phaseSeconds =
          Math.min(delay, bufferHeadroom) >= policy.catchUpStartDelay ? state.phaseSeconds + interval : 0;
        if (state.phaseSeconds < policy.catchUpSeconds) return 1;
        state.phase = 'catching-up';
        state.phaseSeconds = 0;
      }
      return 1 + Math.min(delay * 0.08 * strength, bufferHeadroom / 3, 0.08 * strength);
    },
  };
}
