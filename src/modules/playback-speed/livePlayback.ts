import { asRecord } from '~/common/objects';
import { log } from '~/lib/logger';
import { AdaptiveSpeedEngine } from '~/modules/playback-speed/adaptiveSpeedEngine';
import { isRefreshingStream, streamRefreshEvent } from '~/modules/refresh-stream/refreshStreamState';
import type { PlaybackPreferences } from '~/modules/playback-speed/playbackPreferences';

export interface LivePlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getDuration: () => number;
  getLiveLatency: () => number;
  getBufferDuration: () => number;
}

export function isLivePlayer(value: unknown): value is LivePlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    ['getHTMLVideoElement', 'getDuration', 'getLiveLatency', 'getBufferDuration'].every(
      (method) => typeof player[method] === 'function',
    )
  );
}

function readPlayerNumber(read: () => number): number | null {
  try {
    const value = read();
    return Number.isFinite(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
}

function availableVideo(video: HTMLVideoElement): number {
  for (let range = 0; range < video.buffered.length; range += 1) {
    if (video.buffered.start(range) <= video.currentTime && video.currentTime < video.buffered.end(range)) {
      return video.buffered.end(range) - video.currentTime;
    }
  }
  return 0;
}

export function manageLivePlayback(video: HTMLVideoElement, player: LivePlayer, preferences: PlaybackPreferences) {
  const lifetime = new AbortController();
  const engine = new AdaptiveSpeedEngine();
  const pitch = video.preservesPitch;
  let mode = preferences.mode;
  let strength = preferences.strength;
  let lastSampleAt = 0;
  let ownedRate: number | null = null;
  engine.setStrength(strength);
  video.preservesPitch = true;

  const applyRate = (rate: number): void => {
    ownedRate = rate;
    if (Math.abs(video.playbackRate - rate) > 0.002) video.playbackRate = rate;
  };

  const restoreNormalSpeed = (): void => {
    if (
      ownedRate !== null &&
      Math.abs(video.playbackRate - ownedRate) <= 0.002 &&
      Math.abs(video.playbackRate - 1) > 0.002
    )
      video.playbackRate = 1;
    ownedRate = null;
    engine.reset();
    lastSampleAt = 0;
  };

  const recoverPlayback = (): void => {
    if (preferences.mode !== 'adaptive') return;
    applyRate(1);
    engine.recover();
    lastSampleAt = 0;
  };

  const update = (): void => {
    if (lifetime.signal.aborted) return;
    try {
      if (!video.isConnected || player.getHTMLVideoElement() !== video || player.getDuration() !== Infinity) {
        restoreNormalSpeed();
        return;
      }
      if (isRefreshingStream(video)) return;
      if (mode !== preferences.mode || strength !== preferences.strength) {
        if (mode !== preferences.mode && preferences.mode === 'adaptive') restoreNormalSpeed();
        mode = preferences.mode;
        strength = preferences.strength;
        engine.setStrength(strength);
        engine.reset();
        lastSampleAt = 0;
      }
      if (video.paused) {
        if (mode === 'adaptive') recoverPlayback();
        else restoreNormalSpeed();
        return;
      }
      if (mode !== 'adaptive') {
        engine.reset();
        applyRate(Number(mode));
        return;
      }
      if (video.seeking || video.ended || video.error || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
        recoverPlayback();
        return;
      }
      const now = performance.now();
      if (now - lastSampleAt < 500) return;
      const elapsed = lastSampleAt ? (now - lastSampleAt) / 1_000 : 0.5;
      lastSampleAt = now;
      const sample = {
        bufferSeconds: readPlayerNumber(() => player.getBufferDuration()) ?? availableVideo(video),
        liveLatencySeconds: readPlayerNumber(() => player.getLiveLatency()),
      };
      const decision = engine.decide(sample, elapsed);
      if (decision.phaseChanged) {
        log.debug('Adaptive Speed state changed', {
          phase: decision.phase,
          bufferSeconds: Math.round(sample.bufferSeconds * 100) / 100,
          liveLatencySeconds:
            sample.liveLatencySeconds === null ? null : Math.round(sample.liveLatencySeconds * 100) / 100,
          playbackRate: decision.playbackRate,
        });
      }
      if (decision.phase === 'protecting') applyRate(1);
      else applyRate(Math.min(decision.playbackRate, video.playbackRate + 0.02 * Math.min(elapsed, 1)));
    } catch {
      restoreNormalSpeed();
    }
  };

  const refreshStarted = (): void => restoreNormalSpeed();
  for (const event of ['timeupdate', 'progress', 'canplay', 'playing'])
    video.addEventListener(event, update, { signal: lifetime.signal });
  for (const event of ['waiting', 'stalled', 'seeking', 'emptied'])
    video.addEventListener(event, recoverPlayback, { signal: lifetime.signal });
  video.addEventListener(streamRefreshEvent, refreshStarted, { signal: lifetime.signal });
  video.ownerDocument.defaultView?.addEventListener('pagehide', restoreNormalSpeed, { signal: lifetime.signal });
  const heartbeat = video.ownerDocument.defaultView?.setInterval(update, 500);
  update();
  return {
    update,
    dispose(): void {
      lifetime.abort();
      video.ownerDocument.defaultView?.clearInterval(heartbeat);
      try {
        restoreNormalSpeed();
      } finally {
        video.preservesPitch = pitch;
      }
    },
  };
}
