import { adaptiveSpeedTarget } from '~/modules/adaptive-speed/adaptiveSpeedPolicy';
import type { AdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedPolicy';

const minimumBuffer = 0.35;
const protectedBuffer = 0.6;
const protectedTarget = 1.05;
const recurringGapWindow = 75_000;

export function createBufferSafety(): {
  observe: (sample: AdaptiveSpeedSample) => void;
  recover: () => boolean;
  target: () => number;
  limit: (rate: number | null, buffer: number) => number | null;
} {
  let previous: AdaptiveSpeedSample | null = null;
  let firstPosition = 0;
  let end = 0;
  let arrivedAt = 0;
  let reserve = minimumBuffer;
  let protecting = false;
  let healthyFor = 0;
  let pressureFor = 0;
  let awaitingRefill = false;
  let rebuilding = false;
  let deficit = 0;
  let lastLongGap: { at: number; reserve: number } | null = null;
  let recurringGap: { until: number; reserve: number } | null = null;
  const risks: { at: number; reserve: number }[] = [];
  const remember = (at: number, required: number): void => {
    const bucket = Math.floor(at / 250) * 250;
    const latest = risks.at(-1);
    const value = Math.min(4.5, required);
    if (latest?.at === bucket) latest.reserve = Math.max(latest.reserve, value);
    else risks.push({ at: bucket, reserve: value });
    if (risks.length > 64) risks.shift();
  };
  const recentReserve = (at: number): number => {
    while (risks.length && at - risks[0].at > 15_000) risks.shift();
    return Math.max(minimumBuffer, ...risks.map((risk) => risk.reserve));
  };

  return {
    target: (): number => (protecting ? protectedTarget : adaptiveSpeedTarget),
    observe: (sample): void => {
      const before = previous;
      if (before && sample.at <= before.at) return;
      previous = sample;
      const elapsed = before ? (sample.at - before.at) / 1_000 : 0;
      const progress = before ? sample.position - before.position : 0;
      const nextEnd = sample.bufferEnd ?? sample.position + sample.buffer;
      if (!before || progress < -0.02 || progress > Math.max(1, elapsed * 3) || (elapsed > 1.5 && !awaitingRefill)) {
        if (progress < -0.02 || progress > Math.max(1, elapsed * 3)) {
          lastLongGap = null;
          recurringGap = null;
        }
        firstPosition = sample.position;
        end = nextEnd;
        arrivedAt = sample.at;
        awaitingRefill = false;
        deficit = 0;
        pressureFor = 0;
        return;
      }
      const added = Math.max(0, nextEnd - (before.bufferEnd ?? before.position + before.buffer));
      // Partial appends can be late without any single long gap. Forget loss as delivery recovers.
      deficit = Math.max(0, deficit * Math.exp(-elapsed / 15) + elapsed - added);
      if (deficit > 0.15) remember(sample.at, deficit * 1.25 + 0.1);
      if (nextEnd > end + 0.02) {
        const gap = (sample.at - arrivedAt) / 1_000;
        if (gap > 0.5 && (sample.position > before.position + 0.001 || awaitingRefill)) {
          const required = Math.min(4.5, gap + 0.15);
          remember(sample.at, required);
          // The short history covers isolated jitter. Hold extra headroom over the
          // observed interval only when long gaps actually repeat.
          if (protecting && gap >= protectedTarget) {
            const interval = lastLongGap ? sample.at - lastLongGap.at : Infinity;
            if (lastLongGap && interval <= recurringGapWindow) {
              recurringGap = {
                until: sample.at + Math.max(15_000, interval * 1.25),
                reserve: Math.max(required, lastLongGap.reserve),
              };
            }
            lastLongGap = { at: sample.at, reserve: required };
          }
        }
        end = nextEnd;
        arrivedAt = sample.at;
        awaitingRefill = false;
      }
      // Learn a tight delivery margin before it becomes a native rebuffer. Pauses and
      // isolated chunk boundaries must not count as sustained playback pressure.
      const advancing = progress > 0.001;
      const pressure = advancing && sample.buffer < protectedBuffer;
      pressureFor = pressure ? pressureFor + elapsed : 0;
      if (pressureFor >= 1.5 || (advancing && sample.buffer <= minimumBuffer && deficit > 0.35)) {
        protecting = true;
        healthyFor = 0;
      }
      if (protecting && !awaitingRefill && advancing) {
        if (recurringGap && sample.at >= recurringGap.until) recurringGap = null;
        const required = Math.max(recentReserve(sample.at), recurringGap?.reserve ?? 0);
        reserve = Math.max(protectedBuffer, required, reserve - Math.min(elapsed, 0.5) * 0.12);
        // Judge recovery at the original target: the extra headroom we just built
        // must not make an unchanged delivery pattern look healthy again.
        const baseBuffer = sample.buffer - Math.max(0, sample.latency - adaptiveSpeedTarget);
        healthyFor = baseBuffer < protectedBuffer || required > protectedBuffer ? 0 : healthyFor + elapsed;
        if (healthyFor >= 30) {
          protecting = false;
          rebuilding = false;
          reserve = minimumBuffer;
        }
      }
    },
    recover: (): boolean => {
      if (!previous || previous.position - firstPosition < 1) return false;
      protecting = true;
      healthyFor = 0;
      reserve = Math.max(reserve, protectedBuffer, recentReserve(previous.at));
      awaitingRefill = previous.buffer <= minimumBuffer;
      return awaitingRefill;
    },
    limit: (rate, buffer): number | null => {
      if (!protecting || rate === null) return rate;
      if (buffer < reserve || (previous && previous.latency < protectedTarget - 0.05)) rebuilding = true;
      if (buffer >= reserve + 0.1 && previous && previous.latency >= protectedTarget) rebuilding = false;
      if (rebuilding) return 0.96;
      const maximumRate = Math.round(Math.max(1, 1 + (buffer - reserve) / 1.25) * 1_000) / 1_000;
      return Math.min(rate, maximumRate);
    },
  };
}
