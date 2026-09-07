import { asRecord } from '~/common/objects';
import { readModuleSetting, setModuleSetting } from '~/db/moduleSettings';

const qualityPreferenceSettingId = 'remember-stream-quality-value';
const streamQualityKey = 'stream_quality';

interface KickQuality {
  height: number;
}

interface KickVideoPlayer {
  getQualities: () => KickQuality[];
  getQuality: () => KickQuality | null;
  isAutoQualityMode: () => boolean;
  setAutoQualityMode: (enabled: boolean) => void;
  setQuality: (quality: KickQuality) => void;
}

interface ReactFiber {
  child: ReactFiber | null;
  sibling: ReactFiber | null;
  memoizedProps: unknown;
}

interface VideoQualityBinding {
  restart: () => void;
  cleanup: () => void;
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

function getReactFiber(element: Element): ReactFiber | null {
  const fiberKey = Object.keys(element).find((key) => key.startsWith('__reactFiber$'));
  return fiberKey ? (Reflect.get(element, fiberKey) as ReactFiber) : null;
}

function findKickVideoPlayer(video: HTMLVideoElement): KickVideoPlayer | null {
  const playerRoot = video.closest('#injected-channel-player') ?? video;
  const firstFiber = getReactFiber(playerRoot);
  if (!firstFiber) return null;

  const fibers: ReactFiber[] = [firstFiber];
  const visited = new Set<ReactFiber>();

  while (fibers.length) {
    const fiber = fibers.shift();
    if (!fiber || visited.has(fiber)) continue;
    visited.add(fiber);

    const player = asRecord(fiber.memoizedProps)?.videoPlayer;
    if (isKickVideoPlayer(player)) return player;
    if (fiber.child) fibers.push(fiber.child);
    if (fiber.sibling) fibers.push(fiber.sibling);
  }

  return null;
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
    void setModuleSetting(qualityPreferenceSettingId, sessionHeight);
  }

  const storagePrototype = Object.getPrototypeOf(storage) as Storage;
  const nativeSetItem = storagePrototype.setItem;
  const synchronizedSetItem = function (this: Storage, key: string, value: string): void {
    nativeSetItem.call(this, key, value);
    if (this !== storage || key !== streamQualityKey) return;

    const quality = readSessionQuality(storage);
    if (quality === null) return;
    preferredHeight = quality;
    void setModuleSetting(qualityPreferenceSettingId, quality);
  };
  storagePrototype.setItem = synchronizedSetItem;

  let currentVideo: HTMLVideoElement | null = null;
  let currentBinding: VideoQualityBinding | null = null;
  let frame = 0;
  const bindVideo = (video: HTMLVideoElement): VideoQualityBinding => {
    let restoreTimer = 0;
    let restoreRun = 0;

    const restart = (): void => {
      restoreRun += 1;
      if (restoreTimer) pageWindow.clearTimeout(restoreTimer);
      const currentRun = restoreRun;
      let attempts = 0;
      let stableChecks = 0;

      const restore = (): void => {
        restoreTimer = 0;
        if (currentRun !== restoreRun || preferredHeight === null) return;
        attempts += 1;

        const player = findKickVideoPlayer(video);
        if (player && isQualityPreferenceApplied(player, preferredHeight)) stableChecks += 1;
        else {
          stableChecks = 0;
          if (player) applyQualityPreference(player, preferredHeight);
        }

        if (stableChecks >= 3 || attempts >= 40) return;
        restoreTimer = pageWindow.setTimeout(restore, 250);
      };

      restore();
    };

    video.addEventListener('loadedmetadata', restart);
    video.addEventListener('playing', restart);
    video.addEventListener('seeked', restart);

    return {
      restart,
      cleanup: (): void => {
        restoreRun += 1;
        if (restoreTimer) pageWindow.clearTimeout(restoreTimer);
        video.removeEventListener('loadedmetadata', restart);
        video.removeEventListener('playing', restart);
        video.removeEventListener('seeked', restart);
      },
    };
  };

  const synchronizePlayer = (): void => {
    frame = 0;
    const video = pageWindow.document.querySelector<HTMLVideoElement>('#video-player');
    if (video === currentVideo) return;
    currentBinding?.cleanup();
    currentVideo = video;
    currentBinding = video ? bindVideo(video) : null;
    currentBinding?.restart();
  };
  const schedule = (): void => {
    if (frame) return;
    frame = pageWindow.requestAnimationFrame(synchronizePlayer);
  };

  schedule();
  const observer = new pageWindow.MutationObserver(schedule);
  observer.observe(pageWindow.document.documentElement, { childList: true, subtree: true });

  return (): void => {
    observer.disconnect();
    if (frame) pageWindow.cancelAnimationFrame(frame);
    currentBinding?.cleanup();
    currentBinding = null;
    currentVideo = null;
    if (storagePrototype.setItem === synchronizedSetItem) storagePrototype.setItem = nativeSetItem;
  };
}
