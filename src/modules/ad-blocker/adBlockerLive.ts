import type { getChannel } from '~/lib/Kick/getChannel';

export interface LiveAdSource {
  address: string;
  playlist: string;
}

// Serialized into IVS workers; all runtime dependencies are local or supplied by the caller.
export function createLiveAdSource(request: typeof fetch, loadChannel: typeof getChannel) {
  const addresses = new Map<string, { url: string; expires: number }>();
  return async (channel: string, signal: AbortSignal): Promise<LiveAdSource | null> => {
    if (signal.aborted || !/^[a-z0-9_-]{1,100}$/u.test(channel)) return null;
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(2500)]);
    try {
      const cached = addresses.get(channel);
      let source = cached && cached.expires > Date.now() ? cached.url : null;
      if (!source) {
        const data = await loadChannel(channel, deadline, 'no-store', request);
        if (!data.livestream || typeof data.playback_url !== 'string') return null;
        source = data.playback_url;
      }
      const url = new URL(source);
      const trusted = (value: URL): boolean =>
        value.protocol === 'https:' &&
        /(?:^|\.)live-video\.net$/u.test(value.hostname) &&
        value.pathname.endsWith('.m3u8');
      if (!trusted(url)) return null;
      const response = await request(url.href, { signal: deadline, cache: 'no-store' });
      const base = new URL(response.url || url.href);
      if (!response.ok || !trusted(base)) return null;
      const body = await response.text();
      if (
        deadline.aborted ||
        !/^#EXTM3U(?:\r?\n|$)/u.test(body) ||
        !body.includes('#EXT-X-STREAM-INF:') ||
        /#EXT-X-CUE-OUT|stitched-ad/iu.test(body)
      )
        return null;
      const playlist = body
        .split(/\r?\n/u)
        .map((line) => {
          if (!line.trim()) return line;
          if (!line.startsWith('#')) return new URL(line.trim(), base).href;
          return line.replace(/\bURI="([^"]+)"/gu, (_match, uri: string) => `URI="${new URL(uri, base).href}"`);
        })
        .join('\n');
      addresses.set(channel, { url: base.href, expires: Date.now() + 30_000 });
      if (addresses.size > 8) addresses.delete(addresses.keys().next().value!);
      // Never cache playlist bodies: IVS needs a fresh SERVER-TIME for latency measurement.
      return { address: base.href, playlist };
    } catch {
      return null;
    }
  };
}
