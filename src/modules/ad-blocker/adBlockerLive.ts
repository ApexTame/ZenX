import { getChannel } from '~/lib/Kick/getChannel';

export function createLiveAdSource(
  request: typeof fetch,
): (channel: string, signal: AbortSignal) => Promise<string | null> {
  const sources = new Map<string, { address: string; expires: number }>();
  return async (channel, signal) => {
    const cached = sources.get(channel);
    if (cached && cached.expires > Date.now()) return cached.address;
    const details = await getChannel(channel, signal, 'no-store');
    if (!details.livestream || typeof details.playback_url !== 'string') return null;
    const address = new URL(details.playback_url);
    if (
      address.protocol !== 'https:' ||
      !/(?:^|\.)live-video\.net$/u.test(address.hostname) ||
      !address.pathname.endsWith('.m3u8')
    )
      return null;
    const response = await request(address.href, { signal });
    if (!response.ok) return null;
    const playlist = await response.text();
    if (!playlist.startsWith('#EXTM3U') || !playlist.includes('#EXT-X-STREAM-INF:')) return null;
    if (signal.aborted) return null;
    sources.set(channel, { address: address.href, expires: Date.now() + 30_000 });
    if (sources.size > 8) sources.delete(sources.keys().next().value!);
    return address.href;
  };
}
