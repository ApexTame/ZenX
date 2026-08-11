import { decideAdaptiveSpeed, normalizeAdaptiveSpeedMode } from '~/common/adaptiveSpeed';
import type { AdaptiveSpeedMode } from '~/common/adaptiveSpeed';
import { getKickRoute } from '~/common/playback';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/database';

export interface AdaptiveSpeedSnapshot {
  mode: AdaptiveSpeedMode;
}

type SnapshotListener = () => void;

const modeSettingId = 'adaptive-speed-mode';

function findPlayerVideo(pageDocument: Document): HTMLVideoElement | null {
  return [...pageDocument.querySelectorAll<HTMLVideoElement>('video')].reduce<HTMLVideoElement | null>(
    (largest, video) => {
      if (!video.isConnected) return largest;
      if (!largest) return video;
      return video.clientWidth * video.clientHeight > largest.clientWidth * largest.clientHeight ? video : largest;
    },
    null,
  );
}

function readRangeDelay(ranges: TimeRanges, currentTime: number): number | null {
  if (!ranges.length) return null;

  try {
    for (let index = ranges.length - 1; index >= 0; index -= 1) {
      const start = ranges.start(index);
      const end = ranges.end(index);
      if (currentTime < start || currentTime > end) continue;

      const delay = end - currentTime;
      return Number.isFinite(delay) ? Math.max(0, delay) : null;
    }
  } catch {
    return null;
  }

  return null;
}

export function readLiveDelay(video: HTMLVideoElement): number {
  return readRangeDelay(video.buffered, video.currentTime) ?? 0;
}

class AdaptiveSpeedController {
  private video: HTMLVideoElement | null = null;
  private mode: AdaptiveSpeedMode = 'adaptive';
  private snapshot: AdaptiveSpeedSnapshot = { mode: 'adaptive' };
  private delayedSamples = 0;
  private applyingRate = false;
  private stopController: (() => void) | null = null;
  private listeners = new Set<SnapshotListener>();

  getSnapshot = (): AdaptiveSpeedSnapshot => this.snapshot;

  subscribe = (listener: SnapshotListener): (() => void) => {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  };

  start(pageDocument: Document, pageWindow: Window): () => void {
    this.stopController?.();
    this.mode = normalizeAdaptiveSpeedMode(readModuleSetting(modeSettingId));
    this.snapshot = { mode: this.mode };

    const attachCurrentVideo = (event?: Event): void => {
      const eventVideo = event?.target instanceof HTMLVideoElement ? event.target : null;
      const video = findPlayerVideo(pageDocument) ?? eventVideo;
      if (video && video !== this.video) this.attachVideo(video);
    };
    const handleRoute = (): void => this.applyCurrentMode();
    const unsubscribeMode = subscribeModuleSetting(modeSettingId, (value) =>
      this.setMode(normalizeAdaptiveSpeedMode(value)),
    );

    attachCurrentVideo();
    pageDocument.addEventListener('loadedmetadata', attachCurrentVideo, true);
    pageDocument.addEventListener('playing', attachCurrentVideo, true);
    pageWindow.addEventListener('popstate', handleRoute);

    const stop = (): void => {
      pageDocument.removeEventListener('loadedmetadata', attachCurrentVideo, true);
      pageDocument.removeEventListener('playing', attachCurrentVideo, true);
      pageWindow.removeEventListener('popstate', handleRoute);
      unsubscribeMode();
      this.restoreNormalSpeed();
      this.detachVideo();
      if (this.stopController === stop) this.stopController = null;
    };

    this.stopController = stop;
    return stop;
  }

  setMode(mode: AdaptiveSpeedMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.snapshot = { mode };
    this.delayedSamples = 0;
    this.listeners.forEach((listener) => listener());
    this.applyCurrentMode();
  }

  private attachVideo(video: HTMLVideoElement): void {
    this.restoreNormalSpeed();
    this.detachVideo();
    this.video = video;
    video.addEventListener('timeupdate', this.applyCurrentMode, { passive: true });
    video.addEventListener('ratechange', this.handleRateChange, { passive: true });
    video.addEventListener('playing', this.applyCurrentMode, { passive: true });
    video.addEventListener('seeking', this.handlePlaybackInterruption, { passive: true });
    video.addEventListener('stalled', this.handlePlaybackInterruption, { passive: true });
    video.addEventListener('waiting', this.handlePlaybackInterruption, { passive: true });
    this.applyCurrentMode();
  }

  private detachVideo(): void {
    this.video?.removeEventListener('timeupdate', this.applyCurrentMode);
    this.video?.removeEventListener('ratechange', this.handleRateChange);
    this.video?.removeEventListener('playing', this.applyCurrentMode);
    this.video?.removeEventListener('seeking', this.handlePlaybackInterruption);
    this.video?.removeEventListener('stalled', this.handlePlaybackInterruption);
    this.video?.removeEventListener('waiting', this.handlePlaybackInterruption);
    this.video = null;
    this.delayedSamples = 0;
  }

  private handleRateChange = (): void => {
    if (!this.applyingRate) this.applyCurrentMode();
  };

  private handlePlaybackInterruption = (): void => this.restoreNormalSpeed();

  private applyCurrentMode = (): void => {
    const video = this.video;
    const route = getKickRoute(location.pathname, location.search);
    if (!video || video.paused || video.seeking || video.readyState < 3 || route.kind !== 'channel') {
      this.restoreNormalSpeed();
      return;
    }

    if (this.mode !== 'adaptive') {
      this.delayedSamples = 0;
      this.applyRate(Number(this.mode));
      return;
    }

    const decision = decideAdaptiveSpeed(readLiveDelay(video), this.delayedSamples);
    this.delayedSamples = decision.delayedSamples;
    this.applyRate(decision.playbackRate);
  };

  private applyRate(rate: number): void {
    if (!this.video || Math.abs(this.video.playbackRate - rate) <= 0.01) return;
    this.applyingRate = true;
    this.video.playbackRate = rate;
    queueMicrotask((): void => {
      this.applyingRate = false;
    });
  }

  private restoreNormalSpeed(): void {
    this.applyRate(1);
    this.delayedSamples = 0;
  }
}

export const adaptiveSpeed = new AdaptiveSpeedController();

export function updateAdaptiveSpeedMode(mode: AdaptiveSpeedMode): void {
  adaptiveSpeed.setMode(mode);
  void setModuleSetting(modeSettingId, mode);
}
