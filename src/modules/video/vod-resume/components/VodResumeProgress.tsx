import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import type { VodProgressStore } from '~/modules/video/vod-resume/vodProgressStore';
import { formatVodProgress, getVodProgressPercent } from '~/modules/video/vod-resume/vodProgress';

export function VodResumeProgress({
  host,
  videoId,
  store,
}: {
  host: HTMLAnchorElement;
  videoId: string;
  store: VodProgressStore;
}) {
  const progress = useSyncExternalStore(
    (listener) => store.subscribe(videoId, listener),
    () => store.get(videoId),
  );
  const hasProgress = Boolean(progress);
  useLayoutEffect(() => {
    if (!hasProgress) return;
    host.setAttribute('data-zenx-vod-resume', '');
    return (): void => host.removeAttribute('data-zenx-vod-resume');
  }, [host, hasProgress]);

  if (!progress) return null;
  return (
    <>
      <span className="zenx-vod-resume-time">Resume {formatVodProgress(progress.seconds)}</span>
      <span
        className="zenx-vod-resume-bar"
        style={{ '--zenx-vod-progress': `${getVodProgressPercent(progress)}%` } as CSSProperties}
      />
    </>
  );
}
