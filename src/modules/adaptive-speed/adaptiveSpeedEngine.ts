import type { AdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';

type AdaptiveSpeedPhase = 'normal' | 'catching-up' | 'protecting';

interface AdaptiveSpeedDecision {
  phase: AdaptiveSpeedPhase;
  phaseChanged: boolean;
  playbackRate: number;
}

const policy = {
  targetLatency: 0.6,
  bufferReserve: 0.25,
  minimumBuffer: 0.15,
  recoveryBuffer: 0.5,
  triggerDelay: 0.05,
  releaseDelay: 0.02,
  catchUpSeconds: 1,
  recoverySeconds: 1.5,
  maximumRateIncrease: 0.08,
};

export class AdaptiveSpeedEngine {
  private phase: AdaptiveSpeedPhase = 'normal';
  private delayedSeconds = 0;
  private healthySeconds = 0;
  private previousBuffer: number | null = null;
  private bufferTrend = 0;
  private strength = 1;

  setStrength(strength: number): void {
    this.strength = Number.isFinite(strength) ? Math.min(2, Math.max(1, strength)) : 1;
  }

  reset(): void {
    this.phase = 'normal';
    this.delayedSeconds = 0;
    this.healthySeconds = 0;
    this.previousBuffer = null;
    this.bufferTrend = 0;
  }

  decide(sample: AdaptiveSpeedSample, elapsedSeconds = 0.5): AdaptiveSpeedDecision {
    const previousPhase = this.phase;
    const elapsed = Number.isFinite(elapsedSeconds) ? Math.min(1, Math.max(0.05, elapsedSeconds)) : 0.5;
    const playbackRate = this.update(sample, elapsed);
    return { phase: this.phase, phaseChanged: this.phase !== previousPhase, playbackRate };
  }

  private update({ bufferSeconds, liveLatencySeconds }: AdaptiveSpeedSample, elapsed: number): number {
    if (!Number.isFinite(bufferSeconds) || bufferSeconds < 0) {
      this.reset();
      this.phase = 'protecting';
      return 1;
    }

    if (this.previousBuffer !== null) {
      const trend = (bufferSeconds - this.previousBuffer) / elapsed;
      this.bufferTrend += (trend - this.bufferTrend) * (1 - Math.exp(-elapsed / 1.5));
    }
    this.previousBuffer = bufferSeconds;

    const projectedBuffer = bufferSeconds + Math.min(0, this.bufferTrend) * 0.5;
    if (bufferSeconds < policy.minimumBuffer || projectedBuffer < policy.minimumBuffer) {
      this.phase = 'protecting';
      this.healthySeconds = 0;
      this.delayedSeconds = 0;
      return 1;
    }

    if (this.phase === 'protecting') {
      this.healthySeconds = projectedBuffer >= policy.recoveryBuffer ? this.healthySeconds + elapsed : 0;
      if (this.healthySeconds < policy.recoverySeconds) return 1;
      this.phase = 'normal';
      this.delayedSeconds = 0;
    }

    if (liveLatencySeconds === null || !Number.isFinite(liveLatencySeconds) || liveLatencySeconds < 0) {
      this.phase = 'normal';
      this.delayedSeconds = 0;
      return 1;
    }

    const delay = liveLatencySeconds - policy.targetLatency;
    const releaseDelay = this.phase === 'catching-up' ? policy.releaseDelay : policy.triggerDelay;
    if (delay <= releaseDelay || projectedBuffer <= policy.bufferReserve) {
      this.phase = 'normal';
      this.delayedSeconds = 0;
      return delay < -policy.releaseDelay ? Math.max(0.98, 1 + delay * 0.04) : 1;
    }

    this.delayedSeconds += elapsed;
    if (this.phase !== 'catching-up' && this.delayedSeconds < policy.catchUpSeconds) return 1;
    this.phase = 'catching-up';

    const delayIncrease = delay * 0.08 * this.strength;
    const safeIncrease = Math.max(0, projectedBuffer - policy.bufferReserve) * 0.12;
    const increase = Math.min(delayIncrease, safeIncrease, policy.maximumRateIncrease * this.strength);
    return Math.round((1 + increase) * 1000) / 1000;
  }
}
