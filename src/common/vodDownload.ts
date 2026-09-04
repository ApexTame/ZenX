export type VodDownloadFormat = 'mp4' | 'mp3';

export interface VodVariant {
  id: string;
  label: string;
  width: number;
  height: number;
  frameRate: number;
  bandwidth: number;
  playlistUrl: string;
}

export interface VodSegment {
  url: string;
  duration: number;
  start: number;
  end: number;
}

function parseAttributes(value: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/gu;

  for (const match of value.matchAll(pattern)) {
    const key = match[1];
    const rawValue = match[2];
    if (key && rawValue) attributes[key] = rawValue.replace(/^"|"$/gu, '');
  }

  return attributes;
}

function readNumber(value: string | undefined): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export function parseVodMasterPlaylist(playlist: string, manifestUrl: string): VodVariant[] {
  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const variants: VodVariant[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]?.trim() ?? '';
    if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;

    const attributes = parseAttributes(line.slice('#EXT-X-STREAM-INF:'.length));
    const playlistLine = lines.slice(index + 1).find((candidate) => candidate.trim() && !candidate.startsWith('#'));
    if (!playlistLine) continue;

    const [width = 0, height = 0] = (attributes.RESOLUTION ?? '').split('x').map(Number);
    const frameRate = readNumber(attributes['FRAME-RATE']);
    const label = attributes.VIDEO ?? attributes.NAME ?? `${height || 'Source'}p`;
    const playlistUrl = new URL(playlistLine.trim(), manifestUrl).href;

    variants.push({
      id: `${label}-${variants.length}`,
      label,
      width: Number.isFinite(width) ? width : 0,
      height: Number.isFinite(height) ? height : 0,
      frameRate,
      bandwidth: readNumber(attributes.BANDWIDTH),
      playlistUrl,
    });
  }

  return variants;
}

export function parseVodMediaPlaylist(playlist: string, playlistUrl: string): VodSegment[] {
  const lines = playlist.replace(/\r\n?/gu, '\n').split('\n');
  const segments: VodSegment[] = [];
  let pendingDuration = 0;
  let elapsed = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('#EXTINF:')) {
      pendingDuration = readNumber(line.slice('#EXTINF:'.length).split(',')[0]);
      continue;
    }
    if (!line || line.startsWith('#') || pendingDuration <= 0) continue;

    const start = elapsed;
    elapsed += pendingDuration;
    segments.push({
      url: new URL(line, playlistUrl).href,
      duration: pendingDuration,
      start,
      end: elapsed,
    });
    pendingDuration = 0;
  }

  return segments;
}

export function selectVodSegments(segments: VodSegment[], start: number, end: number): VodSegment[] {
  return segments.filter((segment) => segment.end > start && segment.start < end);
}

export function formatVodDownloadTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3_600);
  const minutes = Math.floor((safeSeconds % 3_600) / 60);
  const remainder = safeSeconds % 60;
  return [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':');
}

export function sanitizeVodFileName(value: string): string {
  const printableValue = [...value].filter((character) => character.charCodeAt(0) >= 32).join('');
  const sanitized = printableValue
    .replace(/[<>:"/\\|?*]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[. ]+$/gu, '')
    .slice(0, 120);
  return sanitized || 'kick-vod';
}

export function estimateVodDownloadBytes(
  variant: Pick<VodVariant, 'bandwidth'>,
  duration: number,
  format: VodDownloadFormat = 'mp4',
): number {
  const bitrate = format === 'mp3' ? 192_000 : variant.bandwidth;
  return Math.max(0, (bitrate * duration) / 8);
}

export function formatVodDownloadBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown size';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1_024)), units.length - 1);
  const value = bytes / 1_024 ** unitIndex;
  return `${value >= 10 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}
