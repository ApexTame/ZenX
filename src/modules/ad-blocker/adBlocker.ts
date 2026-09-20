import { asRecord } from '~/common/objects';
import { readAdBlockerState, writeAdBlockerState } from '~/common/adBlockerState';
import { getKickPlayerWorkerController } from '~/lib/Kick/playerWorker';

interface AdBlockerController {
  setEnabled: (enabled: boolean) => void;
}

interface CatalogEntry {
  duration: number;
  source: string;
  title: string;
}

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

function isKickMediaUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const hostname = new URL(value).hostname;
    return hostname === 'kick.com' || hostname.endsWith('.kick.com');
  } catch {
    return false;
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

function parseCatalog(value: unknown): CatalogEntry[] {
  const response = asRecord(value);
  const entries = Array.isArray(value) ? value : Array.isArray(response?.data) ? response.data : [];
  return entries.flatMap((value): CatalogEntry[] => {
    const entry = asRecord(value);
    const duration = Number(entry?.duration) / 1000;
    const source = entry?.source;
    const title = entry?.session_title ?? entry?.title;
    if (!Number.isFinite(duration) || !isKickMediaUrl(source)) return [];
    return [{ duration, source, title: typeof title === 'string' ? title : '' }];
  });
}

export function createAdBlockerController(pageWindow: Window): AdBlockerController {
  const nativeFetch = pageWindow.fetch.bind(pageWindow);
  const workerController = getKickPlayerWorkerController(pageWindow);
  const catalogCache = new Map<string, { entries: CatalogEntry[]; storedAt: number }>();
  const catalogRequests = new Map<string, Promise<CatalogEntry[]>>();
  let enabled = readAdBlockerState(pageWindow.localStorage);

  const getCatalog = async (channel: string): Promise<CatalogEntry[]> => {
    const cached = catalogCache.get(channel);
    if (cached && Date.now() - cached.storedAt < 60_000) return cached.entries;
    const pending = catalogRequests.get(channel);
    if (pending) return pending;

    const request = (async (): Promise<CatalogEntry[]> => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const response = await nativeFetch(`https://kick.com/api/v2/channels/${encodeURIComponent(channel)}/videos`, {
            cache: 'no-store',
          });
          if (response.ok) {
            const entries = parseCatalog(await response.json());
            catalogCache.set(channel, { entries, storedAt: Date.now() });
            return entries;
          }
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

    const signalsChanged = suppressAdSignals(payload);
    const session = asRecord(payload.video_session);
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
    if (!enabled || !playbackEndpoint.test(getRequestUrl(input))) return response;
    return rewritePlayback(response, getRequestChannel(init));
  };

  return {
    setEnabled(nextEnabled): void {
      enabled = nextEnabled;
      writeAdBlockerState(pageWindow.localStorage, nextEnabled);
      workerController.setAdBlockEnabled(nextEnabled);
    },
  };
}
