export const adaptiveSpeedTarget = 0.8;
const minimumBuffer = 0.5;
const maximumBufferReserve = 6;
const recoveryRate = 0.95;
const deliveryHistoryWindow = 180_000;
const maximumDeliveryHistoryWindow = 900_000;
const healthyDeliveryWindow = 30_000;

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
    healthySince: null as number | null,
    steadyDelivery: false,
    latency: adaptiveSpeedTarget,
  };
  const hasHealthyDelivery = (at: number): boolean =>
    delivery.healthySince !== null && at - delivery.healthySince >= healthyDeliveryWindow;
  const retainRecoveryHistory = (at: number): boolean =>
    delivery.lastRecoveryAt !== null && at - delivery.recoveredAt <= delivery.historyWindow;
  const activeHistoryWindow = (at: number): number =>
    hasHealthyDelivery(at) && !retainRecoveryHistory(at) ? healthyDeliveryWindow : delivery.historyWindow;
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
      delivery.healthySince = null;
      delivery.steadyDelivery = false;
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
    let arrivalGap: number | null = null;
    if (end > delivery.arrivalEnd + 0.02) {
      if (progress > 0.001) {
        const gap = (sample.at - delivery.arrivedAt) / 1_000;
        arrivalGap = gap;
        if (gap >= delivery.gap - 0.001) delivery.gapAt = sample.at;
        delivery.gap = Math.min(maximumBufferReserve - minimumBuffer, Math.max(delivery.gap, gap));
      }
      delivery.arrivalEnd = end;
      delivery.arrivedAt = sample.at;
    }
    delivery.end = Math.max(delivery.end, end);
    // Neutral speed cannot rebuild headroom already consumed by catch-up.
    const shortfall = Math.max(0, delivery.deficit - (sample.at - delivery.arrivedAt) / 1_000);
    if (
      (progress <= 0.001 && elapsed >= 0.15) ||
      shortfall > minimumBuffer ||
      (sample.at - delivery.arrivedAt) / 1_000 > delivery.gap + 0.15
    ) {
      delivery.healthySince = null;
    } else delivery.healthySince ??= sample.at;
    if (shortfall > minimumBuffer || (progress <= 0.001 && elapsed >= 0.15)) delivery.steadyDelivery = false;
    else if (hasHealthyDelivery(sample.at)) delivery.steadyDelivery = true;
    if (shortfall + minimumBuffer >= delivery.recoveryReserve && shortfall > 0.001) {
      delivery.recoveryReserve = Math.min(maximumBufferReserve, shortfall + minimumBuffer);
      delivery.recoveredAt = sample.at;
    }
    // Fresh, steady delivery can release provisional peaks sooner; confirmed stalls retain their full history.
    const history = activeHistoryWindow(sample.at);
    if (arrivalGap !== null && sample.at - delivery.gapAt > history) {
      delivery.gap = Math.max(arrivalGap, delivery.gap - elapsed / 30);
    }
    if (sample.at - delivery.recoveredAt > history && progress > 0) {
      delivery.recoveryReserve = Math.max(minimumBuffer, delivery.recoveryReserve - elapsed / 30);
    }
  };
  const bufferReserve = (at: number): number => {
    const waiting = Math.max(0, (at - delivery.arrivedAt) / 1_000);
    // Ordinary headroom is consumed between arrivals; a confirmed stall keeps its full reserve.
    const consumed = delivery.steadyDelivery && !retainRecoveryHistory(at) ? waiting : 0;
    return Math.max(minimumBuffer, delivery.recoveryReserve - consumed, delivery.gap + minimumBuffer - waiting);
  };
  // The learned reserve already covers long gaps; rebuilding needs only a small extra margin.
  const rebuildMargin = (at: number): number =>
    delivery.steadyDelivery && !retainRecoveryHistory(at) ? 0.15 : Math.max(0.15, Math.min(0.5, delivery.gap));
  const bufferRateLimit = (buffer: number, at: number): number =>
    1 +
    (buffer - bufferReserve(at) - (delivery.recoveryReserve > minimumBuffer + 0.1 ? rebuildMargin(at) : 0)) /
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
      if (at === undefined || !sample || at < sample.at || at - sample.at > 1_500) return null;
      delivery.historyWindow = Math.max(
        delivery.historyWindow,
        Math.min(maximumDeliveryHistoryWindow, 2 * (at - (delivery.lastRecoveryAt ?? delivery.observedAt ?? at))),
      );
      delivery.lastRecoveryAt = at;
      delivery.healthySince = null;
      delivery.steadyDelivery = false;
      delivery.recoveredAt = at;
      // Native rebuffer events can arrive just after the first refill append.
      if (sample.buffer > minimumBuffer) return null;
      const lastArrival = delivery.arrivedAt;
      const deficit = delivery.deficit;
      delivery.recoveryReserve = Math.max(
        delivery.recoveryReserve,
        Math.min(maximumBufferReserve, deficit + minimumBuffer),
      );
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
        delivery.healthySince = null;
        delivery.steadyDelivery = false;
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
      if (rebuildingBuffer && sample.buffer >= reserve + rebuildMargin(sample.at)) rebuildingBuffer = false;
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
