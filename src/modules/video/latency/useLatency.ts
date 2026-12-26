import { useEffect, useState } from 'react';
import { getNativePlayer } from '~/composables/usePlayerHost';
import { isLatencyPlayer, LatencyUpdateInterval, readLatency } from '~/modules/video/latency/latency';
import type { LatencyPlayer } from '~/modules/video/latency/latency';

export function useLatency(video: HTMLVideoElement): number | null {
  const [sample, setSample] = useState<{ video: HTMLVideoElement; seconds: number } | null>(null);

  useEffect(() => {
    const pageWindow = video.ownerDocument.defaultView;
    if (!pageWindow) return;
    let player: LatencyPlayer | null = null;
    const update = (): void => {
      try {
        if (player?.getHTMLVideoElement() !== video) player = getNativePlayer(video, isLatencyPlayer);
        const seconds = player ? readLatency(player) : null;
        if (seconds === null) {
          player = null;
          setSample(null);
          return;
        }
        setSample((current) =>
          current?.video === video && current.seconds === seconds ? current : { video, seconds },
        );
      } catch {
        player = null;
        setSample(null);
      }
    };
    update();
    const timer = pageWindow.setInterval(update, LatencyUpdateInterval);
    return (): void => pageWindow.clearInterval(timer);
  }, [video]);

  return sample?.video === video ? sample.seconds : null;
}
