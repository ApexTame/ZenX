import { readModuleSetting } from '~/db/moduleSettings';
import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import { startNativeAdBlocker } from './adBlockerNative';
import { interceptAdPlayback } from './adBlockerPlayback';
import {
  AdBlockerSettingIds as ids,
  getAdBlockerPolicy,
  parseAdBlockerWhitelist,
  readAdBlockerPreferences,
  recordAdBlock,
  recordAdSegments,
  saveAdBlockerPreferences,
} from './adBlockerState';
import type { AdBlockerPreferences } from './adBlockerState';
import { mountAdBlockerNotice } from './components/AdBlockerNotice';

interface AdBlockerController {
  start: () => () => void;
  refresh: () => void;
}

const controllers = new WeakMap<Window, AdBlockerController>();

export function getAdBlockerController(page: Window): AdBlockerController {
  const existing = controllers.get(page);
  if (existing) return existing;
  // Install before Kick requests playback. Hydrated module settings take over at start().
  let preferences = readAdBlockerPreferences(page);
  let savedPreferences = JSON.stringify(preferences);
  let running = false;
  let cancellation = new AbortController();
  let native: ReturnType<typeof startNativeAdBlocker> | undefined;
  let removeNotice: (() => void) | undefined;
  let unsubscribe: (() => void) | undefined;
  const worker = getKickPlayerWorkerController(page);
  const policy = (channel: string) => getAdBlockerPolicy(preferences, channel);
  interceptAdPlayback(page, {
    policy,
    signal: () => cancellation.signal,
    onSegments: (kind, channel, segments) =>
      recordAdSegments(kind, channel, segments, 'preroll', page.location.pathname),
  });

  const refresh = (): void => {
    if (!running) return;
    const all = readModuleSetting(ids.all) === true;
    const next: AdBlockerPreferences = {
      live: all || readModuleSetting(ids.live) === true,
      vod: all || readModuleSetting(ids.vod) === true,
      endStream: all || readModuleSetting(ids.endStream) === true,
      banners: all || readModuleSetting(ids.banners) === true,
      whitelist: parseAdBlockerWhitelist(readModuleSetting(ids.whitelist)),
    };
    const changed = JSON.stringify(next) !== JSON.stringify(preferences);
    if (changed) {
      cancellation.abort();
      cancellation = new AbortController();
      preferences = next;
    }
    const signature = JSON.stringify(next);
    if (signature !== savedPreferences) {
      saveAdBlockerPreferences(page, next);
      savedPreferences = signature;
    }
    worker.configureAdBlocker(preferences);
    if (changed || !native) {
      native?.dispose();
      native = undefined;
      if (next.live || next.vod || next.endStream || next.banners)
        native = startNativeAdBlocker(page, policy, (kind, channel) => recordAdBlock(kind, channel));
    }
    const notice = readModuleSetting(ids.notice) !== false && (next.live || next.vod);
    if (notice && !removeNotice) removeNotice = mountAdBlockerNotice();
    else if (!notice) {
      removeNotice?.();
      removeNotice = undefined;
    }
  };

  const controller: AdBlockerController = {
    refresh,
    start: () => {
      running = true;
      unsubscribe?.();
      unsubscribe = worker.subscribeAdBlocks((report) => {
        if (policy(report.channel)[report.kind])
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
        cancellation.abort();
        cancellation = new AbortController();
        native?.dispose();
        native = undefined;
        removeNotice?.();
        removeNotice = undefined;
        unsubscribe?.();
        unsubscribe = undefined;
        preferences = { live: false, vod: false, endStream: false, banners: false, whitelist: [] };
        worker.configureAdBlocker(preferences);
      };
    },
  };
  controllers.set(page, controller);
  return controller;
}
