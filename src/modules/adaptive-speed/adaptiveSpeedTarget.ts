import type { AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';

export const preferredAdaptiveSpeedTarget = 0.8;

export interface AdaptiveSpeedSample {
  at: number;
  position: number;
  latency: number;
  buffer: number;
}

interface TargetState {
  value: number;
  estimate: number;
  previous: AdaptiveSpeedSample | null;
  awaitingLatency: number | null;
  buffering: boolean;
  stableFor: number;
  failedAt: number;
  probeDelay: number;
  probeFrom: number | null;
}

export function createAdaptiveSpeedTarget() {
  const state: TargetState = {
    value: preferredAdaptiveSpeedTarget,
    estimate: preferredAdaptiveSpeedTarget,
    previous: null,
    awaitingLatency: null,
    buffering: false,
    stableFor: 0,
    failedAt: -Infinity,
    probeDelay: 45_000,
    probeFrom: null,
  };

  return {
    get value(): number {
      return state.value;
    },
    get latency(): number {
      return state.estimate;
    },
    suspend: (): void => {
      state.stableFor = 0;
    },
    observe: (sample: AdaptiveSpeedSample, rate: number): void => {
      const before = state.previous;
      if (before && sample.at <= before.at) return;
      state.previous = sample;
      const elapsed = before ? (sample.at - before.at) / 1_000 : 0;
      const progress = before ? sample.position - before.position : 0;
      if (!before || elapsed > 1.5 || progress < 0 || progress > Math.max(1, elapsed * 3)) {
        state.estimate = Math.max(sample.latency, sample.buffer);
        state.awaitingLatency = sample.latency;
        state.stableFor = 0;
        return;
      }
      if (state.awaitingLatency !== null && sample.latency !== state.awaitingLatency) {
        state.estimate = Math.max(sample.latency, sample.buffer);
        state.awaitingLatency = null;
      } else {
        state.estimate = Math.max(
          0,
          sample.buffer,
          Math.min(
            sample.latency,
            state.estimate + elapsed - progress + (sample.latency !== before.latency ? 0.02 : 0),
          ),
        );
      }
      if (progress <= 0.001) {
        state.stableFor = 0;
        return;
      }
      state.buffering = false;
      if (Math.abs(rate - 1) < 0.003 && sample.buffer > 0.35 && state.estimate <= state.value + 0.2) {
        state.stableFor += elapsed * 1_000;
      } else state.stableFor = 0;
      if (
        state.value > preferredAdaptiveSpeedTarget &&
        state.stableFor >= 45_000 &&
        sample.at - state.failedAt >= state.probeDelay
      ) {
        state.probeFrom = state.value;
        state.value = Math.max(preferredAdaptiveSpeedTarget, Math.round((state.value - 0.05) * 100) / 100);
        state.stableFor = 0;
      }
    },
    rebuffer: (now: number, buffer = state.previous?.buffer): void => {
      if (state.buffering) return;
      state.buffering = true;
      state.stableFor = 0;
      const sample = state.previous;
      state.awaitingLatency = sample?.latency ?? null;
      if (
        !sample ||
        now - sample.at > 1_500 ||
        !Number.isFinite(buffer) ||
        Math.min(buffer ?? sample.buffer, sample.buffer) > 0.5 ||
        sample.latency > state.value + 0.5
      )
        return;
      state.value = Math.min(8, Math.max(state.value, state.probeFrom ?? state.value + 0.05, sample.latency + 0.2));
      state.probeDelay = state.probeFrom === null ? 45_000 : Math.min(180_000, state.probeDelay * 2);
      state.probeFrom = null;
      state.failedAt = now;
    },
  };
}

const targets = new WeakMap<
  AdaptiveSpeedPlayer,
  { stream: string; target: ReturnType<typeof createAdaptiveSpeedTarget> }
>();

export function getAdaptiveSpeedTarget(player: AdaptiveSpeedPlayer, stream: string) {
  const entry = targets.get(player);
  if (entry?.stream === stream) return entry.target;
  const target = createAdaptiveSpeedTarget();
  targets.set(player, { stream, target });
  return target;
}
