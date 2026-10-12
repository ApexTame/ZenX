import { getKickRoute } from '~/common/kickRoute';
import type { AdaptiveSpeedMode } from '~/modules/adaptive-speed/adaptiveSpeed';
import { createAdaptiveSpeedEngine } from '~/modules/adaptive-speed/adaptiveSpeedEngine';
import { readAdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import type { AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import { isRefreshingStream } from '~/modules/refresh-stream/refreshStreamState';

const policy = {
  sampleInterval: 250,
  backgroundSampleInterval: 1_000,
  rateTolerance: 0.002,
  adaptiveRateStep: 0.01,
};

interface SessionState {
  previousRate: number;
  previousPitch: boolean;
  ownedRate: number | null;
  mode: AdaptiveSpeedMode;
  strength: number;
  timer: number;
  lastSampleAt: number | null;
  rampedRate: number;
  released: boolean;
  hasPlayed: boolean;
  previousPosition: number;
}

export function createAdaptiveSpeedSession(video: HTMLVideoElement, player: AdaptiveSpeedPlayer, pageWindow: Window) {
  const pageDocument = video.ownerDocument;
  const engine = createAdaptiveSpeedEngine();
  const listeners = new AbortController();
  const state: SessionState = {
    previousRate: video.playbackRate,
    previousPitch: video.preservesPitch,
    ownedRate: null,
    mode: 'adaptive',
    strength: 1,
    timer: 0,
    lastSampleAt: null,
    rampedRate: 1,
    released: false,
    hasPlayed: false,
    previousPosition: video.currentTime,
  };
  try {
    const rate = player.getPlaybackRate();
    if (Number.isFinite(rate) && rate > 0) state.previousRate = rate;
  } catch {
    // Use the media element's rate if the player has already been released.
  }
  const getSampleInterval = (): number =>
    pageDocument.hidden ? policy.backgroundSampleInterval : policy.sampleInterval;

  const setRate = (rate: number): void => {
    if (isRefreshingStream(video)) return;
    try {
      if (player.getHTMLVideoElement() !== video) return;
      if (
        Math.abs(video.playbackRate - rate) <= policy.rateTolerance &&
        Math.abs(player.getPlaybackRate() - rate) <= policy.rateTolerance
      )
        return;
      // IVS round-trips rates through a float32 worker. Match that precision
      // so one update does not change the media rate twice.
      const nativeRate = Math.fround(rate);
      player.setPlaybackRate(nativeRate);
      state.ownedRate = nativeRate;
    } catch {
      // Source changes can invalidate the player before its subscription cleans up.
      engine.reset();
    }
  };

  const ownsRate = (): boolean => {
    if (state.ownedRate === null) return false;
    try {
      return (
        player.getHTMLVideoElement() === video &&
        Math.abs(video.playbackRate - state.ownedRate) <= policy.rateTolerance &&
        Math.abs(player.getPlaybackRate() - state.ownedRate) <= policy.rateTolerance
      );
    } catch {
      return false;
    }
  };

  const restoreRate = (): void => {
    if (ownsRate()) setRate(state.previousRate);
    state.ownedRate = null;
  };

  const stopSampling = (): void => {
    pageWindow.clearInterval(state.timer);
    state.timer = 0;
    state.lastSampleAt = null;
    state.rampedRate = 1;
    engine.reset();
  };

  const isLive = (): boolean => {
    const route = getKickRoute(
      pageDocument.location.pathname,
      pageDocument.location.search,
      pageDocument.location.hostname,
    );
    try {
      return route.kind === 'channel' && player.getHTMLVideoElement() === video && player.getDuration() === Infinity;
    } catch {
      return false;
    }
  };

  const recover = (): void => {
    engine.reset();
    state.lastSampleAt = null;
    state.rampedRate = 1;
    if (state.mode === 'adaptive' && ownsRate()) setRate(1);
  };
  const onBuffering = (): void => {
    if (state.mode !== 'adaptive') return;
    if (state.hasPlayed) engine.recover();
    else engine.reset();
    state.lastSampleAt = null;
    state.rampedRate = 1;
    if (ownsRate()) setRate(1);
  };

  const sample = (): void => {
    if (state.released) return;
    if (isRefreshingStream(video)) {
      engine.reset();
      state.lastSampleAt = null;
      state.rampedRate = 1;
      return;
    }
    if (!video.isConnected || !isLive()) {
      stopSampling();
      restoreRate();
      return;
    }
    if (state.mode !== 'adaptive') {
      setRate(Number(state.mode));
      return;
    }
    if (video.paused || video.ended) {
      stopSampling();
      recover();
      return;
    }
    if (video.seeking || video.error) {
      recover();
      return;
    }
    if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
      onBuffering();
      return;
    }
    const now = pageWindow.performance.now();
    const interval = getSampleInterval();
    if (state.lastSampleAt !== null && now - state.lastSampleAt < interval - 5) return;
    const elapsed =
      state.lastSampleAt === null ? policy.sampleInterval / 1000 : Math.min(0.5, (now - state.lastSampleAt) / 1000);
    state.lastSampleAt = now;
    const data = readAdaptiveSpeedSample(video, player);
    if (!data) {
      recover();
      return;
    }
    if (data.position > state.previousPosition + 0.01) state.hasPlayed = true;
    state.previousPosition = data.position;
    const target = engine.decide(data, now, state.strength);
    // Acceleration is gradual. Releasing catch-up or protecting the buffer is immediate.
    state.rampedRate = Math.min(
      target,
      pageDocument.hidden ? 1.08 : Infinity,
      Math.max(1, state.rampedRate) + elapsed * 0.02 * state.strength,
    );
    // Accumulate the ramp between writes instead of changing the rate for every
    // sample. Round down to retain the engine's buffer safety limit.
    const rate = Math.floor((state.rampedRate + Number.EPSILON) / policy.adaptiveRateStep) * policy.adaptiveRateStep;
    setRate(rate);
  };

  const refresh = (): void => {
    sample();
    if (!state.released && state.mode === 'adaptive' && !video.paused && !video.ended && isLive() && !state.timer) {
      state.timer = pageWindow.setInterval(sample, getSampleInterval());
    }
  };
  const suspend = (): void => {
    stopSampling();
    recover();
  };
  const onSourceChange = (): void => {
    state.hasPlayed = false;
    state.previousPosition = video.currentTime;
    suspend();
  };
  const onVisibilityChange = (): void => {
    stopSampling();
    recover();
    refresh();
  };

  for (const event of ['playing', 'canplay', 'progress', 'timeupdate', 'seeked', 'loadedmetadata']) {
    video.addEventListener(event, refresh, { signal: listeners.signal, passive: true });
  }
  video.addEventListener('waiting', onBuffering, { signal: listeners.signal, passive: true });
  video.addEventListener('stalled', recover, { signal: listeners.signal, passive: true });
  video.addEventListener('seeking', recover, { signal: listeners.signal, passive: true });
  for (const event of ['pause', 'ended', 'error']) {
    video.addEventListener(event, suspend, { signal: listeners.signal, passive: true });
  }
  for (const event of ['emptied', 'loadstart']) {
    video.addEventListener(event, onSourceChange, { signal: listeners.signal, passive: true });
  }
  pageDocument.addEventListener('visibilitychange', onVisibilityChange, { signal: listeners.signal });
  video.preservesPitch = true;

  return {
    configure(nextMode: AdaptiveSpeedMode, nextStrength: number): void {
      stopSampling();
      state.mode = nextMode;
      state.strength = nextStrength;
      refresh();
    },
    release(): void {
      if (state.released) return;
      state.released = true;
      stopSampling();
      listeners.abort();
      restoreRate();
      if (video.preservesPitch) video.preservesPitch = state.previousPitch;
    },
  };
}
