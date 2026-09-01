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
const heartbeatInterval = 500;
const refreshEvents = ['timeupdate', 'playing', 'progress', 'canplay', 'waiting', 'stalled', 'ratechange'];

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

export class AdaptiveSpeedController {
  private video: HTMLVideoElement | null = null;
  private pageWindow: Window | null = null;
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
    this.pageWindow = pageWindow;
    this.mode = normalizeAdaptiveSpeedMode(readModuleSetting(modeSettingId));
    this.snapshot = { mode: this.mode };

    const synchronizeVideo = (event?: Event): void => {
      const eventVideo = [...pageDocument.querySelectorAll<HTMLVideoElement>('video')].find(
        (video) => video === event?.target,
      );
      const video =
        pageDocument.querySelector<HTMLVideoElement>('#video-player') ?? eventVideo ?? findPlayerVideo(pageDocument);
      if (video && video !== this.video) this.attachVideo(video);
      else if (!video && this.video && !this.video.isConnected) this.detachVideo();
      this.applyCurrentMode();
    };
    const unsubscribeMode = subscribeModuleSetting(modeSettingId, (value) =>
      this.setMode(normalizeAdaptiveSpeedMode(value)),
    );

    synchronizeVideo();
    pageDocument.addEventListener('loadedmetadata', synchronizeVideo, true);
    pageDocument.addEventListener('playing', synchronizeVideo, true);
    pageDocument.addEventListener('visibilitychange', synchronizeVideo);
    pageWindow.addEventListener('popstate', synchronizeVideo);
    const heartbeat = pageWindow.setInterval(synchronizeVideo, heartbeatInterval);

    const stop = (): void => {
      pageDocument.removeEventListener('loadedmetadata', synchronizeVideo, true);
      pageDocument.removeEventListener('playing', synchronizeVideo, true);
      pageDocument.removeEventListener('visibilitychange', synchronizeVideo);
      pageWindow.removeEventListener('popstate', synchronizeVideo);
      pageWindow.clearInterval(heartbeat);
      unsubscribeMode();
      this.restoreNormalSpeed();
      this.detachVideo();
      this.pageWindow = null;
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
    refreshEvents.forEach((eventName) => video.addEventListener(eventName, this.applyCurrentMode, { passive: true }));
  }

  private detachVideo(): void {
    refreshEvents.forEach((eventName) => this.video?.removeEventListener(eventName, this.applyCurrentMode));
    this.video = null;
    this.resetCatchUp();
    this.lastRateApplyAt = 0;
  }

  private applyCurrentMode = (): void => {
    const video = this.video;
    const location = this.pageWindow?.location;
    if (!video) return;
    if (!location) return;
    const route = getKickRoute(location.pathname, location.search);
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
