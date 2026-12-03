import { asRecord, readHttpsUrl, readString } from '~/common/objects';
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

const clipPreviewCache = createPromiseCache<string, KickClipPreview>({ limit: 100 });

export function getKickClipId(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.hostname !== 'kick.com' && url.hostname !== 'www.kick.com') return null;
    return url.pathname.match(/\/(?:clip|clips)\/(clip_[a-z\d]+)(?:\/|$)/iu)?.[1] ?? null;
  } catch {
    return null;
  }
}

export function unwrapKickClipRecord(value: unknown): Record<string, unknown> | null {
  const payload = asRecord(value);
  return asRecord(payload?.clip) ?? payload;
}

export async function fetchKickClipRecord(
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
