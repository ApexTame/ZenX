import { useEffect, useState } from 'react';
import { getNativePlayer } from '~/composables/usePlayerHost';
import { isStreamStatsPlayer, readStreamStats } from '~/modules/stream-stats/streamStats';
import type { StreamStats } from '~/modules/stream-stats/streamStats';

export function useStreamStats(video: HTMLVideoElement): StreamStats {
  const [stats, setStats] = useState(() => readStreamStats(video, getNativePlayer(video, isStreamStatsPlayer)));
  useEffect(() => {
    const pageDocument = video.ownerDocument;
    const player = getNativePlayer(video, isStreamStatsPlayer);
    const sample = (): void => {
      if (!pageDocument.hidden) setStats(readStreamStats(video, player));
    };
    sample();
    const timer = window.setInterval(sample, 1000);
    pageDocument.addEventListener('visibilitychange', sample);
    return (): void => {
      window.clearInterval(timer);
      pageDocument.removeEventListener('visibilitychange', sample);
    };
  }, [video]);
  return stats;
}
