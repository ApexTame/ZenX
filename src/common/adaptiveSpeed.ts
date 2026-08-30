export type AdaptiveSpeedMode = 'adaptive' | '0.5' | '0.75' | '1' | '1.25' | '1.5' | '2';

export const adaptiveSpeedModes: AdaptiveSpeedMode[] = ['adaptive', '0.5', '0.75', '1', '1.25', '1.5', '2'];

export interface AdaptiveSpeedState {
  delayedSamples: number;
}

interface AdaptiveSpeedDecision {
  state: AdaptiveSpeedState;
  playbackRate: number;
}

const triggerDelay = 1;
const targetDelay = 0.6;
const fullSpeedDelay = 3;
const minimumLiveDelay = 0.3;
const bufferRecoveryRate = 0.95;
const minimumCatchUpRate = 1.04;
const maximumCatchUpRate = 1.1;
const requiredSamples = 2;

export const initialAdaptiveSpeedState: AdaptiveSpeedState = { delayedSamples: 0 };

function stopCatchUp(): AdaptiveSpeedDecision {
  return { state: { ...initialAdaptiveSpeedState }, playbackRate: 1 };
}

function getCatchUpRate(delaySeconds: number): number {
  const progress = Math.min(1, Math.max(0, (delaySeconds - triggerDelay) / (fullSpeedDelay - triggerDelay)));
  const rate = minimumCatchUpRate + progress * (maximumCatchUpRate - minimumCatchUpRate);
  return Math.round(rate * 1000) / 1000;
}

export function normalizeAdaptiveSpeedMode(value: unknown): AdaptiveSpeedMode {
  if (typeof value !== 'string') return 'adaptive';
  if (value.toLocaleLowerCase() === 'adaptive') return 'adaptive';

  const speed = Number(value.replace(/[x×]$/iu, ''));
  return adaptiveSpeedModes.find((mode) => mode !== 'adaptive' && Number(mode) === speed) ?? 'adaptive';
}

export function formatAdaptiveSpeed(mode: AdaptiveSpeedMode): string {
  return mode === 'adaptive' ? 'Adaptive' : `${Number(mode).toFixed(2)}×`;
}

export function getReleasedPlaybackRate(controlledByZenX: boolean): number | null {
  return controlledByZenX ? 1 : null;
}

export function decideAdaptiveSpeed(delaySeconds: number, state: AdaptiveSpeedState): AdaptiveSpeedDecision {
  if (!Number.isFinite(delaySeconds)) return stopCatchUp();
  if (delaySeconds <= minimumLiveDelay) {
    return { state: { ...initialAdaptiveSpeedState }, playbackRate: bufferRecoveryRate };
  }

  const catchingUp = state.delayedSamples >= requiredSamples;
  if (catchingUp ? delaySeconds <= targetDelay : delaySeconds < triggerDelay) return stopCatchUp();

  const delayedSamples = state.delayedSamples + 1;
  return {
    state: { delayedSamples },
    playbackRate: delayedSamples >= requiredSamples ? getCatchUpRate(delaySeconds) : 1,
  };
}
