import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { readAdBlockerState, writeAdBlockerState } from '~/common/adBlockerState';
import { getChannelVideoSources, isKickMediaUrl } from '~/lib/Kick/getVideo';
import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import type { AdBlockReport } from '~/lib/Kick/playerWorkerBridge';
import { replaceResponseBody } from '~/lib/response';

export interface AdBlockerController {
  setEnabled: (enabled: boolean) => void;
  setAdBreakEnabled: (enabled: boolean) => void;
  subscribeAdBlocks: (listener: (report: AdBlockReport) => void) => () => void;
}

const controllers = new WeakMap<Window, AdBlockerController>();

function untilAborted<Value>(operation: Promise<Value>, signal: AbortSignal): Promise<Value | null> {
  return new Promise((resolve) => {
    const finish = (value: Value | null): void => {
      signal.removeEventListener('abort', cancel);
      resolve(value);
    };
    const cancel = (): void => finish(null);
    signal.addEventListener('abort', cancel, { once: true });
    void operation.then(finish, () => finish(null));
    if (signal.aborted) cancel();
  });
}

export function getAdBlockerController(page: Window): AdBlockerController {
  const existing = controllers.get(page);
  if (existing) return existing;
  const nativeFetch = page.fetch.bind(page);
  const worker = getKickPlayerWorkerController(page);
  const listeners = new Set<(report: AdBlockReport) => void>();
  const sources = new Map<string, { url: string | null; expires: number }>();
  const state = {
    enabled: false,
    adBreak: false,
    cancellation: new AbortController(),
  };
  try {
    state.enabled = readAdBlockerState(page.localStorage);
  } catch {
    // The browser may refuse access to site storage entirely.
  }

  const verifySource = async (value: unknown, signal: AbortSignal): Promise<string | null> => {
    if (!isKickMediaUrl(value)) return null;
    const url = new URL(value);
    if (url.protocol !== 'https:' || !url.pathname.endsWith('.m3u8')) return null;
    const response = await nativeFetch(url.href, { signal, cache: 'no-store' });
    if (
      !response.ok ||
      (response.url && (!isKickMediaUrl(response.url) || new URL(response.url).protocol !== 'https:'))
    )
      return null;
    const body = await response.text();
    return body.trimStart().startsWith('#EXTM3U') && body.includes('#EXT-X-STREAM-INF:') ? url.href : null;
  };

  const resolveVod = async (
    session: Record<string, unknown>,
    playback: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<string | null> => {
    const route = getKickRoute(page.location.pathname, page.location.search, page.location.hostname);
    const ids = new Set(
      [session.video_id, route.kind === 'vod' ? route.videoId : undefined]
        .filter((id): id is string | number => typeof id === 'string' || typeof id === 'number')
        .map(String),
    );
    const thumbnail = typeof playback.thumbnail === 'string' ? playback.thumbnail : '';
    const key = JSON.stringify([route.channelSlug, [...ids], thumbnail]);
    const cached = sources.get(key);
    if (cached && cached.expires > Date.now()) return cached.url;
    const remember = (url: string | null): string | null => {
      if (!signal.aborted) {
        sources.set(key, { url, expires: Date.now() + (url ? 60_000 : 5_000) });
        if (sources.size > 8) sources.delete(sources.keys().next().value!);
      }
      return url;
    };
    if (isKickMediaUrl(thumbnail)) {
      const candidate = new URL(thumbnail);
      const position = candidate.pathname.indexOf('/media/thumbnails/');
      if (position >= 0) {
        candidate.pathname = `${candidate.pathname.slice(0, position)}/media/hls/master.m3u8`;
        try {
          const source = await verifySource(candidate.href, signal);
          if (source) return remember(source);
        } catch {
          if (signal.aborted) return null;
        }
      }
    }
    if (!ids.size || signal.aborted) return remember(null);
    const livestream = asRecord(session.livestream);
    const channel = asRecord(livestream?.channel) ?? asRecord(session.channel);
    const slug = typeof channel?.slug === 'string' ? channel.slug : route.channelSlug;
    if (!/^[a-z0-9_-]{1,100}$/iu.test(slug)) return remember(null);
    try {
      const videos = await getChannelVideoSources(slug, nativeFetch, signal);
      const matching = videos.filter((video) => video.ids.some((id) => ids.has(id)));
      const candidates = [...new Set(matching.map((video) => video.source))];
      return remember(candidates.length === 1 ? await verifySource(candidates[0], signal) : null);
    } catch {
      return remember(null);
    }
  };

  page.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (!state.enabled && !state.adBreak) return nativeFetch(input, init);
    const url = new URL(input instanceof Request ? input.url : String(input), page.location.href);
    if (!/(?:^|\.)kick\.com$/u.test(url.hostname) || !/^\/api\/v\d+\/stream\/[^/]+\/playback\/?$/u.test(url.pathname))
      return nativeFetch(input, init);
    const active = state.cancellation.signal;
    const path = page.location.pathname;
    worker.setAdBlockEnabled(state.enabled);
    worker.setAdBreakEnabled(state.adBreak);
    const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const response = await nativeFetch(input, init);
    if (!response.ok || active.aborted || caller?.aborted) return response;
    const deadline = new AbortController();
    const timeout = page.setTimeout(() => deadline.abort(), 2_500);
    const signal = AbortSignal.any([active, deadline.signal, ...(caller ? [caller] : [])]);
    try {
      const payload = asRecord(await untilAborted(response.clone().json() as Promise<unknown>, signal));
      const session = asRecord(payload?.video_session);
      if (!payload || !session) return response;
      const live = String(session.video_stream_status).toLowerCase() === 'live';
      let changed = false;
      if (state.enabled) {
        const player = asRecord(payload.video_player);
        for (const key of ['google_ads_sdk', 'pal_sdk']) {
          const sdk = asRecord(player?.[key]);
          if (!sdk) continue;
          for (const flag of ['initiate_sdk', 'sdk_available']) {
            if (sdk[flag] !== false) {
              sdk[flag] = false;
              changed = true;
            }
          }
        }
      }
      if ((state.enabled || (state.adBreak && live)) && session.auto_ads_enabled !== false) {
        session.auto_ads_enabled = false;
        changed = true;
      }
      const playback = asRecord(payload.playback_url);
      if (state.enabled && !live && playback && typeof playback.vod === 'string') {
        const source = await untilAborted(resolveVod(session, playback, signal), signal);
        if (source && (playback.vod !== source || playback.vod_session !== '')) {
          playback.vod = source;
          playback.vod_session = '';
          changed = true;
        }
      }
      if (!changed || active.aborted || caller?.aborted || path !== page.location.pathname) return response;
      return replaceResponseBody(response, JSON.stringify(payload), 'application/json');
    } catch {
      return response;
    } finally {
      page.clearTimeout(timeout);
    }
  };

  worker.subscribeAdBlocks((report) => {
    if (!state.enabled || !report.segments.length) return;
    for (let offset = 0; offset < report.segments.length; offset += 512) {
      page.postMessage(
        { type: 'ad-stats-record', report: { ...report, segments: report.segments.slice(offset, offset + 512) } },
        page.location.origin,
      );
    }
    listeners.forEach((listener) => listener(report));
  });
  const invalidate = (): void => {
    state.cancellation.abort();
    state.cancellation = new AbortController();
    sources.clear();
  };
  const controller: AdBlockerController = {
    setEnabled: (enabled) => {
      if (state.enabled !== enabled) invalidate();
      state.enabled = enabled;
      try {
        writeAdBlockerState(page.localStorage, enabled);
      } catch {
        // Active blocking still works when site storage is unavailable.
      }
      worker.setAdBlockEnabled(enabled);
    },
    setAdBreakEnabled: (enabled) => {
      if (state.adBreak !== enabled) invalidate();
      state.adBreak = enabled;
      worker.setAdBreakEnabled(enabled);
    },
    subscribeAdBlocks: (listener) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
  controllers.set(page, controller);
  return controller;
}
