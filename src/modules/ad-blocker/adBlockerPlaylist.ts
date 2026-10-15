import type { AdBlockReport } from '~/lib/Kick/playerWorkerBridge';

export interface AdPlaylistResult {
  playlist: string;
  segments: AdBlockReport['segments'];
}

// This function is serialized into IVS workers; keep its dependencies local.
export function rewriteAdPlaylist(
  playlist: string,
  sourceUrl: string,
  adDomains: string[],
  preserveTimeline = false,
): AdPlaylistResult {
  const original = { playlist, segments: [] as AdBlockReport['segments'] };
  if (!/^#EXTM3U(?:\r?\n|$)/u.test(playlist)) return original;
  if (/#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF|MEDIA):/u.test(playlist)) return original;
  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const media = lines.flatMap((line) => {
    const text = line.trim();
    return text && !text.startsWith('#') ? [{ url: new URL(text, sourceUrl) }] : [];
  });
  const mixedSources = media.some(({ url }) => /(?:^|\.)kick\.com$/u.test(url.hostname));
  const isAdvertisement = (url: URL): boolean =>
    adDomains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)) ||
    (mixedSources && !/(?:^|\.)(?:kick\.com|live-video\.net)$/u.test(url.hostname));
  const blocked = media.filter(({ url }) => isAdvertisement(url));
  const gapPlaylist = (): AdPlaylistResult => {
    const output: string[] = [];
    const segment = { gap: false };
    for (const line of lines) {
      const text = line.trim();
      const part = text.match(/^#EXT-X-(PART|PRELOAD-HINT):.*?URI="([^"]+)"/u);
      if (part && isAdvertisement(new URL(part[2], sourceUrl))) {
        if (part[1] === 'PART') {
          output.push(
            /[:,]GAP=(?:YES|NO)(?=,|$)/u.test(text)
              ? text.replace(/([:,])GAP=(?:YES|NO)(?=,|$)/u, '$1GAP=YES')
              : `${text},GAP=YES`,
          );
        }
        continue;
      }
      if (text === '#EXT-X-GAP') segment.gap = true;
      if (text && !text.startsWith('#')) {
        if (!segment.gap && isAdvertisement(new URL(text, sourceUrl))) output.push('#EXT-X-GAP');
        segment.gap = false;
      }
      output.push(line);
    }
    if (output.join('\n') === lines.join('\n')) return original;
    const minimum = lines.some((line) => line.startsWith('#EXT-X-PART:')) ? 9 : 8;
    const version = output.findIndex((line) => line.startsWith('#EXT-X-VERSION:'));
    if (version === -1) output.splice(1, 0, `#EXT-X-VERSION:${minimum}`);
    else output[version] = `#EXT-X-VERSION:${Math.max(minimum, Number(output[version].split(':')[1]) || 0)}`;
    return { playlist: output.join('\n'), segments: [] };
  };

  if (!blocked.length) return gapPlaylist();
  if (
    preserveTimeline ||
    !lines.includes('#EXT-X-ENDLIST') ||
    /#EXT-X-(?:KEY|MAP|BYTERANGE|PART|PRELOAD-HINT|SKIP|DATERANGE|START|GAP|I-FRAMES-ONLY)(?::|\s|$)/u.test(playlist)
  )
    return gapPlaylist();

  // Only a complete MPEG-TS preroll can be shortened. Everything else keeps its timeline.
  const prefix = media.slice(0, blocked.length);
  if (prefix.length === media.length || prefix.some(({ url }) => !isAdvertisement(url))) return gapPlaylist();
  const blocks: { start: number; end: number; duration: number; url: URL }[] = [];
  const pending = { start: -1, duration: NaN };
  for (const [index, line] of lines.entries()) {
    const text = line.trim();
    if (!text) continue;
    if (text.startsWith('#')) {
      if (/^#(?:EXTINF:|EXT-X-PROGRAM-DATE-TIME:|EXT-X-DISCONTINUITY$)/u.test(text)) {
        if (pending.start === -1) pending.start = index;
        if (text.startsWith('#EXTINF:')) pending.duration = Number.parseFloat(text.slice(8));
      } else if (pending.start !== -1) return gapPlaylist();
      continue;
    }
    const url = new URL(text, sourceUrl);
    if (
      pending.start === -1 ||
      !Number.isFinite(pending.duration) ||
      pending.duration <= 0 ||
      pending.duration > 600 ||
      !/\.ts$/iu.test(url.pathname)
    )
      return gapPlaylist();
    blocks.push({ start: pending.start, end: index, duration: pending.duration, url });
    pending.start = -1;
    pending.duration = NaN;
  }
  if (pending.start !== -1 || blocks.length !== media.length) return gapPlaylist();
  const cut = blocks.slice(0, prefix.length);
  const removed = new Set(
    cut.flatMap(({ start, end }) => Array.from({ length: end - start + 1 }, (_, i) => start + i)),
  );
  const discontinuities = [...removed].filter((index) => lines[index].trim() === '#EXT-X-DISCONTINUITY').length;
  const output = lines.filter((_, index) => !removed.has(index));
  for (const [tag, increment] of [
    ['#EXT-X-MEDIA-SEQUENCE', cut.length],
    ['#EXT-X-DISCONTINUITY-SEQUENCE', discontinuities],
  ] as const) {
    if (!increment) continue;
    const index = output.findIndex((line) => line.startsWith(`${tag}:`));
    const sequence = index === -1 ? 0 : Number(output[index].slice(tag.length + 1));
    if (!Number.isSafeInteger(sequence) || sequence < 0 || !Number.isSafeInteger(sequence + increment))
      return gapPlaylist();
    if (index === -1) output.splice(1, 0, `${tag}:${sequence + increment}`);
    else output[index] = `${tag}:${sequence + increment}`;
  }
  return {
    playlist: output.join('\n'),
    segments: cut.map(({ url, duration }) => ({ id: `${url.hostname}${url.pathname}`, duration })),
  };
}
