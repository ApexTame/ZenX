import { log } from '~/lib/logger';
import { getKickRoute, getKickRouteKey } from '~/common/kickRoute';
import { createAdaptiveSpeedPolicy } from '~/modules/adaptive-speed/adaptiveSpeedPolicy';
import { getAdaptiveSpeedTarget } from '~/modules/adaptive-speed/adaptiveSpeedTarget';
import type { AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';

interface ControllerOptions {
  streamKey?: string;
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
    until: number;
    requested: boolean;
    retiringRates: number[];
  } | null;
}

const matches = (first: number, second: number): boolean => Math.abs(first - second) < 0.003;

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
  const location = video.ownerDocument.location;
  const streamKey =
    options.streamKey ?? getKickRouteKey(getKickRoute(location.pathname, location.search, location.hostname));
  const policy = createAdaptiveSpeedPolicy(getAdaptiveSpeedTarget(player, streamKey));
  const lifetime = new AbortController();
  const nativeListeners = new Map<string, () => void>();
  let ownership: RateOwnership | null = null;
  const progress = {
    sampleAt: 0,
    advancedAt: 0,
    position: NaN,
    resumeAt: 0,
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
      player.setPlaybackRate(Math.fround(rate));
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

  const restore = (): void => {
    const current = ownership;
    const restoration = current?.restoration;
    if (!current || !restoration) return;
    if (!stillAttached()) {
      relinquish();
      return;
    }
    const rates = observedRates();
    if (restoration.requested && rates?.every((observed) => matches(observed, 1))) {
      relinquish();
      return;
    }
    if (rates && externallyChanged(rates, current)) {
      relinquish();
      return;
    }
    if (applyPlaybackRate(1)) restoration.requested = true;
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
    if (!current.restoration) {
      current.restoration = {
        until: pageWindow.performance.now() + 3_000,
        requested: false,
        retiringRates: [1, current.rate, current.priorRate],
      };
      current.priorRate = current.rate;
      current.rate = 1;
    }
    restore();
  };
  const rebuffer = (): void => {
    try {
      if (
        !lifetime.signal.aborted &&
        options.canRun() &&
        !video.ownerDocument.hidden &&
        !video.seeking &&
        stillAttached()
      ) {
        policy.recover(pageWindow.performance.now(), Math.min(readVideoBuffer(video), player.getBufferDuration()));
      }
    } catch {
      return;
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
      if (
        !eligible() ||
        pageWindow.performance.now() - progress.advancedAt > 750 ||
        Math.min(readVideoBuffer(video), player.getBufferDuration()) <= 0.35
      ) {
        interrupt();
        return;
      }
      const rates = observedRates();
      if (!rates) interrupt();
      else if (externallyChanged(rates, current)) relinquish();
      else if (
        !rates.every((observed) => matches(observed, current.rate)) &&
        pageWindow.performance.now() - current.commandAt > 750
      ) {
        interrupt();
      }
    } catch {
      interrupt();
    }
  };

  const sample = (): void => {
    const now = pageWindow.performance.now();
    try {
      if (!eligible()) {
        interrupt();
        return;
      }
      if (ownership?.restoration) {
        restore();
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
      const position = player.getPosition();
      const latency = player.getLiveLatency();
      const buffer = Math.min(readVideoBuffer(video), player.getBufferDuration());
      if (![position, latency, buffer, ...rates].every(Number.isFinite) || position < 0 || latency < 0 || buffer < 0) {
        interrupt();
        return;
      }
      const advanced = position > progress.position + 0.001;
      if (advanced || Number.isNaN(progress.position)) progress.advancedAt = now;
      if (!advanced && !current) progress.resumeAt = now + 1_000;
      progress.position = position;
      policy.observe({ at: now, position, latency, buffer }, current?.rate ?? 1);
      if (buffer <= 0.35 || (progress.sampleAt && now - progress.sampleAt > 1_000)) {
        interrupt();
        return;
      }
      if (now < progress.resumeAt || now - progress.sampleAt < 150) return;
      progress.sampleAt = now;
      const nextRate = policy.sample({ at: now, position, latency, buffer }, current?.rate ?? 1, options.strength());
      if (nextRate === 1) {
        if (current) interrupt();
        if (policy.atTarget) options.onTarget?.();
        return;
      }
      if (nextRate === null || (current && !rates.every((observed) => matches(observed, current.rate)))) return;
      if (Math.abs(nextRate - (current?.rate ?? 1)) < 0.001) return;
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
        active.heartbeat = pageWindow.setInterval(checkSafety, 250);
      }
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
