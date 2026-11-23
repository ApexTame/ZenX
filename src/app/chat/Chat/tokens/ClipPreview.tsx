import { useEffect, useState } from 'react';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { getKickClipId, getKickClipPreview } from '~/lib/Kick/getClips';
import type { KickClipPreview as KickClipPreviewValue } from '~/types/clips';

interface ClipPreviewProps {
  url: string;
}

interface LoadedClipPreview {
  clipId: string;
  preview: KickClipPreviewValue;
}

export function ClipPreview({ url }: ClipPreviewProps): React.JSX.Element | null {
  const enabled = useToggleSetting('clip-previews');
  const clipId = enabled ? getKickClipId(url) : null;
  const [loadedPreview, setLoadedPreview] = useState<LoadedClipPreview | null>(null);
  const preview = loadedPreview?.clipId === clipId ? loadedPreview.preview : null;

  useEffect((): (() => void) => {
    let active = true;
    if (clipId) {
      void getKickClipPreview(clipId)
        .then((value): void => {
          if (active) setLoadedPreview({ clipId, preview: value });
        })
        .catch((): void => undefined);
    }

    return (): void => {
      active = false;
    };
  }, [clipId]);

  if (!preview) return null;

  return (
    <a
      className="zenx-chat-clip-preview"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open Kick clip: ${preview.title}`}
    >
      <img className="zenx-chat-clip-thumbnail" src={preview.thumbnailUrl} alt="" />
      <span className="zenx-chat-clip-details">
        <span className="zenx-chat-clip-title">{preview.title}</span>
        <span className="zenx-chat-clip-creator">Clipped by {preview.creator}</span>
      </span>
    </a>
  );
}
