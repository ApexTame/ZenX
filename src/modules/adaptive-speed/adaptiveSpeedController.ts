import { log } from '~/lib/logger';
import { createAdaptiveSpeedPolicy } from '~/modules/adaptive-speed/adaptiveSpeedPolicy';
import type { AdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedPolicy';
import type { AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';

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
    requested: boolean;
    retiringRates: number[];
  } | null;
}

const matches = (first: number, second: number): boolean => Math.abs(first - second) < 0.003;
const rateOwners = new WeakMap<HTMLVideoElement, { owner: AbortSignal; pitch: boolean; active: boolean }>();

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
  const policy = createAdaptiveSpeedPolicy();
  const lifetime = new AbortController();
  const neutralRate = /Firefox\/(?:15[7-9]|160)\./.test(pageWindow.navigator?.userAgent ?? '')
    ? Math.fround(1 + 2 ** -23)
    : 1;
  const nativeListeners = new Map<string, () => void>();
  let ownership: RateOwnership | null = null;
  const progress: {
    sampleAt: number;
    advancedAt: number;
    position: number;
    resumeAt: number;
    recovery: { end: number; confirm: (arrivedAt: number) => void; startedAt: number; timer: number } | null;
  } = {
    sampleAt: 0,
    advancedAt: 0,
    position: NaN,
    resumeAt: 0,
    recovery: null,
  };
  const nativePaused = (): boolean | null => {
    try {
      if (typeof player.isPaused !== 'function') return null;
      const value: unknown = player.isPaused();
      return typeof value === 'boolean' ? value : null;
    } catch {
      return null;
    }
  };
  const cancelRecovery = (): void => {
    if (progress.recovery) pageWindow.clearInterval(progress.recovery.timer);
    progress.recovery = null;
  };

  const relinquish = (): void => {
    const current = ownership;
    const lease = rateOwners.get(video);
    ownership = null;
    if (current) {
      pageWindow.clearInterval(current.heartbeat);
      if (!lease || lease.owner === lifetime.signal) video.preservesPitch = current.originalPitch;
    }
    if (lease?.owner === lifetime.signal) {
      if (lifetime.signal.aborted || neutralRate === 1 || video.playbackRate !== neutralRate) rateOwners.delete(video);
      else lease.active = false;
    }
    policy.reset(true);
  };
  const stillAttached = (): boolean => {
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
  const readSample = (at: number): AdaptiveSpeedSample | null => {
    const sample = {
      at,
      position: player.getPosition(),
      latency: player.getLiveLatency(),
      buffer: Math.min(readVideoBuffer(video), player.getBufferDuration()),
    };
    return Object.values(sample).every((value) => Number.isFinite(value) && value >= 0) ? sample : null;
  };
  const applyPlaybackRate = (rate: number): boolean => {
    try {
      player.setPlaybackRate(Math.fround(rate === 1 && !lifetime.signal.aborted ? neutralRate : rate));
      rateOwners.set(video, {
        owner: lifetime.signal,
        pitch: ownership?.originalPitch ?? video.preservesPitch,
        active: ownership !== null,
      });
      return true;
    } catch {
      return false;
    }
  };
  const externallyChanged = (rates: [number, number], current: RateOwnership): boolean =>
    rates.some(
      (observed) =>
        !(current.restoration?.retiringRates ?? [current.rate, current.priorRate]).some((expected) =>
          matches(observed, expected),
        ),
    );
  const pendingRateIsUnsafe = (
    current: RateOwnership,
    rates: [number, number],
    observation: AdaptiveSpeedSample,
  ): boolean => {
    const fastestRate = Math.max(current.rate, ...rates);
    return (
      fastestRate > neutralRate &&
      !rates.every((observed) => matches(observed, current.rate)) &&
      !policy.isBufferSafe(observation.buffer, observation.at, fastestRate)
    );
  };

  const restore = (): void => {
    const current = ownership;
    const restoration = current?.restoration;
    if (!current || !restoration) return;
    const lease = rateOwners.get(video);
    if (lease && lease.owner !== lifetime.signal) {
      relinquish();
      return;
    }
    if (!stillAttached()) {
      relinquish();
      return;
    }
    const rates = observedRates();
    if (restoration.requested && rates?.every((observed) => observed === restoration.rate)) {
      relinquish();
      return;
    }
    if (rates && externallyChanged(rates, current)) {
      relinquish();
      return;
    }
    if (applyPlaybackRate(restoration.rate)) restoration.requested = true;
    if (pageWindow.performance.now() >= restoration.until) {
      log.warn('Adaptive Speed could not confirm normal playback speed.');
      relinquish();
    }
  };
  const interrupt = (): void => {
    policy.reset(true);
    progress.position = NaN;
    progress.sampleAt = 0;
    progress.resumeAt = pageWindow.performance.now() + 1_000;
    const current = ownership;
    if (!current) return;
    const target = lifetime.signal.aborted ? 1 : neutralRate;
    if (!current.restoration || current.restoration.rate !== target) {
      current.restoration = {
        rate: target,
        until: pageWindow.performance.now() + 3_000,
        requested: false,
        retiringRates: [
          ...new Set([1, target, current.rate, current.priorRate, ...(current.restoration?.retiringRates ?? [])]),
        ],
      };
      current.priorRate = current.rate;
      current.rate = 1;
    }
    restore();
  };
  const rebuffer = (): void => {
    try {
      if (
        lifetime.signal.aborted ||
        video.ownerDocument.hidden ||
        video.seeking ||
        !options.canRun() ||
        !stillAttached() ||
        player.getDuration() !== Infinity
      ) {
        cancelRecovery();
        policy.recover();
        return;
      }
      const paused = nativePaused();
      if (paused === true) {
        cancelRecovery();
        policy.recover();
        return;
      }
      const observation = readSample(pageWindow.performance.now());
      if (observation) {
        policy.observe(observation);
        const confirm = policy.recover(observation.at);
        if (confirm && !progress.recovery && paused === false) {
          progress.recovery = {
            end: video.currentTime + readVideoBuffer(video),
            confirm,
            startedAt: observation.at,
            // Progress events can lag the first media append during native refill.
            timer: pageWindow.setInterval(delivery, 50),
          };
        }
      } else policy.recover();
    } catch {
      policy.recover();
    } finally {
      interrupt();
    }
  };

  const eligible = (): boolean =>
    !lifetime.signal.aborted &&
    options.canRun() &&
    video.isConnected &&
    !video.ownerDocument.hidden &&
    !video.paused &&
    !video.ended &&
    !video.seeking &&
    !video.error &&
    video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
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
      if (!eligible() || pageWindow.performance.now() - progress.advancedAt > 750) {
        interrupt();
        return;
      }
      const observation = readSample(pageWindow.performance.now());
      if (!observation) {
        interrupt();
        return;
      }
      policy.observe(observation);
      if (!policy.hasSafetyBuffer(observation.buffer)) {
        interrupt();
        return;
      }
      const rates = observedRates();
      if (!rates) interrupt();
      else if (externallyChanged(rates, current)) relinquish();
      else if (pendingRateIsUnsafe(current, rates, observation)) interrupt();
      else if (
        !rates.every((observed) => matches(observed, current.rate)) &&
        pageWindow.performance.now() - current.commandAt > 750
      ) {
        interrupt();
      } else if (
        rates.every((observed) => matches(observed, current.rate)) &&
        !policy.isBufferSafe(observation.buffer, observation.at, Math.max(current.rate, ...rates))
      ) {
        sample();
      }
    } catch {
      interrupt();
    }
  };

  const acquire = (): RateOwnership => {
    const lease = rateOwners.get(video);
    const current: RateOwnership = {
      rate: 1,
      priorRate: 1,
      commandAt: 0,
      originalPitch: lease?.active ? lease.pitch : video.preservesPitch,
      heartbeat: 0,
      restoration: null,
    };
    ownership = current;
    current.heartbeat = pageWindow.setInterval(checkSafety, 250);
    return current;
  };
  const sample = (fromTimeUpdate = false): void => {
    const now = pageWindow.performance.now();
    try {
      if (!eligible()) {
        interrupt();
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
      const { position, latency, buffer } = observation;
      policy.observe(observation);
      if (ownership?.restoration) {
        restore();
        return;
      }
      // Heartbeat samples must not renew the missing-media-event deadline.
      if (fromTimeUpdate) {
        const advanced = position > progress.position + 0.001;
        if (advanced || Number.isNaN(progress.position)) progress.advancedAt = now;
        if (!advanced && !current) progress.resumeAt = now + 1_000;
        progress.position = position;
      }
      const safeBuffer = policy.hasSafetyBuffer(buffer);
      if (!safeBuffer || (progress.sampleAt && now - progress.sampleAt > 1_000)) {
        interrupt();
        if (!ownership && !safeBuffer && latency <= policy.target) options.onTarget?.();
        return;
      }
      if (current && pendingRateIsUnsafe(current, rates, observation)) {
        interrupt();
        return;
      }
      if (now < progress.resumeAt || now - progress.sampleAt < 150) return;
      progress.sampleAt = now;
      const nextRate = policy.sample(observation, current?.rate ?? 1, options.strength());
      if (nextRate === 1) {
        if (current) interrupt();
        if (latency <= policy.target) options.onTarget?.();
        return;
      }
      if (nextRate === null || (current && !rates.every((observed) => matches(observed, current.rate)))) return;
      if (Math.abs(nextRate - (current?.rate ?? 1)) < 0.001) return;
      const active = current ?? acquire();
      if (!current) video.preservesPitch = true;
      active.priorRate = active.rate;
      active.rate = nextRate;
      active.commandAt = now;
      if (!applyPlaybackRate(active.rate)) interrupt();
    } catch {
      interrupt();
    }
  };

  const suspend = (): void => {
    cancelRecovery();
    interrupt();
  };
  const pause = (): void => {
    if (nativePaused() !== false) cancelRecovery();
    interrupt();
  };
  const delivery = (): void => {
    const pending = progress.recovery;
    if (!pending) return;
    try {
      if (
        lifetime.signal.aborted ||
        video.ownerDocument.hidden ||
        video.seeking ||
        !options.canRun() ||
        !video.isConnected ||
        video.ended ||
        video.error ||
        nativePaused() !== false ||
        player.getHTMLVideoElement() !== video ||
        player.getDuration() !== Infinity
      ) {
        cancelRecovery();
        return;
      }
      const end = video.currentTime + readVideoBuffer(video);
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && end > pending.end + 0.02) {
        cancelRecovery();
        pending.confirm(pageWindow.performance.now());
      } else if (pageWindow.performance.now() - pending.startedAt >= 15_000) {
        pageWindow.clearInterval(pending.timer);
        pending.timer = 0;
      }
    } catch {
      cancelRecovery();
    }
  };
  for (const event of ['canplay', 'progress']) {
    video.addEventListener(event, delivery, { signal: lifetime.signal, passive: true });
  }
  for (const event of ['play', 'playing']) {
    video.addEventListener(event, cancelRecovery, { signal: lifetime.signal, passive: true });
  }
  video.addEventListener('timeupdate', () => sample(true), { signal: lifetime.signal, passive: true });
  for (const event of ['waiting', 'stalled']) {
    video.addEventListener(event, rebuffer, { signal: lifetime.signal, passive: true });
  }
  video.addEventListener('pause', pause, { signal: lifetime.signal, passive: true });
  for (const event of ['seeking', 'emptied', 'loadstart', 'ended', 'error']) {
    video.addEventListener(event, suspend, { signal: lifetime.signal, passive: true });
  }
  video.ownerDocument.addEventListener('visibilitychange', suspend, { signal: lifetime.signal });
  pageWindow.addEventListener('pagehide', suspend, { signal: lifetime.signal });
  try {
    for (const [event, listener] of Object.entries({
      PlayerRebuffering: rebuffer,
      Seeking: suspend,
      Paused: pause,
      Ended: suspend,
      PlayerError: suspend,
      Ready: suspend,
      Playing: cancelRecovery,
    })) {
      player.addEventListener(event, listener);
      nativeListeners.set(event, listener);
    }
  } catch {
    interrupt();
  }

  return {
    interrupt: suspend,
    dispose: (): void => {
      if (rateOwners.get(video)?.owner === lifetime.signal) {
        if (!ownership && neutralRate !== 1 && video.playbackRate === neutralRate && stillAttached()) acquire();
        else if (!ownership) rateOwners.delete(video);
      }
      cancelRecovery();
      lifetime.abort();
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
