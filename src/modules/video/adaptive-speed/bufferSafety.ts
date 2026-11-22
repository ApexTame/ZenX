import { adaptiveSpeedTarget } from '~/modules/video/adaptive-speed/adaptiveSpeedPolicy';
import type { AdaptiveSpeedSample } from '~/modules/video/adaptive-speed/adaptiveSpeedPolicy';

const minimumBuffer = 0.35;
const troughFloor = 0.4;
const tightTrough = 0.45;
const gapMargin = 0.1;
const baseSwing = 0.2;
const significantGap = 0.7;
const recentWindowMs = 120_000;
const recurringWindowMs = 360_000;
const postRebufferHoldMs = 270_000;
const maxRecurringHoldMs = 600_000;
const minIncidentSpacingMs = 5_000;
const decayPerSecond = 0.025;
const rebuildDwellSeconds = 1.2;
const rebuildRate = 0.96;

export function createBufferSafety(): {
  observe: (sample: AdaptiveSpeedSample) => void;
  interrupt: () => void;
  recover: () => boolean;
  target: () => number;
  limit: (rate: number | null, buffer: number, currentRate?: number) => number | null;
} {
  let previous: AdaptiveSpeedSample | null = null;
  let firstPosition = 0;
  let shortfall = 0;
  let cyclePeak = 0;
  let effectiveSwing = baseSwing;
  let lowHeadroomFor = 0;
  let lowBufferFor = 0;
  let tightUntil = 0;
  let awaitingRefill = false;
  let rebuilding = false;
  let interrupted = false;
  let lastIncident: { at: number; swing: number } | null = null;
  let heldSwing: { until: number; swing: number } | null = null;
  const recentSwings: { at: number; swing: number }[] = [];

  const rememberSwing = (at: number, swing: number): void => {
    const bucket = Math.floor(at / 2_000) * 2_000;
    const latest = recentSwings.at(-1);
    const value = Math.min(4, swing);
    if (latest?.at === bucket) latest.swing = Math.max(latest.swing, value);
    else recentSwings.push({ at: bucket, swing: value });
    if (recentSwings.length > 72) recentSwings.shift();
  };

  const recentSwing = (at: number): number => {
    while (recentSwings.length && at - recentSwings[0].at > recentWindowMs) recentSwings.shift();
    return Math.max(baseSwing, ...recentSwings.map((entry) => entry.swing));
  };

  const recordIncident = (at: number, swing: number, forceHold = false): void => {
    const clamped = Math.min(4, swing);
    rememberSwing(at, clamped);
    if (forceHold) {
      heldSwing = {
        until: Math.max(heldSwing?.until ?? 0, at + postRebufferHoldMs),
        swing: Math.max(heldSwing?.swing ?? 0, clamped),
      };
    }
    if (lastIncident) {
      const interval = at - lastIncident.at;
      if (interval < minIncidentSpacingMs) {
        lastIncident.swing = Math.max(lastIncident.swing, clamped);
        if (heldSwing) heldSwing.swing = Math.max(heldSwing.swing, clamped);
      } else if (interval <= recurringWindowMs) {
        const holdFor = Math.min(maxRecurringHoldMs, Math.max(postRebufferHoldMs, interval * 1.5));
        heldSwing = {
          until: Math.max(heldSwing?.until ?? 0, at + holdFor),
          swing: Math.max(heldSwing?.swing ?? 0, clamped, lastIncident.swing),
        };
        lastIncident = { at, swing: clamped };
      } else {
        lastIncident = { at, swing: clamped };
      }
    } else {
      lastIncident = { at, swing: clamped };
    }
  };

  const peakReserve = (): number =>
    Math.min(4.5, troughFloor + effectiveSwing + (effectiveSwing >= 0.65 ? gapMargin : 0));

  const effectiveBuffer = (buffer: number): number => buffer + Math.min(shortfall, effectiveSwing);

  const isProtected = (): boolean => effectiveSwing >= 0.65 || heldSwing !== null || lowBufferFor >= 1.5;

  return {
    target: (): number => Math.max(adaptiveSpeedTarget, Math.round(peakReserve() * 100) / 100),
    interrupt: (): void => {
      interrupted = true;
      rebuilding = false;
      lowHeadroomFor = 0;
      lowBufferFor = 0;
      awaitingRefill = false;
    },
    observe: (sample): void => {
      const before = previous;
      if (before && sample.at <= before.at) return;
      previous = sample;
      const elapsed = before ? (sample.at - before.at) / 1_000 : 0;
      const progress = before ? sample.position - before.position : 0;
      const jumped = before !== null && (progress < -0.02 || progress > Math.max(1, elapsed * 3));
      if (!before || interrupted || jumped || (elapsed > 6 && !awaitingRefill)) {
        if (jumped) {
          lastIncident = null;
          heldSwing = null;
          recentSwings.length = 0;
          effectiveSwing = baseSwing;
          tightUntil = 0;
        }
        interrupted = false;
        firstPosition = sample.position;
        shortfall = 0;
        cyclePeak = 0;
        awaitingRefill = false;
        lowHeadroomFor = 0;
        lowBufferFor = 0;
        rebuilding = false;
        return;
      }

      const prevEnd = before.bufferEnd ?? before.position + before.buffer;
      const nextEnd = sample.bufferEnd ?? sample.position + sample.buffer;
      const added = Math.max(0, nextEnd - prevEnd);
      const advancing = progress > 0.001;

      if (advancing || awaitingRefill || sample.buffer <= minimumBuffer) {
        // Measure the full active gap with no decay while stalled, and bleed off
        // small cross-cycle GOP length jitter once new media arrives.
        const carried = added > 0.02 ? shortfall * Math.exp(-elapsed / 12) : shortfall;
        const preArrival = Math.min(4.5, carried + elapsed);
        cyclePeak = Math.max(cyclePeak, preArrival);
        if (preArrival > 0.35) rememberSwing(sample.at, preArrival);
        shortfall = Math.max(0, preArrival - added);

        if (added > 0.02) {
          if (cyclePeak >= significantGap && shortfall < 0.25 && sample.position - firstPosition >= 2) {
            recordIncident(sample.at, cyclePeak);
            cyclePeak = 0;
          } else if (shortfall < 0.05) {
            cyclePeak = 0;
          }
          awaitingRefill = false;
        } else if (cyclePeak >= significantGap && awaitingRefill) {
          recordIncident(sample.at, cyclePeak, true);
        }
      }

      if (heldSwing && sample.at >= heldSwing.until) heldSwing = null;
      const requiredSwing = Math.max(recentSwing(sample.at), heldSwing?.swing ?? 0);
      effectiveSwing = Math.max(requiredSwing, effectiveSwing - Math.min(elapsed, 0.5) * decayPerSecond);

      if (!advancing || awaitingRefill) return;

      const reserve = peakReserve();
      const cycleBuffer = effectiveBuffer(sample.buffer);
      lowBufferFor = sample.buffer < troughFloor ? lowBufferFor + elapsed : Math.max(0, lowBufferFor - elapsed);
      if (sample.buffer < tightTrough) tightUntil = Math.max(tightUntil, sample.at + 30_000);

      // Only actively slow down when the stream has recently run tight or rebuffered.
      // A bursty stream whose troughs already stay comfortably above tightTrough needs no slowdown.
      const needsProtection = isProtected() && sample.at < tightUntil;
      if (needsProtection) {
        if (sample.buffer <= minimumBuffer) {
          lowHeadroomFor = rebuildDwellSeconds;
        } else if (cycleBuffer < reserve - 0.1) {
          lowHeadroomFor += elapsed;
        } else {
          lowHeadroomFor = Math.max(0, lowHeadroomFor - elapsed * 2);
        }
        if (lowHeadroomFor >= rebuildDwellSeconds) rebuilding = true;
        if (rebuilding && cycleBuffer >= reserve + 0.12 && sample.buffer >= troughFloor + 0.1) {
          rebuilding = false;
          lowHeadroomFor = 0;
        }
      } else {
        lowHeadroomFor = 0;
        rebuilding = false;
      }
    },
    recover: (): boolean => {
      if (!previous) return false;
      const established = previous.position - firstPosition >= 1 || heldSwing !== null;
      if (!established) return false;
      const observed = Math.max(1, cyclePeak, shortfall, recentSwing(previous.at));
      recordIncident(previous.at, observed, true);
      effectiveSwing = Math.max(effectiveSwing, observed);
      tightUntil = Math.max(tightUntil, previous.at + 60_000);
      awaitingRefill = true;
      rebuilding = true;
      lowHeadroomFor = rebuildDwellSeconds;
      return true;
    },
    limit: (rate, buffer, currentRate = 1): number | null => {
      if (rate === null) return null;
      if (rebuilding) {
        // Step through neutral before slowing so playback never jumps straight from >1x to <1x.
        return currentRate > 1.005 ? 1 : rebuildRate;
      }
      // Step through neutral before accelerating after rebuilding finishes.
      if (currentRate < 0.995) return 1;
      const reserve = peakReserve();
      const recentlyTight = previous !== null && previous.at < tightUntil;
      const catchUpMargin = recentlyTight ? 0.25 : 0.05;
      const excessPeak = effectiveBuffer(buffer) - (reserve + catchUpMargin);
      const excessNow = buffer - (troughFloor + (recentlyTight ? 0.12 : 0.05));
      if (excessPeak <= 0 || excessNow <= 0) return 1;
      const maximumRate = Math.min(1 + excessPeak / 1.5, 1 + excessNow);
      return Math.min(rate, Math.round(maximumRate * 1_000) / 1_000);
    },
  };
}
