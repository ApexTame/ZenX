import { getKickRoute } from '~/common/kickRoute';
import { watchReactHost } from '~/composables/UseReactHook';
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

interface AdaptiveSpeedSnapshot {
  mode: AdaptiveSpeedMode;
}

type SnapshotListener = () => void;

const modeSettingId = 'adaptive-speed-mode';
const controllerOptions = {
  heartbeat: 500,
  rateRampPerSecond: 0.02,
  refreshEvents: ['timeupdate', 'progress', 'canplay'],
  recoveryEvents: ['waiting', 'stalled', 'seeking', 'emptied'],
};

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

    const unsubscribeMode = subscribeModuleSetting(modeSettingId, (value) =>
      this.setMode(normalizeAdaptiveSpeedMode(value)),
    );

    const stopHosts = watchReactHost(
      (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
      (host) => {
        if (!(host instanceof HTMLVideoElement)) return (): void => undefined;
        this.attachVideo(host);
        this.applyCurrentMode();
        const heartbeat = pageWindow.setInterval(this.applyCurrentMode, controllerOptions.heartbeat);
        return (): void => {
          pageWindow.clearInterval(heartbeat);
          if (this.media?.video !== host) return;
          this.restoreNormalSpeed();
          this.detachVideo();
        };
      },
      pageDocument,
    );

    const stop = (): void => {
      stopHosts();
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
    this.applyRate(1);
    this.engine.recover();
    this.lastSampleAt = 0;
  };

  private applyCurrentMode = (): void => {
    const video = this.media?.video;
    if (!video) return;

    const route = getKickRoute(video.ownerDocument.location.pathname, video.ownerDocument.location.search);
    if (route.kind !== 'channel') {
      this.restoreNormalSpeed();
      return;
    }

    if (video.paused) {
      if (this.snapshot.mode === 'adaptive') this.recoverPlayback();
      else this.restoreNormalSpeed();
      return;
    }

    if (this.snapshot.mode !== 'adaptive') {
      this.engine.reset();
      this.applyRate(Number(this.snapshot.mode));
      return;
    }

    const now = performance.now();
    if (video.seeking || video.ended || video.error || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
      this.recoverPlayback();
      return;
    }

    if (now - this.lastSampleAt < controllerOptions.heartbeat) return;
    const elapsedSeconds = this.lastSampleAt ? (now - this.lastSampleAt) / 1000 : controllerOptions.heartbeat / 1000;
    this.lastSampleAt = now;

    const sample = this.media?.readSample(now);
    if (!sample) return;
    const decision = this.engine.decide(sample, elapsedSeconds);

    if (decision.phaseChanged) {
      log.debug('Adaptive Speed state changed', {
        phase: decision.phase,
        bufferSeconds: Math.round(sample.bufferSeconds * 100) / 100,
        liveLatencySeconds:
          sample.liveLatencySeconds === null ? null : Math.round(sample.liveLatencySeconds * 100) / 100,
        playbackRate: decision.playbackRate,
      });
    }

    if (decision.phase === 'protecting') this.applyRate(1);
    else this.applyAdaptiveRate(decision.playbackRate, elapsedSeconds);
  };

  private applyAdaptiveRate(targetRate: number, elapsedSeconds: number): void {
    const currentRate = this.media?.video.playbackRate;
    if (currentRate === undefined) return;
    const ramp = controllerOptions.rateRampPerSecond * Math.min(elapsedSeconds, 1);
    // A lower target is the buffer's current safe speed; only acceleration can wait.
    this.applyRate(Math.min(targetRate, currentRate + ramp));
  }

  private applyRate(rate: number): void {
    const video = this.media?.video;
    if (!video) return;
    this.controlsPlaybackRate = true;
    if (Math.abs(video.playbackRate - rate) > 0.002) video.playbackRate = rate;
  }

  private restoreNormalSpeed(): void {
    const video = this.media?.video;
    if (video && this.controlsPlaybackRate && Math.abs(video.playbackRate - 1) > 0.002) {
      video.playbackRate = 1;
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
