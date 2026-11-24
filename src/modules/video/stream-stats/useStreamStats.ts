import { useEffect, useState } from 'react';
import { getNativePlayer } from '~/composables/usePlayerHost';
import { isStreamStatsPlayer, readStreamStats } from '~/modules/video/stream-stats/streamStats';
import type { StreamStatsSnapshot } from '~/modules/video/stream-stats/streamStats';

function sampleStreamStats(video: HTMLVideoElement): StreamStatsSnapshot {
  try {
    return readStreamStats(video, getNativePlayer(video, isStreamStatsPlayer));
  } catch {
    // Kick can release its player before the next React commit removes the video.
    return readStreamStats(video, null);
  }
}

export function useStreamStats(video: HTMLVideoElement): StreamStatsSnapshot {
  const [stats, setStats] = useState(() => sampleStreamStats(video));

  useEffect(() => {
    const pageDocument = video.ownerDocument;
    const pageWindow = pageDocument.defaultView;
    if (!pageWindow) return;

    const sample = (): void => {
      if (!pageDocument.hidden) setStats(sampleStreamStats(video));
    };

    sample();
    const timer = pageWindow.setInterval(sample, 1_000);
    pageDocument.addEventListener('visibilitychange', sample);
    return (): void => {
      pageWindow.clearInterval(timer);
      pageDocument.removeEventListener('visibilitychange', sample);
    };
  }, [video]);

  return stats;
}
