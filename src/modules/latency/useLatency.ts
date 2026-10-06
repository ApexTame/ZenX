import { useEffect, useState } from 'react';
import { LatencyUpdateInterval, readLatency } from '~/modules/latency/latency';

export function useLatency(video: HTMLVideoElement): number | null {
  const [seconds, setSeconds] = useState(() => readLatency(video));

  useEffect(() => {
    const pageWindow = video.ownerDocument.defaultView;
    if (!pageWindow) return;
    let last: number | null = null;
    const update = (): void => {
      const next = readLatency(video);
      if (next !== null || !video.paused) last = next;
      setSeconds(last);
    };
    update();
    const timer = pageWindow.setInterval(update, LatencyUpdateInterval);
    return (): void => pageWindow.clearInterval(timer);
  }, [video]);

  return seconds;
}
