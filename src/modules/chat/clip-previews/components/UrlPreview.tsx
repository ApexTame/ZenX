import { useEffect, useState } from 'react';
import { useToggleSetting } from '~/composables/useModuleSetting';
import {
  getCachedUrlPreview,
  getUrlPreview,
  resolveUrlPreviewTarget,
  type UrlPreviewData,
} from '~/modules/chat/clip-previews/urlPreviews';

interface UrlPreviewProps {
  url: string;
}

interface LoadedUrlPreview {
  key: string;
  preview: UrlPreviewData | null;
}

export function UrlPreview({ url }: UrlPreviewProps): React.JSX.Element | null {
  const kickClips = useToggleSetting('clip-previews');
  const twitchClips = useToggleSetting('twitch-clip-previews');
  const youtube = useToggleSetting('youtube-url-previews');
  const target = resolveUrlPreviewTarget(url, { kickClips, twitchClips, youtube });
  const targetKey = target?.key ?? null;
  const cachedPreview = targetKey ? getCachedUrlPreview(targetKey) : undefined;
  const [loadedPreview, setLoadedPreview] = useState<LoadedUrlPreview | null>(null);
  const preview =
    cachedPreview !== undefined ? cachedPreview : loadedPreview?.key === targetKey ? loadedPreview.preview : null;

  useEffect((): (() => void) => {
    let active = true;
    if (targetKey && cachedPreview === undefined) {
      const currentTarget = resolveUrlPreviewTarget(url, { kickClips, twitchClips, youtube });
      if (currentTarget) {
        void getUrlPreview(currentTarget)
          .then((value): void => {
            if (active) setLoadedPreview({ key: currentTarget.key, preview: value });
          })
          .catch((): void => undefined);
      }
    }

    return (): void => {
      active = false;
    };
  }, [cachedPreview, kickClips, targetKey, twitchClips, url, youtube]);

  if (!preview) return null;

  return (
    <a
      className="zenx-chat-clip-preview"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={preview.ariaLabel}
    >
      <img
        className="zenx-chat-clip-thumbnail"
        src={preview.thumbnailUrl}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
      <span className="zenx-chat-clip-details">
        <span className="zenx-chat-clip-title">{preview.title}</span>
        <span className="zenx-chat-clip-creator">{preview.subtitle}</span>
      </span>
    </a>
  );
}
