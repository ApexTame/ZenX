import { useEffect, useMemo, useState } from 'react';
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
  const target = useMemo(
    () => resolveUrlPreviewTarget(url, { kickClips, twitchClips, youtube }),
    [url, kickClips, twitchClips, youtube],
  );
  const targetKey = target?.key ?? null;
  const cachedPreview = targetKey ? getCachedUrlPreview(targetKey) : undefined;
  const [loadedPreview, setLoadedPreview] = useState<LoadedUrlPreview | null>(null);
  const preview =
    cachedPreview !== undefined ? cachedPreview : loadedPreview?.key === targetKey ? loadedPreview.preview : null;

  useEffect(() => {
    if (!target || cachedPreview !== undefined) return;
    let active = true;
    getUrlPreview(target)
      .then((value): void => {
        if (active) setLoadedPreview({ key: target.key, preview: value });
      })
      .catch((): void => undefined);

    return (): void => {
      active = false;
    };
  }, [cachedPreview, target]);

  if (!preview) return null;

  return (
    <a className="zenx-clip-embed" href={url} target="_blank" rel="noopener noreferrer" aria-label={preview.ariaLabel}>
      <img
        className="zenx-clip-embed-thumb"
        src={preview.thumbnailUrl}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
      <span className="zenx-clip-embed-info">
        <span className="zenx-clip-embed-title">{preview.title}</span>
        <span className="zenx-clip-embed-author">{preview.subtitle}</span>
      </span>
    </a>
  );
}
