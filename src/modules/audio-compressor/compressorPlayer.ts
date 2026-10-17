import { forceCompressorVolume } from '~/modules/audio-compressor/compressorVolume';
import type { CompressorNativePlayer } from '~/modules/audio-compressor/compressorVolume';

export interface CompressorConfiguration {
  enabledByDefault: boolean;
  shortcut: string;
  gainEnabled: boolean;
  forceVolume: boolean;
  gain: number;
  minGain: number;
  maxGain: number;
  gainScroll: number;
  scrollStep: number;
  threshold: number;
  knee: number;
  ratio: number;
  attack: number;
  release: number;
}

interface CompressorSnapshot extends Pick<CompressorConfiguration, 'gainEnabled' | 'minGain' | 'maxGain' | 'shortcut'> {
  active: boolean;
  available: boolean;
  gain: number;
}

interface AudioGraph {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  compressor: DynamicsCompressorNode;
  gain: GainNode;
}

// A media element can only be captured once. Share its document's context so
// temporarily detached Kick videos can reuse their source without extra contexts.
const contexts = new WeakMap<Document, AudioContext>();
function getAudioContext(pageDocument: Document): AudioContext {
  const existing = contexts.get(pageDocument);
  if (existing) return existing;
  const context = new AudioContext();
  contexts.set(pageDocument, context);
  const close = (event: PageTransitionEvent): void => {
    if (event.persisted) return;
    void context.close().catch(() => undefined);
    pageDocument.defaultView?.removeEventListener('pagehide', close);
    contexts.delete(pageDocument);
  };
  pageDocument.defaultView?.addEventListener('pagehide', close);
  return context;
}

export class CompressorPlayer {
  private graph: AudioGraph | null = null;
  private player: CompressorNativePlayer | null = null;
  private host: HTMLElement | null = null;
  private binding: AbortController | null = null;
  private manual: boolean | null = null;
  private manualGain: number | null = null;
  private scrolledWithRightMouse = false;
  private routing = '';
  private restoreVolume: (() => void) | null = null;
  private stopRetirement: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private snapshot: CompressorSnapshot;
  private readonly video: HTMLVideoElement;
  private configuration: CompressorConfiguration;

  constructor(video: HTMLVideoElement, configuration: CompressorConfiguration) {
    this.video = video;
    this.configuration = configuration;
    this.snapshot = {
      active: false,
      available: false,
      gain: configuration.gain,
      gainEnabled: configuration.gainEnabled,
      minGain: configuration.minGain,
      maxGain: configuration.maxGain,
      shortcut: configuration.shortcut,
    };
  }

  getSnapshot = (): CompressorSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  };

  bind(player: CompressorNativePlayer, host: HTMLElement): void {
    this.stopRetirement?.();
    this.stopRetirement = null;
    this.player = player;
    this.host = host;
    this.binding = new AbortController();
    const { signal } = this.binding;
    for (const event of ['loadedmetadata', 'loadstart', 'emptied', 'playing']) {
      this.video.addEventListener(event, this.refresh, { signal });
    }
    host.addEventListener('contextmenu', this.onContextMenu, { signal, capture: true });
    const pageDocument = this.video.ownerDocument;
    pageDocument.addEventListener('visibilitychange', this.refresh, { signal });
    pageDocument.addEventListener('pointerdown', this.wake, { signal, capture: true });
    pageDocument.addEventListener('keydown', this.wake, { signal, capture: true });
    this.refresh();
  }

  unbind(): void {
    this.binding?.abort();
    this.binding = null;
    this.scrolledWithRightMouse = false;
    this.route(false);
    this.publish({ available: false });
    this.player = null;
    this.host = null;
    if (!this.graph) return;
    // Feature disable preserves live playback. Detached sources stop processing,
    // but remain reusable if Kick reattaches the same native video.
    const graph = this.graph;
    const retire = (): void => {
      if (this.video.isConnected) return;
      graph.source.disconnect();
      this.routing = '';
      this.stopRetirement?.();
      this.stopRetirement = null;
    };
    if (!this.video.isConnected) retire();
    else {
      const observer = new MutationObserver(retire);
      observer.observe(this.video.ownerDocument, { childList: true, subtree: true });
      this.stopRetirement = (): void => observer.disconnect();
    }
  }

  updateConfiguration(configuration: CompressorConfiguration): void {
    this.configuration = configuration;
    if (this.manualGain !== null) this.manualGain = this.clampGain(this.manualGain);
    this.refresh();
  }

  contains(target: EventTarget | null): boolean {
    return target instanceof Node && this.host?.contains(target) === true;
  }

  toggle = (): void => {
    if (!this.snapshot.available) return;
    this.manual = !this.snapshot.active;
    this.apply();
  };

  setGain = (value: number, preview = false): void => {
    if (!Number.isFinite(value)) return;
    this.manualGain = this.clampGain(value);
    if (this.graph) this.graph.gain.gain.value = this.manualGain;
    if (
      this.snapshot.active &&
      this.configuration.gainEnabled &&
      this.configuration.forceVolume &&
      this.manualGain > 0
    ) {
      this.player?.setMuted(false);
    }
    if (!preview) this.publish({ gain: this.manualGain });
  };

  handleWheel(event: WheelEvent): boolean {
    const mode = this.configuration.gainScroll;
    if (
      !this.snapshot.active ||
      !this.configuration.gainEnabled ||
      !mode ||
      !event.deltaY ||
      !Number.isFinite(event.deltaY)
    )
      return false;
    if (mode % 2 === 0 && !(event.buttons & 2)) return false;
    if ((mode === 3 || mode === 4) && !event.altKey) return false;
    if ((mode === 5 || mode === 6) && !event.shiftKey) return false;
    if ((mode === 7 || mode === 8) && !event.ctrlKey) return false;
    this.setGain((this.manualGain ?? this.snapshot.gain) + (event.deltaY < 0 ? 1 : -1) * this.configuration.scrollStep);
    if (event.buttons & 2) this.scrolledWithRightMouse = true;
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }

  private clampGain(value: number): number {
    return Math.max(this.configuration.minGain, Math.min(this.configuration.maxGain, value));
  }

  private onContextMenu = (event: MouseEvent): void => {
    if (this.scrolledWithRightMouse) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.scrolledWithRightMouse = false;
    }
  };

  private wake = (event: Event): void => {
    if (event.type === 'pointerdown') this.scrolledWithRightMouse = false;
    if ((this.manual ?? this.configuration.enabledByDefault) && (!this.graph || this.graph.context.state !== 'running'))
      this.refresh();
  };

  private refresh = (): void => {
    const source = this.video.src || this.video.currentSrc;
    const available =
      this.player !== null &&
      this.video.isConnected &&
      typeof AudioContext !== 'undefined' &&
      (source.startsWith('blob:') || (!source && Boolean(this.video.srcObject)));
    this.publish({
      available,
      gain: this.clampGain(this.manualGain ?? this.configuration.gain),
      gainEnabled: this.configuration.gainEnabled,
      minGain: this.configuration.minGain,
      maxGain: this.configuration.maxGain,
      shortcut: this.configuration.shortcut,
    });
    this.apply();
  };

  private apply(): void {
    const wanted = this.snapshot.available && (this.manual ?? this.configuration.enabledByDefault);
    if (!wanted) {
      this.route(false);
      return;
    }
    try {
      const graph = this.graph ?? this.createGraph();
      if (!graph) return;
      if (graph.context.state !== 'running') void graph.context.resume().catch(() => undefined);
      this.configureGraph();
      this.route(true);
    } catch {
      this.route(false);
    }
  }

  private createGraph(): AudioGraph | null {
    const context = getAudioContext(this.video.ownerDocument);
    // Capture only once audio is running; blocked autoplay leaves native playback untouched.
    if (context.state !== 'running') {
      void context
        .resume()
        .then(this.refresh)
        .catch(() => undefined);
      return null;
    }
    const compressor = new DynamicsCompressorNode(context);
    const gain = new GainNode(context);
    const source = new MediaElementAudioSourceNode(context, { mediaElement: this.video });
    source.connect(context.destination);
    this.graph = { context, source, compressor, gain };
    return this.graph;
  }

  private configureGraph(): void {
    if (!this.graph) return;
    const { compressor, gain } = this.graph;
    const config = this.configuration;
    compressor.threshold.value = Math.max(-100, Math.min(0, config.threshold));
    compressor.knee.value = Math.max(0, Math.min(40, config.knee));
    compressor.ratio.value = Math.max(1, Math.min(20, config.ratio));
    compressor.attack.value = Math.max(0, Math.min(1, config.attack));
    compressor.release.value = Math.max(0, Math.min(1, config.release));
    gain.gain.value = this.snapshot.gain;
  }

  private route(active: boolean): void {
    const graph = this.graph;
    const routing = active ? (this.configuration.gainEnabled ? 'gain' : 'compressor') : 'bypass';
    if (graph && this.routing !== routing) {
      graph.source.disconnect();
      graph.compressor.disconnect();
      graph.gain.disconnect();
      if (!active) graph.source.connect(graph.context.destination);
      else {
        graph.source.connect(graph.compressor);
        if (this.configuration.gainEnabled) {
          graph.compressor.connect(graph.gain);
          graph.gain.connect(graph.context.destination);
        } else graph.compressor.connect(graph.context.destination);
      }
      this.routing = routing;
    }
    this.publish({ active });
    const force = active && this.configuration.gainEnabled && this.configuration.forceVolume;
    if (!force) {
      this.restoreVolume?.();
      this.restoreVolume = null;
    } else if (!this.restoreVolume && this.player && this.host) {
      this.restoreVolume = forceCompressorVolume(this.player, this.host);
    }
  }

  private publish(update: Partial<CompressorSnapshot>): void {
    if (Object.entries(update).every(([key, value]) => this.snapshot[key as keyof CompressorSnapshot] === value))
      return;
    this.snapshot = { ...this.snapshot, ...update };
    this.listeners.forEach((listener) => listener());
  }
}
