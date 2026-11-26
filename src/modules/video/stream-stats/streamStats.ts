import { getKickRoute } from '~/common/kickRoute';
import { formatLocaleDecimal, formatLocaleNumber, formatLocalePercent } from '~/common/locale';
import { asRecord } from '~/common/objects';

export interface StreamStatsPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getQuality?: () => unknown;
  getVideoBitRate?: () => number;
  getVideoFrameRate?: () => number;
  getBandwidthEstimate?: () => number;
  getBufferDuration?: () => number;
  getLiveLatency?: () => number;
  getDecodedFrames?: () => number;
  getDroppedFrames?: () => number;
  getState?: () => string;
  getVersion?: () => string;
  getProtocol?: () => string;
  isAutoQualityMode?: () => boolean;
  isLiveLowLatency?: () => boolean;
}

export interface StreamStat {
  label: string;
  value: string;
}

export interface StreamStatsGroup {
  title: string;
  rows: StreamStat[];
}

export type StreamPlaybackTone = 'playing' | 'warning' | 'idle';

export interface StreamStatsSnapshot {
  tone: StreamPlaybackTone;
  groups: StreamStatsGroup[];
}

export function isStreamStatsPlayer(value: unknown): value is StreamStatsPlayer {
  return typeof asRecord(value)?.getHTMLVideoElement === 'function';
}

function read<Value>(getter: (() => Value) | undefined, owner: unknown): Value | null {
  try {
    return getter?.call(owner) ?? null;
  } catch {
    // Kick can release a player while its stats overlay remains open.
    return null;
  }
}

function validNumber(value: unknown, positive = false): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return positive && value === 0 ? null : value;
}

function formatMetric(value: number | null, unit: string, digits = 2): string {
  return value === null ? 'Unavailable' : `${formatLocaleDecimal(value, digits)}${unit}`;
}

function formatBitrate(value: number | null): string {
  if (value === null) return 'Unavailable';
  return value >= 1_000_000
    ? `${formatLocaleDecimal(value / 1_000_000, 2)} Mbps`
    : `${formatLocaleNumber(Math.round(value / 1_000))} kbps`;
}

function formatFps(playbackFps: number | null, sourceFps: number | null): string {
  if (playbackFps !== null && sourceFps !== null) {
    return `${formatLocaleNumber(Math.round(playbackFps))} / ${formatLocaleNumber(Math.round(sourceFps))} fps`;
  }
  const value = playbackFps ?? sourceFps;
  return value === null ? 'Unavailable' : `${formatLocaleNumber(Math.round(value))} fps`;
}

function formatFrames(dropped: number | null, decoded: number | null): string {
  if (dropped === null && decoded === null) return 'Unavailable';
  if (dropped === null) return `${formatLocaleNumber(decoded!)} decoded`;
  if (decoded === null) return `${formatLocaleNumber(dropped)} dropped`;
  const total = decoded + dropped;
  if (dropped > 0 && total > 0) {
    const percent = formatLocalePercent(dropped / total, 1);
    return `${formatLocaleNumber(dropped)} dropped / ${formatLocaleNumber(total)} (${percent})`;
  }
  return `${formatLocaleNumber(dropped)} dropped / ${formatLocaleNumber(total)}`;
}

function formatPlaybackRate(rate: number): string | null {
  if (!Number.isFinite(rate) || rate <= 0 || Math.abs(rate - 1) < 0.005) return null;
  return `${formatLocaleNumber(rate, { maximumFractionDigits: 2 })}×`;
}

function getBufferDuration(video: HTMLVideoElement): number | null {
  const ranges = video.buffered;
  const time = video.currentTime;
  for (let index = 0; index < ranges.length; index += 1) {
    if (ranges.start(index) <= time && time <= ranges.end(index)) return ranges.end(index) - time;
  }
  return video.readyState >= 1 ? 0 : null;
}

function getPlaybackStatus(
  video: HTMLVideoElement,
  player: StreamStatsPlayer | null,
): { label: string; tone: StreamPlaybackTone } {
  if (video.ended) return { label: 'Ended', tone: 'idle' };
  if (video.paused) return { label: 'Paused', tone: 'idle' };
  const state = read(player?.getState, player) ?? (video.readyState < 3 ? 'Buffering' : 'Playing');
  const lower = state.toLowerCase();
  if (lower.includes('play')) return { label: state, tone: 'playing' };
  if (lower.includes('buffer') || lower.includes('stall') || lower.includes('load')) {
    return { label: state, tone: 'warning' };
  }
  return { label: state, tone: 'idle' };
}

export function readStreamStats(video: HTMLVideoElement, player: StreamStatsPlayer | null): StreamStatsSnapshot {
  const route = getKickRoute(
    video.ownerDocument.location.pathname,
    video.ownerDocument.location.search,
    video.ownerDocument.location.hostname,
  );
  const liveLatency = validNumber(read(player?.getLiveLatency, player), true);
  // Firefox MSE reports live streams with a huge finite duration (~9.2e12 s) instead of Infinity.
  const isLive =
    route.kind !== 'vod' &&
    route.kind !== 'clip' &&
    (!Number.isFinite(video.duration) || video.duration > 1_000_000_000 || liveLatency !== null);
  const quality = asRecord(read(player?.getQuality, player));
  const autoQuality = read(player?.isAutoQualityMode, player);
  const sourceFps = validNumber(quality?.framerate, true);
  const playbackFps = video.paused || video.ended ? 0 : validNumber(read(player?.getVideoFrameRate, player));
  const frames = read(video.getVideoPlaybackQuality, video);
  const droppedFrames = validNumber(read(player?.getDroppedFrames, player)) ?? validNumber(frames?.droppedVideoFrames);
  const decodedFrames =
    validNumber(read(player?.getDecodedFrames, player)) ??
    (frames ? validNumber(Math.max(0, frames.totalVideoFrames - frames.droppedVideoFrames)) : null);
  const width = video.videoWidth || validNumber(quality?.width, true);
  const height = video.videoHeight || validNumber(quality?.height, true);
  const lowLatency = read(player?.isLiveLowLatency, player);
  const status = getPlaybackStatus(video, player);
  const rateSuffix = formatPlaybackRate(video.playbackRate);
  const version = read(player?.getVersion, player);

  const playbackRows: StreamStat[] = [
    { label: 'State', value: rateSuffix ? `${status.label} · ${rateSuffix}` : status.label },
    ...(isLive ? [{ label: 'Live delay', value: formatMetric(liveLatency, ' s') }] : []),
    {
      label: 'Buffer',
      value: formatMetric(validNumber(read(player?.getBufferDuration, player)) ?? getBufferDuration(video), ' s'),
    },
    { label: 'Frames', value: formatFrames(droppedFrames, decodedFrames) },
  ];

  const playerRows: StreamStat[] = [
    ...(isLive && lowLatency !== null ? [{ label: 'Low latency', value: lowLatency ? 'Enabled' : 'Disabled' }] : []),
    { label: 'Protocol', value: read(player?.getProtocol, player) ?? 'Unavailable' },
    { label: 'IVS Player', value: version ? (version.startsWith('v') ? version : `v${version}`) : 'Unavailable' },
  ];

  return {
    tone: status.tone,
    groups: [
      {
        title: 'Video',
        rows: [
          {
            label: 'Quality',
            value: typeof quality?.name === 'string' ? `${quality.name}${autoQuality ? ' · Auto' : ''}` : 'Unavailable',
          },
          { label: 'Resolution', value: width && height ? `${width} × ${height}` : 'Unavailable' },
          {
            label: 'Viewport',
            value:
              video.clientWidth && video.clientHeight ? `${video.clientWidth} × ${video.clientHeight}` : 'Unavailable',
          },
          { label: 'FPS', value: formatFps(playbackFps, sourceFps) },
          {
            label: 'Bitrate',
            value: formatBitrate(
              validNumber(read(player?.getVideoBitRate, player), true) ?? validNumber(quality?.bitrate, true),
            ),
          },
          { label: 'Bandwidth', value: formatBitrate(validNumber(read(player?.getBandwidthEstimate, player), true)) },
          {
            label: 'Codecs',
            value: typeof quality?.codecs === 'string' ? quality.codecs.split(',').join(', ') : 'Unavailable',
          },
        ],
      },
      { title: 'Playback', rows: playbackRows },
      { title: 'Player', rows: playerRows },
    ],
  };
}

export function formatStreamStatsText(groups: StreamStatsGroup[]): string {
  return groups
    .map((group) => `${group.title}\n${group.rows.map((row) => `  ${row.label}: ${row.value}`).join('\n')}`)
    .join('\n\n');
}
