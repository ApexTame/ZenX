import type { AdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';

type AdaptiveSpeedPhase = 'normal' | 'catching-up' | 'protecting';

interface AdaptiveSpeedDecision {
  phase: AdaptiveSpeedPhase;
  phaseChanged: boolean;
  playbackRate: number;
}

interface AdaptiveSpeedState {
  phase: AdaptiveSpeedPhase;
  phaseSamples: number;
  bufferSamples: number[];
}

interface AdaptiveSpeedTransition {
  state: AdaptiveSpeedState;
  playbackRate: number;
}

const policy = {
  triggerLatency: 1,
  releaseLatency: 0.75,
  minimumBuffer: 0.6,
  fallingBufferTrend: -0.5,
  maximumRateIncrease: 0.06,
  catchUpSamples: 2,
  recoverySamples: 6,
  bufferWindow: 6,
};

function createState(phase: AdaptiveSpeedPhase = 'normal'): AdaptiveSpeedState {
  return { phase, phaseSamples: 0, bufferSamples: [] };
}

function createTransition(
  phase: AdaptiveSpeedPhase,
  phaseSamples: number,
  bufferSamples: number[],
  playbackRate = 1,
): AdaptiveSpeedTransition {
  return { state: { phase, phaseSamples, bufferSamples }, playbackRate };
}

function getBufferTrend(samples: number[]): number | null {
  if (samples.length < policy.bufferWindow) return null;
  const average = (values: number[]): number => values.reduce((total, value) => total + value, 0) / values.length;
  return average(samples.slice(-3)) - average(samples.slice(0, 3));
}

function getCatchUpRate(sample: AdaptiveSpeedSample, strength: number): number {
  if (sample.liveLatencySeconds === null) return 1;
  const latencyIncrease = Math.max(0.015, (sample.liveLatencySeconds - policy.releaseLatency) * 0.03);
  const bufferIncrease = Math.max(0, (sample.bufferSeconds - policy.minimumBuffer) * 0.04);
  const safeIncrease = Math.min(latencyIncrease, bufferIncrease, policy.maximumRateIncrease) * strength;
  return Math.round((1 + safeIncrease) * 1000) / 1000;
}

function transition(sample: AdaptiveSpeedSample, state: AdaptiveSpeedState, strength: number): AdaptiveSpeedTransition {
  if (!Number.isFinite(sample.bufferSeconds) || sample.bufferSeconds < 0) {
    return { state: createState(), playbackRate: 1 };
  }

  const bufferSamples = [...state.bufferSamples, sample.bufferSeconds].slice(-policy.bufferWindow);
  const bufferTrend = getBufferTrend(bufferSamples);
  const bufferIsHealthy =
    sample.bufferSeconds >= policy.minimumBuffer && (bufferTrend === null || bufferTrend > policy.fallingBufferTrend);

  if (!bufferIsHealthy) return createTransition('protecting', 0, bufferSamples);

  if (state.phase === 'protecting') {
    const recoverySamples = state.phaseSamples + 1;
    return recoverySamples < policy.recoverySamples
      ? createTransition('protecting', recoverySamples, bufferSamples)
      : createTransition('normal', 0, bufferSamples);
  }

  const targetLatency = state.phase === 'catching-up' ? policy.releaseLatency : policy.triggerLatency;
  const isDelayed = sample.liveLatencySeconds !== null && sample.liveLatencySeconds > targetLatency;
  if (!isDelayed) return createTransition('normal', 0, bufferSamples);

  if (state.phase === 'catching-up') {
    return createTransition('catching-up', state.phaseSamples, bufferSamples, getCatchUpRate(sample, strength));
  }

  const delayedSamples = state.phaseSamples + 1;
  return delayedSamples < policy.catchUpSamples
    ? createTransition('normal', delayedSamples, bufferSamples)
    : createTransition('catching-up', 0, bufferSamples, getCatchUpRate(sample, strength));
}

export class AdaptiveSpeedEngine {
  private state = createState();
  private strength = 1;

  setStrength(strength: number): void {
    this.strength = Math.min(2, Math.max(1, strength));
  }

  reset(): void {
    this.state = createState();
  }

  decide(sample: AdaptiveSpeedSample): AdaptiveSpeedDecision {
    const previousPhase = this.state.phase;
    const next = transition(sample, this.state, this.strength);
    this.state = next.state;
    return {
      phase: next.state.phase,
      phaseChanged: next.state.phase !== previousPhase,
      playbackRate: next.playbackRate,
    };
  }
}
