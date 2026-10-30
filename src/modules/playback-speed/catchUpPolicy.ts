import type { PlaybackSample } from '~/modules/playback-speed/player';

interface Progress {
  time: number;
  position: number;
  hidden: boolean;
  stable: number | null;
  behind: number | null;
}

interface Delivery {
  edge: number;
  time: number;
  gaps: number[];
}

interface CatchUpRate {
  current: number;
  active: number;
  maximum: number;
  advance: boolean;
}

export interface CatchUpDecision {
  rate: number;
  deadline: number | null;
}

const timing = { sample: 250, stale: 1000, settle: 3000, confirm: 1000, recovery: 60000, probe: 300000 };
const bufferLimits = { minimum: 0.6, initial: 1.2, maximum: 5, margin: 0.25, restart: 0.3 };
const latencyLimits = { target: 0.8, maximum: 1, start: 0.95, stop: 0.85, response: 2 };

export function createCatchUpPolicy() {
  let progress: Progress | null = null;
  let delivery: Delivery | null = null;
  let observedAt = -Infinity;
  let floor = bufferLimits.minimum;
  let tail = bufferLimits.minimum;
  let tailAt = -Infinity;
  let target = latencyLimits.target;
  let lastRebuffer = -Infinity;
  let healthy = 0;
  let hasPlayed = false;
  const reset = (clearDelivery = true): void => {
    progress = null;
    if (clearDelivery) delivery = null;
  };
  const neutral = (): CatchUpDecision => ({ rate: 1, deadline: null });

  return {
    reset,
    rebuffer(time: number, controlled: boolean): void {
      if (time - lastRebuffer >= timing.settle) {
        const gap = delivery ? (time - delivery.time) / 1000 : 0;
        floor = Math.min(bufferLimits.initial, Math.max(floor + 0.3, gap + bufferLimits.margin));
        lastRebuffer = time;
        if (hasPlayed && controlled) target = Math.min(latencyLimits.maximum, Math.round((target + 0.1) * 100) / 100);
        healthy = 0;
      }
      reset();
    },
    update(sample: PlaybackSample, speed: CatchUpRate): CatchUpDecision {
      if (
        ![
          sample.time,
          sample.position,
          sample.buffer,
          sample.edge,
          sample.latency,
          speed.current,
          speed.active,
          speed.maximum,
        ].every((value) => Number.isFinite(value) && value >= 0)
      ) {
        reset();
        return neutral();
      }
      if (sample.time < observedAt || sample.time - observedAt >= timing.stale) delivery = null;
      observedAt = sample.time;
      if (!progress) {
        progress = {
          time: sample.time,
          position: sample.position,
          hidden: sample.hidden,
          stable: null,
          behind: null,
        };
        return neutral();
      }
      const elapsed = sample.time - progress.time;
      const distance = sample.position - progress.position;
      if (
        sample.hidden !== progress.hidden ||
        elapsed < 0 ||
        elapsed >= timing.stale ||
        distance < -0.01 ||
        distance > elapsed / 500 + 1
      ) {
        reset();
        return neutral();
      }
      const fresh = speed.advance && elapsed >= timing.sample && distance > 0.01;
      if ((speed.current > 1 || fresh) && (!delivery || sample.edge > delivery.edge + 0.01)) {
        const gap = delivery ? (sample.time - delivery.time) / 1000 : 0;
        const gaps = delivery?.gaps ?? [];
        if (delivery) {
          gaps.push(gap);
          if (gaps.length > 16) gaps.shift();
        }
        delivery = { edge: sample.edge, time: sample.time, gaps };
        const reserve = Math.min(bufferLimits.maximum, gap + bufferLimits.margin);
        if (gap > bufferLimits.minimum && reserve >= tail) {
          tail = reserve;
          tailAt = sample.time;
        }
      }
      if (fresh) {
        progress.time = sample.time;
        progress.position = sample.position;
        progress.stable ??= sample.time;
        hasPlayed = true;
        if (sample.time - lastRebuffer > timing.recovery)
          floor = Math.max(bufferLimits.minimum, floor - (0.02 * elapsed) / 1000);
        if (sample.time - tailAt > timing.recovery)
          tail = Math.max(bufferLimits.minimum, tail - (0.02 * elapsed) / 1000);
      }
      const gap = delivery ? (sample.time - delivery.time) / 1000 : 0;
      const gaps = delivery?.gaps ?? [];
      const median = gaps.toSorted((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0;
      const retained = Math.max(floor, tail);
      const reserve = Math.max(
        retained,
        gaps.length < 4 ? bufferLimits.initial : Math.max(median, gap) + bufferLimits.margin,
      );
      if (sample.buffer <= reserve) {
        progress.behind = null;
        if (speed.active > 1) reset(false);
        return neutral();
      }
      const settled = progress.stable !== null && sample.time - progress.stable >= timing.settle;
      if (fresh && settled) {
        healthy += elapsed;
        if (healthy >= timing.probe) {
          target = Math.max(latencyLimits.target, Math.round((target - 0.05) * 100) / 100);
          healthy = 0;
        }
      }
      const history = progress;
      const decide = (requested: number): CatchUpDecision => {
        const rate = Math.round(requested * 1000) / 1000;
        if (rate <= 1) return neutral();
        const active = Math.max(speed.active, rate);
        const seconds = Math.min(
          (timing.stale - (sample.time - history.time)) / 1000,
          (sample.buffer - reserve) / active,
          (sample.buffer - gap - bufferLimits.margin) / (active + 1),
        );
        if (seconds <= 0.001) {
          reset(false);
          return neutral();
        }
        return { rate, deadline: sample.time + seconds * 1000 };
      };
      if (!fresh) return decide(Math.min(speed.current, speed.maximum));
      if (!settled) return neutral();
      const catchingUp = speed.current > 1;
      const effectiveTarget = Math.max(target, retained + latencyLimits.target - bufferLimits.minimum);
      const behind =
        sample.latency >=
        (catchingUp ? latencyLimits.stop : latencyLimits.start) + effectiveTarget - latencyLimits.target;
      if (!behind) progress.behind = null;
      if (catchingUp && !behind) return neutral();
      const maximum = Math.min(
        speed.maximum,
        1 + (sample.buffer - reserve) / Math.max(1, reserve * 2),
        1 + Math.max(0, sample.latency - effectiveTarget) / latencyLimits.response,
      );
      if (!catchingUp) {
        if (!behind) return neutral();
        progress.behind ??= sample.time;
        if (sample.buffer < reserve + bufferLimits.restart || sample.time - progress.behind < timing.confirm)
          return neutral();
      }
      const desired = behind ? maximum : 1;
      return decide(Math.min(desired, speed.current + (0.5 * elapsed) / 1000));
    },
  };
}
