import { createCatchUpPolicy } from '~/modules/playback-speed/catchUpPolicy';
import { createNativePlaybackRate } from '~/modules/playback-speed/nativePlaybackRate';
import { playbackEvents, readPlayback } from '~/modules/playback-speed/player';
import type { PlaybackPlayer, PlaybackSample } from '~/modules/playback-speed/player';
import type { PlaybackMode } from '~/modules/playback-speed/playbackPreferences';
import { isRefreshingStream, streamRefreshEvent } from '~/modules/refresh-stream/refreshStreamState';

export function createPlaybackController(video: HTMLVideoElement, player: PlaybackPlayer, onLive?: () => void) {
  const lifetime = new AbortController();
  const rates = createNativePlaybackRate(video, player, Boolean(onLive));
  const policy = createCatchUpPolicy();
  let mode: PlaybackMode = 'adaptive';
  let strength = 1.25;
  let initial = true;
  let yielded = false;
  let liveSample: PlaybackSample | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const release = (): void => {
    cancel();
    rates.restore();
  };
  const suspend = (all = false): void => {
    cancel();
    policy.reset();
    liveSample = null;
    if (all || mode === 'adaptive') rates.restore();
  };
  const tick = (safetyOnly = false): void => {
    if (lifetime.signal.aborted || rates.writing) return;
    try {
      if (
        !video.isConnected ||
        player.getHTMLVideoElement() !== video ||
        player.getDuration() !== Infinity ||
        (!onLive && isRefreshingStream(video))
      )
        return suspend(true);
      const state = rates.poll();
      if (state.external) {
        yielded = true;
        suspend();
      }
      if (state.restoring) return rates.restore();
      if (yielded) {
        if (mode !== 'adaptive' || !state.neutral) return;
        yielded = false;
      }
      if (mode === 'adaptive' && (video.paused || video.seeking || video.ended || video.error || video.readyState < 3))
        return suspend();
      if (mode === 'adaptive' && initial && !state.neutral) {
        if (onLive) return;
        rates.write(1, true);
        rates.restore();
        return;
      }
      initial = false;
      if (mode !== 'adaptive') {
        if (!state.ready && state.pending) return;
        if (!state.ready && state.target !== null) return suspend(true);
        if (!safetyOnly) rates.write(Number(mode), false);
        return;
      }
      if (state.target === null && !state.neutral) {
        yielded = true;
        return suspend();
      }
      const sample = readPlayback(video, player);
      if (!sample) return suspend();
      if (onLive && state.neutral && sample.latency > 0 && sample.latency <= 0.95) {
        liveSample ??= sample;
        if (sample.time - liveSample.time >= 1000 && sample.position > liveSample.position) {
          onLive();
          return;
        }
      } else liveSample = null;
      const decision = policy.update(sample, {
        current: state.target ?? 1,
        active: state.active,
        maximum: strength,
        advance: !safetyOnly && state.ready,
      });
      if (decision.rate === 1) return release();
      if (!state.ready && !state.pending) return suspend(true);
      if (!state.ready && state.target !== null && decision.rate < state.target) return release();
      if (!rates.write(decision.rate, true)) {
        yielded = true;
        return suspend();
      }
      cancel();
      if (decision.deadline !== null)
        timer = setTimeout(() => tick(true), Math.max(0, decision.deadline - performance.now()));
    } catch {
      suspend(true);
    }
  };
  const sample = (): void => tick();
  const interrupt = (): void => suspend();
  const refresh = (): void => suspend(true);
  const rebuffer = (): void => {
    if (mode === 'adaptive' && !video.seeking && !isRefreshingStream(video)) {
      let controlled: boolean;
      try {
        const state = rates.poll();
        controlled = !state.external && (state.target !== null || state.neutral);
      } catch {
        controlled = false;
      }
      policy.rebuffer(performance.now(), controlled);
    }
    interrupt();
  };
  const nativeListeners = (method: 'addEventListener' | 'removeEventListener'): void => {
    if (!player.addEventListener || !player.removeEventListener) return;
    for (const event of playbackEvents) {
      try {
        player[method]?.(event, event === 'PlayerRebuffering' ? rebuffer : sample);
      } catch {
        continue;
      }
    }
  };
  for (const event of ['timeupdate', 'playing', 'canplay', 'ratechange'])
    video.addEventListener(event, sample, { signal: lifetime.signal });
  for (const event of ['pause', 'stalled', 'seeking', 'emptied', 'ended', 'error'])
    video.addEventListener(event, interrupt, { signal: lifetime.signal });
  video.addEventListener('waiting', rebuffer, { signal: lifetime.signal });
  video.addEventListener(streamRefreshEvent, refresh, { signal: lifetime.signal });
  video.ownerDocument.addEventListener('visibilitychange', interrupt, { signal: lifetime.signal });
  video.ownerDocument.defaultView?.addEventListener('pagehide', interrupt, { signal: lifetime.signal });
  nativeListeners('addEventListener');

  return {
    configure(nextMode: PlaybackMode, maximum: number): void {
      if (lifetime.signal.aborted) return;
      if (nextMode !== mode || initial) {
        suspend(true);
        initial = true;
        yielded = false;
      }
      mode = nextMode;
      strength = Number.isFinite(maximum) ? Math.min(2, Math.max(1.25, maximum)) : 1.25;
      sample();
    },
    dispose(): void {
      if (lifetime.signal.aborted) return;
      try {
        lifetime.abort();
        nativeListeners('removeEventListener');
      } finally {
        cancel();
        policy.reset();
        rates.dispose();
      }
    },
  };
}
