export const adaptiveSpeedTarget = 0.8;
const minimumBuffer = 0.35;

export interface AdaptiveSpeedSample {
  at: number;
  position: number;
  latency: number;
  buffer: number;
  bufferEnd?: number;
}

export function createAdaptiveSpeedPolicy(): {
  reset: (keepRecovery?: boolean) => void;
  recover: () => void;
  sample: (sample: AdaptiveSpeedSample, rate: number, strength: number, target?: number) => number | null;
} {
  let previous: AdaptiveSpeedSample | null = null;
  let catchingUp = false;
  let lastArrival = 0;
  let deliveryGap = 0.5;

  return {
    recover: (): void => {
      catchingUp = true;
    },
    reset: (keepRecovery = false): void => {
      previous = null;
      if (!keepRecovery) catchingUp = false;
      lastArrival = 0;
      if (!keepRecovery) deliveryGap = 0.5;
    },
    sample: (sample, rate, strength, target = adaptiveSpeedTarget): number | null => {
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
      const beforeEnd = before.bufferEnd ?? before.position + before.buffer;
      const currentEnd = sample.bufferEnd ?? sample.position + sample.buffer;
      if (currentEnd > beforeEnd + 0.02) {
        deliveryGap = Math.min(3, Math.max(deliveryGap - elapsed / 30, (sample.at - lastArrival) / 1_000));
        lastArrival = sample.at;
      }
      if (sample.buffer <= minimumBuffer) {
        catchingUp = false;
        return 1;
      }
      if (progress < 0.001 || elapsed < 0.15) return null;
      const start = target + 0.2;
      if (sample.latency > start) catchingUp = true;
      if (sample.latency <= target) catchingUp = false;
      if (!catchingUp) return 1;

      const horizon = Math.max(1.25, deliveryGap + (sample.at - lastArrival) / 1_000 + 0.25);
      const bufferLimit = 1 + (sample.buffer - minimumBuffer) / horizon;
      const desired = Math.min(strength, 1 + (sample.latency - (target - 0.02)) / 2, bufferLimit);
      const baseRate = Math.max(1, rate);
      if (baseRate <= 1.005 && desired < 1.03) return 1;
      const step = Math.max(-0.35 * elapsed, Math.min(0.14 * elapsed, desired - baseRate));
      const ramped = baseRate <= 1.005 ? Math.min(desired, Math.max(1.03, baseRate + step)) : baseRate + step;
      return Math.round(Math.max(1, Math.min(strength, bufferLimit, ramped)) * 1_000) / 1_000;
    },
  };
}
