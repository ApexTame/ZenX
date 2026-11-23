import { asRecord } from '~/common/objects';
import type { TwitchClipPreview } from '~/types/clips';

const ClipPreviewCacheLimit = 100;
const clipPreviewCache = new Map<string, Promise<TwitchClipPreview | null>>();

function getString(record: Record<string, unknown> | null, key: string): string | null {
  const value = record?.[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function getHttpsUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function isValidClipSlug(slug: string | null | undefined): slug is string {
  return typeof slug === 'string' && /^[A-Za-z0-9_-]{4,128}$/u.test(slug);
}

function isTwitchHost(hostname: string): boolean {
  return hostname === 'twitch.tv' || hostname === 'www.twitch.tv' || hostname === 'm.twitch.tv';
}

export function getTwitchClipSlug(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    const hostname = url.hostname.toLowerCase();
    const segments = url.pathname.split('/').filter(Boolean);

    if (hostname === 'clips.twitch.tv') {
      const slug = segments[0] === 'embed' ? url.searchParams.get('clip') : segments[0];
      if (!isValidClipSlug(slug) || slug.toLowerCase() === 'embed' || slug.toLowerCase() === 'create') return null;
      return slug;
    }

    if (!isTwitchHost(hostname)) return null;
    const slug = segments[0] === 'clip' ? segments[1] : segments[1] === 'clip' ? segments[2] : null;
    return isValidClipSlug(slug) ? slug : null;
  } catch {
    return null;
  }
}

export function normalizeTwitchClipPreview(value: unknown, slug: string): TwitchClipPreview | null {
  const payload = asRecord(value);
  const clip = asRecord(asRecord(payload?.data)?.clip);
  if (!clip) return null;

  const title = getString(clip, 'title');
  const thumbnailUrl = getHttpsUrl(getString(clip, 'thumbnailURL'));
  if (!title || !thumbnailUrl) return null;

  const broadcaster = asRecord(clip.broadcaster);
  const curator = asRecord(clip.curator);
  return {
    slug: getString(clip, 'slug') ?? slug,
    title,
    broadcaster: getString(broadcaster, 'displayName') ?? getString(broadcaster, 'login'),
    creator: getString(curator, 'displayName') ?? getString(curator, 'login'),
    thumbnailUrl,
  };
}

async function requestTwitchClip(slug: string, signal?: AbortSignal): Promise<Record<string, unknown> | null> {
  const timeout = AbortSignal.timeout(10_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = await fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Client-Id': 'kimne78kx3ncx6brgo4mv6wki5h1ko',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: `
        query GetClipPreview($slug: ID!) {
          clip(slug: $slug) {
            slug
            title
            thumbnailURL(width: 260, height: 147)
            broadcaster {
              displayName
              login
            }
            curator {
              displayName
              login
            }
          }
        }
      `,
      variables: { slug },
    }),
    signal: requestSignal,
  });

  if (response.status === 400 || response.status === 404) return null;
  if (!response.ok) throw new Error(`Could not load the Twitch clip preview (${response.status}).`);
  return asRecord(await response.json());
}

async function requestTwitchClipPreview(slug: string, signal?: AbortSignal): Promise<TwitchClipPreview | null> {
  const payload = await requestTwitchClip(slug, signal);
  if (!payload) return null;
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    throw new Error('Twitch returned an error while loading clip details.');
  }

  const data = asRecord(payload.data);
  if (data && data.clip === null) return null;

  const preview = normalizeTwitchClipPreview(payload, slug);
  if (!preview) throw new Error('Twitch returned incomplete clip preview details.');
  return preview;
}

export function getTwitchClipPreview(slug: string): Promise<TwitchClipPreview | null> {
  const cached = clipPreviewCache.get(slug);
  if (cached) return cached;

  if (clipPreviewCache.size >= ClipPreviewCacheLimit) {
    const oldestSlug = clipPreviewCache.keys().next().value;
    if (typeof oldestSlug === 'string') clipPreviewCache.delete(oldestSlug);
  }

  const request = requestTwitchClipPreview(slug).catch((error: unknown): never => {
    clipPreviewCache.delete(slug);
    throw error;
  });
  clipPreviewCache.set(slug, request);
  return request;
}
