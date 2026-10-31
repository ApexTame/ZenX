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

export function isStreamStatsPlayer(value: unknown): value is StreamStatsPlayer {
  return typeof asRecord(value)?.getHTMLVideoElement === 'function';
}

function read<Value>(getter: (() => Value) | undefined, owner: unknown): Value | null {
  try {
    return getter?.call(owner) ?? null;
  } catch {
    // Kick can release a player while its stats menu remains open.
    return null;
  }
}

function validNumber(value: unknown, positive = false): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return positive && value === 0 ? null : value;
}

function formatMetric(value: number | null, unit: string, digits = 2): string {
  return value === null ? 'Unavailable' : `${value.toFixed(digits)}${unit}`;
}

function formatBitrate(value: number | null): string {
  return formatMetric(value === null ? null : value / 1_000_000, ' Mbps');
}

function getBufferDuration(video: HTMLVideoElement): number | null {
  const ranges = video.buffered;
  const time = video.currentTime;
  for (let index = 0; index < ranges.length; index += 1) {
    if (ranges.start(index) <= time && time <= ranges.end(index)) return ranges.end(index) - time;
  }
  return video.readyState >= 1 ? 0 : null;
}

function getPlaybackState(video: HTMLVideoElement, player: StreamStatsPlayer | null): string {
  if (video.ended) return 'Ended';
  if (video.paused) return 'Paused';
  return read(player?.getState, player) ?? (video.readyState < 3 ? 'Buffering' : 'Playing');
}

export function readStreamStats(video: HTMLVideoElement, player: StreamStatsPlayer | null): StreamStatsGroup[] {
  const quality = asRecord(read(player?.getQuality, player));
  const autoQuality = read(player?.isAutoQualityMode, player);
  const playbackFps = video.paused || video.ended ? 0 : validNumber(read(player?.getVideoFrameRate, player));
  const frames = read(video.getVideoPlaybackQuality, video);
  const decodedFrames =
    validNumber(read(player?.getDecodedFrames, player)) ??
    (frames ? validNumber(Math.max(0, frames.totalVideoFrames - frames.droppedVideoFrames)) : null);
  const droppedFrames = validNumber(read(player?.getDroppedFrames, player)) ?? validNumber(frames?.droppedVideoFrames);
  const lowLatency = read(player?.isLiveLowLatency, player);

  return [
    {
      title: 'Video',
      rows: [
        {
          label: 'Quality',
          value: typeof quality?.name === 'string' ? `${quality.name}${autoQuality ? ' · Auto' : ''}` : 'Unavailable',
        },
        {
          label: 'Resolution',
          value: video.videoWidth && video.videoHeight ? `${video.videoWidth} × ${video.videoHeight}` : 'Unavailable',
        },
        { label: 'Source FPS', value: formatMetric(validNumber(quality?.framerate, true), ' fps', 0) },
        { label: 'Playback FPS', value: formatMetric(playbackFps, ' fps', 0) },
        {
          label: 'Bitrate',
          value: formatBitrate(
            validNumber(read(player?.getVideoBitRate, player), true) ?? validNumber(quality?.bitrate, true),
          ),
        },
        {
          label: 'Bandwidth estimate',
          value: formatBitrate(validNumber(read(player?.getBandwidthEstimate, player), true)),
        },
        {
          label: 'Codecs',
          value: typeof quality?.codecs === 'string' ? quality.codecs.split(',').join(', ') : 'Unavailable',
        },
      ],
    },
    {
      title: 'Playback',
      rows: [
        { label: 'State', value: getPlaybackState(video, player) },
        {
          label: 'Live delay',
          value: Number.isFinite(video.duration)
            ? 'Not live'
            : formatMetric(validNumber(read(player?.getLiveLatency, player)), ' s'),
        },
        {
          label: 'Buffer',
          value: formatMetric(validNumber(read(player?.getBufferDuration, player)) ?? getBufferDuration(video), ' s'),
        },
        { label: 'Playback speed', value: formatMetric(validNumber(video.playbackRate, true), '×') },
        { label: 'Decoded frames', value: decodedFrames?.toLocaleString() ?? 'Unavailable' },
        { label: 'Dropped frames', value: droppedFrames?.toLocaleString() ?? 'Unavailable' },
      ],
    },
    {
      title: 'Player',
      rows: [
        { label: 'Display size', value: `${video.clientWidth} × ${video.clientHeight}` },
        { label: 'Low latency', value: lowLatency === null ? 'Unavailable' : lowLatency ? 'On' : 'Off' },
        { label: 'Protocol', value: read(player?.getProtocol, player) ?? 'Unavailable' },
        { label: 'Player version', value: read(player?.getVersion, player) ?? 'Unavailable' },
      ],
    },
  ];
}
