import type { CompressorConfig, GainScrollRule } from '~/modules/video/audio-compressor/compressorConfig';
import { forceCompressorVolume } from '~/modules/video/audio-compressor/compressorVolume';
import type { CompressorNativePlayer } from '~/modules/video/audio-compressor/compressorVolume';

export interface CompressorSnapshot {
  active: boolean;
  available: boolean;
  gain: number;
  gainEnabled: boolean;
  minGain: number;
  maxGain: number;
  shortcut: string;
}

export interface CompressorSession {
  getSnapshot: () => CompressorSnapshot;
  subscribe: (listener: () => void) => () => void;
  bind: (player: CompressorNativePlayer, host: HTMLElement) => void;
  unbind: () => void;
  updateConfig: (config: CompressorConfig) => void;
  contains: (target: EventTarget | null) => boolean;
  toggle: () => void;
  setGain: (value: number, preview?: boolean) => void;
  handleWheel: (event: WheelEvent) => boolean;
}

type AudioRouteMode = 'none' | 'bypass' | 'compressor' | 'compressor-gain';

interface AudioGraph {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  compressor: DynamicsCompressorNode;
  gain: GainNode;
  route: AudioRouteMode;
}

const paramSmoothingSeconds = 0.015;

// A media element can only be captured once per AudioContext. Share one context per document
// and cache each captured video's graph so re-enabling or re-attaching reuses it safely.
const documentContexts = new WeakMap<Document, AudioContext>();
const videoGraphs = new WeakMap<HTMLVideoElement, AudioGraph>();
const gainWheelRules = new WeakMap<HTMLElement, (event: WheelEvent) => boolean>();

export function isGainWheelEvent(host: HTMLElement, event: WheelEvent): boolean {
  return gainWheelRules.get(host)?.(event) ?? false;
}

function getDocumentAudioContext(pageDocument: Document): AudioContext {
  const existing = documentContexts.get(pageDocument);
  if (existing) return existing;

  const context = new AudioContext();
  documentContexts.set(pageDocument, context);

  const onPageHide = (event: PageTransitionEvent): void => {
    if (event.persisted) return;
    context.close().catch(() => undefined);
    pageDocument.defaultView?.removeEventListener('pagehide', onPageHide);
    documentContexts.delete(pageDocument);
  };
  pageDocument.defaultView?.addEventListener('pagehide', onPageHide);
  return context;
}

function setAudioParam(param: AudioParam, value: number, context: AudioContext): void {
  if (context.state === 'running') {
    param.setTargetAtTime(value, context.currentTime, paramSmoothingSeconds);
  } else {
    param.value = value;
  }
}

function connectGraph(graph: AudioGraph, mode: Exclude<AudioRouteMode, 'none'>): void {
  if (graph.route === mode) return;
  graph.source.disconnect();
  graph.compressor.disconnect();
  graph.gain.disconnect();

  if (mode === 'bypass') {
    graph.source.connect(graph.context.destination);
  } else if (mode === 'compressor-gain') {
    graph.source.connect(graph.compressor);
    graph.compressor.connect(graph.gain);
    graph.gain.connect(graph.context.destination);
  } else {
    graph.source.connect(graph.compressor);
    graph.compressor.connect(graph.context.destination);
  }
  graph.route = mode;
}

function matchesGainScrollRule(event: WheelEvent, rule: GainScrollRule): boolean {
  if (rule.rightMouse && (event.buttons & 2) === 0) return false;
  if (rule.modifier === 'alt' && !event.altKey) return false;
  if (rule.modifier === 'shift' && !event.shiftKey) return false;
  if (rule.modifier === 'ctrl' && !event.ctrlKey) return false;
  return true;
}

function isCapturableVideo(video: HTMLVideoElement): boolean {
  const source = video.src || video.currentSrc;
  return source.startsWith('blob:') || (!source && Boolean(video.srcObject));
}

export function createCompressorSession(video: HTMLVideoElement, initialConfig: CompressorConfig): CompressorSession {
  const listeners = new Set<() => void>();
  let config = initialConfig;
  let player: CompressorNativePlayer | null = null;
  let host: HTMLElement | null = null;
  let binding: AbortController | null = null;
  let manualActive: boolean | null = null;
  let manualGain: number | null = null;
  let suppressContextMenu = false;
  let restoreVolume: (() => void) | null = null;

  let snapshot: CompressorSnapshot = {
    active: false,
    available: false,
    gain: initialConfig.gain,
    gainEnabled: initialConfig.gainEnabled,
    minGain: initialConfig.minGain,
    maxGain: initialConfig.maxGain,
    shortcut: initialConfig.shortcut,
  };

  const clampGain = (value: number): number => Math.min(config.maxGain, Math.max(config.minGain, value));

  const publish = (patch: Partial<CompressorSnapshot>): void => {
    let changed = false;
    for (const [key, value] of Object.entries(patch)) {
      if (snapshot[key as keyof CompressorSnapshot] !== value) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  };

  const syncForcedVolume = (active: boolean): void => {
    const shouldForce = active && config.gainEnabled && config.forceVolume;
    if (!shouldForce) {
      restoreVolume?.();
      restoreVolume = null;
      return;
    }
    if (!restoreVolume && player && host) {
      restoreVolume = forceCompressorVolume(player, host);
    }
  };

  const setActiveRoute = (active: boolean): void => {
    const graph = videoGraphs.get(video);
    if (graph) {
      connectGraph(graph, active ? (config.gainEnabled ? 'compressor-gain' : 'compressor') : 'bypass');
    }
    publish({ active });
    syncForcedVolume(active);
  };

  const ensureGraph = (): AudioGraph | null => {
    const existing = videoGraphs.get(video);
    if (existing) return existing;

    const context = getDocumentAudioContext(video.ownerDocument);
    // Capture only once AudioContext is running so autoplay-blocked streams stay audible natively.
    if (context.state !== 'running') {
      context
        .resume()
        .then(refresh)
        .catch(() => undefined);
      return null;
    }

    const compressor = new DynamicsCompressorNode(context);
    const gain = new GainNode(context);
    const source = new MediaElementAudioSourceNode(context, { mediaElement: video });
    const graph: AudioGraph = { context, source, compressor, gain, route: 'none' };
    connectGraph(graph, 'bypass');
    videoGraphs.set(video, graph);
    return graph;
  };

  const applyNodeParameters = (graph: AudioGraph): void => {
    const { compressor, gain, context } = graph;
    setAudioParam(compressor.threshold, config.threshold, context);
    setAudioParam(compressor.knee, config.knee, context);
    setAudioParam(compressor.ratio, config.ratio, context);
    setAudioParam(compressor.attack, config.attack, context);
    setAudioParam(compressor.release, config.release, context);
    setAudioParam(gain.gain, manualGain ?? snapshot.gain, context);
  };

  const apply = (): void => {
    const wanted = snapshot.available && (manualActive ?? config.enabledByDefault);
    if (!wanted) {
      setActiveRoute(false);
      return;
    }

    try {
      const graph = ensureGraph();
      if (!graph) return;
      if (graph.context.state !== 'running') {
        graph.context.resume().catch(() => undefined);
      }
      applyNodeParameters(graph);
      setActiveRoute(true);
    } catch {
      setActiveRoute(false);
    }
  };

  const refresh = (): void => {
    const available =
      player !== null && video.isConnected && typeof AudioContext !== 'undefined' && isCapturableVideo(video);

    publish({
      available,
      gain: clampGain(manualGain ?? config.gain),
      gainEnabled: config.gainEnabled,
      minGain: config.minGain,
      maxGain: config.maxGain,
      shortcut: config.shortcut,
    });
    apply();
  };

  const onContextMenu = (event: MouseEvent): void => {
    if (!suppressContextMenu) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    suppressContextMenu = false;
  };

  const onWakeInteraction = (event: Event): void => {
    if (event.type === 'pointerdown') suppressContextMenu = false;
    const graph = videoGraphs.get(video);
    if ((manualActive ?? config.enabledByDefault) && (!graph || graph.context.state !== 'running')) {
      refresh();
    }
  };

  const setGain = (value: number, preview = false): void => {
    if (!Number.isFinite(value)) return;
    const clamped = clampGain(value);
    manualGain = clamped;

    const graph = videoGraphs.get(video);
    if (graph) setAudioParam(graph.gain.gain, clamped, graph.context);

    if (snapshot.active && config.gainEnabled && config.forceVolume && clamped > 0) {
      player?.setMuted(false);
    }
    if (!preview) publish({ gain: clamped });
  };

  const canHandleWheel = (event: WheelEvent): boolean => {
    const rule = config.gainScroll;
    if (!snapshot.active || !config.gainEnabled || !rule || !event.deltaY || !Number.isFinite(event.deltaY)) {
      return false;
    }
    return matchesGainScrollRule(event, rule);
  };

  const handleWheel = (event: WheelEvent): boolean => {
    if (!canHandleWheel(event)) return false;
    const currentGain = manualGain ?? snapshot.gain;
    setGain(currentGain + (event.deltaY < 0 ? 1 : -1) * config.scrollStep);
    if ((event.buttons & 2) !== 0) suppressContextMenu = true;
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    bind: (nextPlayer, nextHost) => {
      binding?.abort();
      player = nextPlayer;
      host = nextHost;
      binding = new AbortController();
      const { signal } = binding;

      for (const event of ['loadedmetadata', 'loadstart', 'emptied', 'playing']) {
        video.addEventListener(event, refresh, { signal });
      }
      nextHost.addEventListener('contextmenu', onContextMenu, { signal, capture: true });
      gainWheelRules.set(nextHost, canHandleWheel);
      signal.addEventListener('abort', () => {
        if (gainWheelRules.get(nextHost) === canHandleWheel) gainWheelRules.delete(nextHost);
      });
      nextHost.addEventListener('wheel', handleWheel, { signal, capture: true, passive: false });

      const pageDocument = video.ownerDocument;
      pageDocument.addEventListener('visibilitychange', refresh, { signal });
      pageDocument.addEventListener('pointerdown', onWakeInteraction, { signal, capture: true });
      pageDocument.addEventListener('keydown', onWakeInteraction, { signal, capture: true });
      refresh();
    },
    unbind: () => {
      binding?.abort();
      binding = null;
      suppressContextMenu = false;
      setActiveRoute(false);
      publish({ available: false });
      player = null;
      host = null;
    },
    updateConfig: (nextConfig) => {
      config = nextConfig;
      if (manualGain !== null) manualGain = clampGain(manualGain);
      refresh();
    },
    contains: (target) => target instanceof Node && host?.contains(target) === true,
    toggle: () => {
      if (!snapshot.available) return;
      manualActive = !snapshot.active;
      apply();
    },
    setGain,
    handleWheel,
  };
}
