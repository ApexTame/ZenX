import { getKickRoute } from '~/common/kickRoute';
import type { AdaptiveSpeedMode } from '~/modules/adaptive-speed/adaptiveSpeed';
import { createAdaptiveSpeedEngine } from '~/modules/adaptive-speed/adaptiveSpeedEngine';
import { readAdaptiveSpeedSample } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import type { AdaptiveSpeedPlayer } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import { isRefreshingStream } from '~/modules/refresh-stream/refreshStreamState';

const sampleInterval = 250;
const backgroundSampleInterval = 1_000;
const rateTolerance = 0.002;

export function createAdaptiveSpeedSession(video: HTMLVideoElement, player: AdaptiveSpeedPlayer, pageWindow: Window) {
  const pageDocument = video.ownerDocument;
  const engine = createAdaptiveSpeedEngine();
  const listeners = new AbortController();
  let previousRate = video.playbackRate;
  try {
    const rate = player.getPlaybackRate();
    if (Number.isFinite(rate) && rate > 0) previousRate = rate;
  } catch {
    // Use the media element's rate if the player has already been released.
  }
  const previousPitch = video.preservesPitch;
  let ownedRate: number | null = null;
  let mode: AdaptiveSpeedMode = 'adaptive';
  let strength = 1;
  let timer = 0;
  let lastSampleAt: number | null = null;
  let released = false;
  let hasPlayed = false;
  let previousPosition = video.currentTime;
  const getSampleInterval = (): number => (pageDocument.hidden ? backgroundSampleInterval : sampleInterval);

  const setRate = (rate: number): void => {
    if (isRefreshingStream(video)) return;
    try {
      if (player.getHTMLVideoElement() !== video) return;
      if (
        Math.abs(video.playbackRate - rate) <= rateTolerance &&
        Math.abs(player.getPlaybackRate() - rate) <= rateTolerance
      )
        return;
      player.setPlaybackRate(rate);
      ownedRate = rate;
    } catch {
      // Source changes can invalidate the player before its subscription cleans up.
      engine.reset();
    }
  };

  const ownsRate = (): boolean => {
    if (ownedRate === null) return false;
    try {
      return (
        player.getHTMLVideoElement() === video &&
        Math.abs(video.playbackRate - ownedRate) <= rateTolerance &&
        Math.abs(player.getPlaybackRate() - ownedRate) <= rateTolerance
      );
    } catch {
      return false;
    }
  };

  const restoreRate = (): void => {
    if (ownsRate()) setRate(previousRate);
    ownedRate = null;
  };

  const stopSampling = (): void => {
    pageWindow.clearInterval(timer);
    timer = 0;
    lastSampleAt = null;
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
    lastSampleAt = null;
    if (mode === 'adaptive' && ownsRate()) setRate(1);
  };
  const onBuffering = (): void => {
    if (mode !== 'adaptive') return;
    if (hasPlayed) engine.recover();
    else engine.reset();
    lastSampleAt = null;
    if (ownsRate()) setRate(1);
  };

  const sample = (): void => {
    if (released) return;
    if (isRefreshingStream(video)) {
      engine.reset();
      lastSampleAt = null;
      return;
    }
    if (!video.isConnected || !isLive()) {
      stopSampling();
      restoreRate();
      return;
    }
    if (mode !== 'adaptive') {
      setRate(Number(mode));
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
    if (lastSampleAt !== null && now - lastSampleAt < interval - 5) return;
    const elapsed = lastSampleAt === null ? sampleInterval / 1000 : Math.min(0.5, (now - lastSampleAt) / 1000);
    lastSampleAt = now;
    const data = readAdaptiveSpeedSample(video, player);
    if (!data) {
      recover();
      return;
    }
    if (data.position > previousPosition + 0.01) hasPlayed = true;
    previousPosition = data.position;
    const target = engine.decide(data, now, strength);
    // Acceleration is gradual. Releasing catch-up or protecting the buffer is immediate.
    const rate = Math.min(
      target,
      pageDocument.hidden ? 1.08 : Infinity,
      Math.max(1, video.playbackRate) + elapsed * 0.06 * strength,
    );
    setRate(Math.round(rate * 1000) / 1000);
  };

  const refresh = (): void => {
    sample();
    if (!released && mode === 'adaptive' && !video.paused && !video.ended && isLive() && !timer) {
      timer = pageWindow.setInterval(sample, getSampleInterval());
    }
  };
  const suspend = (): void => {
    stopSampling();
    recover();
  };
  const onSourceChange = (): void => {
    hasPlayed = false;
    previousPosition = video.currentTime;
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
      mode = nextMode;
      strength = nextStrength;
      refresh();
    },
    release(): void {
      if (released) return;
      released = true;
      stopSampling();
      listeners.abort();
      restoreRate();
      if (video.preservesPitch) video.preservesPitch = previousPitch;
    },
  };
}
