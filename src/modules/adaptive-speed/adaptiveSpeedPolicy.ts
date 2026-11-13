export const adaptiveSpeedTarget = 0.8;
const minimumBuffer = 0.5;
const maximumBufferReserve = 6;
const recoveryRate = 0.95;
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
  hasSafetyBuffer: (buffer: number) => boolean;
  isBufferSafe: (buffer: number, at: number, rate?: number) => boolean;
  observe: (sample: AdaptiveSpeedSample) => void;
  reset: (keepRecovery?: boolean) => void;
  recover: (at?: number) => ((arrivedAt: number) => void) | null;
  sample: (sample: AdaptiveSpeedSample, rate: number, strength: number) => number | null;
} {
  let previous: AdaptiveSpeedSample | null = null;
  let catchingUp = false;
  let rebuildingBuffer = false;
  const delivery = {
    previous: null as AdaptiveSpeedSample | null,
    end: 0,
    arrivalEnd: 0,
    arrivedAt: 0,
    gap: 0.5,
    gapAt: -deliveryHistoryWindow,
    deficit: 0,
    recoveryReserve: minimumBuffer,
    recoveredAt: 0,
    historyWindow: deliveryHistoryWindow,
    lastRecoveryAt: null as number | null,
    observedAt: null as number | null,
    latency: adaptiveSpeedTarget,
  };
  const observe = (sample: AdaptiveSpeedSample): void => {
    const before = delivery.previous;
    if (before && sample.at <= before.at) return;
    delivery.previous = sample;
    delivery.observedAt ??= sample.at;
    const elapsed = before ? (sample.at - before.at) / 1_000 : 0;
    const progress = before ? sample.position - before.position : 0;
    const end = sample.position + sample.buffer;
    if (!before || elapsed > 1.5 || progress < 0 || progress > Math.max(1, elapsed * 3)) {
      delivery.end = end;
      delivery.arrivalEnd = end;
      delivery.arrivedAt = sample.at;
      delivery.latency = Math.max(sample.latency, sample.buffer);
      delivery.deficit = 0;
      return;
    }
    // IVS latency can stay unchanged while catch-up consumes the remaining delay.
    delivery.latency = Math.max(
      sample.buffer,
      sample.latency !== before.latency ? sample.latency : delivery.latency + elapsed - progress,
    );
    delivery.deficit = Math.max(
      0,
      delivery.deficit + (progress > 0.001 ? elapsed : 0) - Math.max(0, end - delivery.end),
    );
    if (progress <= 0.001 && elapsed >= 0.15) delivery.arrivedAt = sample.at;
    if (end > delivery.arrivalEnd + 0.02) {
      if (progress > 0.001) {
        const gap = (sample.at - delivery.arrivedAt) / 1_000;
        if (gap >= delivery.gap - 0.001) delivery.gapAt = sample.at;
        const decay = sample.at - delivery.gapAt > delivery.historyWindow ? elapsed / 30 : 0;
        delivery.gap = Math.min(maximumBufferReserve - minimumBuffer, Math.max(delivery.gap - decay, gap));
      }
      delivery.arrivalEnd = end;
      delivery.arrivedAt = sample.at;
    }
    delivery.end = Math.max(delivery.end, end);
    // Neutral speed cannot rebuild headroom already consumed by catch-up.
    const shortfall = Math.max(0, delivery.deficit - (sample.at - delivery.arrivedAt) / 1_000);
    if (shortfall + minimumBuffer >= delivery.recoveryReserve && shortfall > 0.001) {
      delivery.recoveryReserve = Math.min(maximumBufferReserve, shortfall + minimumBuffer);
      delivery.recoveredAt = sample.at;
    }
    if (sample.at - delivery.recoveredAt > delivery.historyWindow && progress > 0) {
      delivery.recoveryReserve = Math.max(minimumBuffer, delivery.recoveryReserve - elapsed / 30);
    }
  };
  const bufferReserve = (at: number): number =>
    Math.max(delivery.recoveryReserve, delivery.gap + minimumBuffer - Math.max(0, (at - delivery.arrivedAt) / 1_000));
  // The learned reserve already covers long gaps; rebuilding needs only a small extra margin.
  const rebuildMargin = (): number => Math.max(0.15, Math.min(0.5, delivery.gap));
  const bufferRateLimit = (buffer: number, at: number): number =>
    1 +
    (buffer - bufferReserve(at) - (delivery.recoveryReserve > minimumBuffer + 0.1 ? rebuildMargin() : 0)) /
      Math.max(1.25, delivery.gap + (at - delivery.arrivedAt) / 1_000 + 0.25);
  const hasSafetyBuffer = (buffer: number): boolean => buffer > minimumBuffer;
  const isBufferSafe = (buffer: number, at: number, rate = 1): boolean =>
    hasSafetyBuffer(buffer) && buffer > bufferReserve(at) && rate <= bufferRateLimit(buffer, at) + 0.001;

  return {
    get target(): number {
      return adaptiveSpeedTarget;
    },
    observe,
    hasSafetyBuffer,
    isBufferSafe,
    recover: (at): ((arrivedAt: number) => void) | null => {
      catchingUp = true;
      const sample = delivery.previous;
      if (at === undefined || !sample || at < sample.at || sample.buffer > minimumBuffer || at - sample.at > 1_500)
        return null;
      const lastArrival = delivery.arrivedAt;
      const deficit = delivery.deficit;
      delivery.historyWindow = Math.max(
        delivery.historyWindow,
        Math.min(maximumDeliveryHistoryWindow, 2 * (at - (delivery.lastRecoveryAt ?? delivery.observedAt ?? at))),
      );
      delivery.lastRecoveryAt = at;
      delivery.recoveryReserve = Math.max(
        delivery.recoveryReserve,
        Math.min(maximumBufferReserve, deficit + minimumBuffer),
      );
      delivery.recoveredAt = at;
      return (arrivedAt): void => {
        if (!Number.isFinite(arrivedAt) || arrivedAt < at) return;
        if (arrivedAt - lastArrival >= 1_000) delivery.historyWindow = maximumDeliveryHistoryWindow;
        delivery.recoveryReserve = Math.max(
          delivery.recoveryReserve,
          Math.min(
            maximumBufferReserve,
            Math.max(
              deficit + minimumBuffer,
              delivery.deficit + minimumBuffer,
              (arrivedAt - lastArrival) / 1_000 + minimumBuffer,
            ),
          ),
        );
        delivery.recoveredAt = arrivedAt;
      };
    },
    reset: (keepRecovery = false): void => {
      previous = null;
      if (!keepRecovery) {
        catchingUp = false;
        rebuildingBuffer = false;
        delivery.previous = null;
        delivery.gap = 0.5;
        delivery.gapAt = -deliveryHistoryWindow;
        delivery.deficit = 0;
        delivery.recoveryReserve = minimumBuffer;
        delivery.recoveredAt = 0;
        delivery.historyWindow = deliveryHistoryWindow;
        delivery.lastRecoveryAt = null;
        delivery.observedAt = null;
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
      if (!hasSafetyBuffer(sample.buffer)) return 1;
      if (progress < 0.001 || elapsed < 0.15) return null;
      const reserve = bufferReserve(sample.at);
      if (sample.buffer < reserve) rebuildingBuffer = true;
      if (rebuildingBuffer && sample.buffer >= reserve + rebuildMargin()) rebuildingBuffer = false;
      // Native 1x cannot replenish a reserve that exceeds the post-refill buffer.
      if (rebuildingBuffer) return recoveryRate;
      // Native latency can still describe the underrun after several seconds of media have refilled.
      const latency = Math.max(sample.buffer, Math.min(sample.latency, delivery.latency));
      if (latency > 1) catchingUp = true;
      if (latency <= adaptiveSpeedTarget) catchingUp = false;
      if (!catchingUp) return 1;

      const bufferLimit = bufferRateLimit(sample.buffer, sample.at);
      const latencyLimit = 1 + Math.max(0, latency - adaptiveSpeedTarget) / Math.max(0.5, elapsed * 2);
      const desired = Math.min(strength, 1 + (latency - 0.78) / 2, bufferLimit, latencyLimit);
      const ramped = rate + Math.max(-0.35 * elapsed, Math.min(0.12 * elapsed, desired - rate));
      return Math.round(Math.max(1, Math.min(strength, bufferLimit, latencyLimit, ramped)) * 1_000) / 1_000;
    },
  };
}
