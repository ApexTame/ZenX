import { readModuleSetting } from '~/db/moduleSettings';
import { mountAdBlockerNotice } from './components/AdBlockerNotice';
import {
  cachePreferences,
  DisabledPreferences,
  hasAnyBlockingEnabled,
  parseWhitelist,
  preferencesEqual,
  resolveChannelPolicy,
} from './core/preferences';
import { recordAdBlock, recordAdSegments } from './core/statsStore';
import { AdBlockerSettingIds as ids } from './core/types';
import type { AdBlockerPreferences } from './core/types';
import { getEarlyAdBlockerHooks } from './runtime/earlyHooks';
import { startNativeAdBlocker } from './runtime/nativeBlocker';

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

  // Reuse early fetch and worker hooks installed before Kick's player boot; hydrated settings take over in start().
  const early = getEarlyAdBlockerHooks(page);
  let lastCached: AdBlockerPreferences = early.getPreferences();
  let running = false;
  let nativeBlocker: ReturnType<typeof startNativeAdBlocker> | undefined;
  let removeNotice: (() => void) | undefined;
  let unsubscribeWorker: (() => void) | undefined;

  const { worker } = early;
  const policy = (channel: string) => resolveChannelPolicy(early.getPreferences(), channel);

  early.setSegmentListener((kind, channel, segments) =>
    recordAdSegments(kind, channel, segments, 'preroll', page.location.pathname),
  );

  const syncNativeBlocker = (changed: boolean): void => {
    if (!changed && nativeBlocker) return;
    nativeBlocker?.dispose();
    nativeBlocker = hasAnyBlockingEnabled(early.getPreferences())
      ? startNativeAdBlocker(page, policy, (kind, channel) => recordAdBlock(kind, channel))
      : undefined;
  };

  const syncNotice = (): void => {
    const current = early.getPreferences();
    const shouldShowNotice = readModuleSetting(ids.notice) !== false && (current.live || current.vod);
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
    const changed = !preferencesEqual(next, early.getPreferences());

    if (changed) {
      early.resetCancellation();
      early.setPreferences(next);
    }

    if (!preferencesEqual(next, lastCached)) {
      cachePreferences(page, next);
      lastCached = next;
    }

    worker.configureAdBlocker(next);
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
        early.resetCancellation();
        nativeBlocker?.dispose();
        nativeBlocker = undefined;
        removeNotice?.();
        removeNotice = undefined;
        unsubscribeWorker?.();
        unsubscribeWorker = undefined;
        const disabled = { ...DisabledPreferences };
        early.setPreferences(disabled);
        worker.configureAdBlocker(disabled);
      };
    },
  };

  controllers.set(page, controller);
  return controller;
}
