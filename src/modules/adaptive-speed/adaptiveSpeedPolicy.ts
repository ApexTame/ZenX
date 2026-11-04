import { createAdaptiveSpeedTarget } from '~/modules/adaptive-speed/adaptiveSpeedTarget';
import type { AdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedTarget';

export type { AdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedTarget';
const minimumBuffer = 0.35;

export function createAdaptiveSpeedPolicy(target = createAdaptiveSpeedTarget()): {
  readonly target: number;
  readonly atTarget: boolean;
  observe: (sample: AdaptiveSpeedSample, rate: number) => void;
  reset: (keepRecovery?: boolean) => void;
  recover: (now: number, buffer?: number) => void;
  sample: (sample: AdaptiveSpeedSample, rate: number, strength: number) => number | null;
} {
  let previous: AdaptiveSpeedSample | null = null;
  let catchingUp = false;
  let lastArrival = 0;
  let deliveryGap = 0.5;

  return {
    get target(): number {
      return target.value;
    },
    get atTarget(): boolean {
      return target.latency <= target.value + 0.005;
    },
    observe: (sample, rate): void => {
      const previousTarget = target.value;
      target.observe(sample, rate);
      if (target.value < previousTarget) catchingUp = true;
    },
    recover: (now, buffer): void => {
      target.rebuffer(now, buffer);
      catchingUp = true;
    },
    reset: (keepRecovery = false): void => {
      previous = null;
      if (!keepRecovery) catchingUp = false;
      lastArrival = 0;
      if (!keepRecovery) deliveryGap = 0.5;
      target.suspend();
    },
    sample: (sample, rate, strength): number | null => {
      const previousTarget = target.value;
      target.observe(sample, rate);
      if (target.value < previousTarget) catchingUp = true;
      const before = previous;
      previous = sample;
      if (!before) {
        lastArrival = sample.at;
        return 1;
      }
      const elapsed = (sample.at - before.at) / 1_000;
      const progress = sample.position - before.position;
      if (elapsed <= 0 || elapsed > 1 || progress < 0 || progress > Math.max(1, elapsed * 3)) {
        catchingUp = false;
        lastArrival = sample.at;
        return 1;
      }
      if (sample.position + sample.buffer > before.position + before.buffer + 0.02) {
        deliveryGap = Math.min(3, Math.max(deliveryGap - elapsed / 30, (sample.at - lastArrival) / 1_000));
        lastArrival = sample.at;
      }
      if (sample.buffer <= minimumBuffer) return 1;
      if (progress < 0.001 || elapsed < 0.15) return null;
      if (target.latency > Math.max(1, target.value + 0.2)) catchingUp = true;
      if (target.latency <= target.value + 0.005) catchingUp = false;
      if (!catchingUp) return 1;

      const horizon = Math.max(1.25, deliveryGap + (sample.at - lastArrival) / 1_000 + 0.25);
      const bufferLimit = 1 + (sample.buffer - minimumBuffer) / horizon;
      const latencyLimit = 1 + Math.max(0, target.latency - target.value) / Math.max(0.5, elapsed * 2);
      const desired = Math.min(strength, 1 + (target.latency - target.value + 0.02) / 2, bufferLimit, latencyLimit);
      const ramped = rate + Math.max(-0.35 * elapsed, Math.min(0.12 * elapsed, desired - rate));
      return Math.round(Math.max(1, Math.min(strength, bufferLimit, latencyLimit, ramped)) * 1_000) / 1_000;
    },
  };
}
