import { asRecord } from '~/common/objects';
import type { KickClipPreview } from '~/types/clips';

const ClipPreviewCacheLimit = 100;
const clipPreviewCache = new Map<string, Promise<KickClipPreview>>();

function getString(record: Record<string, unknown> | null, key: string): string | null {
  const value = record?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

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
  const id = getString(clip, 'id');
  const title = getString(clip, 'title');
  const creatorName = getString(creator, 'username');
  const thumbnailUrl = getString(clip, 'thumbnail_url');

  return id && title && creatorName && thumbnailUrl ? { id, title, creator: creatorName, thumbnailUrl } : null;
}

async function requestKickClipPreview(clipId: string): Promise<KickClipPreview> {
  const response = await fetch(`https://kick.com/api/v2/clips/${encodeURIComponent(clipId)}`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Could not load the Kick clip preview (${response.status}).`);

  const preview = normalizeKickClipPreview(await response.json());
  if (!preview) throw new Error('Kick returned incomplete clip preview details.');
  return preview;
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
