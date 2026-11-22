import { forceCompressorVolume } from '~/modules/video/audio-compressor/compressorVolume';
import type { CompressorNativePlayer } from '~/modules/video/audio-compressor/compressorVolume';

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

interface CompressorState {
  configuration: CompressorConfiguration;
  graph: AudioGraph | null;
  player: CompressorNativePlayer | null;
  host: HTMLElement | null;
  binding: AbortController | null;
  manual: boolean | null;
  manualGain: number | null;
  scrolledWithRightMouse: boolean;
  routing: string;
  restoreVolume: (() => void) | null;
  stopRetirement: (() => void) | null;
  snapshot: CompressorSnapshot;
}

export interface CompressorPlayer {
  getSnapshot: () => CompressorSnapshot;
  subscribe: (listener: () => void) => () => void;
  bind: (player: CompressorNativePlayer, host: HTMLElement) => void;
  unbind: () => void;
  updateConfiguration: (configuration: CompressorConfiguration) => void;
  contains: (target: EventTarget | null) => boolean;
  toggle: () => void;
  setGain: (value: number, preview?: boolean) => void;
  handleWheel: (event: WheelEvent) => boolean;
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

export function createCompressorPlayer(
  video: HTMLVideoElement,
  initialConfiguration: CompressorConfiguration,
): CompressorPlayer {
  const listeners = new Set<() => void>();
  const state: CompressorState = {
    configuration: initialConfiguration,
    graph: null,
    player: null,
    host: null,
    binding: null,
    manual: null,
    manualGain: null,
    scrolledWithRightMouse: false,
    routing: '',
    restoreVolume: null,
    stopRetirement: null,
    snapshot: {
      active: false,
      available: false,
      gain: initialConfiguration.gain,
      gainEnabled: initialConfiguration.gainEnabled,
      minGain: initialConfiguration.minGain,
      maxGain: initialConfiguration.maxGain,
      shortcut: initialConfiguration.shortcut,
    },
  };

  const clampGain = (value: number): number =>
    Math.max(state.configuration.minGain, Math.min(state.configuration.maxGain, value));

  const publish = (update: Partial<CompressorSnapshot>): void => {
    if (Object.entries(update).every(([key, value]) => state.snapshot[key as keyof CompressorSnapshot] === value))
      return;
    state.snapshot = { ...state.snapshot, ...update };
    listeners.forEach((listener) => listener());
  };

  const route = (active: boolean): void => {
    const { configuration, graph, player, host } = state;
    const nextRouting = active ? (configuration.gainEnabled ? 'gain' : 'compressor') : 'bypass';
    if (graph && state.routing !== nextRouting) {
      graph.source.disconnect();
      graph.compressor.disconnect();
      graph.gain.disconnect();
      if (!active) graph.source.connect(graph.context.destination);
      else {
        graph.source.connect(graph.compressor);
        if (configuration.gainEnabled) {
          graph.compressor.connect(graph.gain);
          graph.gain.connect(graph.context.destination);
        } else graph.compressor.connect(graph.context.destination);
      }
      state.routing = nextRouting;
    }
    publish({ active });
    const force = active && configuration.gainEnabled && configuration.forceVolume;
    if (!force) {
      state.restoreVolume?.();
      state.restoreVolume = null;
    } else if (!state.restoreVolume && player && host) {
      state.restoreVolume = forceCompressorVolume(player, host);
    }
  };

  const createGraph = (): AudioGraph | null => {
    const context = getAudioContext(video.ownerDocument);
    // Capture only once audio is running; blocked autoplay leaves native playback untouched.
    if (context.state !== 'running') {
      void context
        .resume()
        .then(refresh)
        .catch(() => undefined);
      return null;
    }
    const compressor = new DynamicsCompressorNode(context);
    const gain = new GainNode(context);
    const source = new MediaElementAudioSourceNode(context, { mediaElement: video });
    source.connect(context.destination);
    state.graph = { context, source, compressor, gain };
    return state.graph;
  };

  const configureGraph = (): void => {
    if (!state.graph) return;
    const { compressor, gain } = state.graph;
    const { configuration } = state;
    compressor.threshold.value = Math.max(-100, Math.min(0, configuration.threshold));
    compressor.knee.value = Math.max(0, Math.min(40, configuration.knee));
    compressor.ratio.value = Math.max(1, Math.min(20, configuration.ratio));
    compressor.attack.value = Math.max(0, Math.min(1, configuration.attack));
    compressor.release.value = Math.max(0, Math.min(1, configuration.release));
    gain.gain.value = state.snapshot.gain;
  };

  const apply = (): void => {
    const wanted = state.snapshot.available && (state.manual ?? state.configuration.enabledByDefault);
    if (!wanted) {
      route(false);
      return;
    }
    try {
      const currentGraph = state.graph ?? createGraph();
      if (!currentGraph) return;
      if (currentGraph.context.state !== 'running') void currentGraph.context.resume().catch(() => undefined);
      configureGraph();
      route(true);
    } catch {
      route(false);
    }
  };

  const refresh = (): void => {
    const source = video.src || video.currentSrc;
    const available =
      state.player !== null &&
      video.isConnected &&
      typeof AudioContext !== 'undefined' &&
      (source.startsWith('blob:') || (!source && Boolean(video.srcObject)));
    publish({
      available,
      gain: clampGain(state.manualGain ?? state.configuration.gain),
      gainEnabled: state.configuration.gainEnabled,
      minGain: state.configuration.minGain,
      maxGain: state.configuration.maxGain,
      shortcut: state.configuration.shortcut,
    });
    apply();
  };

  const onContextMenu = (event: MouseEvent): void => {
    if (!state.scrolledWithRightMouse) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    state.scrolledWithRightMouse = false;
  };

  const wake = (event: Event): void => {
    if (event.type === 'pointerdown') state.scrolledWithRightMouse = false;
    if (
      (state.manual ?? state.configuration.enabledByDefault) &&
      (!state.graph || state.graph.context.state !== 'running')
    )
      refresh();
  };

  const setGain = (value: number, preview = false): void => {
    if (!Number.isFinite(value)) return;
    state.manualGain = clampGain(value);
    if (state.graph) state.graph.gain.gain.value = state.manualGain;
    if (
      state.snapshot.active &&
      state.configuration.gainEnabled &&
      state.configuration.forceVolume &&
      state.manualGain > 0
    ) {
      state.player?.setMuted(false);
    }
    if (!preview) publish({ gain: state.manualGain });
  };

  return {
    getSnapshot: () => state.snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    bind: (nextPlayer, nextHost) => {
      state.stopRetirement?.();
      state.stopRetirement = null;
      state.player = nextPlayer;
      state.host = nextHost;
      state.binding = new AbortController();
      const { signal } = state.binding;
      for (const event of ['loadedmetadata', 'loadstart', 'emptied', 'playing']) {
        video.addEventListener(event, refresh, { signal });
      }
      nextHost.addEventListener('contextmenu', onContextMenu, { signal, capture: true });
      const pageDocument = video.ownerDocument;
      pageDocument.addEventListener('visibilitychange', refresh, { signal });
      pageDocument.addEventListener('pointerdown', wake, { signal, capture: true });
      pageDocument.addEventListener('keydown', wake, { signal, capture: true });
      refresh();
    },
    unbind: () => {
      state.binding?.abort();
      state.binding = null;
      state.scrolledWithRightMouse = false;
      route(false);
      publish({ available: false });
      state.player = null;
      state.host = null;
      if (!state.graph) return;
      // Feature disable preserves live playback. Detached sources stop processing,
      // but remain reusable if Kick reattaches the same native video.
      const capturedGraph = state.graph;
      const retire = (): void => {
        if (video.isConnected) return;
        capturedGraph.source.disconnect();
        state.routing = '';
        state.stopRetirement?.();
        state.stopRetirement = null;
      };
      if (!video.isConnected) retire();
      else {
        const observer = new MutationObserver(retire);
        observer.observe(video.ownerDocument, { childList: true, subtree: true });
        state.stopRetirement = (): void => observer.disconnect();
      }
    },
    updateConfiguration: (nextConfiguration) => {
      state.configuration = nextConfiguration;
      if (state.manualGain !== null) state.manualGain = clampGain(state.manualGain);
      refresh();
    },
    contains: (target) => target instanceof Node && state.host?.contains(target) === true,
    toggle: () => {
      if (!state.snapshot.available) return;
      state.manual = !state.snapshot.active;
      apply();
    },
    setGain,
    handleWheel: (event) => {
      const mode = state.configuration.gainScroll;
      if (
        !state.snapshot.active ||
        !state.configuration.gainEnabled ||
        !mode ||
        !event.deltaY ||
        !Number.isFinite(event.deltaY)
      )
        return false;
      if (mode % 2 === 0 && !(event.buttons & 2)) return false;
      if ((mode === 3 || mode === 4) && !event.altKey) return false;
      if ((mode === 5 || mode === 6) && !event.shiftKey) return false;
      if ((mode === 7 || mode === 8) && !event.ctrlKey) return false;
      setGain((state.manualGain ?? state.snapshot.gain) + (event.deltaY < 0 ? 1 : -1) * state.configuration.scrollStep);
      if (event.buttons & 2) state.scrolledWithRightMouse = true;
      if (event.cancelable) event.preventDefault();
      event.stopImmediatePropagation();
      return true;
    },
  };
}
