import type { getChannel } from '~/lib/Kick/getChannel';

export interface LiveAdSource {
  address: string;
  playlist: string;
}

// Serialized into Kick's IVS media worker via `.toString()`. Keep all runtime dependencies local or caller-supplied.
export function createLiveAdSource(request: typeof fetch, loadChannel: typeof getChannel) {
  const cachedAddresses = new Map<string, { url: string; expiresAt: number }>();

  const isTrustedPlaylistUrl = (url: URL): boolean =>
    url.protocol === 'https:' && /(?:^|\.)live-video\.net$/u.test(url.hostname) && url.pathname.endsWith('.m3u8');

  const absolutizePlaylist = (body: string, base: URL): string =>
    body
      .split(/\r?\n/u)
      .map((line) => {
        if (!line.trim()) return line;
        if (!line.startsWith('#')) return new URL(line.trim(), base).href;
        return line.replace(/\bURI="([^"]+)"/gu, (_match, uri: string) => `URI="${new URL(uri, base).href}"`);
      })
      .join('\n');

  return async (channel: string, signal: AbortSignal): Promise<LiveAdSource | null> => {
    if (signal.aborted || !/^[a-z0-9_-]{1,100}$/u.test(channel)) return null;

    const deadline = AbortSignal.any([signal, AbortSignal.timeout(4_500)]);
    const cached = cachedAddresses.get(channel);

    try {
      let sourceUrl = cached && cached.expiresAt > Date.now() ? cached.url : null;

      if (!sourceUrl) {
        const channelData = await loadChannel(channel, deadline, 'no-store', request);
        if (!channelData.livestream || typeof channelData.playback_url !== 'string') return null;
        sourceUrl = channelData.playback_url;
      }

      const parsedUrl = new URL(sourceUrl);
      if (!isTrustedPlaylistUrl(parsedUrl)) return null;

      const response = await request(parsedUrl.href, { signal: deadline, cache: 'no-store' });
      const resolvedBase = new URL(response.url || parsedUrl.href);
      if (!response.ok || !isTrustedPlaylistUrl(resolvedBase)) return null;

      const body = await response.text();
      const isCleanMaster =
        !deadline.aborted &&
        /^#EXTM3U(?:\r?\n|$)/u.test(body) &&
        body.includes('#EXT-X-STREAM-INF:') &&
        !/#EXT-X-CUE-OUT|stitched-ad/iu.test(body);

      if (!isCleanMaster) return null;

      const playlist = absolutizePlaylist(body, resolvedBase);
      cachedAddresses.set(channel, { url: resolvedBase.href, expiresAt: Date.now() + 30_000 });
      if (cachedAddresses.size > 8) {
        const oldestKey = cachedAddresses.keys().next().value;
        if (oldestKey !== undefined) cachedAddresses.delete(oldestKey);
      }

      // Never cache playlist bodies: IVS requires fresh SERVER-TIME values for live latency measurement.
      return { address: resolvedBase.href, playlist };
    } catch {
      return null;
    } finally {
      // Success replaces the entry. A failed request must not evict a newer concurrent result.
      if (cached && !signal.aborted && cachedAddresses.get(channel) === cached) cachedAddresses.delete(channel);
    }
  };
}
