import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import type { KickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import { readCachedPreferences, resolveChannelPolicy } from '../core/preferences';
import type { AdBlockerPreferences, BlockedAdSegment } from '../core/types';
import { installPlaybackInterceptor } from './playbackInterceptor';

export interface EarlyAdBlockerHooks {
  worker: KickPlayerWorkerController;
  getPreferences: () => AdBlockerPreferences;
  setPreferences: (next: AdBlockerPreferences) => void;
  getSignal: () => AbortSignal;
  resetCancellation: () => void;
  setSegmentListener: (
    listener: ((kind: 'live' | 'vod', channel: string, segments: BlockedAdSegment[]) => void) | null,
  ) => void;
}

const installedHooks = new WeakMap<Window, EarlyAdBlockerHooks>();

// Zero-React, zero-Dexie bootstrap so `window.Worker` and `window.fetch` are patched before Kick initializes IVS or `/playback`.
export function getEarlyAdBlockerHooks(page: Window): EarlyAdBlockerHooks {
  const existing = installedHooks.get(page);
  if (existing) return existing;

  let preferences = readCachedPreferences(page);
  let cancellation = new AbortController();
  let segmentListener: ((kind: 'live' | 'vod', channel: string, segments: BlockedAdSegment[]) => void) | null = null;

  const worker = getKickPlayerWorkerController(page);

  installPlaybackInterceptor(page, {
    policy: (channel) => resolveChannelPolicy(preferences, channel),
    signal: () => cancellation.signal,
    onSegments: (kind, channel, segments) => segmentListener?.(kind, channel, segments),
  });

  const hooks: EarlyAdBlockerHooks = {
    worker,
    getPreferences: () => preferences,
    setPreferences: (next) => {
      preferences = next;
    },
    getSignal: () => cancellation.signal,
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
