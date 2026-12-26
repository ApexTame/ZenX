import { asRecord } from '~/common/objects';
import { watchReactComponents, watchReactHost } from '~/composables/UseReactHook';
import { createObjectId, getNativePlayer } from '~/composables/usePlayerHost';
import { readModuleSetting, setModuleSetting } from '~/db/moduleSettings';

const qualityPreferenceSettingId = 'remember-stream-quality-value';
const streamQualityKey = 'stream_quality';

interface KickQuality {
  height: number;
}

interface KickVideoPlayer {
  getHTMLVideoElement?: () => HTMLVideoElement;
  getQualities: () => KickQuality[];
  getQuality: () => KickQuality | null;
  isAutoQualityMode: () => boolean;
  setAutoQualityMode: (enabled: boolean) => void;
  setQuality: (quality: KickQuality) => void;
}

export function normalizeQualityPreference(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10_000) return null;
  return value;
}

function readSessionQuality(storage: Storage): number | null {
  try {
    return normalizeQualityPreference(JSON.parse(storage.getItem(streamQualityKey) ?? 'null'));
  } catch {
    return null;
  }
}

function isKickVideoPlayer(value: unknown): value is KickVideoPlayer {
  const player = asRecord(value);
  return (
    typeof player?.getQualities === 'function' &&
    typeof player.getQuality === 'function' &&
    typeof player.isAutoQualityMode === 'function' &&
    typeof player.setAutoQualityMode === 'function' &&
    typeof player.setQuality === 'function'
  );
}

export function getAvailableQualityHeight(availableHeights: number[], preferredHeight: number): number | null {
  if (!availableHeights.length) return null;

  const lowerOrEqual = availableHeights.filter((height) => height <= preferredHeight);
  if (lowerOrEqual.length) return Math.max(...lowerOrEqual);
  return Math.min(...availableHeights);
}

function getPreferredQuality(player: KickVideoPlayer, preferredHeight: number): KickQuality | null {
  const qualities = player.getQualities();
  const height = getAvailableQualityHeight(
    qualities.map((quality) => quality.height),
    preferredHeight,
  );
  return qualities.find((quality) => quality.height === height) ?? null;
}

export function isQualityPreferenceApplied(player: KickVideoPlayer, preferredHeight: number): boolean {
  if (preferredHeight === 0) return player.isAutoQualityMode();
  const quality = getPreferredQuality(player, preferredHeight);
  return Boolean(quality && !player.isAutoQualityMode() && player.getQuality()?.height === quality.height);
}

export function applyQualityPreference(player: KickVideoPlayer, preferredHeight: number): boolean {
  if (preferredHeight === 0) {
    if (!player.isAutoQualityMode()) player.setAutoQualityMode(true);
    return true;
  }

  const quality = getPreferredQuality(player, preferredHeight);
  if (!quality) return false;

  if (player.isAutoQualityMode() || player.getQuality()?.height !== quality.height) player.setQuality(quality);
  return true;
}

export function startRememberStreamQuality(pageWindow: Window & typeof globalThis = window): () => void {
  const storage = pageWindow.sessionStorage;
  let preferredHeight = normalizeQualityPreference(readModuleSetting(qualityPreferenceSettingId));
  const sessionHeight = readSessionQuality(storage);

  if (preferredHeight !== null) storage.setItem(streamQualityKey, JSON.stringify(preferredHeight));
  else if (sessionHeight !== null) {
    preferredHeight = sessionHeight;
    setModuleSetting(qualityPreferenceSettingId, sessionHeight);
  }

  const storagePrototype = Object.getPrototypeOf(storage) as Storage;
  const nativeSetItem = storagePrototype.setItem;
  const synchronizedSetItem = function (this: Storage, key: string, value: string): void {
    nativeSetItem.call(this, key, value);
    if (this !== storage || key !== streamQualityKey) return;

    const quality = readSessionQuality(storage);
    if (quality === null) return;
    preferredHeight = quality;
    setModuleSetting(qualityPreferenceSettingId, quality);
  };
  storagePrototype.setItem = synchronizedSetItem;

  const identifyPlayer = createObjectId();
  const playersByVideo = new WeakMap<HTMLVideoElement, KickVideoPlayer>();
  const videoListeners = new Map<HTMLVideoElement, () => void>();

  const stopPlayers = watchReactComponents<
    { videoPlayer?: unknown },
    { video: HTMLVideoElement; player: KickVideoPlayer }
  >({
    document: pageWindow.document,
    prop: 'videoPlayer',
    identify: (fiber) => {
      const candidate = fiber.memoizedProps?.videoPlayer;
      if (!isKickVideoPlayer(candidate) || typeof candidate.getHTMLVideoElement !== 'function') return null;
      try {
        const video = candidate.getHTMLVideoElement();
        if (!(video instanceof HTMLVideoElement) || video.id !== 'video-player') return null;
        return { key: `${identifyPlayer(candidate)}:${identifyPlayer(video)}`, data: { video, player: candidate } };
      } catch {
        return null;
      }
    },
    hook: (_fiber, { video, player }) => {
      playersByVideo.set(video, player);
      videoListeners.get(video)?.();
      return (): void => {
        if (playersByVideo.get(video) === player) playersByVideo.delete(video);
      };
    },
  });

  const bindVideo = (video: HTMLVideoElement): (() => void) => {
    let restoreTimer = 0;
    let restoreRun = 0;
    let player: KickVideoPlayer | null = null;
    let fallbackLookups = 0;

    const restart = (): void => {
      restoreRun += 1;
      if (restoreTimer) pageWindow.clearTimeout(restoreTimer);
      player = playersByVideo.get(video) ?? null;
      fallbackLookups = 0;
      const currentRun = restoreRun;
      let attempts = 0;
      let stableChecks = 0;

      const restore = (): void => {
        restoreTimer = 0;
        if (currentRun !== restoreRun || preferredHeight === null || !video.isConnected) return;
        attempts += 1;

        try {
          player ??= playersByVideo.get(video) ?? null;
          // Avoid repeating full React fiber walks for previews without an IVS player.
          if (!player && fallbackLookups < 2) {
            fallbackLookups += 1;
            player = getNativePlayer(video, isKickVideoPlayer);
          }
          if (player && isQualityPreferenceApplied(player, preferredHeight)) stableChecks += 1;
          else {
            stableChecks = 0;
            if (player) applyQualityPreference(player, preferredHeight);
          }
        } catch {
          // IVS can expose the player before quality reads and writes are ready.
          stableChecks = 0;
        }

        if (currentRun !== restoreRun || stableChecks >= 3 || attempts >= 40 || (!player && attempts >= 3)) return;
        restoreTimer = pageWindow.setTimeout(restore, player ? 250 : 750);
      };

      restore();
    };

    const dispose = (): void => {
      restoreRun += 1;
      if (restoreTimer) pageWindow.clearTimeout(restoreTimer);
      if (videoListeners.get(video) === restart) videoListeners.delete(video);
      video.removeEventListener('loadedmetadata', restart);
      video.removeEventListener('playing', restart);
      video.removeEventListener('seeked', restart);
    };
    try {
      videoListeners.set(video, restart);
      video.addEventListener('loadedmetadata', restart);
      video.addEventListener('playing', restart);
      video.addEventListener('seeked', restart);
      restart();
      return dispose;
    } catch (error) {
      dispose();
      throw error;
    }
  };

  const stopHosts = watchReactHost(
    (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
    (host) => (host instanceof HTMLVideoElement ? bindVideo(host) : (): void => undefined),
    { document: pageWindow.document, id: 'video-player' },
  );

  return (): void => {
    stopHosts();
    stopPlayers();
    videoListeners.clear();
    if (storagePrototype.setItem === synchronizedSetItem) storagePrototype.setItem = nativeSetItem;
  };
}
