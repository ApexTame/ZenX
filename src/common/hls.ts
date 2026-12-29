interface PlaylistVariant {
  informationIndex: number;
  sourceIndex: number;
  height: number;
  frameRate: number;
  bandwidth: number;
}

function parseKickVodUrl(value: unknown): URL | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const isKickVodHost = /^(?:stream\.kick\.com|production-kick-vod[.-][a-z0-9.-]+)$/u.test(url.hostname);
    return url.protocol === 'https:' && isKickVodHost ? url : null;
  } catch {
    return null;
  }
}

export function parseDirectVodMaster(value: unknown): URL | null {
  const url = parseKickVodUrl(value);
  return url?.pathname.endsWith('/media/hls/master.m3u8') ? url : null;
}

export function deriveMasterFromThumbnail(thumbnail: unknown): URL | null {
  const url = parseKickVodUrl(thumbnail);
  if (!url) return null;
  const marker = url.pathname.indexOf('/media/thumbnails/');
  if (marker === -1) return null;
  url.pathname = `${url.pathname.slice(0, marker)}/media/hls/master.m3u8`;
  return url;
}

export function parseHlsAttributes(value: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/gu;

  for (const [, key, rawValue] of value.matchAll(pattern)) {
    if (rawValue) attributes[key] = rawValue.replace(/^"|"$/gu, '');
  }

  return attributes;
}

export function keepHighestQualityVariant(playlist: string): string {
  if (!playlist.includes('#EXTM3U') || !playlist.includes('#EXT-X-STREAM-INF:')) return playlist;

  const parseAttributes = (line: string): Record<string, string> => {
    const attributes: Record<string, string> = {};
    const source = line.slice(line.indexOf(':') + 1);
    const pattern = /([A-Z0-9-]+)=("(?:[^"\\]|\\.)*"|[^,]*)/gu;
    let match = pattern.exec(source);

    while (match) {
      attributes[match[1]] = match[2].replace(/^"|"$/gu, '');
      match = pattern.exec(source);
    }

    return attributes;
  };
  const readHeight = (...values: string[]): number => {
    for (const value of values) {
      const resolution = value.match(/\d{2,5}x(\d{2,5})/iu);
      if (resolution) return Number(resolution[1]);

      const label = value.match(/(?:^|\D)(\d{3,4})p(?:\d+)?(?:\D|$)/iu);
      if (label) return Number(label[1]);
    }

    return 0;
  };
  const compareQuality = (first: PlaylistVariant, second: PlaylistVariant): number =>
    first.height - second.height || first.frameRate - second.frameRate || first.bandwidth - second.bandwidth;

  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const variants: PlaylistVariant[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;

    const attributes = parseAttributes(line);
    let sourceIndex = index + 1;

    while (sourceIndex < lines.length && (!lines[sourceIndex].trim() || lines[sourceIndex].startsWith('#'))) {
      sourceIndex += 1;
    }

    if (sourceIndex >= lines.length) continue;

    variants.push({
      informationIndex: index,
      sourceIndex,
      height: readHeight(
        attributes.RESOLUTION ?? '',
        attributes.NAME ?? '',
        attributes.VIDEO ?? '',
        lines[sourceIndex],
      ),
      frameRate: Number(attributes['FRAME-RATE']) || 0,
      bandwidth: Number(attributes['AVERAGE-BANDWIDTH'] ?? attributes.BANDWIDTH) || 0,
    });
    index = sourceIndex;
  }

  if (variants.length < 2) return playlist;

  const highest = variants.reduce((current, candidate) =>
    compareQuality(candidate, current) > 0 ? candidate : current,
  );
  const removedLines = new Set<number>();

  for (const variant of variants) {
    if (variant === highest) continue;
    removedLines.add(variant.informationIndex);
    removedLines.add(variant.sourceIndex);
  }

  return `${lines
    .filter((_, index) => !removedLines.has(index))
    .join('\n')
    .replace(/\n*$/u, '')}\n`;
}
