import type { BlockedAdSegment } from './types';

export interface PlaylistRewriteResult {
  playlist: string;
  segments: BlockedAdSegment[];
}

// Serialized into Kick's IVS media worker via `.toString()`. Keep all helpers local with no module-level runtime imports.
export function rewriteVodAds(
  body: string,
  source: string,
  adDomains: string[],
  preserveTimeline = false,
): PlaylistRewriteResult {
  const unchanged: PlaylistRewriteResult = { playlist: body, segments: [] };

  const isMediaPlaylist =
    /^#EXTM3U(?:\r?\n|$)/u.test(body) && !/#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF|MEDIA):/u.test(body);
  if (!isMediaPlaylist) return unchanged;

  const lines = body.replace(/\r\n?/gu, '\n').split('\n');
  const isAdHost = (url: URL): boolean =>
    adDomains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));

  interface MediaEntry {
    startLine: number;
    endLine: number;
    url: URL;
    duration: number;
    isAd: boolean;
    range?: { offset: number; length: number };
  }

  const entries: MediaEntry[] = [];
  let entryStart = -1;
  let entryDuration = NaN;
  let byteRange = '';

  try {
    for (let index = 0; index < lines.length; index += 1) {
      const trimmed = lines[index].trim();
      if (trimmed.startsWith('#EXTINF:')) {
        if (entryStart === -1) entryStart = index;
        entryDuration = Number.parseFloat(trimmed.slice(8));
      } else if (trimmed.startsWith('#EXT-X-BYTERANGE:')) {
        byteRange = trimmed.slice('#EXT-X-BYTERANGE:'.length);
      } else if (/^#EXT-X-(?:DISCONTINUITY$|PROGRAM-DATE-TIME:)/u.test(trimmed)) {
        if (entryStart === -1) entryStart = index;
      } else if (trimmed && !trimmed.startsWith('#')) {
        if (entryStart === -1 || !Number.isFinite(entryDuration) || entryDuration <= 0) return unchanged;
        const url = new URL(trimmed, source);
        const entry: MediaEntry = {
          startLine: entryStart,
          endLine: index,
          url,
          duration: entryDuration,
          isAd: isAdHost(url),
        };
        if (byteRange) {
          const [length, explicitOffset] = byteRange.split('@').map(Number);
          const previous = entries.at(-1);
          const offset =
            explicitOffset ??
            (previous?.range && previous.url.hostname === url.hostname && previous.url.pathname === url.pathname
              ? previous.range.offset + previous.range.length
              : NaN);
          if (Number.isSafeInteger(length) && length > 0 && Number.isSafeInteger(offset) && offset >= 0) {
            entry.range = { length, offset };
          }
          byteRange = '';
        }
        entries.push(entry);
        entryStart = -1;
        entryDuration = NaN;
      }
    }
  } catch {
    return unchanged;
  }

  if (!entries.length || !entries.some((entry) => entry.isAd)) return unchanged;

  const firstContentIndex = entries.findIndex((entry) => !entry.isAd);
  const firstContentLine = entries[firstContentIndex]?.endLine ?? -1;
  const blockedSegments: BlockedAdSegment[] = entries
    .filter((entry) => entry.isAd && entry.duration <= 600)
    .map(({ url, range, duration, endLine }) => {
      const path = `${url.hostname}${url.pathname}`;
      const suffix = range ? ` ${range.length}@${range.offset}` : '';
      return {
        id: range ? path.slice(0, 2_048 - suffix.length) + suffix : path,
        duration,
        preroll: endLine < firstContentLine,
      };
    });

  const hasComplexTags =
    /#EXT-X-(?:KEY|MAP|BYTERANGE|PART|PRELOAD-HINT|SKIP|DATERANGE|START|GAP|I-FRAMES-ONLY)(?::|\s|$)/u.test(body);
  const canTrimLeadingPreroll =
    !preserveTimeline &&
    !hasComplexTags &&
    lines.includes('#EXT-X-ENDLIST') &&
    firstContentIndex > 0 &&
    entries.slice(firstContentIndex).every((entry) => !entry.isAd) &&
    entries.every((entry) => /\.ts$/iu.test(entry.url.pathname));

  if (canTrimLeadingPreroll) {
    const removedLines = new Set<number>();
    for (const entry of entries.slice(0, firstContentIndex)) {
      for (let lineIndex = entry.startLine; lineIndex <= entry.endLine; lineIndex += 1) {
        removedLines.add(lineIndex);
      }
    }

    const output = lines.filter((_, index) => !removedLines.has(index));
    const removedDiscontinuities = [...removedLines].filter(
      (index) => lines[index].trim() === '#EXT-X-DISCONTINUITY',
    ).length;

    const sequenceAdjustments: ReadonlyArray<readonly [string, number]> = [
      ['#EXT-X-MEDIA-SEQUENCE', firstContentIndex],
      ['#EXT-X-DISCONTINUITY-SEQUENCE', removedDiscontinuities],
    ];

    for (const [tag, delta] of sequenceAdjustments) {
      if (!delta) continue;
      const lineIndex = output.findIndex((line) => line.startsWith(`${tag}:`));
      const previous = lineIndex === -1 ? 0 : Number(output[lineIndex].slice(tag.length + 1));
      if (!Number.isSafeInteger(previous) || previous < 0 || !Number.isSafeInteger(previous + delta)) {
        return unchanged;
      }
      if (lineIndex === -1) output.splice(1, 0, `${tag}:${delta}`);
      else output[lineIndex] = `${tag}:${previous + delta}`;
    }

    return { playlist: output.join('\n'), segments: blockedSegments };
  }

  // Preserve encryption, byte ranges, and separate A/V timelines; IVS skips segments marked with #EXT-X-GAP.
  const adEndLines = new Set(entries.filter((entry) => entry.isAd).map((entry) => entry.endLine));
  const output = lines.flatMap((line, index) =>
    adEndLines.has(index) && lines[index - 1]?.trim() !== '#EXT-X-GAP' ? ['#EXT-X-GAP', line] : [line],
  );

  const versionIndex = output.findIndex((line) => line.startsWith('#EXT-X-VERSION:'));
  if (versionIndex === -1) {
    output.splice(1, 0, '#EXT-X-VERSION:8');
  } else {
    const existingVersion = Number(output[versionIndex].split(':')[1]) || 0;
    output[versionIndex] = `#EXT-X-VERSION:${Math.max(8, existingVersion)}`;
  }

  return {
    playlist: output.join('\n'),
    segments: preserveTimeline ? [] : blockedSegments,
  };
}
