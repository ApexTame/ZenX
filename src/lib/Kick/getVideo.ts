import { asRecord } from '~/common/objects';
import type { ReplaySource } from '~/types/playback';

export interface ChannelVideoSource {
  ids: string[];
  source: string;
}

export function isKickMediaUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const hostname = new URL(value).hostname;
    return hostname === 'kick.com' || hostname.endsWith('.kick.com');
  } catch {
    return false;
  }
}

async function getChannelVideoRecords(
  channelSlug: string,
  request: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<Record<string, unknown>[]> {
  const response = await request(`https://kick.com/api/v2/channels/${encodeURIComponent(channelSlug)}/videos`, {
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new Error(`Could not load the channel videos (${response.status}).`);

  const payload: unknown = await response.json();
  const data = asRecord(payload);
  const videos = Array.isArray(payload) ? payload : Array.isArray(data?.data) ? data.data : [];
  return videos.map(asRecord).filter((video) => video !== null);
}

export async function getChannelVideoSources(
  channelSlug: string,
  request: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<ChannelVideoSource[]> {
  const videos = await getChannelVideoRecords(channelSlug, request, signal);
  return videos.flatMap((value): ChannelVideoSource[] => {
    const video = asRecord(value);
    const source = video?.source;
    const recording = asRecord(video?.video);
    const ids = [video?.id, recording?.id, recording?.uuid]
      .filter((id): id is string | number => typeof id === 'string' || typeof id === 'number')
      .map(String);
    if (!ids.length || !isKickMediaUrl(source)) return [];
    return [{ ids, source }];
  });
}

export async function getChannelLastLiveTime(channelSlug: string, signal?: AbortSignal): Promise<number | null> {
  const videos = await getChannelVideoRecords(channelSlug, fetch, signal);
  let lastLive: number | null = null;
  for (const video of videos) {
    if (video.is_live !== false || typeof video.start_time !== 'string') continue;
    const duration = Number(video.duration);
    if (!Number.isFinite(duration) || duration <= 0) continue;
    let startedAt: number;
    try {
      startedAt = parseKickTimestamp(video.start_time);
    } catch {
      continue;
    }
    const endedAt = startedAt + duration;
    if (endedAt <= Date.now() && (lastLive === null || endedAt > lastLive)) lastLive = endedAt;
  }
  return lastLive;
}

export function parseKickTimestamp(value: string): number {
  const isoValue = value.includes('T') ? value : value.replace(' ', 'T');
  const timestamp = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(isoValue) ? isoValue : `${isoValue}Z`);
  if (!Number.isFinite(timestamp)) throw new Error(`Kick returned an invalid playback timestamp: ${value}`);
  return timestamp;
}

function getString(record: Record<string, unknown> | null, key: string): string | null {
  const value = record?.[key];
  return typeof value === 'string' && value ? value : null;
}

function getPositiveNumber(...values: unknown[]): number | null {
  for (const value of values) {
    const number = Number(value);
    if (Number.isSafeInteger(number) && number > 0) return number;
  }
  return null;
}

function getOffsetSeconds(value: unknown): number {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

async function getChannelVideos(channelId: number, signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  const response = await fetch(`https://web.kick.com/api/v1/channels/${channelId}/videos`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-App-Platform': 'web',
    },
    signal,
  });
  if (!response.ok) throw new Error(`Could not load the channel VODs (${response.status}).`);

  const payload = asRecord(await response.json());
  return Array.isArray(payload?.data) ? payload.data.map(asRecord).filter((video) => video !== null) : [];
}

export async function getVodReplaySource(
  videoId: string,
  channelId: number,
  channelSlug: string,
  signal?: AbortSignal,
): Promise<ReplaySource> {
  const videos = await getChannelVideos(channelId, signal);
  const video = videos.find((item) => String(item.id ?? '') === videoId) ?? null;
  const startedAt = getString(video, 'start_time');

  if (!video || !startedAt) throw new Error(`Kick did not return playback details for VOD ${videoId}.`);

  return {
    channelSlug,
    startedAt: parseKickTimestamp(startedAt),
    offsetSeconds: 0,
  };
}

export async function getClipReplaySource(
  clipId: string,
  routeChannelSlug: string,
  signal?: AbortSignal,
): Promise<ReplaySource> {
  const response = await fetch(`https://kick.com/api/v2/clips/${encodeURIComponent(clipId)}`, {
    credentials: 'include',
    signal,
  });
  if (!response.ok) throw new Error(`Could not load the Kick clip (${response.status}).`);

  const payload = asRecord(await response.json());
  const clip = asRecord(payload?.clip) ?? payload;
  const channel = asRecord(clip?.channel);
  const vod = asRecord(clip?.vod);
  const channelSlug = routeChannelSlug || getString(channel, 'slug') || getString(channel, 'username');
  const channelId = getPositiveNumber(clip?.channel_id, channel?.id);
  const vodId = vod?.id === undefined || vod.id === null ? null : String(vod.id);
  const offsetSeconds = getOffsetSeconds(clip?.vod_starts_at);
  const createdAt = getString(clip, 'created_at');
  const streamStartedAt = getString(clip, 'started_at');

  if (!clip || !channelSlug || !createdAt) throw new Error('Kick returned incomplete clip playback details.');

  let startedAt: number | null = null;
  let resolvedVodStart = false;
  if (vodId && channelId) {
    try {
      const videos = await getChannelVideos(channelId, signal);
      const video = videos.find((item) => String(item.id ?? '') === vodId) ?? null;
      const vodStartedAt = getString(video, 'start_time');
      if (vodStartedAt) {
        startedAt = parseKickTimestamp(vodStartedAt);
        resolvedVodStart = true;
      }
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }

  if (startedAt === null && streamStartedAt) startedAt = parseKickTimestamp(streamStartedAt);
  if (startedAt === null) startedAt = parseKickTimestamp(createdAt) - offsetSeconds * 1_000;

  return {
    channelSlug,
    startedAt,
    offsetSeconds: resolvedVodStart || !streamStartedAt ? offsetSeconds : 0,
  };
}
