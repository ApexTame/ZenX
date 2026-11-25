import { rewriteVodAds } from './playlist';
import { AdRequestDomains } from './types';
import type { BlockedAdSegment } from './types';

function parseDirectVodMaster(value: unknown): URL | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const isKickVodHost = /^(?:stream\.kick\.com|production-kick-vod[.-][a-z0-9.-]+)$/u.test(url.hostname);
    return url.protocol === 'https:' && isKickVodHost && /\/media\/hls\/master\.m3u8$/u.test(url.pathname) ? url : null;
  } catch {
    return null;
  }
}

function deriveMasterFromThumbnail(thumbnail: unknown): URL | null {
  if (typeof thumbnail !== 'string') return null;
  try {
    const url = new URL(thumbnail);
    const marker = url.pathname.indexOf('/media/thumbnails/');
    if (marker === -1) return null;
    url.pathname = `${url.pathname.slice(0, marker)}/media/hls/master.m3u8`;
    return parseDirectVodMaster(url.href);
  } catch {
    return null;
  }
}

export function createVodAdSource(request: typeof fetch) {
  const cachedMasters = new Map<string, string>();

  return async (
    channel: string,
    session: Record<string, unknown>,
    playback: Record<string, unknown>,
    routeVideoId: string | undefined,
    signal: AbortSignal,
  ): Promise<string | null> => {
    signal.throwIfAborted();

    const videoId = typeof session.video_id === 'string' ? session.video_id : routeVideoId;
    if (!videoId || (routeVideoId && videoId !== routeVideoId)) return null;

    const directMaster = parseDirectVodMaster(playback.vod);
    if (directMaster) return directMaster.href;

    const cacheKey = `${channel}:${videoId}`;
    const cached = cachedMasters.get(cacheKey);
    if (cached) return cached;

    const candidate = deriveMasterFromThumbnail(playback.thumbnail);
    if (!candidate) return null;

    const response = await request(candidate.href, { signal });
    if (!response.ok || (response.url && !parseDirectVodMaster(response.url))) return null;

    const body = await response.text();
    if (signal.aborted || !/^#EXTM3U(?:\r?\n|$)/u.test(body) || !body.includes('#EXT-X-STREAM-INF:')) {
      return null;
    }

    // Only reuse unsigned immutable URLs; signed URLs must be resolved fresh.
    if (!candidate.search) {
      cachedMasters.set(cacheKey, candidate.href);
      if (cachedMasters.size > 8) {
        const oldestKey = cachedMasters.keys().next().value;
        if (oldestKey !== undefined) cachedMasters.delete(oldestKey);
      }
    }

    return candidate.href;
  };
}

export async function inspectVodAdSegments(
  masterAddress: string,
  request: typeof fetch,
  signal: AbortSignal,
): Promise<BlockedAdSegment[]> {
  const url = new URL(masterAddress);
  const isKickPlaylist =
    url.protocol === 'https:' && /(?:^|\.)kick\.com$/u.test(url.hostname) && url.pathname.endsWith('.m3u8');
  if (!isKickPlaylist) return [];

  const masterResponse = await request(masterAddress, { signal });
  if (!masterResponse.ok) return [];

  const masterBody = await masterResponse.text();
  const base = masterResponse.url || masterAddress;

  if (!masterBody.includes('#EXT-X-STREAM-INF:')) {
    return rewriteVodAds(masterBody, base, AdRequestDomains).segments;
  }

  const firstVariant = masterBody.split(/\r?\n/u).find((line) => line.trim() && !line.startsWith('#'));
  if (!firstVariant) return [];

  const variantUrl = new URL(firstVariant.trim(), base);
  const isTrustedVariant =
    variantUrl.protocol === 'https:' && /(?:^|\.)(?:kick\.com|live-video\.net)$/u.test(variantUrl.hostname);
  if (!isTrustedVariant) return [];

  const mediaResponse = await request(variantUrl.href, { signal });
  if (!mediaResponse.ok) return [];

  return rewriteVodAds(await mediaResponse.text(), mediaResponse.url || variantUrl.href, AdRequestDomains).segments;
}
