export const adaptiveSpeedTarget = 0.8;
const minimumBuffer = 0.35;
const deliveryHistoryWindow = 180_000;
const maximumDeliveryHistoryWindow = 900_000;

export interface AdaptiveSpeedSample {
  at: number;
  position: number;
  latency: number;
  buffer: number;
}

export function createAdaptiveSpeedPolicy(): {
  readonly target: number;
  isBufferSafe: (buffer: number, at: number, rate?: number) => boolean;
  observe: (sample: AdaptiveSpeedSample) => void;
  reset: (keepRecovery?: boolean) => void;
  recover: (at?: number) => ((arrivedAt: number) => void) | null;
  sample: (sample: AdaptiveSpeedSample, rate: number, strength: number) => number | null;
} {
  let previous: AdaptiveSpeedSample | null = null;
  let catchingUp = false;
  const delivery: {
    previous: AdaptiveSpeedSample | null;
    end: number;
    arrivalEnd: number;
    arrivedAt: number;
    gap: number;
    deficit: number;
    shortfall: number;
    shortfallAt: number;
    historyWindow: number;
    lastRecoveryAt: number | null;
    target: number;
    latency: number;
    awaitingLatency: number | null;
  } = {
    previous: null,
    end: 0,
    arrivalEnd: 0,
    arrivedAt: 0,
    gap: 0.5,
    deficit: 0,
    shortfall: 0,
    shortfallAt: -deliveryHistoryWindow,
    historyWindow: deliveryHistoryWindow,
    lastRecoveryAt: null,
    target: adaptiveSpeedTarget,
    latency: adaptiveSpeedTarget,
    awaitingLatency: null,
  };
  const observe = (sample: AdaptiveSpeedSample): void => {
    const before = delivery.previous;
    if (before && sample.at <= before.at) return;
    delivery.previous = sample;
    const elapsed = before ? (sample.at - before.at) / 1_000 : 0;
    const progress = before ? sample.position - before.position : 0;
    const end = sample.position + sample.buffer;
    if (!before || elapsed > 1.5 || progress < 0 || progress > Math.max(1, elapsed * 3)) {
      delivery.end = end;
      delivery.arrivalEnd = end;
      delivery.arrivedAt = sample.at;
      delivery.deficit = 0;
      if (!before || progress < 0 || progress > Math.max(1, elapsed * 3)) {
        delivery.gap = 0.5;
        if (!before || sample.at - delivery.shortfallAt > delivery.historyWindow) {
          delivery.shortfall = 0;
          delivery.shortfallAt = sample.at - deliveryHistoryWindow;
        }
      }
      delivery.latency = sample.latency;
      delivery.awaitingLatency = sample.latency;
      return;
    }
    if (delivery.awaitingLatency !== null && sample.latency !== delivery.awaitingLatency) {
      delivery.latency = sample.latency;
      delivery.awaitingLatency = null;
    } else {
      delivery.latency = catchingUp
        ? Math.max(
            0,
            Math.min(
              sample.latency,
              delivery.latency + elapsed - progress + (sample.latency !== before.latency ? 0.02 : 0),
            ),
          )
        : sample.latency;
    }
    delivery.deficit = Math.max(
      0,
      delivery.deficit + (progress > 0.001 ? elapsed : 0) - Math.max(0, end - delivery.end),
    );
    delivery.end = Math.max(delivery.end, end);
    const decay = progress > 0 ? elapsed / 30 : 0;
    delivery.gap = Math.max(0, delivery.gap - decay);
    if (progress <= 0.001 && elapsed >= 0.15) delivery.arrivedAt = sample.at;
    if (end > delivery.arrivalEnd + 0.02) {
      if (progress > 0.001) {
        const gap = (sample.at - delivery.arrivedAt) / 1_000;
        if (end - delivery.arrivalEnd + 0.001 >= gap) {
          delivery.deficit = Math.max(0, delivery.deficit - gap / 30);
        }
        delivery.gap = Math.min(3, Math.max(delivery.gap, gap));
      }
      delivery.arrivalEnd = end;
      delivery.arrivedAt = sample.at;
    }
    if (sample.at - delivery.shortfallAt > delivery.historyWindow) {
      delivery.shortfall = Math.max(0, delivery.shortfall - decay);
    }
    const shortfall = Math.max(0, delivery.deficit - (sample.at - delivery.arrivedAt) / 1_000);
    if (
      sample.at - delivery.shortfallAt <= delivery.historyWindow &&
      delivery.deficit + minimumBuffer >= delivery.shortfall
    ) {
      delivery.shortfallAt = sample.at;
    }
    delivery.shortfall = Math.max(delivery.shortfall, Math.min(3, shortfall));
  };
  const bufferReserve = (at: number): number =>
    Math.max(
      minimumBuffer,
      delivery.gap + 0.1 - Math.max(0, (at - delivery.arrivedAt) / 1_000),
      delivery.shortfall + 0.1,
    );
  const bufferRateLimit = (buffer: number, at: number): number =>
    1 + (buffer - bufferReserve(at)) / Math.max(1.25, delivery.gap + (at - delivery.arrivedAt) / 1_000 + 0.25);
  const isBufferSafe = (buffer: number, at: number, rate = 1): boolean =>
    (at - delivery.arrivedAt) / 1_000 <= delivery.gap + 0.1 &&
    buffer > bufferReserve(at) &&
    rate <= bufferRateLimit(buffer, at) + 0.001;

  return {
    get target(): number {
      return delivery.target;
    },
    isBufferSafe,
    observe,
    recover: (at): ((arrivedAt: number) => void) | null => {
      catchingUp = true;
      const sample = delivery.previous;
      if (
        at !== undefined &&
        sample &&
        at >= sample.at &&
        at - sample.at <= 1_500 &&
        sample.buffer <= minimumBuffer &&
        delivery.deficit > 0.001
      ) {
        if (sample.latency <= 1) delivery.target = 0.9;
        if (delivery.lastRecoveryAt !== null) {
          delivery.historyWindow = Math.max(
            delivery.historyWindow,
            Math.min(maximumDeliveryHistoryWindow, 2 * (at - delivery.lastRecoveryAt)),
          );
        }
        delivery.lastRecoveryAt = at;
        const previousShortfall = delivery.shortfall;
        const previousDeficit = delivery.deficit;
        delivery.shortfall = Math.max(delivery.shortfall, delivery.deficit + minimumBuffer);
        delivery.shortfallAt = at;
        const lastArrivalAt = delivery.arrivedAt;
        return (arrivedAt): void => {
          if (!Number.isFinite(arrivedAt) || arrivedAt < at) return;
          delivery.shortfall = Math.max(
            previousShortfall,
            previousDeficit,
            delivery.deficit,
            (arrivedAt - lastArrivalAt) / 1_000,
          );
          delivery.shortfallAt = arrivedAt;
        };
      }
      return null;
    },
    reset: (keepRecovery = false): void => {
      previous = null;
      if (!keepRecovery) {
        delivery.target = adaptiveSpeedTarget;
        delivery.historyWindow = deliveryHistoryWindow;
        delivery.lastRecoveryAt = null;
        catchingUp = false;
        delivery.previous = null;
        delivery.gap = 0.5;
      }
    },
    sample: (sample, rate, strength): number | null => {
      observe(sample);
      const before = previous;
      previous = sample;
      if (!before) return 1;
      const elapsed = (sample.at - before.at) / 1_000;
      const progress = sample.position - before.position;
      if (elapsed <= 0 || elapsed > 1 || progress < 0 || progress > Math.max(1, elapsed * 3)) {
        catchingUp = false;
        return 1;
      }
      if (!isBufferSafe(sample.buffer, sample.at)) return 1;
      if (progress < 0.001 || elapsed < 0.15) return null;
      if (sample.latency > 1) catchingUp = true;
      if (sample.latency <= delivery.target) catchingUp = false;
      if (!catchingUp) return 1;

      const bufferLimit = bufferRateLimit(sample.buffer, sample.at);
      if (delivery.latency <= delivery.target + 0.001) delivery.awaitingLatency = sample.latency;
      const latencyLimit = 1 + Math.max(0, delivery.latency - delivery.target) / Math.max(0.5, elapsed * 2);
      const desired = Math.min(strength, 1 + (sample.latency - delivery.target + 0.02) / 2, bufferLimit, latencyLimit);
      const ramped = rate + Math.max(-0.35 * elapsed, Math.min(0.12 * elapsed, desired - rate));
      return Math.round(Math.max(1, Math.min(strength, bufferLimit, latencyLimit, ramped)) * 1_000) / 1_000;
    },
  };
}
