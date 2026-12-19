import { asRecord, readString, unwrapRecord } from '~/common/objects';
import { createPromiseCache } from '~/lib/http';
import { fetchKickClipRecord } from '~/lib/Kick/getClips';
import { KickApi, kickJson, kickOptionalJson } from '~/lib/Kick/request';
import { extractIvsManifestUrl, normalizeVodPlayback } from '~/store/vodPlayback';
import type { ReplaySource } from '~/types/playback';

export interface ResolvedVodManifest {
  manifestUrl: string;
  duration: number;
  language: string | null;
}

const channelVideosCache = createPromiseCache<number, Record<string, unknown>[]>({
  limit: 16,
  ttlMs: 30_000,
});

const resolvedManifestCache = createPromiseCache<string, ResolvedVodManifest | null>({
  limit: 24,
  shouldCache: (resolved) => resolved !== null,
});

export function parseKickTimestamp(value: string): number {
  const isoValue = value.includes('T') ? value : value.replace(' ', 'T');
  const timestamp = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(isoValue) ? isoValue : `${isoValue}Z`);
  if (!Number.isFinite(timestamp)) throw new Error(`Kick returned an invalid playback timestamp: ${value}`);
  return timestamp;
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

function normalizeVodDurationSeconds(rawDuration: unknown): number {
  const value = Number(rawDuration);
  if (!Number.isFinite(value) || value <= 0) return 0;
  // v2 `/channels/{slug}/videos` reports duration in milliseconds; web v1 reports seconds.
  return value > 100_000 ? Math.round(value / 1_000) : value;
}

async function getChannelVideoRecords(channelSlug: string, signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  const payload = await kickJson(`${KickApi.origin}/api/v2/channels/${encodeURIComponent(channelSlug)}/videos`, {
    cache: 'no-store',
    webPlatform: false,
    signal,
    errorLabel: 'Could not load the channel videos',
  });
  const data = asRecord(payload);
  const videos = Array.isArray(payload) ? payload : Array.isArray(data?.data) ? data.data : [];
  return videos.map(asRecord).filter((video): video is Record<string, unknown> => video !== null);
}

export async function getChannelLastLiveTime(channelSlug: string, signal?: AbortSignal): Promise<number | null> {
  const videos = await getChannelVideoRecords(channelSlug, signal);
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

function getChannelVideos(channelId: number, signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  // Multiple VOD modules resolve playback metadata on navigation; share one request without cross-aborting callers.
  return channelVideosCache.getOrLoad(
    channelId,
    async () => {
      const payload = asRecord(
        await kickJson(`${KickApi.webOrigin}/api/v1/channels/${channelId}/videos`, {
          errorLabel: 'Could not load the channel VODs',
        }),
      );
      return Array.isArray(payload?.data)
        ? payload.data.map(asRecord).filter((video): video is Record<string, unknown> => video !== null)
        : [];
    },
    signal,
  );
}

export async function getVodReplaySource(
  videoId: string,
  channelId: number,
  channelSlug: string,
  signal?: AbortSignal,
): Promise<ReplaySource> {
  const videos = await getChannelVideos(channelId, signal);
  const video = videos.find((item) => String(item.id ?? '') === videoId) ?? null;
  const startedAt = readString(video, 'start_time');

  if (!video || !startedAt) throw new Error(`Kick did not return playback details for VOD ${videoId}.`);

  const duration = Number(video.duration);
  return {
    channelSlug,
    startedAt: parseKickTimestamp(startedAt),
    offsetSeconds: 0,
    ...(video.is_live === false && Number.isFinite(duration) && duration > 0 ? { durationSeconds: duration } : {}),
  };
}

export async function getClipReplaySource(
  clipId: string,
  routeChannelSlug: string,
  signal?: AbortSignal,
): Promise<ReplaySource> {
  try {
    const clip = unwrapRecord(
      await kickJson(`${KickApi.webOrigin}/api/v1/clips/${encodeURIComponent(clipId)}`, { signal }),
    );
    const channelSlug = readString(clip?.channel, 'slug') || routeChannelSlug;
    const startedAt = readString(clip, 'started_at');
    if (clip?.id === clipId && channelSlug && startedAt) {
      // Web v1 timestamps the first frame. Keep earlier VOD chat without adding the offset twice.
      const offsetSeconds = getOffsetSeconds(asRecord(clip.video)?.offset);
      return { channelSlug, startedAt: parseKickTimestamp(startedAt) - offsetSeconds * 1_000, offsetSeconds };
    }
  } catch (error) {
    if (signal?.aborted) throw error;
  }

  return getLegacyClipReplaySource(clipId, routeChannelSlug, signal);
}

async function getLegacyClipReplaySource(
  clipId: string,
  routeChannelSlug: string,
  signal?: AbortSignal,
): Promise<ReplaySource> {
  const clip = await fetchKickClipRecord(clipId, signal);
  const channel = asRecord(clip?.channel);
  const vod = asRecord(clip?.vod);
  const channelSlug = routeChannelSlug || readString(channel, 'slug') || readString(channel, 'username');
  const channelId = getPositiveNumber(clip?.channel_id, channel?.id);
  const vodId = vod?.id === undefined || vod.id === null ? null : String(vod.id);
  const offsetSeconds = getOffsetSeconds(clip?.vod_starts_at);
  const createdAt = readString(clip, 'created_at');
  const streamStartedAt = readString(clip, 'started_at');

  if (!clip || !channelSlug || !createdAt) throw new Error('Kick returned incomplete clip playback details.');

  let startedAt: number | null = null;
  let resolvedVodStart = false;
  if (vodId && channelId) {
    try {
      const videos = await getChannelVideos(channelId, signal);
      const video = videos.find((item) => String(item.id ?? '') === vodId) ?? null;
      const vodStartedAt = readString(video, 'start_time');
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

async function resolveVodManifestFromPlayback(
  videoId: string,
  signal?: AbortSignal,
): Promise<ResolvedVodManifest | null> {
  const payload = await kickOptionalJson(`${KickApi.webOrigin}/api/v1/stream/${encodeURIComponent(videoId)}/playback`, {
    signal,
  });
  const normalized = normalizeVodPlayback(payload, videoId);
  if (!normalized) return null;
  return {
    manifestUrl: normalized.manifestUrl,
    duration: normalized.duration,
    language: normalized.language ?? null,
  };
}

async function resolveVodManifestFromVideoApi(
  videoId: string,
  signal?: AbortSignal,
): Promise<ResolvedVodManifest | null> {
  const payload = asRecord(
    await kickOptionalJson(`${KickApi.origin}/api/v1/video/${encodeURIComponent(videoId)}`, {
      cache: 'no-store',
      webPlatform: false,
      signal,
    }),
  );
  const livestream = asRecord(payload?.livestream);
  const manifestUrl =
    extractIvsManifestUrl(payload?.source) ??
    extractIvsManifestUrl(livestream?.source) ??
    extractIvsManifestUrl(asRecord(livestream?.thumbnail)?.url ?? livestream?.thumbnail);
  if (!manifestUrl) return null;
  return {
    manifestUrl,
    duration: normalizeVodDurationSeconds(livestream?.duration ?? payload?.duration),
    language: readString(livestream, 'language') ?? readString(payload, 'language'),
  };
}

async function resolveVodManifestFromListings(
  channelSlug: string,
  normalizedId: string,
  signal?: AbortSignal,
): Promise<ResolvedVodManifest | null> {
  const v2Videos = await getChannelVideoRecords(channelSlug, signal);
  const directMatch = v2Videos.find((entry) => {
    const nested = asRecord(entry.video);
    const uuid = readString(nested, 'uuid');
    return uuid?.toLowerCase() === normalizedId || String(entry.id ?? '').toLowerCase() === normalizedId;
  });

  if (directMatch) {
    const manifestUrl =
      extractIvsManifestUrl(directMatch.source) ??
      extractIvsManifestUrl(asRecord(directMatch.thumbnail)?.src ?? directMatch.thumbnail);
    if (manifestUrl) {
      return {
        manifestUrl,
        duration: normalizeVodDurationSeconds(directMatch.duration),
        language: readString(directMatch, 'language'),
      };
    }
  }

  const channelId = v2Videos.map((entry) => getPositiveNumber(entry.channel_id)).find((id) => id !== null) ?? null;
  if (channelId === null) return null;

  const v1Videos = await getChannelVideos(channelId, signal);
  const target = v1Videos.find((entry) => String(entry.id ?? '').toLowerCase() === normalizedId);
  const targetStartRaw = readString(target ?? null, 'start_time');
  if (!target || !targetStartRaw) return null;

  let targetStartMs: number;
  try {
    targetStartMs = parseKickTimestamp(targetStartRaw);
  } catch {
    return null;
  }

  const byStartTime = v2Videos.find((entry) => {
    const startRaw = readString(entry, 'start_time');
    if (!startRaw || !extractIvsManifestUrl(entry.source)) return false;
    try {
      return Math.abs(parseKickTimestamp(startRaw) - targetStartMs) < 90_000;
    } catch {
      return false;
    }
  });

  const manifestUrl = byStartTime ? extractIvsManifestUrl(byStartTime.source) : null;
  if (!manifestUrl) return null;

  return {
    manifestUrl,
    duration: normalizeVodDurationSeconds(target.duration ?? byStartTime?.duration),
    language: readString(target, 'language') ?? readString(byStartTime ?? null, 'language'),
  };
}

/**
 * Fallback manifest lookup when Kick fired `/playback` before ZenX initialized.
 * Tries Kick's direct per-VOD playback and v1 video endpoints first (so older VODs outside
 * the channel's recent page resolve cleanly), then falls back to channel video listings.
 */
export function resolveVodManifest(
  channelSlug: string,
  videoId: string,
  signal?: AbortSignal,
): Promise<ResolvedVodManifest | null> {
  const normalizedId = videoId.toLowerCase();
  return resolvedManifestCache.getOrLoad(
    normalizedId,
    async () => {
      for (const resolver of [resolveVodManifestFromPlayback, resolveVodManifestFromVideoApi]) {
        const resolved = await resolver(videoId);
        if (resolved) return resolved;
      }
      return channelSlug ? resolveVodManifestFromListings(channelSlug, normalizedId) : null;
    },
    signal,
  );
}
