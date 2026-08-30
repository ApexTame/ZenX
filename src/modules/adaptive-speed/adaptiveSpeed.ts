import {
  decideAdaptiveSpeed,
  getReleasedPlaybackRate,
  initialAdaptiveSpeedState,
  normalizeAdaptiveSpeedMode,
} from '~/common/adaptiveSpeed';
import type { AdaptiveSpeedMode, AdaptiveSpeedState } from '~/common/adaptiveSpeed';
import { getKickRoute } from '~/common/playback';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';

export interface AdaptiveSpeedSnapshot {
  mode: AdaptiveSpeedMode;
}

type SnapshotListener = () => void;

const modeSettingId = 'adaptive-speed-mode';

function findPlayerVideo(pageDocument: Document): HTMLVideoElement | null {
  const kickPlayer = pageDocument.querySelector<HTMLVideoElement>('#video-player');
  if (kickPlayer?.isConnected) return kickPlayer;

  return [...pageDocument.querySelectorAll<HTMLVideoElement>('video')].reduce<HTMLVideoElement | null>(
    (largest, video) => {
      if (!video.isConnected) return largest;
      if (!largest) return video;
      return video.clientWidth * video.clientHeight > largest.clientWidth * largest.clientHeight ? video : largest;
    },
    null,
  );
}

function readBufferedDelay(ranges: TimeRanges, currentTime: number): number {
  if (!ranges.length) return 0.5;
  try {
    const bufferEnd = ranges.end(ranges.length - 1);
    const delay = bufferEnd - currentTime;
    return Number.isFinite(delay) ? Math.max(0, delay) : 0.5;
  } catch {
    return 0.5;
  }
}

export function readLiveDelay(video: HTMLVideoElement): number {
  return readBufferedDelay(video.buffered, video.currentTime);
}

class AdaptiveSpeedController {
  private video: HTMLVideoElement | null = null;
  private mode: AdaptiveSpeedMode = 'adaptive';
  private snapshot: AdaptiveSpeedSnapshot = { mode: 'adaptive' };
  private catchUpState: AdaptiveSpeedState = { ...initialAdaptiveSpeedState };
  private lastRateApplyAt = 0;
  private controlsPlaybackRate = false;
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
      const video =
        pageDocument.querySelector<HTMLVideoElement>('#video-player') ?? eventVideo ?? findPlayerVideo(pageDocument);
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
    this.resetCatchUp();
    this.listeners.forEach((listener) => listener());
    this.applyCurrentMode();
  }

  private attachVideo(video: HTMLVideoElement): void {
    this.restoreNormalSpeed();
    this.detachVideo();
    this.video = video;
    video.addEventListener('timeupdate', this.applyCurrentMode, { passive: true });
    video.addEventListener('playing', this.applyCurrentMode, { passive: true });
    this.applyCurrentMode();
  }

  private detachVideo(): void {
    this.video?.removeEventListener('timeupdate', this.applyCurrentMode);
    this.video?.removeEventListener('playing', this.applyCurrentMode);
    this.video = null;
    this.resetCatchUp();
    this.lastRateApplyAt = 0;
  }

  private applyCurrentMode = (): void => {
    const video = this.video;
    const route = getKickRoute(location.pathname, location.search);
    if (!video) return;
    if (route.kind !== 'channel') {
      this.restoreNormalSpeed();
      return;
    }
    if (video.paused) {
      this.restoreNormalSpeed();
      return;
    }

    if (this.mode !== 'adaptive') {
      this.resetCatchUp();
      this.applyRate(Number(this.mode));
      return;
    }

    const decision = decideAdaptiveSpeed(readLiveDelay(video), this.catchUpState);
    this.catchUpState = decision.state;
    this.applyRate(decision.playbackRate, decision.playbackRate > 1);
  };

  private applyRate(rate: number, throttle = false): void {
    if (!this.video) return;
    this.controlsPlaybackRate = true;
    if (Math.abs(this.video.playbackRate - rate) <= 0.002) return;
    const now = Date.now();
    if (throttle && now - this.lastRateApplyAt <= 250) return;
    this.video.playbackRate = rate;
    this.lastRateApplyAt = now;
  }

  private restoreNormalSpeed(): void {
    const releasedRate = getReleasedPlaybackRate(this.controlsPlaybackRate);
    if (this.video && releasedRate !== null && Math.abs(this.video.playbackRate - releasedRate) > 0.002) {
      this.video.playbackRate = releasedRate;
    }
    this.controlsPlaybackRate = false;
    this.resetCatchUp();
  }

  private resetCatchUp(): void {
    this.catchUpState = { ...initialAdaptiveSpeedState };
  }
}

export const adaptiveSpeed = new AdaptiveSpeedController();

export function updateAdaptiveSpeedMode(mode: AdaptiveSpeedMode): void {
  adaptiveSpeed.setMode(mode);
  void setModuleSetting(modeSettingId, mode);
}
