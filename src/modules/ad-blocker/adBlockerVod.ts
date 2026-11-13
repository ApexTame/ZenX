import { AdRequestDomains, rewriteVodAds } from './adBlockerPlaylist';
import type { BlockedVodSegment } from './adBlockerPlaylist';

export type { BlockedVodSegment } from './adBlockerPlaylist';

export function createVodAdSource(request: typeof fetch) {
  const sources = new Map<string, string>();
  const contentUrl = (value: unknown): URL | null => {
    if (typeof value !== 'string') return null;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' &&
        /^(?:stream\.kick\.com|production-kick-vod[.-][a-z0-9.-]+)$/u.test(url.hostname) &&
        /\/media\/hls\/master\.m3u8$/u.test(url.pathname)
        ? url
        : null;
    } catch {
      return null;
    }
  };
  return async (
    channel: string,
    session: Record<string, unknown>,
    playback: Record<string, unknown>,
    videoId: string | undefined,
    signal: AbortSignal,
  ): Promise<string | null> => {
    signal.throwIfAborted();
    const id = typeof session.video_id === 'string' ? session.video_id : videoId;
    if (!id || (videoId && id !== videoId)) return null;
    const direct = contentUrl(playback.vod);
    if (direct) return direct.href;
    const key = `${channel}:${id}`;
    const cached = sources.get(key);
    if (cached) return cached;
    if (typeof playback.thumbnail !== 'string') return null;
    let candidate: URL | null;
    try {
      const thumbnail = new URL(playback.thumbnail);
      const marker = thumbnail.pathname.indexOf('/media/thumbnails/');
      if (marker === -1) return null;
      thumbnail.pathname = `${thumbnail.pathname.slice(0, marker)}/media/hls/master.m3u8`;
      candidate = contentUrl(thumbnail.href);
    } catch {
      return null;
    }
    if (!candidate) return null;
    const response = await request(candidate.href, { signal });
    if (!response.ok || (response.url && !contentUrl(response.url))) return null;
    const body = await response.text();
    if (signal.aborted || !/^#EXTM3U(?:\r?\n|$)/u.test(body) || !body.includes('#EXT-X-STREAM-INF:')) return null;
    // Only immutable unsigned addresses are reused; signed URLs must be resolved again.
    if (!candidate.search) {
      sources.set(key, candidate.href);
      if (sources.size > 8) sources.delete(sources.keys().next().value!);
    }
    return candidate.href;
  };
}

export async function getVodAdSegments(
  address: string,
  request: typeof fetch,
  signal: AbortSignal,
): Promise<BlockedVodSegment[]> {
  const url = new URL(address);
  if (url.protocol !== 'https:' || !/(?:^|\.)kick\.com$/u.test(url.hostname) || !url.pathname.endsWith('.m3u8'))
    return [];
  const master = await request(address, { signal });
  if (!master.ok) return [];
  const body = await master.text();
  const base = master.url || address;
  if (!body.includes('#EXT-X-STREAM-INF:')) return rewriteVodAds(body, base, AdRequestDomains).segments;
  const variant = body.split(/\r?\n/u).find((line) => line.trim() && !line.startsWith('#'));
  if (!variant) return [];
  const mediaUrl = new URL(variant.trim(), base);
  if (mediaUrl.protocol !== 'https:' || !/(?:^|\.)(?:kick\.com|live-video\.net)$/u.test(mediaUrl.hostname)) return [];
  const media = await request(mediaUrl.href, { signal });
  return media.ok ? rewriteVodAds(await media.text(), media.url || mediaUrl.href, AdRequestDomains).segments : [];
}
