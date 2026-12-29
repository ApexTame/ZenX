import { getKickClipId, getKickClipPreview } from '~/lib/Kick/getClips';
import { getTwitchClipPreview, getTwitchClipSlug, type TwitchClipPreview } from '~/lib/twitch/getClips';
import { getYouTubePreview, getYouTubePreviewTarget, type YouTubePreviewTarget } from '~/lib/youtube/getPreview';

export interface UrlPreviewData {
  title: string;
  subtitle: string;
  thumbnailUrl: string;
  ariaLabel: string;
}

export interface UrlPreviewOptions {
  kickClips?: boolean;
  twitchClips?: boolean;
  youtube?: boolean;
}

export type UrlPreviewTarget =
  | { provider: 'kick-clip'; key: string; id: string }
  | { provider: 'twitch-clip'; key: string; slug: string }
  | { provider: 'youtube'; key: string; target: YouTubePreviewTarget };

const SettledPreviewCacheLimit = 150;
const settledPreviews = new Map<string, UrlPreviewData | null>();

function formatTwitchClipSubtitle(clip: TwitchClipPreview): string {
  if (clip.broadcaster && clip.creator && clip.broadcaster.toLowerCase() !== clip.creator.toLowerCase()) {
    return `${clip.broadcaster} · Clipped by ${clip.creator}`;
  }
  if (clip.creator) return `Clipped by ${clip.creator}`;
  return clip.broadcaster ?? 'Twitch Clip';
}

function storeSettledPreview(key: string, value: UrlPreviewData | null): UrlPreviewData | null {
  if (!settledPreviews.has(key) && settledPreviews.size >= SettledPreviewCacheLimit) {
    const oldestKey = settledPreviews.keys().next().value;
    if (typeof oldestKey === 'string') settledPreviews.delete(oldestKey);
  }
  settledPreviews.set(key, value);
  return value;
}

export function resolveUrlPreviewTarget(value: string, options: UrlPreviewOptions): UrlPreviewTarget | null {
  if (!options.kickClips && !options.twitchClips && !options.youtube) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  if (options.kickClips) {
    const clipId = getKickClipId(url);
    if (clipId) return { provider: 'kick-clip', key: `kick-clip:${clipId}`, id: clipId };
  }

  if (options.twitchClips) {
    const slug = getTwitchClipSlug(url);
    if (slug) return { provider: 'twitch-clip', key: `twitch-clip:${slug}`, slug };
  }

  if (options.youtube) {
    const target = getYouTubePreviewTarget(url);
    if (target) return { provider: 'youtube', key: `youtube:${target.id}`, target };
  }

  return null;
}

export function getCachedUrlPreview(key: string): UrlPreviewData | null | undefined {
  return settledPreviews.get(key);
}

export async function getUrlPreview(target: UrlPreviewTarget): Promise<UrlPreviewData | null> {
  if (settledPreviews.has(target.key)) return settledPreviews.get(target.key) ?? null;

  if (target.provider === 'kick-clip') {
    const clip = await getKickClipPreview(target.id);
    return storeSettledPreview(target.key, {
      title: clip.title,
      subtitle: `Clipped by ${clip.creator}`,
      thumbnailUrl: clip.thumbnailUrl,
      ariaLabel: `Open Kick clip: ${clip.title}`,
    });
  }

  if (target.provider === 'twitch-clip') {
    const clip = await getTwitchClipPreview(target.slug);
    return storeSettledPreview(
      target.key,
      clip
        ? {
            title: clip.title,
            subtitle: formatTwitchClipSubtitle(clip),
            thumbnailUrl: clip.thumbnailUrl,
            ariaLabel: `Open Twitch clip: ${clip.title}`,
          }
        : null,
    );
  }

  const video = await getYouTubePreview(target.target);
  return storeSettledPreview(
    target.key,
    video
      ? {
          title: video.title,
          subtitle: video.kind === 'playlist' ? `Playlist · ${video.author}` : video.author,
          thumbnailUrl: video.thumbnailUrl,
          ariaLabel: `Open YouTube ${video.kind}: ${video.title}`,
        }
      : null,
  );
}
