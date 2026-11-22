export interface BlockedVodSegment {
  id: string;
  duration: number;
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

// Serialized into IVS workers. Do not introduce module-level runtime dependencies here.
export function rewriteVodAds(
  body: string,
  source: string,
  domains: string[],
  preserveTimeline = false,
): { playlist: string; segments: BlockedVodSegment[] } {
  const unchanged = { playlist: body, segments: [] };
  if (!/^#EXTM3U(?:\r?\n|$)/u.test(body) || /#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF|MEDIA):/u.test(body))
    return unchanged;
  const lines = body.replace(/\r\n?/gu, '\n').split('\n');
  const media: { start: number; end: number; url: URL; duration: number; ad: boolean }[] = [];
  const isAd = (url: URL): boolean =>
    domains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  let start = -1;
  let duration = NaN;
  try {
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index].trim();
      if (line.startsWith('#EXTINF:')) {
        if (start === -1) start = index;
        duration = Number.parseFloat(line.slice(8));
      } else if (/^#EXT-X-(?:DISCONTINUITY$|PROGRAM-DATE-TIME:)/u.test(line)) {
        if (start === -1) start = index;
      } else if (line && !line.startsWith('#')) {
        if (start === -1 || !Number.isFinite(duration) || duration <= 0) return unchanged;
        const url = new URL(line, source);
        media.push({ start, end: index, url, duration, ad: isAd(url) });
        start = -1;
        duration = NaN;
      }
    }
  } catch {
    return unchanged;
  }
  if (!media.length || !media.some((item) => item.ad)) return unchanged;
  const prefix = media.findIndex((item) => !item.ad);
  const simple =
    !/#EXT-X-(?:KEY|MAP|BYTERANGE|PART|PRELOAD-HINT|SKIP|DATERANGE|START|GAP|I-FRAMES-ONLY)(?::|\s|$)/u.test(body);
  const cut =
    !preserveTimeline &&
    simple &&
    lines.includes('#EXT-X-ENDLIST') &&
    prefix > 0 &&
    media.slice(prefix).every((item) => !item.ad) &&
    media.every((item) => /\.ts$/iu.test(item.url.pathname));
  const segments = media
    .filter((item) => item.ad && item.duration <= 600)
    .map((item) => ({ id: `${item.url.hostname}${item.url.pathname}`, duration: item.duration }));
  if (cut) {
    const removed = new Set<number>();
    for (const item of media.slice(0, prefix))
      for (let index = item.start; index <= item.end; index++) removed.add(index);
    const output = lines.filter((_, index) => !removed.has(index));
    const discontinuities = [...removed].filter((index) => lines[index].trim() === '#EXT-X-DISCONTINUITY').length;
    for (const [tag, amount] of [
      ['#EXT-X-MEDIA-SEQUENCE', prefix],
      ['#EXT-X-DISCONTINUITY-SEQUENCE', discontinuities],
    ] as const) {
      if (!amount) continue;
      const index = output.findIndex((line) => line.startsWith(`${tag}:`));
      const previous = index === -1 ? 0 : Number(output[index].slice(tag.length + 1));
      if (!Number.isSafeInteger(previous) || previous < 0 || !Number.isSafeInteger(previous + amount)) return unchanged;
      if (index === -1) output.splice(1, 0, `${tag}:${amount}`);
      else output[index] = `${tag}:${previous + amount}`;
    }
    return { playlist: output.join('\n'), segments };
  }
  // Preserve encryption, byte ranges, and separate A/V timelines. IVS skips explicit gaps.
  const gaps = new Set(media.filter((item) => item.ad).map((item) => item.end));
  const output = lines.flatMap((line, index) =>
    gaps.has(index) && lines[index - 1]?.trim() !== '#EXT-X-GAP' ? ['#EXT-X-GAP', line] : [line],
  );
  const version = output.findIndex((line) => line.startsWith('#EXT-X-VERSION:'));
  if (version === -1) output.splice(1, 0, '#EXT-X-VERSION:8');
  else output[version] = `#EXT-X-VERSION:${Math.max(8, Number(output[version].split(':')[1]) || 0)}`;
  return { playlist: output.join('\n'), segments: preserveTimeline ? [] : segments };
}
