export interface AdaptiveSpeedSample {
  at: number;
  position: number;
  buffer: number;
  bufferEnd: number;
}

export interface AdaptiveSpeedDecision {
  rate: number | null;
  atTarget: boolean;
}

export interface AdaptiveSpeedPolicy {
  step: (sample: AdaptiveSpeedSample, activeRate: number, strength: number) => AdaptiveSpeedDecision;
  rebuffer: (at: number) => void;
  interrupt: () => void;
}

const tuning = {
  minTarget: 0.86,
  startTarget: 1.08,
  maxTarget: 2.2,
  floor: 0.38,
  gapMargin: 0.36,
  rebufferStep: 0.3,
  warmupMs: 10_000,
  graceMs: 45_000,
  recurringGraceMs: 240_000,
  recurringWindowMs: 300_000,
  decayPerSec: 0.08,
  startExcess: 0.22,
  stopExcess: 0.03,
};

export function createAdaptiveSpeedPolicy(): AdaptiveSpeedPolicy {
  const state = {
    target: tuning.startTarget,
    decayAfterAt: 0,
    lastRebufferAt: 0,
    lastAt: 0,
    lastPosition: NaN,
    segmentStart: NaN,
    lastBufferEnd: NaN,
    lastArrivalAt: 0,
    catchingUp: false,
  };

  const resetSegment = (sample?: AdaptiveSpeedSample): void => {
    state.catchingUp = false;
    state.lastAt = sample?.at ?? 0;
    state.lastPosition = sample?.position ?? NaN;
    state.segmentStart = sample?.position ?? NaN;
    state.lastBufferEnd = sample?.bufferEnd ?? NaN;
    state.lastArrivalAt = sample?.at ?? 0;
  };

  const raiseTarget = (at: number, needed: number, graceMs: number): void => {
    state.target = Math.min(tuning.maxTarget, Math.max(state.target, needed));
    state.decayAfterAt = Math.max(state.decayAfterAt, at + graceMs);
  };

  return {
    interrupt: (): void => resetSegment(),

    rebuffer: (at): void => {
      // waiting, stalled, and PlayerRebuffering often fire milliseconds apart for one stall.
      if (state.lastRebufferAt > 0 && at - state.lastRebufferAt < 5_000) return;
      const recurring = state.lastRebufferAt > 0 && at - state.lastRebufferAt <= tuning.recurringWindowMs;
      state.lastRebufferAt = at;
      const liveGap = state.lastArrivalAt > 0 ? Math.min(2, (at - state.lastArrivalAt) / 1_000) : 0;
      const grace = recurring ? tuning.recurringGraceMs : tuning.graceMs;
      raiseTarget(at, Math.max(state.target + tuning.rebufferStep, liveGap + tuning.gapMargin), grace);
      state.catchingUp = false;
    },

    step: (sample, activeRate, strength): AdaptiveSpeedDecision => {
      if (state.decayAfterAt === 0) state.decayAfterAt = sample.at + tuning.warmupMs;

      if (!state.lastAt || sample.at <= state.lastAt) {
        resetSegment(sample);
        return { rate: 1, atTarget: sample.buffer <= state.target + tuning.startExcess };
      }

      const elapsed = (sample.at - state.lastAt) / 1_000;
      const progress = sample.position - state.lastPosition;
      const jumped = progress < -0.02 || progress > Math.max(1, elapsed * 3);
      if (jumped || elapsed > 2) {
        if (jumped) {
          state.target = tuning.startTarget;
          state.decayAfterAt = sample.at + tuning.warmupMs;
          state.lastRebufferAt = 0;
        }
        resetSegment(sample);
        return { rate: 1, atTarget: sample.buffer <= state.target + tuning.startExcess };
      }

      const prevAt = state.lastAt;
      const prevArrivalAt = state.lastArrivalAt;
      const added = Math.max(0, sample.bufferEnd - state.lastBufferEnd);
      state.lastAt = sample.at;
      state.lastPosition = sample.position;
      state.lastBufferEnd = sample.bufferEnd;

      const established = sample.position - state.segmentStart >= 2;
      const arrived = added > 0.02;
      if (arrived) state.lastArrivalAt = sample.at;

      // Measure real delivery gaps only after initial 2s startup/resume bootstrap,
      // ignoring continuous delivery stretched across a slow timeupdate tick.
      const hadSilence = prevArrivalAt < prevAt;
      const burstyArrival = !arrived || hadSilence || added > elapsed + 0.15;
      const gap = established && burstyArrival ? Math.min(2.5, (sample.at - prevArrivalAt) / 1_000) : 0;
      if (gap > state.target - tuning.floor) {
        raiseTarget(sample.at, gap + tuning.gapMargin, tuning.graceMs);
      }

      // Gently relax target back toward minTarget once delivery stays calm past grace.
      if (progress > 0.001 && sample.at >= state.decayAfterAt) {
        state.target = Math.max(tuning.minTarget, state.target - Math.min(elapsed, 0.5) * tuning.decayPerSec);
      }

      if (progress < 0.001) return { rate: null, atTarget: false };

      const atTarget = sample.buffer <= state.target + tuning.startExcess;
      const silentFor = arrived ? 0 : (sample.at - state.lastArrivalAt) / 1_000;
      const excess = sample.buffer - state.target;

      // Stop immediately if buffer approaches floor or media pauses near low headroom.
      if (sample.buffer <= tuning.floor + 0.08 || (silentFor > 0.35 && sample.buffer < tuning.floor + 0.35)) {
        state.catchingUp = false;
        return { rate: 1, atTarget };
      }

      if (excess >= tuning.startExcess && silentFor < 0.25) state.catchingUp = true;
      if (excess <= tuning.stopExcess) state.catchingUp = false;
      if (!state.catchingUp) return { rate: 1, atTarget };

      const desired = Math.min(strength, 1 + excess / 1.4, 1 + (sample.buffer - tuning.floor) / 1.25);
      const baseRate = Math.max(1, activeRate);
      const step = Math.max(-0.5 * elapsed, Math.min(0.2 * elapsed, desired - baseRate));
      const ramped = baseRate <= 1.005 ? Math.min(desired, Math.max(1.04, baseRate + step)) : baseRate + step;
      // Quantize to 0.02x increments to minimize audio resampler churn.
      const quantized = Math.round(Math.max(1, Math.min(strength, ramped)) * 50) / 50;
      const rate = quantized < (baseRate > 1.005 ? 1.02 : 1.04) ? 1 : quantized;
      if (rate === 1) state.catchingUp = false;
      return { rate, atTarget: rate === 1 && atTarget };
    },
  };
}
