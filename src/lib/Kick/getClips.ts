import { asRecord, readString } from '~/common/objects';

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

const ClipPreviewCacheLimit = 100;
const clipPreviewCache = new Map<string, Promise<KickClipPreview>>();

export function getKickClipId(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.hostname !== 'kick.com' && url.hostname !== 'www.kick.com') return null;
    return url.pathname.match(/\/(?:clip|clips)\/(clip_[a-z\d]+)(?:\/|$)/iu)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function normalizeKickClipPreview(value: unknown): KickClipPreview | null {
  const payload = asRecord(value);
  const clip = asRecord(payload?.clip) ?? payload;
  const creator = asRecord(clip?.creator);
  const id = readString(clip, 'id');
  const title = readString(clip, 'title');
  const creatorName = readString(creator, 'username');
  const thumbnailUrl = readString(clip, 'thumbnail_url');

  return id && title && creatorName && thumbnailUrl ? { id, title, creator: creatorName, thumbnailUrl } : null;
}

async function requestKickClipPreview(clipId: string): Promise<KickClipPreview> {
  const preview = normalizeKickClipPreview(await requestKickClip(clipId));
  if (!preview) throw new Error('Kick returned incomplete clip preview details.');
  return preview;
}

async function requestKickClip(clipId: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(`https://kick.com/api/v2/clips/${encodeURIComponent(clipId)}`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) throw new Error(`Could not load the Kick clip preview (${response.status}).`);

  return response.json();
}

export async function getKickClipSource(clipId: string, signal?: AbortSignal): Promise<KickClipSource> {
  const payload = asRecord(await requestKickClip(clipId, signal));
  const clip = asRecord(payload?.clip) ?? payload;
  const title = readString(clip, 'title');
  const url = readString(clip, 'video_url') ?? readString(clip, 'clip_url');
  const duration = clip?.duration;
  const channel = asRecord(clip?.channel);
  const creator = asRecord(clip?.creator);
  const channelName = readString(channel, 'username') ?? readString(channel, 'slug') ?? 'Kick';
  const creatorName = readString(creator, 'username') ?? '';
  const thumbnailUrl = readString(clip, 'thumbnail_url') ?? '';
  if (!title || !url || new URL(url).protocol !== 'https:') throw new Error('Kick returned no downloadable clip.');
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0)
    throw new Error('Kick returned no valid clip duration.');
  return { channelName, creatorName, title, thumbnailUrl, url, duration };
}

export function getKickClipPreview(clipId: string): Promise<KickClipPreview> {
  const cached = clipPreviewCache.get(clipId);
  if (cached) return cached;

  if (clipPreviewCache.size >= ClipPreviewCacheLimit) {
    const oldestClipId = clipPreviewCache.keys().next().value;
    if (typeof oldestClipId === 'string') clipPreviewCache.delete(oldestClipId);
  }

  const request = requestKickClipPreview(clipId).catch((error: unknown): never => {
    clipPreviewCache.delete(clipId);
    throw error;
  });
  clipPreviewCache.set(clipId, request);
  return request;
}
