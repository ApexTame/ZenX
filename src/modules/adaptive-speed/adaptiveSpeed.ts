import { getKickRoute } from '~/common/kickRoute';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';

export type AdaptiveSpeedMode = 'adaptive' | '0.5' | '0.75' | '1' | '1.25' | '1.5' | '2';

export const adaptiveSpeedModes: AdaptiveSpeedMode[] = ['adaptive', '0.5', '0.75', '1', '1.25', '1.5', '2'];

export interface AdaptiveSpeedState {
  delayedSamples: number;
}

interface AdaptiveSpeedDecision {
  state: AdaptiveSpeedState;
  playbackRate: number;
}

const triggerDelay = 1;
const targetDelay = 0.6;
const fullSpeedDelay = 3;
const minimumCatchUpRate = 1.04;
const maximumCatchUpRate = 1.1;
const requiredSamples = 2;

export const initialAdaptiveSpeedState: AdaptiveSpeedState = { delayedSamples: 0 };

function stopCatchUp(): AdaptiveSpeedDecision {
  return { state: { ...initialAdaptiveSpeedState }, playbackRate: 1 };
}

function getCatchUpRate(delaySeconds: number): number {
  const progress = Math.min(1, Math.max(0, (delaySeconds - triggerDelay) / (fullSpeedDelay - triggerDelay)));
  const rate = minimumCatchUpRate + progress * (maximumCatchUpRate - minimumCatchUpRate);
  return Math.round(rate * 1000) / 1000;
}

export function normalizeAdaptiveSpeedMode(value: unknown): AdaptiveSpeedMode {
  if (typeof value !== 'string') return 'adaptive';
  if (value.toLocaleLowerCase() === 'adaptive') return 'adaptive';

  const speed = Number(value.replace(/[x×]$/iu, ''));
  return adaptiveSpeedModes.find((mode) => mode !== 'adaptive' && Number(mode) === speed) ?? 'adaptive';
}

export function formatAdaptiveSpeed(mode: AdaptiveSpeedMode): string {
  return mode === 'adaptive' ? 'Adaptive' : `${Number(mode).toFixed(2)}×`;
}

export function getReleasedPlaybackRate(controlledByZenX: boolean): number | null {
  return controlledByZenX ? 1 : null;
}

export function decideAdaptiveSpeed(delaySeconds: number, state: AdaptiveSpeedState): AdaptiveSpeedDecision {
  if (!Number.isFinite(delaySeconds)) return stopCatchUp();

  const catchingUp = state.delayedSamples >= requiredSamples;
  if (catchingUp ? delaySeconds <= targetDelay : delaySeconds < triggerDelay) return stopCatchUp();

  const delayedSamples = state.delayedSamples + 1;
  return {
    state: { delayedSamples },
    playbackRate: delayedSamples >= requiredSamples ? getCatchUpRate(delaySeconds) : 1,
  };
}

export interface AdaptiveSpeedSnapshot {
  mode: AdaptiveSpeedMode;
}

type SnapshotListener = () => void;

const modeSettingId = 'adaptive-speed-mode';
const heartbeatInterval = 500;
const refreshEvents = ['timeupdate', 'playing', 'progress', 'canplay'];
const recoveryEvents = ['waiting', 'stalled', 'seeking', 'emptied'];
const recoveryDelay = 5_000;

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
  if (!Number.isFinite(currentTime)) return 0;
  try {
    for (let index = 0; index < ranges.length; index += 1) {
      const start = ranges.start(index);
      const end = ranges.end(index);
      // A later range cannot keep playback running across an unbuffered gap.
      if (start <= currentTime && currentTime < end) return end - currentTime;
    }
  } catch {
    return 0;
  }
  return 0;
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
  private lastSampleAt = 0;
  private resumeCatchUpAt = 0;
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
    recoveryEvents.forEach((eventName) => video.addEventListener(eventName, this.recoverPlayback, { passive: true }));
  }

  private detachVideo(): void {
    refreshEvents.forEach((eventName) => this.video?.removeEventListener(eventName, this.applyCurrentMode));
    recoveryEvents.forEach((eventName) => this.video?.removeEventListener(eventName, this.recoverPlayback));
    this.video = null;
    this.resetCatchUp();
    this.lastRateApplyAt = 0;
    this.lastSampleAt = 0;
    this.resumeCatchUpAt = 0;
  }

  private recoverPlayback = (): void => {
    if (this.mode !== 'adaptive') return;
    this.resumeCatchUpAt = Date.now() + recoveryDelay;
    this.restoreNormalSpeed();
  };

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

    const now = Date.now();
    if (video.seeking || video.ended || video.error || video.readyState < 3 || now < this.resumeCatchUpAt) {
      this.restoreNormalSpeed();
      return;
    }

    const bufferAhead = readLiveDelay(video);
    if (bufferAhead <= targetDelay) {
      this.restoreNormalSpeed();
      return;
    }
    // Media events must not count as multiple consecutive samples in one instant.
    if (now - this.lastSampleAt < heartbeatInterval) return;
    this.lastSampleAt = now;
    const decision = decideAdaptiveSpeed(bufferAhead, this.catchUpState);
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
    this.lastSampleAt = 0;
    this.catchUpState = { ...initialAdaptiveSpeedState };
  }
}

export const adaptiveSpeed = new AdaptiveSpeedController();

export function updateAdaptiveSpeedMode(mode: AdaptiveSpeedMode): void {
  adaptiveSpeed.setMode(mode);
  void setModuleSetting(modeSettingId, mode);
}
