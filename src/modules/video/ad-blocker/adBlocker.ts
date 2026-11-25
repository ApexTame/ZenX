import { readModuleSetting } from '~/db/moduleSettings';
import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import { mountAdBlockerNotice } from './components/AdBlockerNotice';
import {
  cachePreferences,
  DisabledPreferences,
  hasAnyBlockingEnabled,
  parseWhitelist,
  preferencesEqual,
  readCachedPreferences,
  resolveChannelPolicy,
} from './core/preferences';
import { recordAdBlock, recordAdSegments } from './core/statsStore';
import { AdBlockerSettingIds as ids } from './core/types';
import type { AdBlockerPreferences } from './core/types';
import { startNativeAdBlocker } from './runtime/nativeBlocker';
import { installPlaybackInterceptor } from './runtime/playbackInterceptor';

export interface AdBlockerController {
  start: () => () => void;
  refresh: () => void;
}

const controllers = new WeakMap<Window, AdBlockerController>();

function readCurrentPreferences(): AdBlockerPreferences {
  const blockAll = readModuleSetting(ids.all) === true;
  return {
    live: blockAll || readModuleSetting(ids.live) === true,
    vod: blockAll || readModuleSetting(ids.vod) === true,
    endStream: blockAll || readModuleSetting(ids.endStream) === true,
    banners: blockAll || readModuleSetting(ids.banners) === true,
    whitelist: parseWhitelist(readModuleSetting(ids.whitelist)),
  };
}

export function getAdBlockerController(page: Window): AdBlockerController {
  const existing = controllers.get(page);
  if (existing) return existing;

  // Install fetch and worker hooks early using cached preferences; hydrated settings take over in start().
  let preferences = readCachedPreferences(page);
  let lastCached: AdBlockerPreferences = preferences;
  let running = false;
  let cancellation = new AbortController();
  let nativeBlocker: ReturnType<typeof startNativeAdBlocker> | undefined;
  let removeNotice: (() => void) | undefined;
  let unsubscribeWorker: (() => void) | undefined;

  const worker = getKickPlayerWorkerController(page);
  const policy = (channel: string) => resolveChannelPolicy(preferences, channel);

  installPlaybackInterceptor(page, {
    policy,
    signal: () => cancellation.signal,
    onSegments: (kind, channel, segments) =>
      recordAdSegments(kind, channel, segments, 'preroll', page.location.pathname),
  });

  const resetCancellation = (): void => {
    cancellation.abort();
    cancellation = new AbortController();
  };

  const syncNativeBlocker = (changed: boolean): void => {
    if (!changed && nativeBlocker) return;
    nativeBlocker?.dispose();
    nativeBlocker = hasAnyBlockingEnabled(preferences)
      ? startNativeAdBlocker(page, policy, (kind, channel) => recordAdBlock(kind, channel))
      : undefined;
  };

  const syncNotice = (): void => {
    const shouldShowNotice = readModuleSetting(ids.notice) !== false && (preferences.live || preferences.vod);
    if (shouldShowNotice && !removeNotice) {
      removeNotice = mountAdBlockerNotice();
    } else if (!shouldShowNotice && removeNotice) {
      removeNotice();
      removeNotice = undefined;
    }
  };

  const refresh = (): void => {
    if (!running) return;

    const next = readCurrentPreferences();
    const changed = !preferencesEqual(next, preferences);

    if (changed) {
      resetCancellation();
      preferences = next;
    }

    if (!preferencesEqual(next, lastCached)) {
      cachePreferences(page, next);
      lastCached = next;
    }

    worker.configureAdBlocker(preferences);
    syncNativeBlocker(changed);
    syncNotice();
  };

  const controller: AdBlockerController = {
    refresh,
    start: () => {
      running = true;

      unsubscribeWorker?.();
      unsubscribeWorker = worker.subscribeAdBlocks((report) => {
        if (!policy(report.channel)[report.kind]) return;
        recordAdSegments(
          report.kind,
          report.channel,
          report.segments,
          report.kind === 'vod' ? 'preroll' : 'stream',
          page.location.pathname,
        );
      });

      refresh();

      return (): void => {
        running = false;
        resetCancellation();
        nativeBlocker?.dispose();
        nativeBlocker = undefined;
        removeNotice?.();
        removeNotice = undefined;
        unsubscribeWorker?.();
        unsubscribeWorker = undefined;
        preferences = { ...DisabledPreferences };
        worker.configureAdBlocker(preferences);
      };
    },
  };

  controllers.set(page, controller);
  return controller;
}
