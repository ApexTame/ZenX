import { log } from '~/lib/logger';
import { createAdaptiveSpeedPolicy } from '~/modules/video/adaptive-speed/adaptiveSpeedPolicy';
import type { AdaptiveSpeedPlayer } from '~/modules/video/adaptive-speed/adaptiveSpeedPlayer';
import type { AdaptiveSpeedSample } from '~/modules/video/adaptive-speed/adaptiveSpeedPolicy';
import { createBufferSafety } from '~/modules/video/adaptive-speed/bufferSafety';

interface ControllerOptions {
  strength: () => number;
  canRun: () => boolean;
  onTarget?: () => void;
}

interface RateOwnership {
  rate: number;
  priorRate: number;
  commandAt: number;
  originalPitch: boolean;
  heartbeat: number;
  restoration: {
    rate: number;
    until: number;
    settleAfter: number;
    nextAttemptAt: number;
    warned: boolean;
    requested: boolean;
    retiringRates: number[];
  } | null;
}

const matches = (first: number, second: number): boolean => Math.abs(first - second) < 0.003;
const bufferIsSafe = (buffer: number, rate: number): boolean => buffer > 0.35 + Math.max(0, rate - 1) * 0.5;

function readVideoBuffer(video: HTMLVideoElement): number {
  for (let index = 0; index < video.buffered.length; index += 1) {
    if (video.buffered.start(index) <= video.currentTime && video.buffered.end(index) > video.currentTime) {
      return video.buffered.end(index) - video.currentTime;
    }
  }
  return 0;
}

export function createAdaptiveSpeedController(
  video: HTMLVideoElement,
  player: AdaptiveSpeedPlayer,
  options: ControllerOptions,
): { interrupt: () => void; dispose: () => void } {
  const pageWindow = video.ownerDocument.defaultView;
  if (!pageWindow) return { interrupt: (): void => undefined, dispose: (): void => undefined };
  // These Gecko versions switch audio processing paths at exactly 1× (Bug 2091071).
  // Use the next float32 above 1 between corrections. Explicit handoffs still restore 1×.
  const restingRate =
    !options.onTarget && /\bFirefox\/(?:15[7-9]|16[0-2])\./u.test(pageWindow.navigator?.userAgent ?? '')
      ? Math.fround(1 + 2 ** -23)
      : 1;
  const matchesCommand = (observed: number, expected: number): boolean =>
    restingRate !== 1 && (expected === 1 || expected === restingRate || observed === 1 || observed === restingRate)
      ? observed === expected
      : matches(observed, expected);
  const policy = createAdaptiveSpeedPolicy();
  const bufferSafety = createBufferSafety();
  const lifetime = new AbortController();
  const nativeListeners = new Map<string, () => void>();
  let ownership: RateOwnership | null = null;
  let latencyReference: Pick<AdaptiveSpeedSample, 'at' | 'position' | 'latency'> | null = null;
  const progress = {
    sampleAt: 0,
    advancedAt: 0,
    position: NaN,
    resumeAt: 0,
  };
  let refill: { position: number; until: number; timer: number } | null = null;
  const stopRefillWatch = (): void => {
    if (refill) pageWindow.clearInterval(refill.timer);
    refill = null;
  };
  const readSample = (at: number): AdaptiveSpeedSample | null => {
    const playable = readVideoBuffer(video);
    const sample = {
      at,
      position: player.getPosition(),
      latency: player.getLiveLatency(),
      buffer: Math.min(playable, player.getBufferDuration()),
      // SDK bufferedPosition and liveLatency are worker snapshots. Track arrivals
      // from the playable HTML range rather than interpreting cache updates as media.
      bufferEnd: video.currentTime + playable,
    };
    if (!Object.values(sample).every((value) => Number.isFinite(value) && value >= 0)) return null;
    const reference = latencyReference;
    if (
      !reference ||
      sample.latency !== reference.latency ||
      sample.position < reference.position ||
      at - reference.at > 10_000 ||
      sample.position - reference.position > Math.max(1, ((at - reference.at) / 1_000) * 3)
    ) {
      latencyReference = { at, position: sample.position, latency: sample.latency };
    } else {
      // IVS can hold the same latency snapshot for several seconds. Account for
      // catch-up/refill since that snapshot instead of repeatedly chasing old delay.
      sample.latency = Math.max(
        sample.buffer,
        reference.latency + (at - reference.at) / 1_000 - (sample.position - reference.position),
      );
    }
    return sample;
  };
  const observeRefill = (): void => {
    if (!refill) return;
    try {
      const now = pageWindow.performance.now();
      if (lifetime.signal.aborted || !stillAttached() || now >= refill.until) {
        stopRefillWatch();
        return;
      }
      const sample = readSample(now);
      if (!sample) return;
      bufferSafety.observe(sample);
      if (sample.buffer >= 1 || sample.position > refill.position + 0.02) stopRefillWatch();
    } catch {
      stopRefillWatch();
    }
  };

  const relinquish = (): void => {
    const current = ownership;
    ownership = null;
    if (current) {
      pageWindow.clearInterval(current.heartbeat);
      video.preservesPitch = current.originalPitch;
    }
    policy.reset(true);
  };
  const stillAttached = (): boolean => {
    if (!video.isConnected) return false;
    try {
      return player.getHTMLVideoElement() === video;
    } catch {
      return true;
    }
  };
  const observedRates = (): [number, number] | null => {
    try {
      return [player.getPlaybackRate(), video.playbackRate];
    } catch {
      return null;
    }
  };
  const applyPlaybackRate = (rate: number): boolean => {
    try {
      player.setPlaybackRate(rate);
      return true;
    } catch {
      return false;
    }
  };
  const externallyChanged = (rates: [number, number], current: RateOwnership): boolean =>
    rates.some(
      (observed) =>
        !(current.restoration?.retiringRates ?? [current.rate, current.priorRate]).some((expected) =>
          matchesCommand(observed, expected),
        ),
    );

  const restore = (): void => {
    const current = ownership;
    const restoration = current?.restoration;
    if (!current || !restoration) return;
    if (!stillAttached()) {
      relinquish();
      return;
    }
    const rates = observedRates();
    if (restoration.requested && rates?.every((observed) => matchesCommand(observed, restoration.rate))) {
      if (pageWindow.performance.now() < restoration.settleAfter) return;
      if (restoration.rate === 1) relinquish();
      else {
        // Keep pitch and ownership between corrections, with no watchdog while at rest.
        pageWindow.clearInterval(current.heartbeat);
        current.heartbeat = 0;
        current.priorRate = current.rate;
        current.restoration = null;
      }
      return;
    }
    if (rates && externallyChanged(rates, current)) {
      relinquish();
      return;
    }
    const now = pageWindow.performance.now();
    if (now < restoration.nextAttemptAt) return;
    if (applyPlaybackRate(restoration.rate)) restoration.requested = true;
    restoration.nextAttemptAt = now + (now < restoration.until ? 250 : 1_000);
    if (now >= restoration.until && !restoration.warned) {
      restoration.warned = true;
      log.warn('Adaptive Speed is retrying normal playback speed.');
    }
  };
  const stopCorrection = (rate: number): void => {
    policy.reset(true);
    progress.position = NaN;
    progress.sampleAt = 0;
    progress.resumeAt = pageWindow.performance.now() + 1_000;
    const current = ownership;
    if (!current) return;
    if (rate !== 1 && current.restoration?.rate === 1) return;
    if (current.rate === rate && !current.heartbeat) return;
    if (current.restoration?.rate !== rate) {
      const rates = observedRates();
      const pending = !rates?.every((observed) => matchesCommand(observed, current.rate));
      const now = pageWindow.performance.now();
      current.restoration = {
        rate,
        until: now + 3_000,
        // An earlier acceleration can still arrive after a pre-command neutral reading.
        settleAfter: now + (pending ? 1_000 : 0),
        nextAttemptAt: 0,
        warned: false,
        requested: false,
        retiringRates: [rate, current.rate, current.priorRate, ...(current.restoration?.retiringRates ?? [])],
      };
      current.priorRate = current.rate;
      current.rate = rate;
    }
    if (!current.heartbeat) current.heartbeat = pageWindow.setInterval(checkSafety, 250);
    restore();
  };
  const interrupt = (): void => {
    latencyReference = null;
    bufferSafety.interrupt();
    stopCorrection(1);
  };
  const rebuffer = (): void => {
    try {
      stopRefillWatch();
      const now = pageWindow.performance.now();
      const sample = readSample(now);
      if (sample) {
        bufferSafety.observe(sample);
        if (bufferSafety.recover()) {
          refill = {
            position: sample.position,
            until: now + 8_000,
            timer: pageWindow.setInterval(observeRefill, 100),
          };
        }
      }
    } catch {
      stopRefillWatch();
    } finally {
      stopCorrection(restingRate);
      policy.recover();
    }
  };

  const canControl = (): boolean =>
    !lifetime.signal.aborted &&
    options.canRun() &&
    video.isConnected &&
    !video.ownerDocument.hidden &&
    !video.paused &&
    !video.ended &&
    !video.seeking &&
    !video.error &&
    player.getHTMLVideoElement() === video &&
    player.getDuration() === Infinity;

  const checkSafety = (): void => {
    const current = ownership;
    if (!current) return;
    if (current.restoration) {
      restore();
      return;
    }
    try {
      const rates = observedRates();
      if (!canControl()) {
        interrupt();
        return;
      }
      const peakRate = Math.max(current.rate, ...(rates ?? []));
      if (
        video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
        pageWindow.performance.now() - progress.advancedAt > 750 ||
        (peakRate > 1.005 && !bufferIsSafe(Math.min(readVideoBuffer(video), player.getBufferDuration()), peakRate))
      ) {
        stopCorrection(restingRate);
        return;
      }
      if (!rates) interrupt();
      else if (externallyChanged(rates, current)) relinquish();
      else if (
        !rates.every((observed) => matchesCommand(observed, current.rate)) &&
        pageWindow.performance.now() - current.commandAt > 750
      ) {
        stopCorrection(restingRate);
      }
    } catch {
      interrupt();
    }
  };

  const sample = (): void => {
    const now = pageWindow.performance.now();
    try {
      if (!canControl()) {
        interrupt();
        return;
      }
      if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
        stopCorrection(restingRate);
        return;
      }
      const current = ownership;
      const rates = observedRates();
      if (!rates) {
        interrupt();
        return;
      }
      if (current ? externallyChanged(rates, current) : !rates.every((observed) => matches(observed, 1))) {
        relinquish();
        return;
      }
      const observation = readSample(now);
      if (!observation || !rates.every(Number.isFinite)) {
        interrupt();
        return;
      }
      bufferSafety.observe(observation);
      if (ownership?.restoration) {
        restore();
        return;
      }
      const { position, latency, buffer } = observation;
      if (position > progress.position + 0.001 || Number.isNaN(progress.position)) progress.advancedAt = now;
      progress.position = position;
      const activeRate = current && current.rate !== restingRate ? current.rate : 1;
      const peakRate = Math.max(activeRate, ...rates);
      if (
        (peakRate > 1.005 && !bufferIsSafe(buffer, peakRate)) ||
        (progress.sampleAt && now - progress.sampleAt > 1_000)
      ) {
        stopCorrection(restingRate);
        return;
      }
      if (now < progress.resumeAt || now - progress.sampleAt < 150) return;
      progress.sampleAt = now;
      const rawRate = bufferSafety.limit(
        policy.sample(observation, activeRate, options.strength(), bufferSafety.target()),
        buffer,
        activeRate,
      );
      if (rawRate === null) return;
      const quantizedRate = rawRate === 1 ? 1 : Math.round(rawRate * 100) / 100;
      const nextRate = quantizedRate > 1 && quantizedRate < (activeRate > 1 ? 1.015 : 1.025) ? 1 : quantizedRate;
      if (nextRate === 1) {
        if (current && current.rate !== restingRate) stopCorrection(restingRate);
        if (latency <= bufferSafety.target()) options.onTarget?.();
        return;
      }
      if (current && !rates.every((observed) => matchesCommand(observed, current.rate))) {
        // Braking must not wait for an older acceleration command to be acknowledged.
        if (nextRate < current.rate) stopCorrection(restingRate);
        return;
      }
      const rateDelta = Math.abs(nextRate - activeRate);
      if (rateDelta < 0.015 && !(nextRate < activeRate && rateDelta >= 0.009) && !(activeRate === 1 && nextRate < 1))
        return;
      const active = current ?? {
        rate: 1,
        priorRate: 1,
        commandAt: 0,
        originalPitch: video.preservesPitch,
        heartbeat: 0,
        restoration: null,
      };
      if (!current) {
        video.preservesPitch = true;
        ownership = active;
      }
      if (!active.heartbeat) active.heartbeat = pageWindow.setInterval(checkSafety, 250);
      active.priorRate = active.rate;
      active.rate = nextRate;
      active.commandAt = now;
      if (!applyPlaybackRate(active.rate)) interrupt();
    } catch {
      interrupt();
    }
  };

  video.addEventListener('timeupdate', sample, { signal: lifetime.signal, passive: true });
  for (const event of ['waiting', 'stalled']) {
    video.addEventListener(event, rebuffer, { signal: lifetime.signal, passive: true });
  }
  for (const event of ['pause', 'seeking', 'emptied', 'loadstart', 'ended', 'error']) {
    video.addEventListener(event, interrupt, { signal: lifetime.signal, passive: true });
  }
  video.ownerDocument.addEventListener('visibilitychange', interrupt, { signal: lifetime.signal });
  pageWindow.addEventListener('pagehide', interrupt, { signal: lifetime.signal });
  try {
    for (const event of ['PlayerRebuffering', 'Seeking', 'Paused', 'Ended', 'PlayerError', 'Ready']) {
      const listener = event === 'PlayerRebuffering' ? rebuffer : interrupt;
      player.addEventListener(event, listener);
      nativeListeners.set(event, listener);
    }
  } catch {
    interrupt();
  }

  return {
    interrupt,
    dispose: (): void => {
      lifetime.abort();
      stopRefillWatch();
      for (const [event, listener] of nativeListeners) {
        try {
          player.removeEventListener(event, listener);
        } catch {
          continue;
        }
      }
      nativeListeners.clear();
      interrupt();
    },
  };
}
