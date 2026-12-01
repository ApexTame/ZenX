import { asRecord } from '~/common/objects';
import { extractIvsManifestUrl, normalizeVodPlayback } from '~/store/vodPlayback';
import type { ReplaySource } from '~/types/playback';

export interface ResolvedVodManifest {
  manifestUrl: string;
  duration: number;
  language: string | null;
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

const channelVideosCacheTtlMs = 30_000;
const channelVideosCache = new Map<number, { expiresAt: number; promise: Promise<Record<string, unknown>[]> }>();

function withAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', abort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', abort);
        reject(error);
      },
    );
  });
}

async function getChannelVideos(channelId: number, signal?: AbortSignal): Promise<Record<string, unknown>[]> {
  signal?.throwIfAborted();
  const now = Date.now();
  const cached = channelVideosCache.get(channelId);
  if (cached && cached.expiresAt > now) return withAbort(cached.promise, signal);

  // Multiple VOD modules resolve playback metadata on navigation; share one request without cross-aborting callers.
  const request = fetch(`https://web.kick.com/api/v1/channels/${channelId}/videos`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-App-Platform': 'web',
    },
  })
    .then(async (response) => {
      if (!response.ok) throw new Error(`Could not load the channel VODs (${response.status}).`);
      const payload = asRecord(await response.json());
      return Array.isArray(payload?.data) ? payload.data.map(asRecord).filter((video) => video !== null) : [];
    })
    .catch((error: unknown) => {
      if (channelVideosCache.get(channelId)?.promise === request) channelVideosCache.delete(channelId);
      throw error;
    });

  channelVideosCache.set(channelId, { expiresAt: now + channelVideosCacheTtlMs, promise: request });
  if (channelVideosCache.size > 16) {
    for (const [key, entry] of channelVideosCache) {
      if (entry.expiresAt <= now || channelVideosCache.size > 16) channelVideosCache.delete(key);
    }
  }
  return withAbort(request, signal);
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

const resolvedManifestCache = new Map<string, ResolvedVodManifest>();

function normalizeVodDurationSeconds(rawDuration: unknown): number {
  const value = Number(rawDuration);
  if (!Number.isFinite(value) || value <= 0) return 0;
  // v2 `/channels/{slug}/videos` reports duration in milliseconds; web v1 reports seconds.
  return value > 100_000 ? Math.round(value / 1_000) : value;
}

function cacheResolvedManifest(normalizedId: string, resolved: ResolvedVodManifest): ResolvedVodManifest {
  resolvedManifestCache.set(normalizedId, resolved);
  if (resolvedManifestCache.size > 24) {
    const oldest = resolvedManifestCache.keys().next().value;
    if (oldest) resolvedManifestCache.delete(oldest);
  }
  return resolved;
}

async function resolveVodManifestFromPlayback(
  videoId: string,
  signal?: AbortSignal,
): Promise<ResolvedVodManifest | null> {
  const response = await fetch(`https://web.kick.com/api/v1/stream/${encodeURIComponent(videoId)}/playback`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-App-Platform': 'web',
    },
    signal,
  });
  if (!response.ok) return null;
  const normalized = normalizeVodPlayback(await response.json(), videoId);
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
  const response = await fetch(`https://kick.com/api/v1/video/${encodeURIComponent(videoId)}`, {
    cache: 'no-store',
    credentials: 'include',
    signal,
  });
  if (!response.ok) return null;
  const payload = asRecord(await response.json());
  const livestream = asRecord(payload?.livestream);
  const manifestUrl =
    extractIvsManifestUrl(payload?.source) ??
    extractIvsManifestUrl(livestream?.source) ??
    extractIvsManifestUrl(asRecord(livestream?.thumbnail)?.url ?? livestream?.thumbnail);
  if (!manifestUrl) return null;
  return {
    manifestUrl,
    duration: normalizeVodDurationSeconds(livestream?.duration ?? payload?.duration),
    language: getString(livestream, 'language') ?? getString(payload, 'language'),
  };
}

/**
 * Fallback manifest lookup when Kick fired `/playback` before ZenX initialized.
 * Tries Kick's direct per-VOD playback and v1 video endpoints first (so older VODs outside
 * the channel's recent page resolve cleanly), then falls back to channel video listings.
 */
export async function resolveVodManifest(
  channelSlug: string,
  videoId: string,
  signal?: AbortSignal,
): Promise<ResolvedVodManifest | null> {
  const normalizedId = videoId.toLowerCase();
  const cached = resolvedManifestCache.get(normalizedId);
  if (cached) return cached;

  for (const resolver of [resolveVodManifestFromPlayback, resolveVodManifestFromVideoApi]) {
    try {
      const resolved = await resolver(videoId, signal);
      if (resolved) return cacheResolvedManifest(normalizedId, resolved);
    } catch (error: unknown) {
      if (signal?.aborted) throw error;
    }
  }

  if (!channelSlug) return null;

  const v2Videos = await getChannelVideoRecords(channelSlug, fetch, signal);
  const directMatch = v2Videos.find((entry) => {
    const nested = asRecord(entry.video);
    const uuid = getString(nested, 'uuid');
    return uuid?.toLowerCase() === normalizedId || String(entry.id ?? '').toLowerCase() === normalizedId;
  });

  if (directMatch) {
    const manifestUrl =
      extractIvsManifestUrl(directMatch.source) ??
      extractIvsManifestUrl(asRecord(directMatch.thumbnail)?.src ?? directMatch.thumbnail);
    if (manifestUrl) {
      return cacheResolvedManifest(normalizedId, {
        manifestUrl,
        duration: normalizeVodDurationSeconds(directMatch.duration),
        language: getString(directMatch, 'language'),
      });
    }
  }

  const channelId = v2Videos.map((entry) => getPositiveNumber(entry.channel_id)).find((id) => id !== null) ?? null;
  if (channelId === null) return null;

  const v1Videos = await getChannelVideos(channelId, signal);
  const target = v1Videos.find((entry) => String(entry.id ?? '').toLowerCase() === normalizedId);
  const targetStartRaw = getString(target ?? null, 'start_time');
  if (!target || !targetStartRaw) return null;

  let targetStartMs: number;
  try {
    targetStartMs = parseKickTimestamp(targetStartRaw);
  } catch {
    return null;
  }

  const byStartTime = v2Videos.find((entry) => {
    const startRaw = getString(entry, 'start_time');
    if (!startRaw || !extractIvsManifestUrl(entry.source)) return false;
    try {
      return Math.abs(parseKickTimestamp(startRaw) - targetStartMs) < 90_000;
    } catch {
      return false;
    }
  });

  const manifestUrl = byStartTime ? extractIvsManifestUrl(byStartTime.source) : null;
  if (!manifestUrl) return null;

  return cacheResolvedManifest(normalizedId, {
    manifestUrl,
    duration: normalizeVodDurationSeconds(target.duration ?? byStartTime?.duration),
    language: getString(target, 'language') ?? getString(byStartTime ?? null, 'language'),
  });
}
