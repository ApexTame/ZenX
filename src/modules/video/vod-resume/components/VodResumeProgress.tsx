import { useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import type { VodProgressStore } from '~/modules/video/vod-resume/vodProgressStore';
import { formatVodResumeLabel, getVodProgressPercent } from '~/modules/video/vod-resume/vodProgress';

export function VodResumeProgress({ videoId, store }: { videoId: string; store: VodProgressStore }) {
  const progress = useSyncExternalStore(
    (listener) => store.subscribe(videoId, listener),
    () => store.get(videoId),
  );
  if (!progress) return null;
  return (
    <>
      <span className="zenx-vod-progress-time">{formatVodResumeLabel(progress.seconds)}</span>
      <span
        className="zenx-vod-progress-bar"
        style={{ '--zenx-vod-progress': `${getVodProgressPercent(progress)}%` } as CSSProperties}
      />
    </>
  );
}
