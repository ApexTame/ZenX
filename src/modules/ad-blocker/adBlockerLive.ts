import type { getChannel } from '~/lib/Kick/getChannel';

export interface LiveAdSource {
  address: string;
  playlist: string;
}

// Also serialized into IVS workers; keep its dependencies inside the function.
export function createLiveAdSource(request: typeof fetch, loadChannel: typeof getChannel) {
  const sources = new Map<string, { address: string; expires: number }>();
  const pending = new Map<string, { signal: AbortSignal; request: Promise<LiveAdSource | null> }>();
  return (channel: string, signal: AbortSignal): Promise<LiveAdSource | null> => {
    if (signal.aborted || !/^[a-z0-9_-]{1,100}$/u.test(channel)) return Promise.resolve(null);
    const cached = sources.get(channel);
    const cachedAddress = cached && cached.expires > Date.now() ? cached.address : null;
    const previous = pending.get(channel);
    if (previous?.signal === signal) return previous.request;
    const load = async (): Promise<LiveAdSource | null> => {
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(2_500)]);
      let source = cachedAddress;
      if (!source) {
        const data = await loadChannel(channel, deadline, 'no-store', request);
        if (!data.livestream || typeof data.playback_url !== 'string') return null;
        source = data.playback_url;
      }
      const address = new URL(source);
      if (
        address.protocol !== 'https:' ||
        !/(?:^|\.)live-video\.net$/u.test(address.hostname) ||
        !address.pathname.endsWith('.m3u8')
      )
        return null;
      const response = await request(address.href, { signal: deadline, cache: 'no-store' });
      if (!response.ok) return null;
      const base = new URL(response.url || address.href);
      if (base.protocol !== 'https:' || !/(?:^|\.)live-video\.net$/u.test(base.hostname)) return null;
      const body = await response.text();
      if (
        !/^#EXTM3U(?:\r?\n|$)/u.test(body) ||
        !body.includes('#EXT-X-STREAM-INF:') ||
        /#EXT-X-CUE-OUT|stitched-ad/iu.test(body)
      )
        return null;
      const playlist = body
        .replace(/\r\n?/gu, '\n')
        .split('\n')
        .map((line) => {
          if (!line.trim()) return line;
          if (!line.startsWith('#')) return new URL(line.trim(), base).href;
          return line.replace(/\bURI="([^"]+)"/gu, (_match, uri: string) => `URI="${new URL(uri, base).href}"`);
        })
        .join('\n');
      if (deadline.aborted) return null;
      // IVS uses the playlist's SERVER-TIME to measure latency. Never cache its body.
      if (!cachedAddress) {
        sources.set(channel, { address: base.href, expires: Date.now() + 30_000 });
        if (sources.size > 8) sources.delete(sources.keys().next().value!);
      }
      return { address: base.href, playlist };
    };
    const promise = load()
      .catch(() => null)
      .finally(() => {
        if (pending.get(channel)?.request === promise) pending.delete(channel);
      });
    pending.set(channel, { signal, request: promise });
    return promise;
  };
}
