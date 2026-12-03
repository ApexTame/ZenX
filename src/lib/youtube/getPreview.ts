import { asRecord, readHttpsUrl, readString } from '~/common/objects';
import { createPromiseCache, fetchJson } from '~/lib/http';

type YouTubePreviewKind = 'video' | 'playlist';

export interface YouTubePreviewTarget {
  id: string;
  kind: YouTubePreviewKind;
  canonicalUrl: string;
}

export interface YouTubePreview {
  id: string;
  kind: YouTubePreviewKind;
  title: string;
  author: string;
  thumbnailUrl: string;
}

const previewCache = createPromiseCache<string, YouTubePreview | null>({ limit: 100 });

function isYouTubeHost(hostname: string): boolean {
  return (
    hostname === 'youtube.com' ||
    hostname === 'www.youtube.com' ||
    hostname === 'm.youtube.com' ||
    hostname === 'music.youtube.com'
  );
}

function isYouTubeShortHost(hostname: string): boolean {
  return hostname === 'youtu.be' || hostname === 'www.youtu.be';
}

function isYouTubeNoCookieHost(hostname: string): boolean {
  return hostname === 'youtube-nocookie.com' || hostname === 'www.youtube-nocookie.com';
}

function isVideoPathPrefix(segment: string | undefined): boolean {
  return segment === 'shorts' || segment === 'live' || segment === 'embed' || segment === 'v' || segment === 'e';
}

function createVideoTarget(videoId: string | null | undefined): YouTubePreviewTarget | null {
  if (!videoId || !/^[A-Za-z0-9_-]{11}$/u.test(videoId)) return null;
  return {
    id: `video:${videoId}`,
    kind: 'video',
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

function createPlaylistTarget(playlistId: string | null | undefined): YouTubePreviewTarget | null {
  if (!playlistId || !/^[A-Za-z0-9_-]{2,}$/u.test(playlistId)) return null;
  return {
    id: `playlist:${playlistId}`,
    kind: 'playlist',
    canonicalUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`,
  };
}

export function getYouTubePreviewTarget(value: string): YouTubePreviewTarget | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    const hostname = url.hostname.toLowerCase();
    const segments = url.pathname.split('/').filter(Boolean);

    if (isYouTubeShortHost(hostname)) return createVideoTarget(segments[0]);
    if (isYouTubeNoCookieHost(hostname)) return segments[0] === 'embed' ? createVideoTarget(segments[1]) : null;
    if (!isYouTubeHost(hostname)) return null;

    if (segments[0] === 'watch') return createVideoTarget(url.searchParams.get('v'));
    if (isVideoPathPrefix(segments[0])) return createVideoTarget(segments[1]);
    if (segments[0] === 'playlist') return createPlaylistTarget(url.searchParams.get('list'));

    return null;
  } catch {
    return null;
  }
}

export function normalizeYouTubePreview(value: unknown, target: YouTubePreviewTarget): YouTubePreview | null {
  const payload = asRecord(value);
  const title = readString(payload, 'title');
  const author = readString(payload, 'author_name');
  const thumbnailUrl = readHttpsUrl(payload, 'thumbnail_url');

  return title && author && thumbnailUrl ? { id: target.id, kind: target.kind, title, author, thumbnailUrl } : null;
}

async function requestYouTubePreview(
  target: YouTubePreviewTarget,
  signal?: AbortSignal,
): Promise<YouTubePreview | null> {
  // Cache unavailable or non-embeddable links as null so repeated chat messages do not keep retrying them.
  const payload = await fetchJson(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(target.canonicalUrl)}&format=json`,
    {
      allowStatuses: [400, 401, 403, 404],
      timeoutMs: 10_000,
      signal,
      errorLabel: 'Could not load the YouTube preview',
    },
  );
  if (payload === null) return null;

  const preview = normalizeYouTubePreview(payload, target);
  if (!preview) throw new Error('YouTube returned incomplete preview details.');
  return preview;
}

export function getYouTubePreview(target: YouTubePreviewTarget): Promise<YouTubePreview | null> {
  return previewCache.getOrLoad(target.id, () => requestYouTubePreview(target));
}
