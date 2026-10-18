import { getChannelVideoSources, isKickMediaUrl } from '~/lib/Kick/getVideo';

export interface BlockedVodSegment {
  id: string;
  duration: number;
}

interface VodAdResult {
  playlist: string;
  segments: BlockedVodSegment[];
}

export const AdRequestDomains = [
  '2mdn.net',
  'adservice.google.com',
  'doubleclick.net',
  'googleadservices.com',
  'googlesyndication.com',
  'googletagservices.com',
  'imasdk.googleapis.com',
  'useinsider.com',
];

export function createVodAdSource(request: typeof fetch) {
  const sources = new Map<string, { address: string; expires: number }>();
  const verify = async (address: string, signal: AbortSignal): Promise<string | null> => {
    if (!isKickMediaUrl(address)) return null;
    const url = new URL(address);
    if (url.protocol !== 'https:' || !url.pathname.endsWith('.m3u8')) return null;
    const response = await request(url.href, { signal });
    if (!response.ok || (response.url && !isKickMediaUrl(response.url))) return null;
    const body = await response.text();
    return body.startsWith('#EXTM3U') && body.includes('#EXT-X-STREAM-INF:') ? url.href : null;
  };
  return async (
    channel: string,
    session: Record<string, unknown>,
    playback: Record<string, unknown>,
    videoId: string | undefined,
    signal: AbortSignal,
  ): Promise<string | null> => {
    const ids = new Set(
      [session.video_id, videoId].filter((id) => typeof id === 'string' || typeof id === 'number').map(String),
    );
    const key = `${channel}:${[...ids].join(':')}`;
    const cached = sources.get(key);
    if (cached && cached.expires > Date.now()) return cached.address;
    let address: string | null = null;
    if (isKickMediaUrl(playback.thumbnail)) {
      const thumbnail = new URL(playback.thumbnail);
      const marker = thumbnail.pathname.indexOf('/media/thumbnails/');
      if (marker !== -1) {
        thumbnail.pathname = `${thumbnail.pathname.slice(0, marker)}/media/hls/master.m3u8`;
        try {
          address = await verify(thumbnail.href, signal);
        } catch {
          signal.throwIfAborted();
        }
      }
    }
    if (!address && ids.size) {
      const videos = await getChannelVideoSources(channel, request, signal);
      const matches = [
        ...new Set(videos.filter((video) => video.ids.some((id) => ids.has(id))).map((video) => video.source)),
      ];
      if (matches.length === 1) address = await verify(matches[0], signal);
    }
    if (address && !signal.aborted) {
      sources.set(key, { address, expires: Date.now() + 60_000 });
      if (sources.size > 8) sources.delete(sources.keys().next().value!);
    }
    return address;
  };
}

export async function getVodAdSegments(
  address: string,
  request: typeof fetch,
  signal: AbortSignal,
): Promise<BlockedVodSegment[]> {
  const master = await request(address, { signal });
  if (!master.ok) return [];
  const body = await master.text();
  if (!/^#EXTM3U(?:\r?\n|$)/u.test(body)) return [];
  const source = master.url || address;
  if (!body.includes('#EXT-X-STREAM-INF:')) return rewriteVodAds(body, source, AdRequestDomains).segments;
  const variant = body.split('\n').find((line) => line.trim() && !line.startsWith('#'));
  if (!variant) return [];
  const mediaUrl = new URL(variant.trim(), source).href;
  const media = await request(mediaUrl, { signal });
  if (!media.ok) return [];
  return rewriteVodAds(await media.text(), media.url || mediaUrl, AdRequestDomains).segments;
}

// Runs inside IVS workers after serialization; every dependency must stay inside this function.
export function rewriteVodAds(
  body: string,
  source: string,
  adDomains: string[],
  preserveTimeline = false,
): VodAdResult {
  const original: VodAdResult = { playlist: body, segments: [] };
  if (!/^#EXTM3U(?:\r?\n|$)/u.test(body) || /#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF|MEDIA):/u.test(body))
    return original;
  const lines = body.replace(/\r\n?/gu, '\n').split('\n');
  const media = lines.flatMap((line) =>
    line.trim() && !line.trim().startsWith('#') ? [new URL(line.trim(), source)] : [],
  );
  const mixed = media.some((url) => /(?:^|\.)kick\.com$/u.test(url.hostname));
  const isAd = (url: URL): boolean =>
    adDomains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)) ||
    (mixed && !/(?:^|\.)(?:kick\.com|live-video\.net)$/u.test(url.hostname));
  const prefixLength = media.findIndex((url) => !isAd(url));
  const canCut =
    !preserveTimeline &&
    prefixLength > 0 &&
    lines.includes('#EXT-X-ENDLIST') &&
    !/#EXT-X-(?:KEY|MAP|BYTERANGE|PART|PRELOAD-HINT|SKIP|DATERANGE|START|GAP|I-FRAMES-ONLY)(?::|\s|$)/u.test(body) &&
    media.every((url, index) => index < prefixLength || !isAd(url));
  if (canCut) {
    const removed = new Set<number>();
    const segments: BlockedVodSegment[] = [];
    let start = -1;
    let duration = NaN;
    let index = 0;
    for (const [position, line] of lines.entries()) {
      const text = line.trim();
      if (!text) continue;
      if (/^#(?:EXTINF:|EXT-X-PROGRAM-DATE-TIME:|EXT-X-DISCONTINUITY$)/u.test(text)) {
        if (start === -1) start = position;
        if (text.startsWith('#EXTINF:')) duration = Number.parseFloat(text.slice(8));
      } else if (!text.startsWith('#')) {
        const url = media[index++];
        if (
          start === -1 ||
          !Number.isFinite(duration) ||
          duration <= 0 ||
          duration > 600 ||
          !/\.ts$/iu.test(url.pathname)
        )
          break;
        if (index <= prefixLength) {
          for (let offset = start; offset <= position; offset++) removed.add(offset);
          segments.push({ id: `${url.hostname}${url.pathname}`, duration });
        }
        start = -1;
        duration = NaN;
      } else if (start !== -1) break;
    }
    if (index === media.length && start === -1 && segments.length === prefixLength) {
      const output = lines.filter((_, position) => !removed.has(position));
      const discontinuities = [...removed].filter(
        (position) => lines[position].trim() === '#EXT-X-DISCONTINUITY',
      ).length;
      let valid = true;
      for (const [tag, amount] of [
        ['#EXT-X-MEDIA-SEQUENCE', prefixLength],
        ['#EXT-X-DISCONTINUITY-SEQUENCE', discontinuities],
      ] as const) {
        if (!amount) continue;
        const position = output.findIndex((line) => line.startsWith(`${tag}:`));
        const value = position === -1 ? 0 : Number(output[position].slice(tag.length + 1));
        if (!Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(value + amount)) {
          valid = false;
          break;
        }
        if (position === -1) output.splice(1, 0, `${tag}:${value + amount}`);
        else output[position] = `${tag}:${value + amount}`;
      }
      if (valid) return { playlist: output.join('\n'), segments };
    }
  }
  const output: string[] = [];
  const segments: BlockedVodSegment[] = [];
  let gap = false;
  let duration = NaN;
  for (const line of lines) {
    const text = line.trim();
    if (text.startsWith('#EXTINF:')) duration = Number.parseFloat(text.slice(8));
    const part = text.match(/^#EXT-X-(PART|PRELOAD-HINT):.*?URI="([^"]+)"/u);
    if (part && isAd(new URL(part[2], source))) {
      if (part[1] === 'PART')
        output.push(
          /[:,]GAP=(?:YES|NO)(?=,|$)/u.test(text)
            ? text.replace(/([:,])GAP=(?:YES|NO)(?=,|$)/u, '$1GAP=YES')
            : `${text},GAP=YES`,
        );
      continue;
    }
    if (text === '#EXT-X-GAP') gap = true;
    if (text && !text.startsWith('#')) {
      const url = new URL(text, source);
      if (!gap && isAd(url)) {
        output.push('#EXT-X-GAP');
        // Separate audio and video playlists share the same ad time.
        if (!preserveTimeline && Number.isFinite(duration) && duration > 0 && duration <= 600)
          segments.push({ id: `${url.hostname}${url.pathname}`, duration });
      }
      gap = false;
      duration = NaN;
    }
    output.push(line);
  }
  if (output.join('\n') === lines.join('\n')) return original;
  const minimum = lines.some((line) => line.startsWith('#EXT-X-PART:')) ? 9 : 8;
  const version = output.findIndex((line) => line.startsWith('#EXT-X-VERSION:'));
  if (version === -1) output.splice(1, 0, `#EXT-X-VERSION:${minimum}`);
  else output[version] = `#EXT-X-VERSION:${Math.max(minimum, Number(output[version].split(':')[1]) || 0)}`;
  return { playlist: output.join('\n'), segments };
}
