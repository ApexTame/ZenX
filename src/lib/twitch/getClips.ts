import { asRecord, readHttpsUrl, readString } from '~/common/objects';
import { createPromiseCache, fetchJson } from '~/lib/http';

export interface TwitchClipPreview {
  slug: string;
  title: string;
  broadcaster: string | null;
  creator: string | null;
  thumbnailUrl: string;
}

const clipPreviewCache = createPromiseCache<string, TwitchClipPreview | null>({ limit: 100 });

const clipPreviewQuery = `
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
`;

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

  const title = readString(clip, 'title');
  const thumbnailUrl = readHttpsUrl(clip, 'thumbnailURL');
  if (!title || !thumbnailUrl) return null;

  const broadcaster = asRecord(clip.broadcaster);
  const curator = asRecord(clip.curator);
  return {
    slug: readString(clip, 'slug') ?? slug,
    title,
    broadcaster: readString(broadcaster, 'displayName') ?? readString(broadcaster, 'login'),
    creator: readString(curator, 'displayName') ?? readString(curator, 'login'),
    thumbnailUrl,
  };
}

async function requestTwitchClipPreview(slug: string, signal?: AbortSignal): Promise<TwitchClipPreview | null> {
  const payload = asRecord(
    await fetchJson('https://gql.twitch.tv/gql', {
      method: 'POST',
      headers: { 'Client-Id': 'kimne78kx3ncx6brgo4mv6wki5h1ko' },
      json: { query: clipPreviewQuery, variables: { slug } },
      allowStatuses: [400, 404],
      timeoutMs: 10_000,
      signal,
      errorLabel: 'Could not load the Twitch clip preview',
    }),
  );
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
  return clipPreviewCache.getOrLoad(slug, () => requestTwitchClipPreview(slug));
}
