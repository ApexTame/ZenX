import { watchReactHost } from '~/composables/UseReactHook';

export interface CompressorConfiguration {
  gain: number;
  threshold: number;
  knee: number;
  ratio: number;
  attack: number;
  release: number;
}

export interface CompressorSnapshot {
  active: boolean;
  transitioning: boolean;
}

type SnapshotListener = () => void;

const defaultConfiguration: CompressorConfiguration = {
  gain: 1,
  threshold: -50,
  knee: 40,
  ratio: 12,
  attack: 0,
  release: 0.25,
};

export function applyCompressorConfiguration(
  compressor: Pick<DynamicsCompressorNode, 'threshold' | 'knee' | 'ratio' | 'attack' | 'release'>,
  gain: Pick<GainNode, 'gain'>,
  configuration: CompressorConfiguration,
): void {
  compressor.threshold.value = configuration.threshold;
  compressor.knee.value = configuration.knee;
  compressor.ratio.value = configuration.ratio;
  compressor.attack.value = configuration.attack;
  compressor.release.value = configuration.release;
  gain.gain.value = configuration.gain;
}

class AudioCompressor {
  private activationVersion = 0;
  private context: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private gain: GainNode | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private routedVideo: HTMLVideoElement | null = null;
  private targetVideo: HTMLVideoElement | null = null;
  private configuration = { ...defaultConfiguration };
  private snapshot: CompressorSnapshot = { active: false, transitioning: false };
  private sources = new WeakMap<HTMLVideoElement, MediaElementAudioSourceNode>();
  private listeners = new Set<SnapshotListener>();
  private stopWatching: (() => void) | null = null;

  getSnapshot = (): CompressorSnapshot => this.snapshot;

  subscribe = (listener: SnapshotListener): (() => void) => {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  };

  start(pageDocument: Document): () => void {
    this.stopWatching?.();

    const handleVisibility = (): void => this.resume();
    const stopVideo = watchReactHost(
      (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
      (video) => {
        if (!(video instanceof HTMLVideoElement)) return (): void => undefined;
        const attach = (): void => {
          this.targetVideo = video;
          if (this.snapshot.active) this.routeTo(video);
          this.resume();
        };
        video.addEventListener('loadedmetadata', attach);
        video.addEventListener('playing', attach);
        attach();
        return (): void => {
          video.removeEventListener('loadedmetadata', attach);
          video.removeEventListener('playing', attach);
          if (this.targetVideo !== video) return;
          this.targetVideo = null;
          this.routeDirectly();
        };
      },
      pageDocument,
    );
    pageDocument.addEventListener('visibilitychange', handleVisibility);

    const stop = (): void => {
      stopVideo();
      pageDocument.removeEventListener('visibilitychange', handleVisibility);
      this.deactivate();
      if (this.stopWatching === stop) this.stopWatching = null;
    };

    this.stopWatching = stop;
    return stop;
  }

  updateConfiguration(update: Partial<CompressorConfiguration>): void {
    this.configuration = { ...this.configuration, ...update };
    if (this.compressor && this.gain) applyCompressorConfiguration(this.compressor, this.gain, this.configuration);
  }

  toggle = async (): Promise<void> => {
    if (this.snapshot.transitioning) return;
    if (this.snapshot.active) {
      this.deactivate();
      return;
    }

    this.publish({ transitioning: true });

    try {
      await this.activate();
    } catch {
      this.deactivate();
    } finally {
      this.publish({ transitioning: false });
    }
  };

  private async activate(): Promise<void> {
    const version = this.activationVersion;
    const video = this.targetVideo;
    if (!video?.isConnected) throw new Error('Kick player video was not found.');

    if (!this.context) {
      this.context = new AudioContext();
      this.context.addEventListener('statechange', (): void => this.resume());
    }
    this.compressor ??= this.context.createDynamicsCompressor();
    this.gain ??= this.context.createGain();
    applyCompressorConfiguration(this.compressor, this.gain, this.configuration);
    await this.context.resume();
    if (version !== this.activationVersion || this.targetVideo !== video || !video.isConnected) return;
    this.routeTo(video);
    this.publish({ active: true });
  }

  private routeTo(video: HTMLVideoElement): void {
    if (!this.context || !this.compressor || !this.gain) return;
    if (video === this.routedVideo && this.source) return;

    this.routeDirectly();
    const source = this.sources.get(video) ?? this.context.createMediaElementSource(video);
    this.sources.set(video, source);
    source.disconnect();
    this.compressor.disconnect();
    this.gain.disconnect();
    source.connect(this.compressor);
    this.compressor.connect(this.gain);
    this.gain.connect(this.context.destination);
    this.source = source;
    this.routedVideo = video;
  }

  private routeDirectly(): void {
    if (!this.source || !this.context) return;
    this.source.disconnect();
    this.source.connect(this.context.destination);
    this.compressor?.disconnect();
    this.gain?.disconnect();
    this.source = null;
    this.routedVideo = null;
  }

  private resume(): void {
    if (!this.snapshot.active || !this.context || this.context.state === 'running' || this.context.state === 'closed') {
      return;
    }

    void this.context.resume().catch(() => undefined);
  }

  private deactivate(): void {
    this.activationVersion += 1;
    this.routeDirectly();
    this.publish({ active: false });
  }

  private publish(update: Partial<CompressorSnapshot>): void {
    const next = { ...this.snapshot, ...update };
    if (next.active === this.snapshot.active && next.transitioning === this.snapshot.transitioning) return;
    this.snapshot = next;
    this.listeners.forEach((listener) => listener());
  }
}

export const audioCompressor = new AudioCompressor();
