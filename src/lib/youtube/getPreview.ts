import { asRecord } from '~/common/objects';
import type { YouTubePreview, YouTubePreviewTarget } from '~/types/youtube';

const PreviewCacheLimit = 100;
const previewCache = new Map<string, Promise<YouTubePreview | null>>();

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
  const title = getString(payload, 'title');
  const author = getString(payload, 'author_name');
  const thumbnailUrl = getHttpsUrl(getString(payload, 'thumbnail_url'));

  return title && author && thumbnailUrl ? { id: target.id, kind: target.kind, title, author, thumbnailUrl } : null;
}

async function requestYouTubeOEmbed(canonicalUrl: string, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(10_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`, {
    headers: { Accept: 'application/json' },
    signal: requestSignal,
  });

  // Cache unavailable or non-embeddable links as null so repeated chat messages do not keep retrying them.
  if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 404) {
    return null;
  }
  if (!response.ok) throw new Error(`Could not load the YouTube preview (${response.status}).`);
  return response.json();
}

async function requestYouTubePreview(
  target: YouTubePreviewTarget,
  signal?: AbortSignal,
): Promise<YouTubePreview | null> {
  const payload = await requestYouTubeOEmbed(target.canonicalUrl, signal);
  if (payload === null) return null;

  const preview = normalizeYouTubePreview(payload, target);
  if (!preview) throw new Error('YouTube returned incomplete preview details.');
  return preview;
}

export function getYouTubePreview(target: YouTubePreviewTarget): Promise<YouTubePreview | null> {
  const cached = previewCache.get(target.id);
  if (cached) return cached;

  if (previewCache.size >= PreviewCacheLimit) {
    const oldestId = previewCache.keys().next().value;
    if (typeof oldestId === 'string') previewCache.delete(oldestId);
  }

  const request = requestYouTubePreview(target).catch((error: unknown): never => {
    previewCache.delete(target.id);
    throw error;
  });
  previewCache.set(target.id, request);
  return request;
}
