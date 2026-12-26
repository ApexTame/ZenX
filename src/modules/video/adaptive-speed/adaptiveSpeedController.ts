import { log } from '~/lib/logger';
import { createAdaptiveSpeedPolicy } from '~/modules/video/adaptive-speed/adaptiveSpeedPolicy';
import type { AdaptiveSpeedPlayer } from '~/modules/video/adaptive-speed/adaptiveSpeedPlayer';
import type { AdaptiveSpeedSample } from '~/modules/video/adaptive-speed/adaptiveSpeedPolicy';

interface ControllerOptions {
  strength: () => number;
  canRun: () => boolean;
  onTarget?: () => void;
}

interface Ownership {
  rate: number;
  priorRate: number;
  commandAt: number;
  originalPitch: boolean;
  watchdog: number;
  restoring: {
    rate: number;
    until: number;
    settleAfter: number;
    nextAttemptAt: number;
    requested: boolean;
    warned: boolean;
    allowed: number[];
  } | null;
}

const rateMatches = (a: number, b: number): boolean => Math.abs(a - b) < 0.003;
const bufferIsSafe = (buffer: number, rate: number): boolean => buffer > 0.38 + Math.max(0, rate - 1) * 0.55;

function readPlayableBuffer(video: HTMLVideoElement): number {
  for (let i = 0; i < video.buffered.length; i += 1) {
    if (video.buffered.start(i) <= video.currentTime && video.buffered.end(i) > video.currentTime) {
      return video.buffered.end(i) - video.currentTime;
    }
  }
  return 0;
}

export function createAdaptiveSpeedController(
  video: HTMLVideoElement,
  player: AdaptiveSpeedPlayer,
  options: ControllerOptions,
): { interrupt: () => void; dispose: () => void } {
  const win = video.ownerDocument.defaultView;
  if (!win) return { interrupt: (): void => undefined, dispose: (): void => undefined };

  // Gecko 157-162 switches audio paths at exact 1x (Bug 2091071). Keep the next
  // float32 above 1 between corrections; explicit handoffs still restore exact 1x.
  const restingRate =
    !options.onTarget && /\bFirefox\/(?:15[7-9]|16[0-2])\./u.test(win.navigator?.userAgent ?? '')
      ? Math.fround(1 + 2 ** -23)
      : 1;

  const matchesExpected = (observed: number, expected: number): boolean =>
    restingRate !== 1 && (expected === 1 || expected === restingRate || observed === 1 || observed === restingRate)
      ? observed === expected
      : rateMatches(observed, expected);

  const policy = createAdaptiveSpeedPolicy();
  const lifetime = new AbortController();
  const playerListeners = new Map<string, () => void>();
  const state = {
    ownership: null as Ownership | null,
    sampleAt: 0,
    advancedAt: 0,
    position: NaN,
    resumeAt: 0,
  };

  const readRates = (): [number, number] | null => {
    try {
      return [player.getPlaybackRate(), video.playbackRate];
    } catch {
      return null;
    }
  };

  const setRate = (rate: number): boolean => {
    try {
      player.setPlaybackRate(rate);
      return true;
    } catch {
      return false;
    }
  };

  const stillAttached = (): boolean => {
    if (!video.isConnected) return false;
    try {
      return player.getHTMLVideoElement() === video;
    } catch {
      return true;
    }
  };

  const externallyChanged = (rates: [number, number], own: Ownership): boolean => {
    const allowed = own.restoring?.allowed ?? [own.rate, own.priorRate];
    return rates.some((observed) => !allowed.some((expected) => matchesExpected(observed, expected)));
  };

  const relinquish = (): void => {
    const own = state.ownership;
    state.ownership = null;
    if (!own) return;
    win.clearInterval(own.watchdog);
    video.preservesPitch = own.originalPitch;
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

  const readSample = (at: number): AdaptiveSpeedSample | null => {
    const playable = readPlayableBuffer(video);
    const position = player.getPosition();
    const buffer = Math.min(playable, player.getBufferDuration());
    const bufferEnd = video.currentTime + playable;
    if (
      !Number.isFinite(position) ||
      position < 0 ||
      !Number.isFinite(buffer) ||
      buffer < 0 ||
      !Number.isFinite(bufferEnd) ||
      bufferEnd < 0
    ) {
      return null;
    }
    return { at, position, buffer, bufferEnd };
  };

  const stepRestore = (): void => {
    const own = state.ownership;
    const restoring = own?.restoring;
    if (!own || !restoring) return;
    const now = win.performance.now();
    if ((lifetime.signal.aborted && now >= restoring.until) || !stillAttached()) {
      relinquish();
      return;
    }
    const rates = readRates();
    if (restoring.requested && rates?.every((r) => matchesExpected(r, restoring.rate))) {
      if (now < restoring.settleAfter) return;
      if (restoring.rate === 1) {
        relinquish();
      } else {
        win.clearInterval(own.watchdog);
        own.watchdog = 0;
        own.priorRate = own.rate;
        own.restoring = null;
      }
      return;
    }
    if (rates && externallyChanged(rates, own)) {
      relinquish();
      return;
    }
    if (now < restoring.nextAttemptAt) return;
    if (setRate(restoring.rate)) restoring.requested = true;
    restoring.nextAttemptAt = now + (now < restoring.until ? 250 : 1_000);
    if (now >= restoring.until && !restoring.warned) {
      restoring.warned = true;
      log.warn('Adaptive Speed is retrying normal playback speed.');
    }
  };

  const stopCorrection = (rate: number): void => {
    state.position = NaN;
    state.sampleAt = 0;
    state.resumeAt = win.performance.now() + 750;
    const own = state.ownership;
    if (!own) return;
    if (rate !== 1 && own.restoring?.rate === 1) return;
    if (own.rate === rate && !own.watchdog) return;
    if (own.restoring?.rate !== rate) {
      const rates = readRates();
      const pending = !rates?.every((r) => matchesExpected(r, own.rate));
      const now = win.performance.now();
      own.restoring = {
        rate,
        until: now + 3_000,
        settleAfter: now + (pending ? 1_000 : 0),
        nextAttemptAt: 0,
        requested: false,
        warned: false,
        allowed: [rate, own.rate, own.priorRate, ...(own.restoring?.allowed ?? [])],
      };
      own.priorRate = own.rate;
      own.rate = rate;
    }
    if (!own.watchdog) own.watchdog = win.setInterval(watchdogTick, 250);
    stepRestore();
  };

  const interrupt = (): void => {
    policy.interrupt();
    stopCorrection(1);
  };

  const rebuffer = (): void => {
    policy.rebuffer(win.performance.now());
    stopCorrection(restingRate);
  };

  const watchdogTick = (): void => {
    const own = state.ownership;
    if (!own) return;
    if (own.restoring) {
      stepRestore();
      return;
    }
    try {
      const rates = readRates();
      if (!canControl()) {
        interrupt();
        return;
      }
      const peakRate = rates ? Math.max(own.rate, rates[0], rates[1]) : own.rate;
      const now = win.performance.now();
      if (
        video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
        now - state.advancedAt > 750 ||
        (peakRate > 1.005 && !bufferIsSafe(Math.min(readPlayableBuffer(video), player.getBufferDuration()), peakRate))
      ) {
        stopCorrection(restingRate);
        return;
      }
      if (!rates) interrupt();
      else if (externallyChanged(rates, own)) relinquish();
      else if (!rates.every((r) => matchesExpected(r, own.rate)) && now - own.commandAt > 750) {
        stopCorrection(restingRate);
      }
    } catch {
      interrupt();
    }
  };

  const onTimeUpdate = (): void => {
    const now = win.performance.now();
    try {
      if (!canControl()) {
        interrupt();
        return;
      }
      if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
        stopCorrection(restingRate);
        return;
      }
      const own = state.ownership;
      const rates = readRates();
      if (!rates || !Number.isFinite(rates[0]) || !Number.isFinite(rates[1])) {
        interrupt();
        return;
      }
      if (own ? externallyChanged(rates, own) : !rates.every((r) => rateMatches(r, 1))) {
        relinquish();
        return;
      }
      if (own?.restoring) {
        stepRestore();
        return;
      }
      const sample = readSample(now);
      if (!sample) {
        interrupt();
        return;
      }
      if (sample.position > state.position + 0.001 || Number.isNaN(state.position)) state.advancedAt = now;
      state.position = sample.position;

      const activeRate = own && own.rate !== restingRate ? own.rate : 1;
      const peakRate = Math.max(activeRate, rates[0], rates[1]);
      if (
        (peakRate > 1.005 && !bufferIsSafe(sample.buffer, peakRate)) ||
        (state.sampleAt && now - state.sampleAt > 1_000)
      ) {
        stopCorrection(restingRate);
        return;
      }
      if (now < state.resumeAt || now - state.sampleAt < 150) return;
      state.sampleAt = now;

      const strength = options.strength();
      const { rate: nextRate, atTarget } = policy.step(sample, activeRate, strength);
      if (nextRate === null) return;
      if (nextRate === 1) {
        if (own && own.rate !== restingRate) stopCorrection(restingRate);
        if (atTarget) options.onTarget?.();
        return;
      }
      if (own && !rates.every((r) => matchesExpected(r, own.rate))) {
        if (nextRate < own.rate) stopCorrection(restingRate);
        return;
      }
      // A ceiling between 0.02x steps can require a final 0.01x adjustment.
      if (nextRate === activeRate || (Math.abs(nextRate - activeRate) < 0.015 && nextRate !== strength)) return;

      const active = own ?? {
        rate: 1,
        priorRate: 1,
        commandAt: 0,
        originalPitch: video.preservesPitch,
        watchdog: 0,
        restoring: null,
      };
      if (!own) {
        video.preservesPitch = true;
        state.ownership = active;
      }
      if (!active.watchdog) active.watchdog = win.setInterval(watchdogTick, 250);
      active.priorRate = active.rate;
      active.rate = nextRate;
      active.commandAt = now;
      if (!setRate(active.rate)) interrupt();
    } catch {
      interrupt();
    }
  };

  video.addEventListener('timeupdate', onTimeUpdate, { signal: lifetime.signal, passive: true });
  for (const event of ['waiting', 'stalled']) {
    video.addEventListener(event, rebuffer, { signal: lifetime.signal, passive: true });
  }
  for (const event of ['pause', 'seeking', 'emptied', 'loadstart', 'ended', 'error']) {
    video.addEventListener(event, interrupt, { signal: lifetime.signal, passive: true });
  }
  video.ownerDocument.addEventListener('visibilitychange', interrupt, { signal: lifetime.signal });
  win.addEventListener('pagehide', interrupt, { signal: lifetime.signal });
  try {
    for (const event of ['PlayerRebuffering', 'Seeking', 'Paused', 'Ended', 'PlayerError', 'Ready']) {
      const listener = event === 'PlayerRebuffering' ? rebuffer : interrupt;
      player.addEventListener(event, listener);
      playerListeners.set(event, listener);
    }
  } catch {
    interrupt();
  }

  return {
    interrupt,
    dispose: (): void => {
      lifetime.abort();
      for (const [event, listener] of playerListeners) {
        try {
          player.removeEventListener(event, listener);
        } catch {
          continue;
        }
      }
      playerListeners.clear();
      interrupt();
    },
  };
}
