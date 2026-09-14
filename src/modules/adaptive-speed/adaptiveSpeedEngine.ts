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
  targetLatency: 1,
  minimumBuffer: 1.5,
  fallingBufferTrend: -0.5,
  maximumRate: 1.05,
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

function getCatchUpRate(sample: AdaptiveSpeedSample): number {
  if (sample.liveLatencySeconds === null) return 1;
  const latencyRate = 1 + Math.max(0.01, (sample.liveLatencySeconds - policy.targetLatency) * 0.01);
  const bufferRate = 1 + sample.bufferSeconds * 0.01;
  return Math.round(Math.min(latencyRate, bufferRate, policy.maximumRate) * 1000) / 1000;
}

function transition(sample: AdaptiveSpeedSample, state: AdaptiveSpeedState): AdaptiveSpeedTransition {
  if (!Number.isFinite(sample.bufferSeconds) || sample.bufferSeconds < 0) {
    return { state: createState(), playbackRate: 1 };
  }

  const bufferSamples = [...state.bufferSamples, sample.bufferSeconds].slice(-policy.bufferWindow);
  const bufferTrend = getBufferTrend(bufferSamples);
  const bufferIsHealthy =
    !sample.droppedFrames &&
    sample.bufferSeconds >= policy.minimumBuffer &&
    (bufferTrend === null || bufferTrend > policy.fallingBufferTrend);

  if (!bufferIsHealthy) return createTransition('protecting', 0, bufferSamples);

  if (state.phase === 'protecting') {
    const recoverySamples = state.phaseSamples + 1;
    return recoverySamples < policy.recoverySamples
      ? createTransition('protecting', recoverySamples, bufferSamples)
      : createTransition('normal', 0, bufferSamples);
  }

  const isDelayed = sample.liveLatencySeconds !== null && sample.liveLatencySeconds > policy.targetLatency;
  if (!isDelayed) return createTransition('normal', 0, bufferSamples);

  if (state.phase === 'catching-up') {
    return createTransition('catching-up', state.phaseSamples, bufferSamples, getCatchUpRate(sample));
  }

  const delayedSamples = state.phaseSamples + 1;
  return delayedSamples < policy.catchUpSamples
    ? createTransition('normal', delayedSamples, bufferSamples)
    : createTransition('catching-up', 0, bufferSamples, getCatchUpRate(sample));
}

export class AdaptiveSpeedEngine {
  private state = createState();

  reset(): void {
    this.state = createState();
  }

  decide(sample: AdaptiveSpeedSample): AdaptiveSpeedDecision {
    const previousPhase = this.state.phase;
    const next = transition(sample, this.state);
    this.state = next.state;
    return {
      phase: next.state.phase,
      phaseChanged: next.state.phase !== previousPhase,
      playbackRate: next.playbackRate,
    };
  }
}
