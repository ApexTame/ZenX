import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { watchReactHost } from '~/composables/UseReactHook';
import { getNativePlayer } from '~/composables/usePlayerHost';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { log } from '~/lib/logger';
import { refreshStream } from '~/modules/refresh-stream/refreshStream';

export const autoRestartDelaySettingId = 'auto-restart-delay';
const sampleInterval = 1_000;
const startupGrace = 10_000;
const restartCooldown = 30_000;

interface LiveLatencyPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getLiveLatency: () => number;
  getDuration: () => number;
  isPaused: () => boolean;
}

function isLiveLatencyPlayer(value: unknown): value is LiveLatencyPlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    ['getHTMLVideoElement', 'getLiveLatency', 'getDuration', 'isPaused'].every(
      (method) => typeof player[method] === 'function',
    )
  );
}

function normalizeDelay(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(60, Math.max(5, value))) : 10;
}

export function startAutoRestart(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;
  let delay = normalizeDelay(readModuleSetting(autoRestartDelaySettingId));
  const unsubscribe = subscribeModuleSetting(autoRestartDelaySettingId, (value) => {
    delay = normalizeDelay(value);
  });

  const bindVideo = (video: HTMLVideoElement): (() => void) => {
    const lifetime = new AbortController();
    let player: LiveLatencyPlayer | null = null;
    let eligibleAt = pageWindow.performance.now() + startupGrace;
    let cooldownUntil = 0;
    let lastSampleAt = 0;
    let highSamples = 0;
    let previousDelay = delay;
    let pending = false;

    const reset = (): void => {
      highSamples = 0;
      eligibleAt = pageWindow.performance.now() + startupGrace;
    };
    const sourceChanged = (): void => {
      player = null;
      reset();
    };
    const sample = (): void => {
      const now = pageWindow.performance.now();
      if (now - lastSampleAt < sampleInterval) return;
      lastSampleAt = now;
      if (previousDelay !== delay) {
        previousDelay = delay;
        highSamples = 0;
      }
      const route = getKickRoute(
        pageDocument.location.pathname,
        pageDocument.location.search,
        pageDocument.location.hostname,
      );
      if (
        pending ||
        now < eligibleAt ||
        now < cooldownUntil ||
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
        highSamples = 0;
        return;
      }

      try {
        player ??= getNativePlayer(video, isLiveLatencyPlayer);
        if (!player || player.getHTMLVideoElement() !== video) {
          player = null;
          highSamples = 0;
          return;
        }
        // Finite duration identifies VODs and Kick's deliberate DVR playback.
        const latency = player.getLiveLatency();
        if (player.isPaused() || player.getDuration() !== Infinity || !Number.isFinite(latency) || latency <= delay) {
          highSamples = 0;
          return;
        }
      } catch {
        sourceChanged();
        return;
      }

      // Require consecutive high readings so a brief spike does not restart playback.
      highSamples += 1;
      if (highSamples < 2) return;
      highSamples = 0;
      pending = true;
      cooldownUntil = now + restartCooldown;
      void refreshStream(video, lifetime.signal)
        .catch((error: unknown) => {
          if (!lifetime.signal.aborted) log.warn('Automatic player restart failed', error);
        })
        .finally(() => {
          pending = false;
          cooldownUntil = pageWindow.performance.now() + restartCooldown;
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
    pageDocument,
  );
  return (): void => {
    stopHosts();
    unsubscribe();
  };
}
