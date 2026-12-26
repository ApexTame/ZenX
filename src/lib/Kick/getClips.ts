import { asRecord, readHttpsUrl, readPositiveInteger, readString, unwrapRecord } from '~/common/objects';
import { createPromiseCache } from '~/lib/http';
import { KickApi, kickJson } from '~/lib/Kick/request';

export interface KickClipPreview {
  id: string;
  title: string;
  creator: string;
  thumbnailUrl: string;
}

export interface KickClipSource {
  channelName: string;
  creatorName: string;
  title: string;
  thumbnailUrl: string;
  url: string;
  duration: number;
}

interface KickClipPlayback {
  channelSlug: string | null;
  firstFrameAt: string;
  offsetSeconds: number;
}

interface LegacyKickClipPlayback {
  channelSlug: string | null;
  channelId: number | null;
  vodId: string | null;
  createdAt: string;
  streamStartedAt: string | null;
  offsetSeconds: number;
}

const clipPreviewCache = createPromiseCache<string, KickClipPreview>({ limit: 100 });

export function getKickClipId(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.hostname !== 'kick.com' && url.hostname !== 'www.kick.com') return null;
    const pathId = url.pathname.match(/\/(?:clip|clips)\/(clip_[a-z\d]+)(?:\/|$)/iu)?.[1];
    return pathId ?? url.searchParams.get('clip')?.match(/^clip_[a-z\d]+$/iu)?.[0] ?? null;
  } catch {
    return null;
  }
}

export function unwrapKickClipRecord(value: unknown): Record<string, unknown> | null {
  const payload = asRecord(value);
  return asRecord(payload?.clip) ?? payload;
}

async function fetchKickClipRecord(
  clipId: string,
  signal?: AbortSignal,
  errorLabel = 'Could not load the Kick clip',
): Promise<Record<string, unknown> | null> {
  const payload = await kickJson(`${KickApi.origin}/api/v2/clips/${encodeURIComponent(clipId)}`, {
    signal,
    webPlatform: false,
    errorLabel,
  });
  return unwrapKickClipRecord(payload);
}

function getOffsetSeconds(value: unknown): number {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

export async function getKickClipPlayback(clipId: string, signal?: AbortSignal): Promise<KickClipPlayback | null> {
  const payload = await kickJson(`${KickApi.webOrigin}/api/v1/clips/${encodeURIComponent(clipId)}`, { signal });
  const clip = unwrapRecord(payload);
  const firstFrameAt = readString(clip, 'started_at');
  if (clip?.id !== clipId || !firstFrameAt) return null;

  return {
    channelSlug: readString(clip.channel, 'slug'),
    firstFrameAt,
    offsetSeconds: getOffsetSeconds(asRecord(clip.video)?.offset),
  };
}

export async function getLegacyKickClipPlayback(
  clipId: string,
  signal?: AbortSignal,
): Promise<LegacyKickClipPlayback | null> {
  const clip = await fetchKickClipRecord(clipId, signal);
  const createdAt = readString(clip, 'created_at');
  if (!clip || !createdAt) return null;

  const channel = asRecord(clip.channel);
  const vodId = asRecord(clip.vod)?.id;
  return {
    channelSlug: readString(channel, 'slug') ?? readString(channel, 'username'),
    channelId: readPositiveInteger(clip.channel_id, channel?.id),
    vodId: vodId === undefined || vodId === null ? null : String(vodId),
    createdAt,
    streamStartedAt: readString(clip, 'started_at'),
    offsetSeconds: getOffsetSeconds(clip.vod_starts_at),
  };
}

export function normalizeKickClipPreview(value: unknown): KickClipPreview | null {
  const clip = unwrapKickClipRecord(value);
  const creator = asRecord(clip?.creator);
  const id = readString(clip, 'id');
  const title = readString(clip, 'title');
  const creatorName = readString(creator, 'username');
  const thumbnailUrl = readString(clip, 'thumbnail_url');

  return id && title && creatorName && thumbnailUrl ? { id, title, creator: creatorName, thumbnailUrl } : null;
}

export async function getKickClipSource(clipId: string, signal?: AbortSignal): Promise<KickClipSource> {
  const clip = await fetchKickClipRecord(clipId, signal, 'Could not load the Kick clip preview');
  const title = readString(clip, 'title');
  const url = readHttpsUrl(clip, 'video_url') ?? readHttpsUrl(clip, 'clip_url');
  const duration = clip?.duration;
  const channel = asRecord(clip?.channel);
  const creator = asRecord(clip?.creator);
  const channelName = readString(channel, 'username') ?? readString(channel, 'slug') ?? 'Kick';
  const creatorName = readString(creator, 'username') ?? '';
  const thumbnailUrl = readString(clip, 'thumbnail_url') ?? '';
  if (!title || !url) throw new Error('Kick returned no downloadable clip.');
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) {
    throw new Error('Kick returned no valid clip duration.');
  }
  return { channelName, creatorName, title, thumbnailUrl, url, duration };
}

export function getKickClipPreview(clipId: string): Promise<KickClipPreview> {
  return clipPreviewCache.getOrLoad(clipId, async () => {
    const clip = await fetchKickClipRecord(clipId, undefined, 'Could not load the Kick clip preview');
    const preview = normalizeKickClipPreview(clip);
    if (!preview) throw new Error('Kick returned incomplete clip preview details.');
    return preview;
  });
}
