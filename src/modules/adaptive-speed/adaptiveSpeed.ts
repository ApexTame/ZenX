import { getKickRoute } from '~/common/kickRoute';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { log } from '~/lib/logger';
import { AdaptiveSpeedEngine } from '~/modules/adaptive-speed/adaptiveSpeedEngine';
import { createAdaptiveSpeedMedia } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';
import type { AdaptiveSpeedMedia } from '~/modules/adaptive-speed/adaptiveSpeedPlayer';

export type AdaptiveSpeedMode = 'adaptive' | '0.5' | '0.75' | '1' | '1.25' | '1.5' | '2';

export const adaptiveSpeedModes: AdaptiveSpeedMode[] = ['adaptive', '0.5', '0.75', '1', '1.25', '1.5', '2'];

function normalizeAdaptiveSpeedMode(value: unknown): AdaptiveSpeedMode {
  if (typeof value !== 'string') return 'adaptive';
  if (value.toLocaleLowerCase() === 'adaptive') return 'adaptive';

  const speed = Number(value.replace(/[x×]$/iu, ''));
  return adaptiveSpeedModes.find((mode) => mode !== 'adaptive' && Number(mode) === speed) ?? 'adaptive';
}

export function formatAdaptiveSpeed(mode: AdaptiveSpeedMode): string {
  return mode === 'adaptive' ? 'Adaptive' : `${Number(mode).toFixed(2)}×`;
}

function getReleasedPlaybackRate(controlledByZenX: boolean): number | null {
  return controlledByZenX ? 1 : null;
}

interface AdaptiveSpeedSnapshot {
  mode: AdaptiveSpeedMode;
}

type SnapshotListener = () => void;

const modeSettingId = 'adaptive-speed-mode';
const controllerOptions = {
  heartbeat: 500,
  rateRamp: 0.005,
  refreshEvents: ['timeupdate', 'progress', 'canplay'],
  recoveryEvents: ['waiting', 'stalled', 'seeking', 'emptied'],
};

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

class AdaptiveSpeedController {
  private media: AdaptiveSpeedMedia | null = null;
  private engine = new AdaptiveSpeedEngine();
  private snapshot: AdaptiveSpeedSnapshot = { mode: 'adaptive' };
  private lastSampleAt = 0;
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
    this.snapshot = { mode: normalizeAdaptiveSpeedMode(readModuleSetting(modeSettingId)) };

    const synchronizeVideo = (event?: Event): void => {
      const eventVideo = [...pageDocument.querySelectorAll<HTMLVideoElement>('video')].find(
        (video) => video === event?.target,
      );
      const video =
        pageDocument.querySelector<HTMLVideoElement>('#video-player') ?? eventVideo ?? findPlayerVideo(pageDocument);
      if (video && video !== this.media?.video) this.attachVideo(video);
      else if (!video && this.media && !this.media.video.isConnected) this.detachVideo();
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
    const heartbeat = pageWindow.setInterval(synchronizeVideo, controllerOptions.heartbeat);

    const stop = (): void => {
      pageDocument.removeEventListener('loadedmetadata', synchronizeVideo, true);
      pageDocument.removeEventListener('playing', synchronizeVideo, true);
      pageDocument.removeEventListener('visibilitychange', synchronizeVideo);
      pageWindow.removeEventListener('popstate', synchronizeVideo);
      pageWindow.clearInterval(heartbeat);
      unsubscribeMode();
      this.restoreNormalSpeed();
      this.detachVideo();
      if (this.stopController === stop) this.stopController = null;
    };

    this.stopController = stop;
    return stop;
  }

  setMode(mode: AdaptiveSpeedMode): void {
    if (mode === this.snapshot.mode) return;
    this.snapshot = { mode };
    this.engine.reset();
    this.listeners.forEach((listener) => listener());
    this.applyCurrentMode();
  }

  setStrength(strength: number): void {
    this.engine.setStrength(strength);
    this.engine.reset();
    this.applyCurrentMode();
  }

  private attachVideo(video: HTMLVideoElement): void {
    this.restoreNormalSpeed();
    this.detachVideo();
    this.media = createAdaptiveSpeedMedia(video);
    controllerOptions.refreshEvents.forEach((eventName) =>
      video.addEventListener(eventName, this.applyCurrentMode, { passive: true }),
    );
    controllerOptions.recoveryEvents.forEach((eventName) =>
      video.addEventListener(eventName, this.recoverPlayback, { passive: true }),
    );
  }

  private detachVideo(): void {
    controllerOptions.refreshEvents.forEach((eventName) =>
      this.media?.video.removeEventListener(eventName, this.applyCurrentMode),
    );
    controllerOptions.recoveryEvents.forEach((eventName) =>
      this.media?.video.removeEventListener(eventName, this.recoverPlayback),
    );
    this.media?.release();
    this.media = null;
    this.engine.reset();
    this.lastSampleAt = 0;
  }

  private recoverPlayback = (): void => {
    if (this.snapshot.mode !== 'adaptive') return;
    this.restoreNormalSpeed();
  };

  private applyCurrentMode = (): void => {
    const video = this.media?.video;
    if (!video) return;

    const route = getKickRoute(video.ownerDocument.location.pathname, video.ownerDocument.location.search);
    if (route.kind !== 'channel' || video.paused) {
      this.restoreNormalSpeed();
      return;
    }

    if (this.snapshot.mode !== 'adaptive') {
      this.engine.reset();
      this.applyRate(Number(this.snapshot.mode));
      return;
    }

    const now = Date.now();
    if (video.seeking || video.ended || video.error || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
      this.restoreNormalSpeed();
      return;
    }

    if (now - this.lastSampleAt < controllerOptions.heartbeat) return;
    this.lastSampleAt = now;

    const sample = this.media?.readSample(now);
    if (!sample) return;
    const decision = this.engine.decide(sample);

    if (decision.phaseChanged) {
      log.debug('Adaptive Speed state changed', {
        phase: decision.phase,
        bufferSeconds: Math.round(sample.bufferSeconds * 100) / 100,
        liveLatencySeconds:
          sample.liveLatencySeconds === null ? null : Math.round(sample.liveLatencySeconds * 100) / 100,
        playbackRate: decision.playbackRate,
      });
    }

    this.applyAdaptiveRate(decision.playbackRate);
  };

  private applyAdaptiveRate(targetRate: number): void {
    const currentRate = this.media?.video.playbackRate;
    if (currentRate === undefined) return;
    const nextRate =
      targetRate > 1 ? Math.min(targetRate, Math.max(1, currentRate) + controllerOptions.rateRamp) : targetRate;
    this.applyRate(nextRate);
  }

  private applyRate(rate: number): void {
    const video = this.media?.video;
    if (!video) return;
    this.controlsPlaybackRate = true;
    if (Math.abs(video.playbackRate - rate) > 0.002) video.playbackRate = rate;
  }

  private restoreNormalSpeed(): void {
    const releasedRate = getReleasedPlaybackRate(this.controlsPlaybackRate);
    const video = this.media?.video;
    if (video && releasedRate !== null && Math.abs(video.playbackRate - releasedRate) > 0.002) {
      video.playbackRate = releasedRate;
    }
    this.controlsPlaybackRate = false;
    this.engine.reset();
    this.lastSampleAt = 0;
  }
}

export const adaptiveSpeed = new AdaptiveSpeedController();

export function updateAdaptiveSpeedMode(mode: AdaptiveSpeedMode): void {
  adaptiveSpeed.setMode(mode);
  void setModuleSetting(modeSettingId, mode);
}
