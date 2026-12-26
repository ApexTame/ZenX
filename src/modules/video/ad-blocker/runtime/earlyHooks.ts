import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import type { KickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import { readCachedPreferences, resolveChannelPolicy } from '../core/preferences';
import type { AdBlockerPreferences } from '../core/types';
import { installPlaybackInterceptor } from './playbackInterceptor';
import type { PlaybackInterceptorOptions } from './playbackInterceptor';

export interface EarlyAdBlockerHooks {
  worker: KickPlayerWorkerController;
  getPreferences: () => AdBlockerPreferences;
  setPreferences: (next: AdBlockerPreferences) => void;
  resetCancellation: () => void;
  setSegmentListener: (listener: PlaybackInterceptorOptions['onSegments'] | null) => void;
}

const installedHooks = new WeakMap<Window, EarlyAdBlockerHooks>();

// Zero-React, zero-Dexie bootstrap so `window.Worker` and `window.fetch` are patched before Kick initializes IVS or `/playback`.
export function getEarlyAdBlockerHooks(page: Window): EarlyAdBlockerHooks {
  const existing = installedHooks.get(page);
  if (existing) return existing;

  let preferences = readCachedPreferences(page);
  let cancellation = new AbortController();
  let segmentListener: PlaybackInterceptorOptions['onSegments'] | null = null;

  const worker = getKickPlayerWorkerController(page);

  installPlaybackInterceptor(page, {
    policy: (channel) => resolveChannelPolicy(preferences, channel),
    signal: () => cancellation.signal,
    onSegments: (channel, segments) => segmentListener?.(channel, segments),
  });

  const hooks: EarlyAdBlockerHooks = {
    worker,
    getPreferences: () => preferences,
    setPreferences: (next) => {
      preferences = next;
    },
    resetCancellation: () => {
      cancellation.abort();
      cancellation = new AbortController();
    },
    setSegmentListener: (listener) => {
      segmentListener = listener;
    },
  };

  installedHooks.set(page, hooks);
  return hooks;
}

if (typeof window !== 'undefined') {
  getEarlyAdBlockerHooks(window);
}
