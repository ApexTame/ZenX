import { getKickRoute } from '~/common/kickRoute';
import { watchReactHost } from '~/composables/UseReactHook';
import { getNativePlayer, hasMethods } from '~/composables/usePlayerHost';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { log } from '~/lib/logger';
import { restartPlayer } from '~/modules/video/restart-player/restartPlayer';

export const autoRestartDelaySettingId = 'auto-restart-delay';

const SampleIntervalMs = 1_000;
const StartupGraceMs = 10_000;
const RestartCooldownMs = 30_000;

interface LiveLatencyPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getLiveLatency: () => number;
  getDuration: () => number;
  isPaused: () => boolean;
}

const latencyPlayerMethods = ['getHTMLVideoElement', 'getLiveLatency', 'getDuration', 'isPaused'] as const;

function isLiveLatencyPlayer(value: unknown): value is LiveLatencyPlayer {
  return hasMethods<LiveLatencyPlayer>(value, latencyPlayerMethods);
}

function normalizeDelay(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(60, Math.max(5, value))) : 10;
}

export function startAutoRestart(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  let delay = normalizeDelay(readModuleSetting(autoRestartDelaySettingId));
  const stopDelay = subscribeModuleSetting(autoRestartDelaySettingId, (value) => {
    delay = normalizeDelay(value);
  });

  const bindVideo = (video: HTMLVideoElement): (() => void) => {
    const lifetime = new AbortController();
    const state = {
      player: null as LiveLatencyPlayer | null,
      eligibleAt: pageWindow.performance.now() + StartupGraceMs,
      cooldownUntil: 0,
      lastSampleAt: 0,
      highSamples: 0,
      previousDelay: delay,
      pending: false,
    };

    const reset = (): void => {
      state.highSamples = 0;
      state.eligibleAt = pageWindow.performance.now() + StartupGraceMs;
    };

    const sourceChanged = (): void => {
      state.player = null;
      reset();
    };

    const sample = (): void => {
      const now = pageWindow.performance.now();
      if (now - state.lastSampleAt < SampleIntervalMs) return;
      state.lastSampleAt = now;
      if (state.previousDelay !== delay) {
        state.previousDelay = delay;
        state.highSamples = 0;
      }

      const route = getKickRoute(
        pageDocument.location.pathname,
        pageDocument.location.search,
        pageDocument.location.hostname,
      );
      if (
        state.pending ||
        now < state.eligibleAt ||
        now < state.cooldownUntil ||
        pageDocument.hidden ||
        route.kind !== 'channel' ||
        !video.isConnected ||
        video.paused ||
        video.ended ||
        video.seeking ||
        video.error ||
        video.playbackRate < 1 ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
      ) {
        state.highSamples = 0;
        return;
      }

      try {
        state.player ??= getNativePlayer(video, isLiveLatencyPlayer);
        if (!state.player || state.player.getHTMLVideoElement() !== video) {
          state.player = null;
          state.highSamples = 0;
          return;
        }
        // Finite duration identifies VODs and Kick's deliberate DVR playback.
        const latency = state.player.getLiveLatency();
        if (
          state.player.isPaused() ||
          state.player.getDuration() !== Infinity ||
          !Number.isFinite(latency) ||
          latency <= delay
        ) {
          state.highSamples = 0;
          return;
        }
      } catch {
        sourceChanged();
        return;
      }

      // Require consecutive high readings so a brief spike does not restart playback.
      state.highSamples += 1;
      if (state.highSamples < 2) return;
      state.highSamples = 0;
      state.pending = true;
      state.cooldownUntil = now + RestartCooldownMs;

      restartPlayer(video, lifetime.signal)
        .catch((error: unknown) => {
          if (!lifetime.signal.aborted) log.warn('Automatic player restart failed', error);
        })
        .finally(() => {
          state.pending = false;
          state.cooldownUntil = pageWindow.performance.now() + RestartCooldownMs;
        });
    };

    video.addEventListener('timeupdate', sample, { signal: lifetime.signal, passive: true });
    for (const event of ['playing', 'pause', 'seeking', 'seeked']) {
      video.addEventListener(event, reset, { signal: lifetime.signal, passive: true });
    }
    for (const event of ['emptied', 'loadstart', 'loadedmetadata', 'ended', 'error']) {
      video.addEventListener(event, sourceChanged, { signal: lifetime.signal, passive: true });
    }
    pageDocument.addEventListener('visibilitychange', reset, { signal: lifetime.signal });
    return (): void => lifetime.abort();
  };

  const stopHosts = watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => (host instanceof HTMLVideoElement ? bindVideo(host) : (): void => undefined),
    { document: pageDocument, id: 'video-player' },
  );

  return (): void => {
    stopHosts();
    stopDelay();
  };
}
