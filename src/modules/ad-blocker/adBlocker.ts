import { asRecord } from '~/common/objects';
import { getKickRoute } from '~/common/kickRoute';
import { readModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import { replaceResponseBody } from '~/lib/response';
import { startBannerAds } from './adBlockerBanners';
import { startEndStreamAds } from './adBlockerEndStream';
import { createLiveAdSource } from './adBlockerLive';
import { createVodAdSource } from './adBlockerVod';
import {
  AdBlockerSettingIds,
  getAdBlockerChannel,
  getAdBlockerPolicy,
  normalizeAdBlockerChannel,
  parseAdBlockerWhitelist,
  readAdBlockerPreferences,
  recordAdBlock,
  saveAdBlockerPreferences,
} from './adBlockerState';
import type { AdBlockerPreferences, AdBlockKind } from './adBlockerState';
import { mountAdBlockerNotice } from './components/AdBlockerNotice';

const controllers = new WeakMap<Window, { refresh: () => void }>();

export function getAdBlockerController(page: Window): { refresh: () => void } {
  const existing = controllers.get(page);
  if (existing) return existing;
  const request = page.fetch.bind(page);
  const worker = getKickPlayerWorkerController(page);
  const liveSource = createLiveAdSource(request);
  const vodSource = createVodAdSource(request);
  const reported = new Set<string>();
  let preferences = readAdBlockerPreferences(page);
  let cancellation = new AbortController();
  let signature = JSON.stringify(preferences);
  let endStream: ReturnType<typeof startEndStreamAds> | undefined;
  let banners: ReturnType<typeof startBannerAds> | undefined;
  let removeNotice: (() => void) | undefined;
  const enabled = (kind: AdBlockKind, channel = getAdBlockerChannel(page)): boolean =>
    getAdBlockerPolicy(preferences, channel || getAdBlockerChannel(page))[kind];
  const recordNative = (kind: 'endStream' | 'banners', channel: string): void => {
    if (enabled(kind, channel)) recordAdBlock(kind, channel);
  };
  const applyNative = (): void => {
    if (preferences.endStream) {
      if (endStream) endStream.refresh();
      else
        endStream = startEndStreamAds({
          enabled: (channel) => enabled('endStream', channel),
          onBlocked: (channel) => recordNative('endStream', channel),
          document: page.document,
        });
    } else {
      endStream?.dispose();
      endStream = undefined;
    }
    if (preferences.banners) {
      if (banners) banners.refresh();
      else
        banners = startBannerAds({
          enabled: (channel) => enabled('banners', channel),
          onBlocked: (channel) => recordNative('banners', channel),
          document: page.document,
        });
    } else {
      banners?.dispose();
      banners = undefined;
    }
    const notice = readModuleSetting(AdBlockerSettingIds.notice) !== false && (preferences.live || preferences.vod);
    if (notice && !removeNotice) removeNotice = mountAdBlockerNotice();
    else if (!notice) {
      removeNotice?.();
      removeNotice = undefined;
    }
  };

  page.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input), page.location.href);
    if (
      (!preferences.live && !preferences.vod) ||
      !/(?:^|\.)kick\.com$/u.test(url.hostname) ||
      !/^\/api\/v\d+\/stream\/[^/]+\/playback\/?$/u.test(url.pathname)
    )
      return request(input, init);
    worker.configureVodAds(preferences.vod, preferences.whitelist);
    const active = cancellation.signal;
    const path = page.location.pathname;
    const response = await request(input, init);
    if (!response.ok || active.aborted) return response;
    const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const deadline = new AbortController();
    const timer = page.setTimeout(() => deadline.abort(), 2500);
    const signal = AbortSignal.any([active, deadline.signal, ...(caller ? [caller] : [])]);
    try {
      const envelope = asRecord(await response.clone().json());
      const payload = asRecord(envelope?.video_session) ? envelope : asRecord(envelope?.data);
      const session = asRecord(payload?.video_session);
      const playback = asRecord(payload?.playback_url);
      if (!payload || !session || !playback || signal.aborted) return response;
      const channel =
        (typeof session.video_series === 'string' && normalizeAdBlockerChannel(session.video_series)) ||
        getAdBlockerChannel(page);
      if (!channel) return response;
      const live = String(session.video_stream_status).toLowerCase() === 'live';
      const kind = live ? 'live' : 'vod';
      if (!enabled(kind, channel)) return response;
      const original = JSON.stringify(envelope);
      const player = asRecord(payload.video_player);
      for (const name of ['google_ads_sdk', 'pal_sdk']) {
        const sdk = asRecord(player?.[name]);
        if (sdk) {
          sdk.initiate_sdk = false;
          sdk.sdk_available = false;
        }
      }
      session.auto_ads_enabled = false;
      let liveReport: string | undefined;
      if (live && typeof playback.live === 'string') {
        const address = await liveSource(channel, signal);
        if (address && playback.live !== address) {
          playback.live = address;
          liveReport = `${channel}:${String(session.video_id)}`;
        }
      } else if (!live && typeof playback.vod === 'string') {
        const route = getKickRoute(path, page.location.search, page.location.hostname);
        const address = await vodSource(
          channel,
          session,
          playback,
          route.kind === 'vod' ? route.videoId : undefined,
          signal,
        );
        if (address) {
          playback.vod = address;
          playback.vod_session = '';
        }
      }
      if (signal.aborted || path !== page.location.pathname || !enabled(kind, channel)) return response;
      const body = JSON.stringify(envelope);
      if (body === original) return response;
      const replacement = replaceResponseBody(response, body, 'application/json');
      if (liveReport && !reported.has(liveReport)) {
        reported.add(liveReport);
        if (reported.size > 128) reported.delete(reported.values().next().value!);
        recordAdBlock('live', channel, 1, 0, 'stream');
      }
      return replacement;
    } catch {
      return response;
    } finally {
      page.clearTimeout(timer);
    }
  };

  worker.subscribeAdBlocks((report) => {
    if (enabled('vod', report.channel))
      recordAdBlock(
        'vod',
        report.channel,
        report.segments.length,
        report.segments.reduce((seconds, segment) => seconds + segment.duration, 0),
        'preroll',
      );
  });
  const refresh = (): void => {
    const all = readModuleSetting(AdBlockerSettingIds.all) === true;
    const next: AdBlockerPreferences = {
      live: all || readModuleSetting(AdBlockerSettingIds.live) === true,
      vod: all || readModuleSetting(AdBlockerSettingIds.vod) === true,
      endStream: all || readModuleSetting(AdBlockerSettingIds.endStream) === true,
      banners: all || readModuleSetting(AdBlockerSettingIds.banners) === true,
      whitelist: parseAdBlockerWhitelist(readModuleSetting(AdBlockerSettingIds.whitelist)),
    };
    const nextSignature = JSON.stringify(next);
    if (signature !== nextSignature) {
      cancellation.abort();
      cancellation = new AbortController();
      preferences = next;
      signature = nextSignature;
      saveAdBlockerPreferences(page, preferences);
      worker.configureVodAds(preferences.vod, preferences.whitelist);
    }
    applyNative();
  };
  subscribeModuleSetting(AdBlockerSettingIds.whitelist, refresh);
  const controller = { refresh };
  controllers.set(page, controller);
  applyNative();
  return controller;
}
