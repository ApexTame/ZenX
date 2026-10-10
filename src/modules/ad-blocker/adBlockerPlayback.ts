import { asRecord } from '~/common/objects';
import { readAdBlockerState, writeAdBlockerState } from '~/common/adBlockerState';
import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';
import { getChannelVideoSources, isKickMediaUrl } from '~/lib/Kick/getVideo';
import type { ChannelVideoSource } from '~/lib/Kick/getVideo';
import type { AdBlockReport } from '~/lib/Kick/playerWorkerBridge';

export interface AdBlockerController {
  setEnabled: (enabled: boolean) => void;
  setAdBreakEnabled: (enabled: boolean) => void;
  subscribeAdBlocks: (listener: (report: AdBlockReport) => void) => () => void;
}

const controllers = new WeakMap<Window, AdBlockerController>();

const playbackEndpoint = /\/api\/v\d+\/stream\/[^/]+\/playback(?:[?#]|$)/u;

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof Request) return input.url;
  return input.href;
}

function getRequestChannel(init?: RequestInit): string {
  if (typeof init?.body !== 'string') return '';
  try {
    const request = asRecord(JSON.parse(init.body) as unknown);
    const session = asRecord(request?.video_session);
    const path = session?.url_path;
    return typeof path === 'string' ? (path.split('/').filter(Boolean)[0] ?? '') : '';
  } catch {
    return '';
  }
}

function deriveVodSource(playback: Record<string, unknown>): string | null {
  const thumbnail = playback.thumbnail;
  if (typeof thumbnail !== 'string') return null;
  const marker = '/media/thumbnails/';
  const markerIndex = thumbnail.indexOf(marker);
  if (markerIndex < 0) return null;
  const source = `${thumbnail.slice(0, markerIndex)}/media/hls/master.m3u8`;
  return isKickMediaUrl(source) ? source : null;
}

function getPayloadChannel(payload: Record<string, unknown>, pageWindow: Window): string {
  const session = asRecord(payload.video_session);
  const livestream = asRecord(session?.livestream);
  const channel = asRecord(livestream?.channel) ?? asRecord(session?.channel);
  const slug = channel?.slug ?? session?.slug;
  if (typeof slug === 'string' && slug) return slug;
  return pageWindow.location.pathname.split('/').filter(Boolean)[0] ?? '';
}

function suppressAdSignals(payload: Record<string, unknown>): boolean {
  let changed = false;
  const player = asRecord(payload.video_player);

  for (const key of ['google_ads_sdk', 'pal_sdk']) {
    const sdk = asRecord(player?.[key]);
    if (!sdk) continue;
    if (sdk.initiate_sdk === true) {
      sdk.initiate_sdk = false;
      changed = true;
    }
    if (sdk.sdk_available === true) {
      sdk.sdk_available = false;
      changed = true;
    }
  }

  const session = asRecord(payload.video_session);
  if (session?.auto_ads_enabled === true) {
    session.auto_ads_enabled = false;
    changed = true;
  }
  return changed;
}

function makeJsonResponse(response: Response, payload: Record<string, unknown>): Response {
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.set('content-type', 'application/json');
  return new Response(JSON.stringify(payload), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function getAdBlockerController(pageWindow: Window): AdBlockerController {
  const existing = controllers.get(pageWindow);
  if (existing) return existing;
  const nativeFetch = pageWindow.fetch.bind(pageWindow);
  const workerController = getKickPlayerWorkerController(pageWindow);
  const catalogCache = new Map<string, { entries: ChannelVideoSource[]; storedAt: number }>();
  const catalogRequests = new Map<string, Promise<ChannelVideoSource[]>>();
  let enabled = readAdBlockerState(pageWindow.localStorage);
  let blockAdBreaks = false;
  const listeners = new Set<(report: AdBlockReport) => void>();
  const reportBlock = (report: AdBlockReport): void => {
    if (!enabled) return;
    listeners.forEach((listener) => listener(report));
  };
  workerController.subscribeAdBlocks(reportBlock);

  const getCatalog = async (channel: string): Promise<ChannelVideoSource[]> => {
    const cached = catalogCache.get(channel);
    if (cached && Date.now() - cached.storedAt < 60_000) return cached.entries;
    const pending = catalogRequests.get(channel);
    if (pending) return pending;

    const request = (async (): Promise<ChannelVideoSource[]> => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const entries = await getChannelVideoSources(channel, nativeFetch);
          catalogCache.set(channel, { entries, storedAt: Date.now() });
          return entries;
        } catch {
          // Retry once before keeping Kick's original VOD source.
        }
        if (attempt === 0) {
          await new Promise<void>((resolve): void => {
            pageWindow.setTimeout(resolve, 200);
          });
        }
      }
      return [];
    })().finally((): void => {
      catalogRequests.delete(channel);
    });

    catalogRequests.set(channel, request);
    return request;
  };
  const findVodSource = async (
    playback: Record<string, unknown>,
    session: Record<string, unknown>,
    channel: string,
  ): Promise<string | null> => {
    const derived = deriveVodSource(playback);
    if (derived) return derived;

    const duration = Number(session.video_duration);
    if (!channel || !Number.isFinite(duration) || duration <= 0) return null;
    const title = typeof session.video_title === 'string' ? session.video_title : '';
    const candidates = (await getCatalog(channel))
      .map((entry) => ({ entry, difference: Math.abs(entry.duration - duration) }))
      .filter(({ entry, difference }) => difference <= 3 || (difference <= 15 && title && entry.title === title))
      .sort((first, second) => first.difference - second.difference);
    return candidates[0]?.entry.source ?? null;
  };
  const rewritePlayback = async (response: Response, requestChannel: string): Promise<Response> => {
    if (!response.ok) return response;
    let payload: Record<string, unknown>;
    try {
      const parsed = asRecord(await response.clone().json());
      if (!parsed) return response;
      payload = parsed;
    } catch {
      return response;
    }

    const session = asRecord(payload.video_session);
    if (!enabled) {
      if (blockAdBreaks && session?.video_stream_status === 'live' && session.auto_ads_enabled === true) {
        session.auto_ads_enabled = false;
        return makeJsonResponse(response, payload);
      }
      return response;
    }
    const signalsChanged = suppressAdSignals(payload);
    const playback = asRecord(payload.playback_url);
    const isVod = String(session?.video_stream_status ?? '').toLowerCase() === 'vod';

    if (!session || !playback || !isVod) return signalsChanged ? makeJsonResponse(response, payload) : response;
    const source = await findVodSource(playback, session, requestChannel || getPayloadChannel(payload, pageWindow));
    if (!source) return signalsChanged ? makeJsonResponse(response, payload) : response;

    playback.vod = source;
    playback.vod_session = '';
    return makeJsonResponse(response, payload);
  };

  pageWindow.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await nativeFetch(input, init);
    if ((!enabled && !blockAdBreaks) || !playbackEndpoint.test(getRequestUrl(input))) return response;
    return rewritePlayback(response, getRequestChannel(init));
  };

  const controller: AdBlockerController = {
    subscribeAdBlocks(listener): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    setEnabled(nextEnabled): void {
      enabled = nextEnabled;
      writeAdBlockerState(pageWindow.localStorage, nextEnabled);
      workerController.setAdBlockEnabled(nextEnabled);
    },
    setAdBreakEnabled(nextEnabled): void {
      blockAdBreaks = nextEnabled;
      workerController.setAdBreakEnabled(nextEnabled);
    },
  };
  controllers.set(pageWindow, controller);
  return controller;
}
