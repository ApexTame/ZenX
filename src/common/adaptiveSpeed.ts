export type AdaptiveSpeedMode = 'adaptive' | '0.5' | '0.75' | '1' | '1.25' | '1.5' | '2';
export const adaptiveSpeedModes: AdaptiveSpeedMode[] = ['adaptive', '0.5', '0.75', '1', '1.25', '1.5', '2'];

export interface AdaptiveSpeedDecision {
  delayedSamples: number;
  playbackRate: number;
}

const catchUpDelay = 1.5;
const requiredSamples = 2;

export function normalizeAdaptiveSpeedMode(value: unknown): AdaptiveSpeedMode {
  if (typeof value !== 'string') return 'adaptive';
  if (value.toLocaleLowerCase() === 'adaptive') return 'adaptive';

  const speed = Number(value.replace(/[x×]$/iu, ''));
  return adaptiveSpeedModes.find((mode) => mode !== 'adaptive' && Number(mode) === speed) ?? 'adaptive';
}

export function formatAdaptiveSpeed(mode: AdaptiveSpeedMode): string {
  return mode === 'adaptive' ? 'Adaptive' : `${Number(mode).toFixed(2)}×`;
}

export function decideAdaptiveSpeed(delaySeconds: number, delayedSamples: number): AdaptiveSpeedDecision {
  if (!Number.isFinite(delaySeconds) || delaySeconds < catchUpDelay) {
    return { delayedSamples: 0, playbackRate: 1 };
  }

  const samples = delayedSamples + 1;
  return {
    delayedSamples: samples,
    playbackRate: samples >= requiredSamples ? 2 : 1,
  };
}
