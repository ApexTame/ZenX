import { useEffect, useState } from 'react';
import { watchReactComponents } from '~/composables/UseReactHook';
import { isLatencyPlayer, LatencyUpdateInterval, readLatency } from '~/modules/latency/latency';
import type { LatencyPlayer } from '~/modules/latency/latency';

export function useLatency(video: HTMLVideoElement): number | null {
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    const pageWindow = video.ownerDocument.defaultView;
    if (!pageWindow) return;
    const identities = new WeakMap<LatencyPlayer, string>();
    const players = new Map<LatencyPlayer, { owners: number; timer: number }>();
    let sequence = 0;
    let disposed = false;
    const stopWatching = watchReactComponents<{ videoPlayer?: unknown }, LatencyPlayer>({
      document: video.ownerDocument,
      identify: (fiber) => {
        const player = fiber.memoizedProps?.videoPlayer;
        if (!isLatencyPlayer(player)) return null;
        try {
          if (player.getHTMLVideoElement() !== video) return null;
          let key = identities.get(player);
          if (!key) {
            key = `latency-player:${++sequence}`;
            identities.set(player, key);
          }
          return { key, data: player };
        } catch {
          return null;
        }
      },
      hook: (_fiber, player) => {
        let entry = players.get(player);
        if (!entry) {
          let last: number | null = null;
          const update = (): void => {
            const next = readLatency(player);
            if (next !== null || !video.paused) last = next;
            setSeconds(last);
          };
          update();
          entry = { owners: 0, timer: pageWindow.setInterval(update, LatencyUpdateInterval) };
          players.set(player, entry);
        }
        const mounted = entry;
        mounted.owners += 1;
        return (): void => {
          mounted.owners -= 1;
          if (mounted.owners !== 0) return;
          pageWindow.clearInterval(mounted.timer);
          players.delete(player);
          if (!disposed && !players.size) setSeconds(null);
        };
      },
    });
    return (): void => {
      disposed = true;
      stopWatching();
    };
  }, [video]);

  return seconds;
}
